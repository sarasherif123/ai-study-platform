"""Text extraction utilities for PDF, PPTX, DOCX, and TXT lecture files."""

import io
import os


def extract_text_from_bytes(filename: str, data: bytes) -> str:
    """Extract readable plain text from uploaded lecture bytes based on file extension."""
    ext = os.path.splitext(filename or "")[1].lower()

    if ext == ".txt":
        return data.decode("utf-8", errors="replace").strip()

    if ext == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n\n".join(p.strip() for p in pages if p.strip()).strip()

    if ext == ".pptx":
        from pptx import Presentation

        prs = Presentation(io.BytesIO(data))
        slides_text = []
        for idx, slide in enumerate(prs.slides, start=1):
            parts = []
            for shape in slide.shapes:
                if hasattr(shape, "text") and shape.text:
                    parts.append(shape.text.strip())
            if parts:
                slides_text.append(f"Slide {idx}:\n" + "\n".join(parts))
        return "\n\n".join(slides_text).strip()

    if ext == ".docx":
        from docx import Document

        doc = Document(io.BytesIO(data))
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        return "\n\n".join(paragraphs).strip()

    raise ValueError(f"Unsupported file extension: {ext}")
