const express = require('express');
const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const { requireAuth, signToken } = require('../middleware/auth');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Helper to fetch user's enrolled courses.
 */
async function getUserEnrolledCourses(userId) {
  const enrollments = await Enrollment.find({ userId }).populate('courseId').lean();
  return enrollments.map((e) => e.courseId).filter(Boolean);
}

/**
 * POST /api/auth/register (US-01)
 */
router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password, role = 'Student', year = 1, department = 'Computer Science', courseIds = [] } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    const numericYear = Number(year);
    if (Number.isNaN(numericYear) || numericYear < 1 || numericYear > 4) {
      return res.status(400).json({ error: 'Year must be between 1 and 4.' });
    }

    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const normalizedRole = role === 'TA' ? 'TA' : 'Student';
    const passwordHash = await User.hashPassword(password);

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      role: normalizedRole,
      year: numericYear,
      department: department.trim() || 'Computer Science',
    });

    if (Array.isArray(courseIds) && courseIds.length > 0) {
      const validCourses = await Course.find({ _id: { $in: courseIds } }).select('_id');
      if (validCourses.length > 0) {
        await Enrollment.insertMany(
          validCourses.map((c) => ({ userId: user._id, courseId: c._id })),
          { ordered: false }
        ).catch(() => {});
      }
    }

    const token = signToken(user);
    const enrolledCourses = await getUserEnrolledCourses(user._id);

    res.status(201).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        year: user.year,
        department: user.department,
        enrolledCourses,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login
 */
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    const enrolledCourses = await getUserEnrolledCourses(user._id);

    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        year: user.year,
        department: user.department,
        enrolledCourses,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 */
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const enrolledCourses = await getUserEnrolledCourses(req.user._id);
    res.json({
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
        year: req.user.year,
        department: req.user.department,
        enrolledCourses,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/auth/courses — Select year & enrolled courses (US-01 / User.selectCourses())
 */
router.put('/courses', requireAuth, async (req, res, next) => {
  try {
    const { year, courseIds } = req.body;

    if (year !== undefined) {
      const numericYear = Number(year);
      if (Number.isNaN(numericYear) || numericYear < 1 || numericYear > 4) {
        return res.status(400).json({ error: 'Year must be between 1 and 4.' });
      }
      req.user.year = numericYear;
      await req.user.save();
    }

    if (Array.isArray(courseIds)) {
      await Enrollment.deleteMany({ userId: req.user._id });
      const validCourses = await Course.find({ _id: { $in: courseIds } }).select('_id');
      if (validCourses.length > 0) {
        await Enrollment.insertMany(
          validCourses.map((c) => ({ userId: req.user._id, courseId: c._id }))
        );
      }
    }

    const enrolledCourses = await getUserEnrolledCourses(req.user._id);
    res.json({ year: req.user.year, enrolledCourses });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
