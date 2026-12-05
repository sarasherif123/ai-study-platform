"""FastAPI microservice implementing AIService (summarize, explain, generateQuestions, checkGrounding)."""

import os
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from .extractors import extract_text_from_bytes
from .fallback_engine import (
    explain_fallback,
    generate_questions_fallback,
    grade_short_answer_fallback,
    summarize_fallback,
)
from .grounding import check_grounding, split_into_sections
from .llm_client import call_llm_json

load_dotenv()

app = FastAPI(title="AI Study Platform - AI Service", version="1.0.0")


class SummarizeRequest(BaseModel):
    title: str
    text: str


class ExplainRequest(BaseModel):
    selected_text: str
    context_text: str = ""
    simplification_level: int = Field(default=1, ge=1, le=3)


class GenerateQuestionsRequest(BaseModel):
    title: str
    text: str
    count: int = Field(default=6, ge=1, le=25)
    include_short: bool = False
    seed_offset: int = 0


class GradeShortAnswerRequest(BaseModel):
    question_text: str
    correct_answer: str
    student_answer: str


@app.get("/health")
def health():
    has_key = bool(os.getenv("GEMINI_API_KEY") or os.getenv("OPENAI_API_KEY"))
    return {
        "status": "ok",
        "service": "ai-study-platform-ai",
        "llm_configured": has_key,
    }


@app.post("/extract")
async def extract(file: UploadFile = File(...)):
    try:
        content = await file.read()
        text = extract_text_from_bytes(file.filename or "document.txt", content)
        if not text:
            raise HTTPException(status_code=400, detail="No readable text could be extracted from the file.")
        return {"filename": file.filename, "text": text, "char_count": len(text)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Extraction error: {exc}") from exc


@app.post("/summarize")
async def summarize(req: SummarizeRequest):
    sections = split_into_sections(req.text, max_chars=2400)
    if not sections:
        raise HTTPException(status_code=400, detail="Lecture text is empty.")

    system_prompt = (
        "You are a Computer Science study assistant. Summarize ONLY using facts explicitly present "
        "in the provided lecture sections. Do not invent outside information. "
        'Return JSON: {"summary": string, "key_points": [string, ...]}.'
    )
    user_prompt = f"Lecture Title: {req.title}\n\nSections:\n" + "\n\n".join(sections[:4])

    llm_data = await call_llm_json(system_prompt, user_prompt)
    used_fallback = False

    if llm_data and isinstance(llm_data.get("summary"), str) and isinstance(llm_data.get("key_points"), list):
        summary_text = llm_data["summary"].strip()
        key_points = [str(p).strip() for p in llm_data["key_points"] if str(p).strip()]
        grounding = check_grounding(summary_text + " " + " ".join(key_points), req.text)
        # If LLM hallucinated outside the lecture, fall back to strictly grounded extractive summary
        if not grounding["grounded"]:
            used_fallback = True
            fb = summarize_fallback(req.title, req.text)
            summary_text, key_points = fb["summary"], fb["key_points"]
            grounding = check_grounding(summary_text + " " + " ".join(key_points), req.text)
    else:
        used_fallback = True
        fb = summarize_fallback(req.title, req.text)
        summary_text, key_points = fb["summary"], fb["key_points"]
        grounding = check_grounding(summary_text + " " + " ".join(key_points), req.text)

    return {
        "summary": summary_text,
        "key_points": key_points,
        "grounded": grounding["grounded"],
        "grounding_score": grounding["score"],
        "sections_processed": len(sections),
        "mode": "local_fallback" if used_fallback else "llm",
    }


@app.post("/explain")
async def explain(req: ExplainRequest):
    if not req.selected_text.strip():
        raise HTTPException(status_code=400, detail="selected_text is required.")

    level_desc = {
        1: "clear and concise for a university CS student",
        2: "simpler with plain everyday language and minimal jargon",
        3: "ultra-simple beginner explanation using a real-world analogy",
    }[req.simplification_level]

    system_prompt = (
        f"You are a Computer Science tutor. Explain the selected lecture passage in a {level_desc} style. "
        "Stay faithful to the lecture context and always include one concrete example. "
        'Return JSON: {"explanation": string, "example": string}.'
    )
    user_prompt = (
        f"Selected passage:\n{req.selected_text}\n\n"
        f"Lecture context:\n{req.context_text[:3000]}"
    )

    llm_data = await call_llm_json(system_prompt, user_prompt)
    if llm_data and isinstance(llm_data.get("explanation"), str):
        return {
            "explanation": llm_data["explanation"].strip(),
            "example": str(llm_data.get("example", "")).strip(),
            "simplification_level": req.simplification_level,
            "mode": "llm",
        }

    fb = explain_fallback(req.selected_text, req.context_text, req.simplification_level)
    return {
        **fb,
        "simplification_level": req.simplification_level,
        "mode": "local_fallback",
    }


@app.post("/generate-questions")
async def generate_questions(req: GenerateQuestionsRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Source text is empty.")

    allowed_types = "MCQ, TF, and Short" if req.include_short else "MCQ and TF"
    system_prompt = (
        "You are a Computer Science professor creating grounded assessment questions strictly from the "
        f"provided lecture content. Generate {req.count} questions using types {allowed_types}. "
        'Return JSON: {"questions": [{"text": string, "type": "MCQ"|"TF"|"Short", '
        '"options": [string], "correct_answer": string, "explanation": string, "topic": string}]}. '
        "For TF questions, options must be [\"True\", \"False\"]. For MCQ, provide 4 options where one matches correct_answer."
    )
    user_prompt = f"Title: {req.title}\nSeed Variation: {req.seed_offset}\n\nContent:\n{req.text[:6000]}"

    llm_data = await call_llm_json(system_prompt, user_prompt)
    if llm_data and isinstance(llm_data.get("questions"), list) and len(llm_data["questions"]) > 0:
        cleaned = []
        for q in llm_data["questions"][: req.count]:
            q_type = q.get("type", "MCQ")
            if q_type not in ("MCQ", "TF", "Short"):
                q_type = "MCQ"
            options = q.get("options") or (["True", "False"] if q_type == "TF" else [])
            cleaned.append(
                {
                    "text": str(q.get("text", "")).strip(),
                    "type": q_type,
                    "options": [str(o) for o in options],
                    "correct_answer": str(q.get("correct_answer", "")).strip(),
                    "explanation": str(q.get("explanation", "")).strip(),
                    "topic": str(q.get("topic", "General")).strip() or "General",
                }
            )
        if all(item["text"] and item["correct_answer"] for item in cleaned):
            return {"questions": cleaned, "mode": "llm"}

    questions = generate_questions_fallback(
        title=req.title,
        text=req.text,
        count=req.count,
        include_short=req.include_short,
        seed_offset=req.seed_offset,
    )
    return {"questions": questions, "mode": "local_fallback"}


@app.post("/grade-short-answer")
async def grade_short_answer(req: GradeShortAnswerRequest):
    system_prompt = (
        "You are grading a student's short-answer CS exam response against a reference answer. "
        'Return JSON: {"is_correct": boolean, "feedback": string}.'
    )
    user_prompt = (
        f"Question: {req.question_text}\n"
        f"Reference Answer: {req.correct_answer}\n"
        f"Student Answer: {req.student_answer}"
    )

    llm_data = await call_llm_json(system_prompt, user_prompt)
    if llm_data and "is_correct" in llm_data:
        return {
            "is_correct": bool(llm_data["is_correct"]),
            "feedback": str(llm_data.get("feedback", "")).strip(),
            "mode": "llm",
        }

    fb = grade_short_answer_fallback(req.correct_answer, req.student_answer)
    return {**fb, "mode": "local_fallback"}
