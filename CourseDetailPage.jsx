import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BookCheck, Clock, FileText, Play, Upload } from 'lucide-react';
import api from '../api/client';

export default function CourseDetailPage({ onOpenUpload, refreshTrigger }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [course, setCourse] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [questionCount, setQuestionCount] = useState(10);
  const [creatingExam, setCreatingExam] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/courses/${id}`)
      .then((res) => {
        setCourse(res.data.course);
        setMaterials(res.data.materials || []);
      })
      .finally(() => setLoading(false));
  }, [id, refreshTrigger]);

  async function handleToggleEnroll() {
    const res = await api.post(`/courses/${id}/enroll`);
    setCourse((prev) => (prev ? { ...prev, isEnrolled: res.data.enrolled } : prev));
  }

  async function handleGenerateExam() {
    setCreatingExam(true);
    try {
      const res = await api.post('/assessments/exam', {
        courseId: id,
        questionCount: Number(questionCount),
        durationMinutes: Number(durationMinutes),
      });
      navigate(`/assessments/${res.data.assessment._id}`, {
        state: { assessment: res.data.assessment, questions: res.data.questions },
      });
    } catch (err) {
      alert(err.response?.data?.error || 'Could not start practice exam.');
    } finally {
      setCreatingExam(false);
    }
  }

  if (loading) return <div className="p-8 text-center text-slate-500">Loading course...</div>;
  if (!course) return <div className="p-8 text-center text-rose-600">Course not found.</div>;

  const grouped = {
    Lecture: materials.filter((m) => m.type === 'Lecture'),
    Sheet: materials.filter((m) => m.type === 'Sheet'),
    Exam: materials.filter((m) => m.type === 'Exam'),
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <Link to="/library" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">
        <ArrowLeft className="w-4 h-4" />
        Back to Course Library
      </Link>

      {/* Course Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2.5 py-0.5 rounded-md bg-navy-900 text-white text-xs font-bold">
              {course.code}
            </span>
            <span className="text-xs font-medium text-slate-500">
              Year {course.year} · Semester {course.semester}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-navy-900">{course.name}</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">{course.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleToggleEnroll}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition ${
              course.isEnrolled
                ? 'bg-teal-50 border-teal-600 text-teal-800'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <BookCheck className="w-4 h-4" />
            {course.isEnrolled ? 'Enrolled' : 'Enroll in Course'}
          </button>

          <button
            type="button"
            onClick={() => onOpenUpload(course._id)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
          >
            <Upload className="w-4 h-4" />
            Upload Material
          </button>
        </div>
      </div>

      {/* Practice Exam Builder (US-08) */}
      <div className="bg-gradient-to-r from-navy-900 to-teal-900 text-white rounded-2xl p-6 shadow-md flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Full Course Practice Exam (Timed)</h2>
          <p className="text-xs text-slate-300 mt-1">
            AI generates a multi-topic practice exam across all uploaded materials in {course.code}, with a live countdown timer &amp; auto-submit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs flex items-center gap-1.5 bg-white/10 px-3 py-2 rounded-lg">
            <span>Questions:</span>
            <select
              value={questionCount}
              onChange={(e) => setQuestionCount(e.target.value)}
              className="bg-transparent font-semibold focus:outline-none text-amber-300"
            >
              <option value={5} className="text-slate-900">5</option>
              <option value={10} className="text-slate-900">10</option>
              <option value={15} className="text-slate-900">15</option>
            </select>
          </label>

          <label className="text-xs flex items-center gap-1.5 bg-white/10 px-3 py-2 rounded-lg">
            <Clock className="w-3.5 h-3.5 text-amber-300" />
            <span>Minutes:</span>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              className="bg-transparent font-semibold focus:outline-none text-amber-300"
            >
              <option value={5} className="text-slate-900">5 min</option>
              <option value={15} className="text-slate-900">15 min</option>
              <option value={30} className="text-slate-900">30 min</option>
            </select>
          </label>

          <button
            type="button"
            disabled={creatingExam || materials.length === 0}
            onClick={handleGenerateExam}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {creatingExam ? 'Building Exam...' : 'Start Practice Exam'}
          </button>
        </div>
      </div>

      {/* Grouped Materials */}
      {(['Lecture', 'Sheet', 'Exam']).map((groupType) => (
        <section key={groupType} className="space-y-3">
          <h3 className="text-base font-bold text-navy-900">
            {groupType === 'Exam' ? 'Past Exams' : `${groupType}s`} ({grouped[groupType].length})
          </h3>
          {grouped[groupType].length === 0 ? (
            <p className="text-xs text-slate-500 bg-white border border-slate-200 rounded-xl p-4">
              No {groupType.toLowerCase()}s uploaded for this course yet.
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {grouped[groupType].map((m) => (
                <Link
                  key={m._id}
                  to={`/materials/${m._id}`}
                  className="bg-white rounded-xl border border-slate-200 p-4 hover:border-teal-500 transition flex items-start gap-3"
                >
                  <FileText className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h4 className="font-semibold text-sm text-navy-900 truncate">{m.title}</h4>
                    <p className="text-xs text-slate-500 mt-1">
                      {m.fileFormat} · Uploaded {new Date(m.uploadedAt).toLocaleDateString()}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
