import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  BookMarked,
  BookOpen,
  ChevronRight,
  Clock,
  FileText,
  Sparkles,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [startingExamId, setStartingExamId] = useState('');

  useEffect(() => {
    api
      .get('/dashboard')
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  async function handleStartExam(courseId) {
    setStartingExamId(courseId);
    try {
      const res = await api.post('/assessments/exam', {
        courseId,
        questionCount: 10,
        durationMinutes: 15,
      });
      navigate(`/assessments/${res.data.assessment._id}`, {
        state: { assessment: res.data.assessment, questions: res.data.questions },
      });
    } catch (err) {
      alert(err.response?.data?.error || 'Could not generate practice exam.');
    } finally {
      setStartingExamId('');
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading your study dashboard...</div>;
  }

  const stats = data?.stats || {};

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Welcome back, {user?.name}</h1>
          <p className="text-sm text-slate-600">
            Track your enrolled Year {user?.year} courses, saved AI summaries, practice scores, and weak topics.
          </p>
        </div>
        <Link
          to="/library"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition"
        >
          <BookOpen className="w-4 h-4" />
          Browse Course Library
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase">Enrolled Courses</p>
          <p className="text-2xl font-bold text-navy-900 mt-1">{stats.enrolledCount ?? 0}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase">Saved Summaries</p>
          <p className="text-2xl font-bold text-teal-600 mt-1">{stats.savedSummariesCount ?? 0}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase">Quizzes & Exams</p>
          <p className="text-2xl font-bold text-navy-900 mt-1">{stats.attemptsCount ?? 0}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase">Average Score</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{stats.averageScore ?? 0}%</p>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Enrolled Courses + Attempts */}
        <div className="lg:col-span-2 space-y-6">
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-navy-900 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-teal-600" />
                My Enrolled Courses
              </h2>
              <Link to="/library" className="text-xs font-semibold text-teal-600 hover:underline">
                Manage Courses
              </Link>
            </div>

            {data?.enrolledCourses?.length === 0 ? (
              <p className="text-sm text-slate-500">
                You are not enrolled in any courses yet. Visit the{' '}
                <Link to="/library" className="text-teal-600 font-semibold underline">
                  Course Library
                </Link>{' '}
                to enroll.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                {data.enrolledCourses.map((course) => (
                  <div
                    key={course._id}
                    className="rounded-xl border border-slate-200 p-4 hover:border-teal-300 transition flex flex-col justify-between gap-3"
                  >
                    <div>
                      <span className="inline-block text-xs font-bold px-2 py-0.5 rounded bg-navy-900 text-white">
                        {course.code}
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        Year {course.year} · Sem {course.semester}
                      </span>
                      <h3 className="font-semibold text-navy-900 mt-2">{course.name}</h3>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <Link
                        to={`/courses/${course._id}`}
                        className="flex-1 text-center py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800"
                      >
                        Open Materials
                      </Link>
                      <button
                        type="button"
                        disabled={startingExamId === course._id}
                        onClick={() => handleStartExam(course._id)}
                        className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-xs font-semibold text-slate-950 disabled:opacity-60"
                      >
                        {startingExamId === course._id ? 'Generating...' : 'Practice Exam'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Summaries */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h2 className="font-bold text-navy-900 flex items-center gap-2 mb-4">
              <Sparkles className="w-5 h-5 text-amber-500" />
              Saved AI Summaries
            </h2>
            {data?.savedSummaries?.length === 0 ? (
              <p className="text-sm text-slate-500">
                No saved summaries yet. Open any lecture and click &ldquo;Generate AI Summary&rdquo; then save it here.
              </p>
            ) : (
              <div className="space-y-3">
                {data.savedSummaries.map((s) => (
                  <Link
                    key={s._id}
                    to={`/materials/${s.materialId?._id}`}
                    className="block p-4 rounded-xl border border-slate-200 hover:border-teal-400 transition"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-sm text-navy-900">
                        {s.materialId?.courseId?.code} — {s.materialId?.title}
                      </p>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">{s.content}</p>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Recent Quiz & Exam Attempts */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h2 className="font-bold text-navy-900 flex items-center gap-2 mb-4">
              <Award className="w-5 h-5 text-teal-600" />
              Recent Quiz &amp; Exam History
            </h2>
            {data?.attempts?.length === 0 ? (
              <p className="text-sm text-slate-500">No assessments taken yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.attempts.map((a) => (
                  <div key={a._id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">
                        {a.assessmentId?.title || 'Assessment'}
                      </p>
                      <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 font-medium">
                          {a.assessmentId?.type}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(a.submittedAt).toLocaleDateString()}
                        </span>
                        {a.autoSubmitted && <span className="text-amber-600 font-medium">Auto-submitted</span>}
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`text-sm font-bold px-2.5 py-1 rounded-lg ${
                          a.score >= 70
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {a.score}%
                      </span>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {a.correctCount}/{a.totalQuestions} correct
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Sidebar: Weak Topics + Saved Materials */}
        <div className="space-y-6">
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h2 className="font-bold text-navy-900 flex items-center gap-2 mb-2">
              <AlertTriangle className="w-5 h-5 text-rose-500" />
              Weak Topics to Review
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Automatically detected from wrong answers in your quizzes and exams.
            </p>
            {data?.weakTopics?.length === 0 ? (
              <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-medium">
                No weak topics flagged yet! Take a quiz or practice exam to measure your level.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.weakTopics.map((wt) => (
                  <div
                    key={wt.topic}
                    className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-semibold text-rose-950">{wt.topic}</p>
                      <p className="text-xs text-rose-700">{wt.wrongCount} missed question(s)</p>
                    </div>
                    <Link
                      to={`/library?q=${encodeURIComponent(wt.topic)}`}
                      className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white text-rose-700 border border-rose-200 hover:bg-rose-100"
                    >
                      Review
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h2 className="font-bold text-navy-900 flex items-center gap-2 mb-4">
              <BookMarked className="w-5 h-5 text-teal-600" />
              Saved Materials
            </h2>
            {data?.savedMaterials?.length === 0 ? (
              <p className="text-sm text-slate-500">Bookmark any lecture or sheet to access it quickly here.</p>
            ) : (
              <div className="space-y-2.5">
                {data.savedMaterials.map((m) => (
                  <Link
                    key={m._id}
                    to={`/materials/${m._id}`}
                    className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:border-teal-400 transition"
                  >
                    <FileText className="w-4 h-4 text-teal-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy-900 truncate">{m.title}</p>
                      <p className="text-xs text-slate-500">
                        {m.courseId?.code} · {m.type} ({m.fileFormat})
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
