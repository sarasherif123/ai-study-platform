const express = require('express');
const mongoose = require('mongoose');
const Course = require('../models/Course');
const Material = require('../models/Material');
const Summary = require('../models/Summary');
const Explanation = require('../models/Explanation');
const LectureChatMessage = require('../models/LectureChatMessage');
const { requireAuth } = require('../middleware/auth');
const { generateSummary, generateExplanation, chatWithLecture } = require('../services/aiClient');
const { getRecommendationsForWeakTopic } = require('../services/youtubeService');

const router = express.Router();

/**
 * POST /api/ai/summarize/:materialId — Generate AI Summary (UC-01, US-05).
 * Students may only summarize approved materials; TAs can also preview pending materials before approving.
 */
router.post('/summarize/:materialId', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.materialId)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const material = await Material.findById(req.params.materialId);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    if (material.status !== 'approved' && req.user.role !== 'TA') {
      return res.status(403).json({
        error: 'This material is waiting for TA approval before AI summaries can be generated.',
      });
    }
    if (!material.extractedText || material.extractedText.trim().length < 20) {
      return res.status(400).json({ error: 'This material does not have enough readable text to summarize.' });
    }

    const aiResult = await generateSummary({
      title: material.title,
      text: material.extractedText,
    });

    if (req.user.role === 'Student') {
      await Material.updateOne({ _id: material._id }, { $inc: { aiUsageCount: 1 } });
    }

    const summary = await Summary.create({
      materialId: material._id,
      userId: req.user._id,
      content: aiResult.summary,
      keyPoints: aiResult.key_points || [],
      isSaved: false,
      grounded: aiResult.grounded !== false,
      groundingScore: aiResult.grounding_score ?? 1,
    });

    res.status(201).json({ summary });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/ai/summaries/:summaryId/save — Save/unsave summary to student dashboard (Summary.save()).
 */
router.patch('/summaries/:summaryId/save', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.summaryId)) {
      return res.status(400).json({ error: 'Invalid summary ID.' });
    }
    if (req.user.role === 'TA') {
      return res.status(403).json({ error: 'Saving summaries to a study dashboard is for students only.' });
    }

    const summary = await Summary.findOne({ _id: req.params.summaryId, userId: req.user._id });
    if (!summary) {
      return res.status(404).json({ error: 'Summary not found.' });
    }

    summary.isSaved = req.body.isSaved !== undefined ? Boolean(req.body.isSaved) : !summary.isSaved;
    await summary.save();

    res.json({ summary });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/ai/explain/:materialId — Get AI Explanation for selected text (US-06).
 * Supports simplificationLevel (1-3) for "ask for a simpler explanation again".
 */
router.post('/explain/:materialId', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.materialId)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const { selectedText, simplificationLevel = 1 } = req.body;
    if (!selectedText || !String(selectedText).trim()) {
      return res.status(400).json({ error: 'Please select or enter the text you want explained.' });
    }

    const material = await Material.findById(req.params.materialId);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    if (material.status !== 'approved' && req.user.role !== 'TA') {
      return res.status(403).json({
        error: 'This material is waiting for TA approval before AI explanations can be generated.',
      });
    }

    const level = Math.min(3, Math.max(1, Number(simplificationLevel) || 1));

    const aiResult = await generateExplanation({
      selectedText: String(selectedText).trim(),
      contextText: material.extractedText || '',
      simplificationLevel: level,
    });

    if (req.user.role === 'Student') {
      await Material.updateOne({ _id: material._id }, { $inc: { aiUsageCount: 1 } });
    }

    const explanation = await Explanation.create({
      materialId: material._id,
      userId: req.user._id,
      selectedText: String(selectedText).trim(),
      content: aiResult.explanation,
      example: aiResult.example || '',
      simplificationLevel: level,
    });

    res.status(201).json({ explanation });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/ai/chat/:materialId — Fetch user's grounded lecture chat history.
 */
router.get('/chat/:materialId', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.materialId)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const messages = await LectureChatMessage.find({
      materialId: req.params.materialId,
      userId: req.user._id,
    })
      .sort({ createdAt: 1 })
      .limit(50)
      .lean();

    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/ai/chat/:materialId — Ask a question grounded in the lecture content.
 */
router.post('/chat/:materialId', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.materialId)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const question = String(req.body.question || '').trim();
    if (!question || question.length < 2) {
      return res.status(400).json({ error: 'Please enter a question about this lecture.' });
    }

    const material = await Material.findById(req.params.materialId);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    if (material.status !== 'approved' && req.user.role !== 'TA') {
      return res.status(403).json({
        error: 'This material is waiting for TA approval before AI lecture chat can be used.',
      });
    }
    if (!material.extractedText || material.extractedText.trim().length < 20) {
      return res.status(400).json({ error: 'This material does not have enough readable text for AI chat.' });
    }

    const history = await LectureChatMessage.find({
      materialId: material._id,
      userId: req.user._id,
    })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    const aiResult = await chatWithLecture({
      title: material.title,
      text: material.extractedText,
      question,
      history: history.reverse(),
    });

    if (req.user.role === 'Student') {
      await Material.updateOne({ _id: material._id }, { $inc: { aiUsageCount: 1 } });
    }

    const userMsg = await LectureChatMessage.create({
      materialId: material._id,
      userId: req.user._id,
      role: 'user',
      content: question,
    });

    const assistantMsg = await LectureChatMessage.create({
      materialId: material._id,
      userId: req.user._id,
      role: 'assistant',
      content: aiResult.answer,
      citations: aiResult.citations || [],
      grounded: aiResult.grounded !== false,
      groundingScore: aiResult.grounding_score ?? 1,
      outOfScope: Boolean(aiResult.out_of_scope),
    });

    res.status(201).json({ userMessage: userMsg, assistantMessage: assistantMsg });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/ai/chat/:materialId — Clear grounded lecture chat history for the current user.
 */
router.delete('/chat/:materialId', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.materialId)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }
    await LectureChatMessage.deleteMany({
      materialId: req.params.materialId,
      userId: req.user._id,
    });
    res.json({ cleared: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/ai/recommend-videos — AI YouTube video recommendations for a weak topic.
 */
router.post('/recommend-videos', requireAuth, async (req, res, next) => {
  try {
    const { topic, courseId, materialId, courseCode: rawCourseCode, courseName: rawCourseName, forceRefresh } = req.body;
    const cleanTopic = String(topic || '').trim();
    if (!cleanTopic) {
      return res.status(400).json({ error: 'Topic is required to generate video recommendations.' });
    }

    let courseCode = rawCourseCode ? String(rawCourseCode).trim() : '';
    let courseName = rawCourseName ? String(rawCourseName).trim() : '';
    let contextText = '';

    if (materialId && mongoose.Types.ObjectId.isValid(materialId)) {
      const mat = await Material.findById(materialId).populate('courseId', 'code name').lean();
      if (mat) {
        contextText = (mat.extractedText || '').slice(0, 1500);
        if (mat.courseId) {
          courseCode = courseCode || mat.courseId.code;
          courseName = courseName || mat.courseId.name;
        }
      }
    } else if (courseId && mongoose.Types.ObjectId.isValid(courseId)) {
      const course = await Course.findById(courseId).lean();
      if (course) {
        courseCode = courseCode || course.code;
        courseName = courseName || course.name;
      }
    }

    const recommendation = await getRecommendationsForWeakTopic({
      topic: cleanTopic,
      courseCode,
      courseName,
      contextText,
      forceRefresh: Boolean(forceRefresh),
    });

    res.json({ recommendation });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
