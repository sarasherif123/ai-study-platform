import { useEffect, useState } from 'react';
import { FileUp, Info, Loader2, ShieldCheck, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function UploadMaterialModal({ isOpen, onClose, onUploaded, defaultCourseId = '' }) {
  const { user } = useAuth();
  const isTA = user?.role === 'TA';

  const [courses, setCourses] = useState([]);
  const [year, setYear] = useState('3');
  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState('Lecture');
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setTitle('');
    setFile(null);

    api
      .get('/courses')
      .then((res) => {
        const list = res.data.courses || [];
        setCourses(list);
        if (defaultCourseId) {
          const match = list.find((c) => c._id === defaultCourseId);
          if (match) {
            setYear(String(match.year));
            setCourseId(match._id);
            return;
          }
        }
        setYear(user?.year ? String(user.year) : '3');
        setCourseId('');
      })
      .catch(() => {
        setError('Could not load courses list.');
      });
  }, [isOpen, defaultCourseId, user?.year]);

  if (!isOpen) return null;

  const filteredCourses = courses.filter((c) => String(c.year) === String(year));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!courseId || !title.trim() || !file) {
      setError('Please select a course, enter a title, and choose a file (PDF, PPTX, DOCX, or TXT).');
      return;
    }

    const formData = new FormData();
    formData.append('courseId', courseId);
    formData.append('title', title.trim());
    formData.append('type', type);
    formData.append('file', file);

    setSubmitting(true);
    try {
      const res = await api.post('/materials', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data.warning) {
        alert(res.data.warning);
      }
      onUploaded?.(res.data.material);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to upload material.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileUp className="w-5 h-5 text-amber-400" />
            <h2 className="font-semibold text-base">
              {isTA ? 'Publish Course Material (TA)' : 'Submit Material for TA Review'}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {isTA ? (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>
                As a Teaching Assistant, your uploaded material will be published immediately and marked as{' '}
                <strong>Verified</strong>.
              </span>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Student submissions enter <strong>Pending Review</strong> until a Teaching Assistant approves them.
                This ensures AI summaries and exams only use verified course content.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Year</label>
              <select
                value={year}
                onChange={(e) => {
                  setYear(e.target.value);
                  setCourseId('');
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="1">Year 1</option>
                <option value="2">Year 2</option>
                <option value="3">Year 3</option>
                <option value="4">Year 4</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Material Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="Lecture">Lecture</option>
                <option value="Sheet">Sheet</option>
                <option value="Exam">Past Exam</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Course</label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              required
            >
              <option value="">-- Choose a course --</option>
              {filteredCourses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.code} — {c.name} (Sem {c.semester})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Material Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lecture 6: Memory Management"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
              File (PDF, PPTX, DOCX, or TXT — max 15 MB)
            </label>
            <input
              type="file"
              accept=".pdf,.pptx,.docx,.txt"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100"
              required
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Uploading & Extracting...' : isTA ? 'Publish Material' : 'Submit for Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
