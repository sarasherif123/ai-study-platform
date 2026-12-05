"""Unit tests for the Python AI Study Platform core engine (runs with standard library unittest)."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.extractors import extract_text_from_bytes
from app.fallback_engine import (
    explain_fallback,
    generate_questions_fallback,
    grade_short_answer_fallback,
    summarize_fallback,
)
from app.grounding import check_grounding, split_into_sections

SAMPLE_LECTURE = """Operating Systems - Lecture 5: Deadlocks

1. Definition of Deadlock
A deadlock is a situation in which a set of blocked processes each holds a resource and waits to acquire a resource held by another process in the set.

2. Coffman Conditions
- Mutual Exclusion: At least one resource must be held in a non-sharable mode.
- Hold and Wait: A process must be holding at least one resource and waiting to acquire additional resources.
- No Preemption: Resources cannot be forcibly taken away from a process.
- Circular Wait: A closed chain of processes exists where each process waits for a resource held by the next.

3. Methods for Handling Deadlocks
- Deadlock Prevention: Ensure that at least one of the four necessary conditions cannot hold.
- Deadlock Avoidance: Use Banker's Algorithm to check whether granting a request leaves the system in a safe state.
- Deadlock Detection: Periodically inspect the resource-allocation graph for cycles.
- Ostrich Algorithm: Ignore the problem when deadlocks occur very rarely.
"""


class TestAIEngine(unittest.TestCase):
    def test_extract_txt_bytes(self):
        extracted = extract_text_from_bytes("notes.txt", b"Hello Deadlocks")
        self.assertEqual(extracted, "Hello Deadlocks")

    def test_split_into_sections(self):
        sections = split_into_sections(SAMPLE_LECTURE, max_chars=350)
        self.assertGreaterEqual(len(sections), 2)
        self.assertTrue(all(len(s) <= 350 for s in sections))

    def test_summarize_and_grounding(self):
        result = summarize_fallback("Lecture 5: Deadlocks", SAMPLE_LECTURE)
        self.assertTrue(result["summary"])
        self.assertGreaterEqual(len(result["key_points"]), 3)
        grounding = check_grounding(result["summary"] + " " + " ".join(result["key_points"]), SAMPLE_LECTURE)
        self.assertTrue(grounding["grounded"])
        self.assertGreaterEqual(grounding["score"], 0.45)

    def test_explain_levels(self):
        lvl1 = explain_fallback("Circular Wait", SAMPLE_LECTURE, simplification_level=1)
        lvl3 = explain_fallback("Circular Wait", SAMPLE_LECTURE, simplification_level=3)
        self.assertIn("Example", lvl1["example"])
        self.assertNotEqual(lvl1["explanation"], lvl3["explanation"])

    def test_generate_questions_and_retake_variation(self):
        q1 = generate_questions_fallback("Lecture 5", SAMPLE_LECTURE, count=6, include_short=True, seed_offset=1)
        q2 = generate_questions_fallback("Lecture 5", SAMPLE_LECTURE, count=6, include_short=True, seed_offset=99)
        self.assertEqual(len(q1), 6)
        types = {q["type"] for q in q1}
        self.assertTrue("MCQ" in types or "TF" in types)
        self.assertTrue(all(q["correct_answer"] for q in q1))
        self.assertNotEqual([q["text"] for q in q1], [q["text"] for q in q2])

    def test_grade_short_answer(self):
        good = grade_short_answer_fallback(
            "Mutual Exclusion means only one process can use the resource at a time.",
            "Only one process can hold a non-sharable resource at a time.",
        )
        empty = grade_short_answer_fallback("Mutual Exclusion", "")
        self.assertTrue(good["is_correct"])
        self.assertFalse(empty["is_correct"])


if __name__ == "__main__":
    unittest.main()
