const express = require('express');
const mongoose = require('mongoose');
const Course = require('../models/Course');
const Material = require('../models/Material');
const Enrollment = require('../models/Enrollment');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /api/courses — Public for signup course selection, enriched with approved material counts.
 * Supports optional query params: year (1-4), semester (1-2).
 */
router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.year) filter.year = Number(req.query.year);
    if (req.query.semester) filter.semester = Number(req.query.semester);

    const courses = await Course.find(filter).sort({ year: 1, semester: 1, code: 1 }).lean();

    const materialCounts = await Material.aggregate([
      { $match: { status: 'approved' } },
      { $group: { _id: '$courseId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(materialCounts.map((m) => [String(m._id), m.count]));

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
 * Students see approved materials (+ their own pending/rejected uploads with status).
 * TAs see all materials in the course for moderation & management.
 */
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid course ID.' });
    }

    const course = await Course.findById(req.params.id).lean();
    if (!course) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    const materialFilter =
      req.user.role === 'TA'
        ? { courseId: course._id }
        : {
            courseId: course._id,
            $or: [{ status: 'approved' }, { uploadedBy: req.user._id }],
          };

    const [materials, enrollment] = await Promise.all([
      Material.find(materialFilter)
        .populate('uploadedBy', 'name role')
        .populate('reviewedBy', 'name role')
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

    const numericYear = Number(year);
    const numericSemester = Number(semester);
    if (Number.isNaN(numericYear) || numericYear < 1 || numericYear > 4) {
      return res.status(400).json({ error: 'Year must be between 1 and 4.' });
    }
    if (Number.isNaN(numericSemester) || numericSemester < 1 || numericSemester > 2) {
      return res.status(400).json({ error: 'Semester must be 1 or 2.' });
    }

    const course = await Course.create({
      code: String(code).trim().toUpperCase(),
      name: String(name).trim(),
      year: numericYear,
      semester: numericSemester,
      description: String(description).trim(),
    });
    res.status(201).json({ course });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/courses/:id/enroll — Toggle course enrollment for current student.
 */
router.post('/:id/enroll', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid course ID.' });
    }
    if (req.user.role === 'TA') {
      return res.status(403).json({ error: 'Course enrollment is only for students.' });
    }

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
