const express = require('express');
const mongoose = require('mongoose');
const Course = require('../models/Course');
const Material = require('../models/Material');
const Assessment = require('../models/Assessment');
const Question = require('../models/Question');
const Attempt = require('../models/Attempt');
const Answer = require('../models/Answer');
const WeakTopic = require('../models/WeakTopic');
const { requireAuth } = require('../middleware/auth');
const { generateQuestions, gradeShortAnswer } = require('../services/aiClient');
const localAI = require('../services/aiService');

const router = express.Router();

/**
 * Helper to create Assessment + Question docs via AI service.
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
 * Strip correctAnswer before sending questions to the user taking the test.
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
 * Students can generate quizzes from approved materials. TAs can also preview quizzes on pending materials.
 */
router.post('/quiz', requireAuth, async (req, res, next) => {
  try {
    const { materialId, questionCount = 6 } = req.body;
    if (!materialId || !mongoose.Types.ObjectId.isValid(materialId)) {
      return res.status(400).json({ error: 'Valid materialId is required.' });
    }

    const material = await Material.findById(materialId).populate('courseId');
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    if (material.status !== 'approved' && req.user.role !== 'TA') {
      return res.status(403).json({
        error: 'Quizzes can only be generated from TA-approved materials.',
      });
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

    if (req.user.role === 'Student') {
      await Material.updateOne({ _id: material._id }, { $inc: { aiUsageCount: 1 } });
    }

    res.status(201).json({
      assessment,
      questions: sanitizeQuestionsForClient(questions),
      previewMode: req.user.role === 'TA',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/assessments/exam — Generate a timed Practice Exam across approved course materials (US-08).
 */
router.post('/exam', requireAuth, async (req, res, next) => {
  try {
    const { courseId, questionCount = 10, durationMinutes = 20 } = req.body;
    if (!courseId || !mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ error: 'Valid courseId is required.' });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    // Only use approved materials for course-wide exams
    const materials = await Material.find({ courseId: course._id, status: 'approved' }).lean();
    const combinedText = materials
      .map((m) => (m.extractedText ? `--- ${m.title} ---\n${m.extractedText}` : ''))
      .filter(Boolean)
      .join('\n\n');

    if (combinedText.trim().length < 40) {
      return res.status(400).json({
        error: 'Course has insufficient approved readable materials to build an exam.',
      });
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

    if (req.user.role === 'Student' && materials.length > 0) {
      await Material.updateMany(
        { _id: { $in: materials.map((m) => m._id) } },
        { $inc: { aiUsageCount: 1 } }
      );
    }

    res.status(201).json({
      assessment,
      questions: sanitizeQuestionsForClient(questions),
      previewMode: req.user.role === 'TA',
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
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid assessment ID.' });
    }

    const prev = await Assessment.findById(req.params.id);
    if (!prev) {
      return res.status(404).json({ error: 'Assessment not found.' });
    }
    if (prev.createdBy.toString() !== req.user._id.toString() && req.user.role !== 'TA') {
      return res.status(403).json({ error: 'You do not have permission to retake this assessment.' });
    }

    const prevCount = await Question.countDocuments({ assessmentId: prev._id });
    let sourceText = '';
    if (prev.materialId) {
      const mat = await Material.findById(prev.materialId);
      if (!mat || (mat.status !== 'approved' && req.user.role !== 'TA')) {
        return res.status(403).json({ error: 'Source material is not approved.' });
      }
      sourceText = mat.extractedText || '';
    } else {
      const mats = await Material.find({ courseId: prev.courseId, status: 'approved' }).lean();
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
      previewMode: req.user.role === 'TA',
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
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid assessment ID.' });
    }

    const assessment = await Assessment.findById(req.params.id)
      .populate('courseId', 'code name year semester')
      .populate('materialId', 'title')
      .lean();
    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found.' });
    }
    if (assessment.createdBy.toString() !== req.user._id.toString() && req.user.role !== 'TA') {
      return res.status(403).json({ error: 'You do not have permission to view this assessment.' });
    }

    const questions = await Question.find({ assessmentId: assessment._id }).lean();
    res.json({
      assessment,
      questions: sanitizeQuestionsForClient(questions),
      previewMode: req.user.role === 'TA',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/assessments/:id/submit — Grade answers, calculate score, and detect weak topics.
 * For Students: persists Attempt, Answer, and WeakTopic records (prevents duplicate submissions).
 * For TAs: grades in Preview/Test Mode without recording student scores or weak topics.
 */
router.post('/:id/submit', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid assessment ID.' });
    }

    const assessment = await Assessment.findById(req.params.id);
    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found.' });
    }
    if (assessment.createdBy.toString() !== req.user._id.toString() && req.user.role !== 'TA') {
      return res.status(403).json({ error: 'You do not have permission to submit this assessment.' });
    }

    const isTA = req.user.role === 'TA';

    if (!isTA) {
      const alreadySubmitted = await Attempt.findOne({
        assessmentId: assessment._id,
        userId: req.user._id,
      }).lean();
      if (alreadySubmitted) {
        return res.status(409).json({
          error: 'This assessment has already been submitted. Click "Retake with New Questions" to try again.',
        });
      }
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
            const graded = await localAI.gradeShortAnswer({
              questionText: q.text,
              correctAnswer: q.correctAnswer,
              studentAnswer: selectedAnswer,
            });
            isCorrect = Boolean(graded.is_correct);
            feedback = graded.feedback || '';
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
    const weakTopicsList = Array.from(weakTopicCounts.entries()).map(([topic, wrongCount]) => ({
      topic,
      wrongCount,
    }));

    // TA Preview Mode: return graded feedback without saving scores/attempts
    if (isTA) {
      return res.status(200).json({
        previewMode: true,
        attempt: {
          _id: 'ta-preview',
          userId: req.user._id,
          assessmentId: assessment._id,
          score,
          totalQuestions: questions.length,
          correctCount,
          autoSubmitted: Boolean(req.body.autoSubmitted),
          startedAt: req.body.startedAt ? new Date(req.body.startedAt) : new Date(),
          submittedAt: new Date(),
        },
        results: answerDocs,
        weakTopics: weakTopicsList,
      });
    }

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

    if (weakTopicsList.length > 0) {
      await WeakTopic.insertMany(
        weakTopicsList.map(({ topic, wrongCount }) => ({
          attemptId: attempt._id,
          userId: req.user._id,
          courseId: assessment.courseId,
          materialId: assessment.materialId || null,
          topic,
          wrongCount,
        }))
      );
    }

    res.status(201).json({
      previewMode: false,
      attempt,
      results: answerDocs,
      weakTopics: weakTopicsList,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/assessments/attempts/:attemptId — View full graded review of a past attempt.
 * Students can review their own attempts; TAs can review any student's attempt.
 */
router.get('/attempts/:attemptId', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.attemptId)) {
      return res.status(400).json({ error: 'Invalid attempt ID.' });
    }

    const attempt = await Attempt.findById(req.params.attemptId)
      .populate('userId', 'name email year role')
      .lean();
    if (!attempt) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }

    const attemptOwnerId = attempt.userId?._id?.toString() || attempt.userId?.toString();
    if (attemptOwnerId !== req.user._id.toString() && req.user.role !== 'TA') {
      return res.status(403).json({ error: 'You do not have permission to view this attempt.' });
    }

    const assessment = await Assessment.findById(attempt.assessmentId)
      .populate('courseId', 'code name year semester')
      .populate('materialId', 'title')
      .lean();
    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found.' });
    }

    const [answers, questions, weakTopics] = await Promise.all([
      Answer.find({ attemptId: attempt._id }).lean(),
      Question.find({ assessmentId: assessment._id }).lean(),
      WeakTopic.find({ attemptId: attempt._id }).lean(),
    ]);

    const questionMap = new Map(questions.map((q) => [String(q._id), q]));
    const results = answers.map((ans) => {
      const q = questionMap.get(String(ans.questionId)) || {};
      return {
        questionId: ans.questionId,
        selectedAnswer: ans.selectedAnswer,
        isCorrect: ans.isCorrect,
        feedback: ans.feedback,
        correctAnswer: q.correctAnswer || '',
        questionText: q.text || 'Question',
        questionType: q.type || 'MCQ',
        options: q.options || [],
        topic: q.topic || 'General',
      };
    });

    res.json({
      previewMode: false,
      reviewMode: true,
      student: attempt.userId && typeof attempt.userId === 'object' ? attempt.userId : null,
      assessment,
      attempt,
      results,
      weakTopics: weakTopics.map((w) => ({
        topic: w.topic,
        wrongCount: w.wrongCount,
      })),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
