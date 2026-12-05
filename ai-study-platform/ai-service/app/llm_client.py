"""Optional LLM API client (Gemini or OpenAI) with graceful fallback signal."""

import json
import os
import re
from typing import Any, Dict, Optional

import httpx


def _extract_json_block(raw: str) -> Optional[Dict[str, Any]]:
    """Parse raw text or fenced JSON block from an LLM response."""
    if not raw:
        return None
    cleaned = raw.strip()
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fenced:
        cleaned = fenced.group(1).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        return None


async def call_llm_json(system_prompt: str, user_prompt: str) -> Optional[Dict[str, Any]]:
    """Call configured LLM provider and return parsed JSON, or None to trigger local fallback."""
    provider = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()

    try:
        if provider == "gemini" and gemini_key:
            model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            payload = {
                "system_instruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.3},
            }
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(url, params={"key": gemini_key}, json=payload)
                resp.raise_for_status()
                data = resp.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            return _extract_json_block(text)

        if (provider == "openai" or openai_key) and openai_key:
            model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
            url = "https://api.openai.com/v1/chat/completions"
            headers = {"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"}
            payload = {
                "model": model,
                "temperature": 0.3,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(url, headers=headers, json=payload)
                resp.raise_for_status()
                data = resp.json()
            text = data.get("choices", [{}])[0].get("message", {}).get("content", "")
            return _extract_json_block(text)
    except Exception as exc:
        print(f"[ai-service] LLM API call failed, switching to local fallback: {exc}")
        return None

    return None
