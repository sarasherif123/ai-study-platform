const express = require('express');
const Material = require('../models/Material');
const Summary = require('../models/Summary');
const Explanation = require('../models/Explanation');
const { requireAuth } = require('../middleware/auth');
const { generateSummary, generateExplanation } = require('../services/aiClient');

const router = express.Router();

/**
 * POST /api/ai/summarize/:materialId — Generate AI Summary (UC-01, US-05).
 */
router.post('/summarize/:materialId', requireAuth, async (req, res, next) => {
  try {
    const material = await Material.findById(req.params.materialId);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }
    if (!material.extractedText || material.extractedText.trim().length < 20) {
      return res.status(400).json({ error: 'This material does not have enough readable text to summarize.' });
    }

    const aiResult = await generateSummary({
      title: material.title,
      text: material.extractedText,
    });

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
 * Supports simplificationLevel (1-3) for "ask for a simpler explanation again" (Explanation.simplify()).
 */
router.post('/explain/:materialId', requireAuth, async (req, res, next) => {
  try {
    const { selectedText, simplificationLevel = 1 } = req.body;
    if (!selectedText || !String(selectedText).trim()) {
      return res.status(400).json({ error: 'Please select or enter the text you want explained.' });
    }

    const material = await Material.findById(req.params.materialId);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    const level = Math.min(3, Math.max(1, Number(simplificationLevel) || 1));

    const aiResult = await generateExplanation({
      selectedText: String(selectedText).trim(),
      contextText: material.extractedText || '',
      simplificationLevel: level,
    });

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

module.exports = router;
