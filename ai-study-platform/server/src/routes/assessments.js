const express = require('express');
const Course = require('../models/Course');
const Material = require('../models/Material');
const Assessment = require('../models/Assessment');
const Question = require('../models/Question');
const Attempt = require('../models/Attempt');
const Answer = require('../models/Answer');
const WeakTopic = require('../models/WeakTopic');
const { requireAuth } = require('../middleware/auth');
const { generateQuestions, gradeShortAnswer } = require('../services/aiClient');

const router = express.Router();

/**
 * Helper to create Assessment + Question docs via Python AI service.
 */
async function createAssessmentWithQuestions({
  type,
  title,
  courseId,
  materialId = null,
  createdBy,
  sourceText,
  questionCount,
  durationMinutes = null,
  includeShort = false,
  seedOffset = 0,
}) {
  const aiResult = await generateQuestions({
    title,
    text: sourceText,
    count: questionCount,
    includeShort,
    seedOffset,
  });

  const questionsPayload = aiResult.questions || [];
  if (questionsPayload.length === 0) {
    const err = new Error('Could not generate questions from the selected content.');
    err.statusCode = 400;
    throw err;
  }

  const assessment = await Assessment.create({
    materialId,
    courseId,
    createdBy,
    type,
    title,
    durationMinutes: type === 'Exam' ? durationMinutes || 20 : null,
  });

  const createdQuestions = await Question.insertMany(
    questionsPayload.map((q) => ({
      assessmentId: assessment._id,
      text: q.text,
      type: q.type,
      options: q.options || [],
      correctAnswer: q.correct_answer,
      explanation: q.explanation || '',
      topic: q.topic || title,
    }))
  );

  return { assessment, questions: createdQuestions };
}

/**
 * Strip correctAnswer before sending questions to a student taking the test.
 */
function sanitizeQuestionsForClient(questions) {
  return questions.map((q) => ({
    _id: q._id,
    text: q.text,
    type: q.type,
    options: q.options,
    topic: q.topic,
  }));
}

/**
 * POST /api/assessments/quiz — Generate an AI Quiz for a lecture (UC-02, US-07).
 */
router.post('/quiz', requireAuth, async (req, res, next) => {
  try {
    const { materialId, questionCount = 6 } = req.body;
    const material = await Material.findById(materialId).populate('courseId');
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    if (!material.extractedText || material.extractedText.trim().length < 30) {
      return res.status(400).json({ error: 'Material must have readable content to generate a quiz.' });
    }

    const count = Math.min(15, Math.max(3, Number(questionCount) || 6));
    const { assessment, questions } = await createAssessmentWithQuestions({
      type: 'Quiz',
      title: `Quiz: ${material.title}`,
      courseId: material.courseId._id,
      materialId: material._id,
      createdBy: req.user._id,
      sourceText: material.extractedText,
      questionCount: count,
      includeShort: false,
      seedOffset: Math.floor(Date.now() / 1000) % 100,
    });

    res.status(201).json({
      assessment,
      questions: sanitizeQuestionsForClient(questions),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/assessments/exam — Generate a timed Practice Exam across a course (US-08).
 */
router.post('/exam', requireAuth, async (req, res, next) => {
  try {
    const { courseId, questionCount = 10, durationMinutes = 20 } = req.body;
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    const materials = await Material.find({ courseId: course._id }).lean();
    const combinedText = materials
      .map((m) => (m.extractedText ? `--- ${m.title} ---\n${m.extractedText}` : ''))
      .filter(Boolean)
      .join('\n\n');

    if (combinedText.trim().length < 40) {
      return res.status(400).json({ error: 'Course has insufficient readable materials to build an exam.' });
    }

    const count = Math.min(25, Math.max(5, Number(questionCount) || 10));
    const duration = Math.min(180, Math.max(2, Number(durationMinutes) || 20));

    const { assessment, questions } = await createAssessmentWithQuestions({
      type: 'Exam',
      title: `Practice Exam: ${course.code} — ${course.name}`,
      courseId: course._id,
      materialId: null,
      createdBy: req.user._id,
      sourceText: combinedText,
      questionCount: count,
      durationMinutes: duration,
      includeShort: true,
      seedOffset: Math.floor(Date.now() / 1000) % 100,
    });

    res.status(201).json({
      assessment,
      questions: sanitizeQuestionsForClient(questions),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/assessments/:id/retake — Generate a new assessment with fresh questions (Exam.retake()).
 */
router.post('/:id/retake', requireAuth, async (req, res, next) => {
  try {
    const prev = await Assessment.findById(req.params.id);
    if (!prev) {
      return res.status(404).json({ error: 'Assessment not found.' });
    }

    const prevCount = await Question.countDocuments({ assessmentId: prev._id });
    let sourceText = '';
    if (prev.materialId) {
      const mat = await Material.findById(prev.materialId);
      sourceText = mat?.extractedText || '';
    } else {
      const mats = await Material.find({ courseId: prev.courseId }).lean();
      sourceText = mats.map((m) => m.extractedText || '').join('\n\n');
    }

    if (sourceText.trim().length < 30) {
      return res.status(400).json({ error: 'Source material text is unavailable for retake.' });
    }

    const { assessment, questions } = await createAssessmentWithQuestions({
      type: prev.type,
      title: prev.title,
      courseId: prev.courseId,
      materialId: prev.materialId,
      createdBy: req.user._id,
      sourceText,
      questionCount: prevCount || (prev.type === 'Exam' ? 10 : 6),
      durationMinutes: prev.durationMinutes,
      includeShort: prev.type === 'Exam',
      seedOffset: Math.floor(Math.random() * 1000) + 1,
    });

    res.status(201).json({
      assessment,
      questions: sanitizeQuestionsForClient(questions),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/assessments/:id — Fetch an assessment and its questions (without answers).
 */
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const assessment = await Assessment.findById(req.params.id)
      .populate('courseId', 'code name year semester')
      .populate('materialId', 'title')
      .lean();
    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found.' });
    }

    const questions = await Question.find({ assessmentId: assessment._id }).lean();
    res.json({
      assessment,
      questions: sanitizeQuestionsForClient(questions),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/assessments/:id/submit — Grade answers, calculate score, and detect weak topics.
 * Body: { answers: [{ questionId, selectedAnswer }], startedAt, autoSubmitted }
 */
router.post('/:id/submit', requireAuth, async (req, res, next) => {
  try {
    const assessment = await Assessment.findById(req.params.id);
    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found.' });
    }

    const questions = await Question.find({ assessmentId: assessment._id }).lean();
    if (questions.length === 0) {
      return res.status(400).json({ error: 'Assessment has no questions.' });
    }

    const submittedMap = new Map();
    if (Array.isArray(req.body.answers)) {
      for (const item of req.body.answers) {
        if (item && item.questionId) {
          submittedMap.set(String(item.questionId), String(item.selectedAnswer ?? '').trim());
        }
      }
    }

    let correctCount = 0;
    const answerDocs = [];
    const weakTopicCounts = new Map();

    for (const q of questions) {
      const selectedAnswer = submittedMap.get(String(q._id)) || '';
      let isCorrect = false;
      let feedback = '';

      if (q.type === 'Short') {
        if (selectedAnswer) {
          try {
            const graded = await gradeShortAnswer({
              questionText: q.text,
              correctAnswer: q.correctAnswer,
              studentAnswer: selectedAnswer,
            });
            isCorrect = Boolean(graded.is_correct);
            feedback = graded.feedback || '';
          } catch {
            const normStudent = selectedAnswer.toLowerCase();
            const normTarget = q.correctAnswer.toLowerCase();
            isCorrect = normStudent.includes(normTarget) || normTarget.includes(normStudent);
            feedback = isCorrect
              ? 'Good explanation matching key concept.'
              : `Expected key idea: ${q.correctAnswer}`;
          }
        } else {
          feedback = `No answer provided. Expected: ${q.correctAnswer}`;
        }
      } else {
        isCorrect = selectedAnswer.toLowerCase() === String(q.correctAnswer).trim().toLowerCase();
        feedback = isCorrect
          ? q.explanation || 'Correct!'
          : `${q.explanation ? `${q.explanation} ` : ''}Correct answer: ${q.correctAnswer}`;
      }

      if (isCorrect) {
        correctCount += 1;
      } else {
        const topic = q.topic || 'General';
        weakTopicCounts.set(topic, (weakTopicCounts.get(topic) || 0) + 1);
      }

      answerDocs.push({
        questionId: q._id,
        selectedAnswer,
        isCorrect,
        feedback,
        correctAnswer: q.correctAnswer,
        questionText: q.text,
        questionType: q.type,
        options: q.options,
        topic: q.topic,
      });
    }

    const score = Math.round((correctCount / questions.length) * 100);
    const attempt = await Attempt.create({
      userId: req.user._id,
      assessmentId: assessment._id,
      score,
      totalQuestions: questions.length,
      correctCount,
      autoSubmitted: Boolean(req.body.autoSubmitted),
      startedAt: req.body.startedAt ? new Date(req.body.startedAt) : new Date(),
      submittedAt: new Date(),
    });

    await Answer.insertMany(
      answerDocs.map((a) => ({
        attemptId: attempt._id,
        questionId: a.questionId,
        selectedAnswer: a.selectedAnswer,
        isCorrect: a.isCorrect,
        feedback: a.feedback,
      }))
    );

    const weakTopicsPayload = Array.from(weakTopicCounts.entries()).map(([topic, wrongCount]) => ({
      attemptId: attempt._id,
      userId: req.user._id,
      topic,
      wrongCount,
    }));

    if (weakTopicsPayload.length > 0) {
      await WeakTopic.insertMany(weakTopicsPayload);
    }

    res.status(201).json({
      attempt,
      results: answerDocs,
      weakTopics: weakTopicsPayload.map(({ topic, wrongCount }) => ({ topic, wrongCount })),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
