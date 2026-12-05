const express = require('express');
const Enrollment = require('../models/Enrollment');
const SavedMaterial = require('../models/SavedMaterial');
const Summary = require('../models/Summary');
const Attempt = require('../models/Attempt');
const WeakTopic = require('../models/WeakTopic');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /api/dashboard — Student progress dashboard strictly scoped to req.user._id (US-09).
 */
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user._id;

    const [enrollments, savedMaterials, savedSummaries, attempts, weakTopicsAgg] = await Promise.all([
      Enrollment.find({ userId }).populate('courseId').lean(),
      SavedMaterial.find({ userId })
        .populate({
          path: 'materialId',
          populate: { path: 'courseId', select: 'code name year semester' },
        })
        .sort({ savedAt: -1 })
        .lean(),
      Summary.find({ userId, isSaved: true })
        .populate({
          path: 'materialId',
          select: 'title courseId',
          populate: { path: 'courseId', select: 'code name' },
        })
        .sort({ createdAt: -1 })
        .lean(),
      Attempt.find({ userId })
        .populate({
          path: 'assessmentId',
          select: 'title type courseId materialId durationMinutes',
          populate: { path: 'courseId', select: 'code name' },
        })
        .sort({ submittedAt: -1 })
        .limit(20)
        .lean(),
      WeakTopic.aggregate([
        { $match: { userId } },
        { $group: { _id: '$topic', totalWrong: { $sum: '$wrongCount' }, occurrences: { $sum: 1 } } },
        { $sort: { totalWrong: -1 } },
        { $limit: 10 },
      ]),
    ]);

    const enrolledCourses = enrollments.map((e) => e.courseId).filter(Boolean);
    const materialsList = savedMaterials.map((s) => s.materialId).filter(Boolean);

    const avgScore =
      attempts.length > 0
        ? Math.round(attempts.reduce((acc, a) => acc + a.score, 0) / attempts.length)
        : 0;

    res.json({
      stats: {
        enrolledCount: enrolledCourses.length,
        savedMaterialsCount: materialsList.length,
        savedSummariesCount: savedSummaries.length,
        attemptsCount: attempts.length,
        averageScore: avgScore,
      },
      enrolledCourses,
      savedMaterials: materialsList,
      savedSummaries,
      attempts,
      weakTopics: weakTopicsAgg.map((w) => ({
        topic: w._id,
        wrongCount: w.totalWrong,
        occurrences: w.occurrences,
      })),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
