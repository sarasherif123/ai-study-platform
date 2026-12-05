"""Grounded local NLP fallback engine when no external LLM API key is configured."""

import random
import re
from collections import Counter
from typing import Any, Dict, List, Tuple

from .grounding import split_into_sections, tokenize_keywords


def _extract_sentences(text: str) -> List[str]:
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    sentences: List[str] = []
    for line in lines:
        # Skip pure numbered section headers like "1. Definition of Deadlock"
        if re.match(r"^\d+\.\s+[A-Z][^.:]{2,60}$", line):
            continue
        cleaned = re.sub(r"^[-*•]\s*", "", line)
        parts = re.split(r"(?<=[.!?])\s+", cleaned)
        for p in parts:
            p = p.strip()
            if len(p) >= 25:
                sentences.append(p)
    return sentences


def _extract_sections_with_topics(text: str) -> List[Tuple[str, str]]:
    """Pair each paragraph/block with its nearest heading topic."""
    blocks = [b.strip() for b in re.split(r"\n{2,}", (text or "").strip()) if b.strip()]
    pairs: List[Tuple[str, str]] = []
    current_topic = "Core Concepts"

    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if not lines:
            continue
        first = lines[0]
        heading_match = re.match(r"^(?:\d+\.\s*)?([A-Za-z0-9 ,\-/()*]+)$", first)
        if heading_match and len(first) <= 65 and not first.endswith("."):
            current_topic = re.sub(r"^\d+\.\s*", "", first).strip()
            body = "\n".join(lines[1:]).strip()
            if body:
                pairs.append((current_topic, body))
        else:
            pairs.append((current_topic, block))

    return pairs or [("Core Concepts", text)]


def summarize_fallback(title: str, text: str) -> Dict[str, Any]:
    """Produce a grounded extractive summary and key points from lecture sections."""
    sections = split_into_sections(text, max_chars=2400)
    sentences = _extract_sentences(text)

    if not sentences:
        snippet = (text or "").strip()[:400]
        return {"summary": snippet, "key_points": [snippet] if snippet else []}

    all_tokens = []
    for s in sentences:
        all_tokens.extend(tokenize_keywords(s))
    freq = Counter(all_tokens)

    scored: List[Tuple[float, int, str]] = []
    for idx, sent in enumerate(sentences):
        tokens = tokenize_keywords(sent)
        if not tokens:
            continue
        score = sum(freq[t] for t in tokens) / (len(tokens) ** 0.6)
        if ":" in sent:
            score *= 1.15
        scored.append((score, idx, sent))

    top_count = min(max(3, len(sections) + 2), len(scored), 6)
    chosen = sorted(sorted(scored, key=lambda x: x[0], reverse=True)[:top_count], key=lambda x: x[1])

    summary_sentences = [item[2] for item in chosen[:4]]
    summary_text = f"{title} covers the core concepts below: " + " ".join(summary_sentences)

    # Build concise key points prioritizing bullet definitions & high-signal sentences
    key_points: List[str] = []
    seen = set()
    for _, _, sent in sorted(scored, key=lambda x: x[0], reverse=True):
        normalized = sent[:60].lower()
        if normalized in seen:
            continue
        seen.add(normalized)
        key_points.append(sent if len(sent) <= 180 else sent[:177].rstrip() + "...")
        if len(key_points) >= 6:
            break

    return {"summary": summary_text, "key_points": key_points}


def explain_fallback(selected_text: str, context_text: str, simplification_level: int = 1) -> Dict[str, str]:
    """Generate a simple explanation with an example at the requested simplification level."""
    target = selected_text.strip()
    keywords = sorted(tokenize_keywords(target))
    key_phrase = ", ".join(keywords[:4]) if keywords else "this concept"

    # Find matching context sentence if available
    context_sentences = _extract_sentences(context_text)
    related = [s for s in context_sentences if any(k in s.lower() for k in keywords[:3])]
    context_note = related[0] if related else target

    if simplification_level == 1:
        explanation = (
            f"In straightforward terms, \"{target}\" refers to how {key_phrase} works inside this lecture. "
            f"Specifically, {context_note}"
        )
        example = (
            f"Example: Suppose two tasks in a CS system depend on {keywords[0] if keywords else 'a shared step'}. "
            f"Applying this rule clarifies what happens first and prevents errors."
        )
    elif simplification_level == 2:
        explanation = (
            f"Simpler breakdown: Think of \"{target}\" as a clear step-by-step rule about {key_phrase}. "
            f"Focus on two ideas: (1) what triggers it, and (2) what result it guarantees."
        )
        example = (
            f"Simple Example: Imagine two students sharing one lab printer—one holds the paper tray while "
            f"waiting for the cable, illustrating {keywords[0] if keywords else 'resource coordination'} in action."
        )
    else:
        explanation = (
            f"Beginner-friendly version: Forget the technical jargon for a moment. \"{target}\" simply means "
            f"things get stuck or follow a strict order when everyone waits on someone else or skips a rule."
        )
        example = (
            f"Everyday Analogy: Picture two cars meeting on a one-lane bridge—neither can move forward until "
            f"one backs up. That everyday situation captures the exact core idea of {key_phrase}."
        )

    return {"explanation": explanation, "example": example}


def generate_questions_fallback(
    title: str,
    text: str,
    count: int = 6,
    include_short: bool = False,
    seed_offset: int = 0,
) -> List[Dict[str, Any]]:
    """Generate MCQ, True/False, and optional Short-answer questions grounded in lecture text."""
    rng = random.Random(42 + seed_offset)
    topic_blocks = _extract_sections_with_topics(text)

    # Collect term: definition pairs and factual statements
    term_defs: List[Tuple[str, str, str]] = []
    statements: List[Tuple[str, str]] = []

    for topic, block in topic_blocks:
        for raw_line in block.splitlines():
            line = re.sub(r"^[-*•]\s*", "", raw_line).strip()
            if len(line) < 25:
                continue
            colon_match = re.match(r"^([A-Za-z0-9 \-/()*]{3,45}):\s+(.{20,})$", line)
            if colon_match:
                term, desc = colon_match.group(1).strip(), colon_match.group(2).strip()
                term_defs.append((topic, term, desc))
            else:
                for sent in re.split(r"(?<=[.!?])\s+", line):
                    sent = sent.strip()
                    if 30 <= len(sent) <= 220:
                        statements.append((topic, sent))

    rng.shuffle(term_defs)
    rng.shuffle(statements)

    questions: List[Dict[str, Any]] = []
    all_terms = [t for _, t, _ in term_defs]

    # 1. Build MCQs from term: definition pairs
    for topic, term, desc in term_defs:
        if len(questions) >= count:
            break
        distractors = [t for t in all_terms if t.lower() != term.lower()]
        rng.shuffle(distractors)
        if len(distractors) >= 3:
            options = [term] + distractors[:3]
            rng.shuffle(options)
            questions.append(
                {
                    "text": f"Which concept matches this description from {title}? \"{desc}\"",
                    "type": "MCQ",
                    "options": options,
                    "correct_answer": term,
                    "explanation": f"{term}: {desc}",
                    "topic": topic,
                }
            )

    # 2. Build True/False and Short questions from factual statements
    tf_toggle = True
    for topic, sent in statements:
        if len(questions) >= count:
            break

        if include_short and len(questions) == count - 1:
            key_words = sorted(tokenize_keywords(sent), key=len, reverse=True)
            answer_kw = key_words[0] if key_words else topic
            questions.append(
                {
                    "text": f"Briefly explain the key rule related to \"{topic}\" mentioned in the lecture.",
                    "type": "Short",
                    "options": [],
                    "correct_answer": sent,
                    "explanation": f"Key concept ({answer_kw}): {sent}",
                    "topic": topic,
                }
            )
            continue

        if tf_toggle:
            questions.append(
                {
                    "text": f"True or False: {sent}",
                    "type": "TF",
                    "options": ["True", "False"],
                    "correct_answer": "True",
                    "explanation": f"Directly stated in {topic}: {sent}",
                    "topic": topic,
                }
            )
        else:
            # Create a clear false statement by negating an auxiliary verb
            negated = re.sub(r"\b(is|are|can|must|will)\b", r"\1 not", sent, count=1)
            if negated == sent:
                negated = f"According to the lecture, it is false that {sent[0].lower()}{sent[1:]}"
            questions.append(
                {
                    "text": f"True or False: {negated}",
                    "type": "TF",
                    "options": ["True", "False"],
                    "correct_answer": "False",
                    "explanation": f"The lecture states the opposite: {sent}",
                    "topic": topic,
                }
            )
        tf_toggle = not tf_toggle

    # 3. Fill any remaining slots with additional MCQs if needed
    idx = 0
    while len(questions) < count and statements:
        topic, sent = statements[idx % len(statements)]
        idx += 1
        words = [w for w in tokenize_keywords(sent) if len(w) >= 5]
        if not words:
            break
        target_word = words[0]
        blanked = re.sub(rf"\b{re.escape(target_word)}\b", "______", sent, count=1, flags=re.IGNORECASE)
        pool = list({w for _, s in statements for w in tokenize_keywords(s) if w != target_word and len(w) >= 5})
        rng.shuffle(pool)
        if len(pool) < 3:
            pool.extend(["process", "resource", "system", "algorithm"])
        options = [target_word] + pool[:3]
        rng.shuffle(options)
        questions.append(
            {
                "text": f"Complete the statement from {topic}: \"{blanked}\"",
                "type": "MCQ",
                "options": options,
                "correct_answer": target_word,
                "explanation": sent,
                "topic": topic,
            }
        )

    return questions[:count]


def grade_short_answer_fallback(correct_answer: str, student_answer: str) -> Dict[str, Any]:
    """Grade a short answer using content-keyword overlap."""
    target_tokens = tokenize_keywords(correct_answer)
    student_tokens = tokenize_keywords(student_answer)

    if not student_tokens:
        return {"is_correct": False, "feedback": f"Empty answer. Expected: {correct_answer}"}

    if not target_tokens:
        return {"is_correct": True, "feedback": "Answer recorded."}

    overlap = len(target_tokens & student_tokens) / max(1, min(len(target_tokens), 6))
    is_correct = overlap >= 0.35
    feedback = (
        "Good answer! You captured the core concept from the lecture."
        if is_correct
        else f"Partially off or missing key terms. Reference answer: {correct_answer}"
    )
    return {"is_correct": is_correct, "feedback": feedback}
