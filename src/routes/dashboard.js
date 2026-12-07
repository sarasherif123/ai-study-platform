const express = require('express');
const Course = require('../models/Course');
const Material = require('../models/Material');
const Enrollment = require('../models/Enrollment');
const SavedMaterial = require('../models/SavedMaterial');
const Summary = require('../models/Summary');
const Attempt = require('../models/Attempt');
const WeakTopic = require('../models/WeakTopic');
const { requireAuth } = require('../middleware/auth');
const { computeStudentRankings } = require('../services/analyticsService');

const router = express.Router();

/**
 * GET /api/dashboard
 * - For Students: progress dashboard (US-09) + rank + weak topics with course metadata + own submissions.
 * - For TAs: content management console + student scores & class-wide weak points analytics.
 */
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { year = 'all', courseId = 'all' } = req.query;

    if (req.user.role === 'TA') {
      const [courses, pendingMaterials, myMaterials, allMaterials, analytics] = await Promise.all([
        Course.find({}).sort({ year: 1, semester: 1, code: 1 }).lean(),
        Material.find({ status: 'pending' })
          .populate('courseId', 'code name year semester')
          .populate('uploadedBy', 'name email role')
          .sort({ uploadedAt: 1 })
          .lean(),
        Material.find({ uploadedBy: userId })
          .populate('courseId', 'code name year semester')
          .sort({ uploadedAt: -1 })
          .lean(),
        Material.find({})
          .select('-extractedText')
          .populate('courseId', 'code name year semester')
          .populate('uploadedBy', 'name role')
          .populate('reviewedBy', 'name role')
          .sort({ uploadedAt: -1 })
          .lean(),
        computeStudentRankings({ year, courseId }),
      ]);

      const approvedCount = allMaterials.filter((m) => m.status === 'approved').length;
      const verifiedCount = allMaterials.filter((m) => m.isVerified).length;
      const totalUsageCount = allMaterials.reduce(
        (sum, m) => sum + (m.viewCount || 0) + (m.aiUsageCount || 0),
        0
      );

      return res.json({
        role: 'TA',
        stats: {
          totalCourses: courses.length,
          myUploadedCount: myMaterials.length,
          pendingReviewCount: pendingMaterials.length,
          approvedCount,
          verifiedCount,
          totalUsageCount,
          ...analytics.summary,
        },
        courses,
        pendingMaterials,
        myMaterials,
        managedMaterials: allMaterials,
        studentPerformance: analytics.rankedEntries,
        topWeakTopics: analytics.topWeakTopics,
      });
    }

    const [enrollments, savedMaterials, savedSummaries, attempts, rawWeakTopics, myUploads, rankings] =
      await Promise.all([
        Enrollment.find({ userId }).populate('courseId').lean(),
        SavedMaterial.find({ userId })
          .populate({
            path: 'materialId',
            select: '-extractedText',
            populate: { path: 'courseId', select: 'code name year semester' },
          })
          .sort({ savedAt: -1 })
          .lean(),
        Summary.find({ userId, isSaved: true })
          .populate({
            path: 'materialId',
            select: 'title courseId status',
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
        WeakTopic.find({ userId })
          .populate('courseId', 'code name')
          .populate({
            path: 'attemptId',
            select: 'assessmentId',
            populate: {
              path: 'assessmentId',
              select: 'courseId materialId',
              populate: { path: 'courseId', select: 'code name' },
            },
          })
          .lean(),
        Material.find({ uploadedBy: userId })
          .select('-extractedText')
          .populate('courseId', 'code name year semester')
          .sort({ uploadedAt: -1 })
          .lean(),
        computeStudentRankings({ year: 'all', courseId: 'all' }),
      ]);

    const enrolledCourses = enrollments.map((e) => e.courseId).filter(Boolean);
    const materialsList = savedMaterials
      .map((s) => s.materialId)
      .filter((m) => m && m.status === 'approved');

    const avgScore =
      attempts.length > 0
        ? Math.round(attempts.reduce((acc, a) => acc + a.score, 0) / attempts.length)
        : 0;

    // Group student's weak topics in JS so it works identically on MongoDB and LocalMongoWireServer
    const weakMap = new Map();
    for (const wt of rawWeakTopics) {
      const topic = String(wt.topic || 'General').trim();
      const course = wt.courseId || wt.attemptId?.assessmentId?.courseId || null;
      const cid = course?._id ? String(course._id) : '';
      const key = `${cid}::${topic.toLowerCase()}`;
      if (!weakMap.has(key)) {
        weakMap.set(key, {
          topic,
          wrongCount: 0,
          occurrences: 0,
          courseId: course?._id || null,
          courseCode: course?.code || '',
          courseName: course?.name || '',
          materialId: wt.materialId || wt.attemptId?.assessmentId?.materialId || null,
        });
      }
      const entry = weakMap.get(key);
      entry.wrongCount += Number(wt.wrongCount) || 1;
      entry.occurrences += 1;
    }

    const weakTopics = [...weakMap.values()]
      .sort((a, b) => b.wrongCount - a.wrongCount)
      .slice(0, 10);

    const myRankEntry = rankings.rankedEntries.find((e) => String(e.userId) === String(userId)) || null;

    res.json({
      role: 'Student',
      stats: {
        enrolledCount: enrolledCourses.length,
        savedMaterialsCount: materialsList.length,
        savedSummariesCount: savedSummaries.length,
        attemptsCount: attempts.length,
        averageScore: avgScore,
        myUploadsCount: myUploads.length,
        xpScore: myRankEntry?.xpScore ?? 0,
        rank: myRankEntry?.rank ?? null,
        totalStudents: rankings.summary.studentsCount,
      },
      enrolledCourses,
      savedMaterials: materialsList,
      savedSummaries,
      attempts,
      myUploads,
      weakTopics,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/dashboard/leaderboard — Student competition rankings (Top 1, Top 2, ...).
 * Supports ?year=all|1..4 and ?courseId=all|<id>.
 */
router.get('/leaderboard', requireAuth, async (req, res, next) => {
  try {
    const { year = 'all', courseId = 'all' } = req.query;
    const result = await computeStudentRankings({ year, courseId });

    const leaderboard = result.rankedEntries.map((entry) => ({
      rank: entry.rank,
      userId: entry.userId,
      name: entry.name,
      year: entry.year,
      department: entry.department,
      xpScore: entry.xpScore,
      averageScore: entry.averageScore,
      bestScore: entry.bestScore,
      attemptsCount: entry.attemptsCount,
      uniqueAssessmentsCount: entry.uniqueAssessmentsCount,
      lastAttemptAt: entry.lastAttemptAt,
      isCurrentUser: String(entry.userId) === String(req.user._id),
    }));

    const currentUserEntry =
      req.user.role === 'Student' ? leaderboard.find((e) => e.isCurrentUser) || null : null;

    res.json({
      leaderboard,
      currentUserEntry,
      courses: result.courses,
      summary: result.summary,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
