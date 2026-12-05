"""Section splitting and grounding verification for AIService (UC-01)."""

import re
from typing import Dict, List

STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of",
    "with", "by", "from", "is", "are", "was", "were", "be", "been", "being",
    "it", "its", "this", "that", "these", "those", "as", "can", "may", "will",
    "has", "have", "had", "not", "if", "then", "than", "each", "all", "one",
    "only", "when", "where", "which", "who", "such", "into", "about", "more",
}


def tokenize_keywords(text: str) -> set:
    """Extract normalized content words for overlap checks."""
    words = re.findall(r"[a-zA-Z0-9_]{3,}", (text or "").lower())
    return {w for w in words if w not in STOPWORDS}


def split_into_sections(text: str, max_chars: int = 2400) -> List[str]:
    """Split lecture text into logical sections within max_chars each."""
    cleaned = (text or "").strip()
    if not cleaned:
        return []

    paragraphs = [p.strip() for p in re.split(r"\n{2,}", cleaned) if p.strip()]
    sections: List[str] = []
    current = ""

    for para in paragraphs:
        if len(current) + len(para) + 2 <= max_chars:
            current = f"{current}\n\n{para}".strip()
        else:
            if current:
                sections.append(current)
            if len(para) <= max_chars:
                current = para
            else:
                # Hard-split very long paragraph on sentence boundaries
                sentences = re.split(r"(?<=[.!?])\s+", para)
                chunk = ""
                for sent in sentences:
                    if len(chunk) + len(sent) + 1 <= max_chars:
                        chunk = f"{chunk} {sent}".strip()
                    else:
                        if chunk:
                            sections.append(chunk)
                        chunk = sent
                current = chunk

    if current:
        sections.append(current)

    return sections


def check_grounding(output_text: str, source_text: str, threshold: float = 0.45) -> Dict[str, object]:
    """Verify that generated AI output remains grounded in the lecture content."""
    source_tokens = tokenize_keywords(source_text)
    output_tokens = tokenize_keywords(output_text)

    if not output_tokens or not source_tokens:
        return {"grounded": False, "score": 0.0}

    overlap = output_tokens & source_tokens
    score = round(len(overlap) / len(output_tokens), 2)
    return {"grounded": score >= threshold, "score": score}
