const express = require('express');
const Course = require('../models/Course');
const Material = require('../models/Material');
const Enrollment = require('../models/Enrollment');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /api/courses — Public for signup course selection, enriched when authenticated.
 * Supports optional query params: year (1-4), semester (1-2).
 */
router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.year) filter.year = Number(req.query.year);
    if (req.query.semester) filter.semester = Number(req.query.semester);

    const courses = await Course.find(filter).sort({ year: 1, semester: 1, code: 1 }).lean();

    const materialCounts = await Material.aggregate([
      { $group: { _id: '$courseId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(materialCounts.map((m) => [m._id.toString(), m.count]));

    const enriched = courses.map((course) => ({
      ...course,
      materialCount: countMap.get(course._id.toString()) || 0,
    }));

    res.json({ courses: enriched });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/courses/:id — Get course details and its materials (US-02).
 */
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id).lean();
    if (!course) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    const [materials, enrollment] = await Promise.all([
      Material.find({ courseId: course._id })
        .populate('uploadedBy', 'name role')
        .sort({ uploadedAt: -1 })
        .lean(),
      Enrollment.findOne({ userId: req.user._id, courseId: course._id }).lean(),
    ]);

    res.json({
      course: { ...course, isEnrolled: Boolean(enrollment) },
      materials,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/courses — Create a new course (TA only).
 */
router.post('/', requireAuth, requireRole('TA'), async (req, res, next) => {
  try {
    const { code, name, year, semester, description = '' } = req.body;
    if (!code || !name || !year || !semester) {
      return res.status(400).json({ error: 'Code, name, year, and semester are required.' });
    }

    const course = await Course.create({ code, name, year: Number(year), semester: Number(semester), description });
    res.status(201).json({ course });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/courses/:id/enroll — Toggle course enrollment for current user.
 */
router.post('/:id/enroll', requireAuth, async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    const existing = await Enrollment.findOne({ userId: req.user._id, courseId: course._id });
    if (existing) {
      await existing.deleteOne();
      return res.json({ enrolled: false, courseId: course._id });
    }

    await Enrollment.create({ userId: req.user._id, courseId: course._id });
    res.status(201).json({ enrolled: true, courseId: course._id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
