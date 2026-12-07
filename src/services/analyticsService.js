const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const Attempt = require('../models/Attempt');
const WeakTopic = require('../models/WeakTopic');

function getTargetKey(attempt) {
  const a = attempt.assessmentId;
  if (!a) return `attempt:${attempt._id}`;
  if (a.type === 'Quiz' && a.materialId) {
    return `quiz:${a.materialId}`;
  }
  if (a.type === 'Exam' && a.courseId) {
    const cid = a.courseId._id || a.courseId;
    return `exam:${cid}`;
  }
  return `assessment:${a._id || a}`;
}

function getCourseIdFromDoc(doc, attemptCourseMap) {
  if (doc.courseId) {
    return String(doc.courseId._id || doc.courseId);
  }
  if (doc.attemptId) {
    const aid = String(doc.attemptId._id || doc.attemptId);
    if (attemptCourseMap.has(aid)) {
      return attemptCourseMap.get(aid);
    }
  }
  return '';
}

/**
 * Compute ranked student performance & fair XP leaderboard.
 * Supports filtering by academic year (1-4) and/or courseId.
 */
async function computeStudentRankings({ year = 'all', courseId = 'all' } = {}) {
  const studentFilter = { role: 'Student' };
  if (year && year !== 'all') {
    const numYear = Number(year);
    if (numYear >= 1 && numYear <= 4) {
      studentFilter.year = numYear;
    }
  }

  const validCourseId =
    courseId && courseId !== 'all' && mongoose.Types.ObjectId.isValid(courseId) ? String(courseId) : '';

  const [students, courses, rawAttempts, rawWeakTopics] = await Promise.all([
    User.find(studentFilter).select('name email year department createdAt').lean(),
    Course.find({}).sort({ year: 1, semester: 1, code: 1 }).lean(),
    Attempt.find({})
      .populate({
        path: 'assessmentId',
        select: 'title type courseId materialId',
      })
      .sort({ submittedAt: -1 })
      .lean(),
    WeakTopic.find({}).lean(),
  ]);

  const courseMap = new Map(courses.map((c) => [String(c._id), c]));
  const studentIds = new Set(students.map((s) => String(s._id)));

  // Map attemptId -> courseId string for fallback on legacy WeakTopic docs
  const attemptCourseMap = new Map();
  for (const att of rawAttempts) {
    const cid = att.assessmentId?.courseId ? String(att.assessmentId.courseId._id || att.assessmentId.courseId) : '';
    if (cid) attemptCourseMap.set(String(att._id), cid);
  }

  // Group filtered attempts per student
  const attemptsByUser = new Map();
  for (const att of rawAttempts) {
    const uid = String(att.userId);
    if (!studentIds.has(uid)) continue;
    const cid = att.assessmentId?.courseId ? String(att.assessmentId.courseId._id || att.assessmentId.courseId) : '';
    if (validCourseId && cid !== validCourseId) continue;

    if (!attemptsByUser.has(uid)) attemptsByUser.set(uid, []);
    attemptsByUser.get(uid).push(att);
  }

  // Group filtered weak topics per student & class-wide
  const weakTopicsByUser = new Map();
  const classWeakMap = new Map();

  for (const wt of rawWeakTopics) {
    const uid = String(wt.userId);
    if (!studentIds.has(uid)) continue;
    const cid = getCourseIdFromDoc(wt, attemptCourseMap);
    if (validCourseId && cid !== validCourseId) continue;

    const course = cid ? courseMap.get(cid) : null;
    const topicLabel = String(wt.topic || 'General').trim();
    const wrong = Number(wt.wrongCount) || 1;

    // Student-level weak topic aggregation
    if (!weakTopicsByUser.has(uid)) weakTopicsByUser.set(uid, new Map());
    const userWtMap = weakTopicsByUser.get(uid);
    const userKey = `${cid}::${topicLabel.toLowerCase()}`;
    if (!userWtMap.has(userKey)) {
      userWtMap.set(userKey, {
        topic: topicLabel,
        courseId: cid || null,
        courseCode: course?.code || '',
        courseName: course?.name || '',
        wrongCount: 0,
        occurrences: 0,
      });
    }
    const uEntry = userWtMap.get(userKey);
    uEntry.wrongCount += wrong;
    uEntry.occurrences += 1;

    // Class-wide weak topic aggregation
    const classKey = `${cid}::${topicLabel.toLowerCase()}`;
    if (!classWeakMap.has(classKey)) {
      classWeakMap.set(classKey, {
        topic: topicLabel,
        courseId: cid || null,
        courseCode: course?.code || 'General',
        courseName: course?.name || '',
        totalWrong: 0,
        occurrences: 0,
        studentIds: new Set(),
      });
    }
    const cEntry = classWeakMap.get(classKey);
    cEntry.totalWrong += wrong;
    cEntry.occurrences += 1;
    cEntry.studentIds.add(uid);
  }

  // Build per-student metrics
  const entries = students.map((student) => {
    const uid = String(student._id);
    const userAttempts = attemptsByUser.get(uid) || [];

    const bestByTarget = new Map();
    let scoreSum = 0;
    let bestScore = 0;

    for (const att of userAttempts) {
      const s = Number(att.score) || 0;
      scoreSum += s;
      if (s > bestScore) bestScore = s;

      const tKey = getTargetKey(att);
      const prevBest = bestByTarget.get(tKey) ?? -1;
      if (s > prevBest) bestByTarget.set(tKey, s);
    }

    const attemptsCount = userAttempts.length;
    const uniqueAssessmentsCount = bestByTarget.size;
    const bestScoreSum = [...bestByTarget.values()].reduce((acc, v) => acc + v, 0);
    const xpScore = bestScoreSum + uniqueAssessmentsCount * 15;
    const averageScore = attemptsCount > 0 ? Math.round(scoreSum / attemptsCount) : 0;

    const studentWeakList = weakTopicsByUser.has(uid)
      ? [...weakTopicsByUser.get(uid).values()].sort((a, b) => b.wrongCount - a.wrongCount)
      : [];

    const recentAttempts = userAttempts.slice(0, 10).map((att) => {
      const cid = att.assessmentId?.courseId
        ? String(att.assessmentId.courseId._id || att.assessmentId.courseId)
        : '';
      const course = cid ? courseMap.get(cid) : null;
      return {
        _id: att._id,
        title: att.assessmentId?.title || 'Assessment',
        type: att.assessmentId?.type || 'Quiz',
        courseCode: course?.code || '',
        courseId: cid || null,
        score: att.score,
        correctCount: att.correctCount,
        totalQuestions: att.totalQuestions,
        submittedAt: att.submittedAt,
      };
    });

    return {
      userId: student._id,
      name: student.name,
      email: student.email,
      year: student.year,
      department: student.department,
      attemptsCount,
      uniqueAssessmentsCount,
      averageScore,
      bestScore,
      xpScore,
      lastAttemptAt: userAttempts[0]?.submittedAt || null,
      weakTopics: studentWeakList.slice(0, 5),
      topWeakTopic: studentWeakList[0]?.topic || null,
      recentAttempts,
    };
  });

  // Sort: active students first by XP -> avgScore -> attemptsCount -> name
  entries.sort((a, b) => {
    if ((b.attemptsCount > 0) !== (a.attemptsCount > 0)) {
      return b.attemptsCount > 0 ? 1 : -1;
    }
    if (b.xpScore !== a.xpScore) return b.xpScore - a.xpScore;
    if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
    if (b.attemptsCount !== a.attemptsCount) return b.attemptsCount - a.attemptsCount;
    return a.name.localeCompare(b.name);
  });

  const rankedEntries = entries.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));

  const topWeakTopics = [...classWeakMap.values()]
    .map((item) => {
      const studentsAffectedCount = item.studentIds.size;
      let severity = 'Low';
      if (studentsAffectedCount >= 3 || item.totalWrong >= 6) {
        severity = 'High';
      } else if (studentsAffectedCount >= 2 || item.totalWrong >= 3) {
        severity = 'Medium';
      }
      return {
        topic: item.topic,
        courseId: item.courseId,
        courseCode: item.courseCode,
        courseName: item.courseName,
        totalWrong: item.totalWrong,
        occurrences: item.occurrences,
        studentsAffectedCount,
        severity,
      };
    })
    .sort((a, b) => b.studentsAffectedCount - a.studentsAffectedCount || b.totalWrong - a.totalWrong)
    .slice(0, 15);

  const activeStudents = rankedEntries.filter((e) => e.attemptsCount > 0);
  const totalAttemptsCount = rankedEntries.reduce((sum, e) => sum + e.attemptsCount, 0);
  const classAverageScore =
    activeStudents.length > 0
      ? Math.round(activeStudents.reduce((sum, e) => sum + e.averageScore, 0) / activeStudents.length)
      : 0;

  return {
    courses,
    rankedEntries,
    topWeakTopics,
    summary: {
      studentsCount: rankedEntries.length,
      activeStudentsCount: activeStudents.length,
      totalAttemptsCount,
      classAverageScore,
      topWeakTopicLabel: topWeakTopics[0]?.topic || 'None yet',
    },
  };
}

module.exports = {
  computeStudentRankings,
};
