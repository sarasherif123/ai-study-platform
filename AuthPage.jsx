import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, BrainCircuit, CheckCircle2, GraduationCap, Sparkles } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function AuthPage() {
  const { login, register, user } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Student');
  const [year, setYear] = useState(3);
  const [courses, setCourses] = useState([]);
  const [selectedCourses, setSelectedCourses] = useState([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    api
      .get('/courses')
      .then((res) => setCourses(res.data.courses || []))
      .catch(() => {});
  }, []);

  const yearCourses = courses.filter((c) => Number(c.year) === Number(year));

  function toggleCourse(id) {
    setSelectedCourses((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({
          name,
          email,
          password,
          role,
          year: Number(year),
          courseIds: selectedCourses,
        });
      }
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Authentication failed. Please check your inputs.');
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(demoEmail, demoPass) {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPass);
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-navy-900 via-slate-900 to-teal-950 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid lg:grid-cols-2 bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Left Hero Panel */}
        <div className="bg-navy-900 text-white p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-11 h-11 rounded-xl bg-teal-600 flex items-center justify-center">
                <GraduationCap className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold">AI Study Platform</h1>
                <p className="text-xs text-teal-300 font-medium">Computer Science Study Hub (Years 1–4)</p>
              </div>
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold leading-snug mb-4">
              All your faculty lectures, AI summaries, and practice exams in one place.
            </h2>
            <p className="text-slate-300 text-sm leading-relaxed mb-8">
              Organize materials from Year 1 to Year 4, summarize long lectures with grounded AI,
              highlight hard parts for instant examples, and test yourself before the real exam.
            </p>

            <div className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <BookOpen className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Organized Course Library</p>
                  <p className="text-slate-400 text-xs">Browse & search lectures, sheets, and past exams by year and semester.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Grounded AI Summarizer & Explainer</p>
                  <p className="text-slate-400 text-xs">Summaries strictly limited to lecture content + simple explanations with examples.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <BrainCircuit className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">AI Quizzes, Timed Exams & Weak Topics</p>
                  <p className="text-slate-400 text-xs">Auto-graded assessments that pinpoint exactly which topics to review.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800 text-xs text-slate-400">
            <p className="font-semibold text-slate-300 mb-2">Quick Demo Credentials (after seeding DB):</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fillDemo('student@cs.edu', 'Student123!')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 transition"
              >
                Use Demo Student
              </button>
              <button
                type="button"
                onClick={() => fillDemo('ta@cs.edu', 'Ta123456!')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 transition"
              >
                Use Demo TA
              </button>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-8 sm:p-10">
          <div className="flex rounded-xl bg-slate-100 p-1 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === 'login' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === 'register' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Full Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Zahraa Yasser"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@cs.edu"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                required
              />
            </div>

            {mode === 'register' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="Student">Student</option>
                      <option value="TA">Teaching Assistant</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Academic Year</label>
                    <select
                      value={year}
                      onChange={(e) => {
                        setYear(Number(e.target.value));
                        setSelectedCourses([]);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value={1}>Year 1</option>
                      <option value={2}>Year 2</option>
                      <option value={3}>Year 3</option>
                      <option value={4}>Year 4</option>
                    </select>
                  </div>
                </div>

                {yearCourses.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase mb-2">
                      Select Year {year} Courses (US-01)
                    </label>
                    <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                      {yearCourses.map((c) => {
                        const checked = selectedCourses.includes(c._id);
                        return (
                          <button
                            key={c._id}
                            type="button"
                            onClick={() => toggleCourse(c._id)}
                            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left text-xs transition ${
                              checked
                                ? 'border-teal-600 bg-teal-50 text-teal-900 font-medium'
                                : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span>
                              <strong>{c.code}</strong> — {c.name}
                            </span>
                            {checked && <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm transition disabled:opacity-60"
            >
              {submitting ? 'Please wait...' : mode === 'login' ? 'Log In to Platform' : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
