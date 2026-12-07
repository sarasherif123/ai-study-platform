import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, FileText, Filter, Search, Upload } from 'lucide-react';
import api from '../api/client';

export default function LibraryPage({ onOpenUpload, refreshTrigger }) {
  const [searchParams] = useSearchParams();
  const [courses, setCourses] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);

  const [year, setYear] = useState('');
  const [semester, setSemester] = useState('');
  const [courseId, setCourseId] = useState('');
  const [type, setType] = useState('');
  const [fileFormat, setFileFormat] = useState('');
  const [q, setQ] = useState(searchParams.get('q') || '');

  useEffect(() => {
    api.get('/courses', { params: { year: year || undefined, semester: semester || undefined } }).then((res) => {
      setCourses(res.data.courses || []);
    });
  }, [year, semester, refreshTrigger]);

  useEffect(() => {
    setLoading(true);
    api
      .get('/materials', {
        params: {
          q: q || undefined,
          year: year || undefined,
          semester: semester || undefined,
          courseId: courseId || undefined,
          type: type || undefined,
          fileFormat: fileFormat || undefined,
        },
      })
      .then((res) => setMaterials(res.data.materials || []))
      .finally(() => setLoading(false));
  }, [q, year, semester, courseId, type, fileFormat, refreshTrigger]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Course Library</h1>
          <p className="text-sm text-slate-600">
            Browse Computer Science courses from Year 1 to Year 4 or search &amp; filter study materials.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenUpload()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-semibold transition"
        >
          <Upload className="w-4 h-4" />
          Upload Material
        </button>
      </div>

      {/* Year Tabs (US-02) */}
      <div className="flex flex-wrap items-center gap-2">
        {['', '1', '2', '3', '4'].map((yr) => (
          <button
            key={yr || 'all'}
            type="button"
            onClick={() => {
              setYear(yr);
              setCourseId('');
            }}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
              year === yr
                ? 'bg-navy-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {yr ? `Year ${yr}` : 'All Years'}
          </button>
        ))}

        <select
          value={semester}
          onChange={(e) => setSemester(e.target.value)}
          className="ml-auto rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700"
        >
          <option value="">All Semesters</option>
          <option value="1">Semester 1</option>
          <option value="2">Semester 2</option>
        </select>
      </div>

      {/* Courses Grid */}
      <section>
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-3">Courses</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {courses.map((course) => (
            <Link
              key={course._id}
              to={`/courses/${course._id}`}
              className="bg-white rounded-xl border border-slate-200 p-4 hover:border-teal-500 hover:shadow-md transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-700">
                    {course.code}
                  </span>
                  <span className="text-slate-500">
                    Y{course.year} · S{course.semester}
                  </span>
                </div>
                <h3 className="font-semibold text-navy-900 text-sm leading-snug">{course.name}</h3>
              </div>
              <p className="text-xs text-slate-500 mt-3 flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5 text-teal-600" />
                {course.materialCount || 0} material(s)
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Search & Combined Filters (US-03) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-2 text-navy-900 font-bold">
          <Filter className="w-5 h-5 text-teal-600" />
          Search &amp; Filter Materials
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by topic, title, or lecture keyword..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Courses</option>
            {courses.map((c) => (
              <option key={c._id} value={c._id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>

          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Types</option>
            <option value="Lecture">Lecture</option>
            <option value="Sheet">Sheet</option>
            <option value="Exam">Past Exam</option>
          </select>

          <select
            value={fileFormat}
            onChange={(e) => setFileFormat(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Formats</option>
            <option value="PDF">PDF</option>
            <option value="PPTX">PPTX</option>
            <option value="DOCX">DOCX</option>
            <option value="TXT">TXT</option>
          </select>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500 py-6 text-center">Searching materials...</p>
        ) : materials.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-300 rounded-xl">
            <p className="text-sm font-semibold text-slate-700">No materials found matching your filters.</p>
            <p className="text-xs text-slate-500 mt-1">
              Try clearing a filter or upload a new lecture, sheet, or past exam.
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {materials.map((m) => (
              <Link
                key={m._id}
                to={`/materials/${m._id}`}
                className="p-4 rounded-xl border border-slate-200 hover:border-teal-500 transition flex items-start gap-3"
              >
                <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-teal-700">
                      {m.courseId?.code} · {m.type}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {m.fileFormat}
                    </span>
                  </div>
                  <h3 className="font-semibold text-navy-900 text-sm mt-1 truncate">{m.title}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Uploaded {new Date(m.uploadedAt).toLocaleDateString()} by {m.uploadedBy?.name || 'Staff'}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
