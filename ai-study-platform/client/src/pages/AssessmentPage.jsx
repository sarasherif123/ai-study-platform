import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import api from '../api/client';

function formatCountdown(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function AssessmentPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [assessment, setAssessment] = useState(location.state?.assessment || null);
  const [questions, setQuestions] = useState(location.state?.questions || []);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(!location.state?.assessment);
  const [submitting, setSubmitting] = useState(false);
  const [report, setReport] = useState(null);
  const [retaking, setRetaking] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(null);

  const startedAtRef = useRef(new Date().toISOString());
  const submittedRef = useRef(false);

  useEffect(() => {
    startedAtRef.current = new Date().toISOString();
    submittedRef.current = false;
    setReport(null);
    setAnswers({});

    if (location.state?.assessment && location.state?.assessment._id === id) {
      setAssessment(location.state.assessment);
      setQuestions(location.state.questions || []);
      setLoading(false);
      return;
    }

    setLoading(true);
    api
      .get(`/assessments/${id}`)
      .then((res) => {
        setAssessment(res.data.assessment);
        setQuestions(res.data.questions || []);
      })
      .finally(() => setLoading(false));
  }, [id, location.state]);

  // Initialize countdown timer for Practice Exams (US-08)
  useEffect(() => {
    if (assessment?.type === 'Exam' && assessment?.durationMinutes && !report) {
      setSecondsLeft(assessment.durationMinutes * 60);
    } else {
      setSecondsLeft(null);
    }
  }, [assessment, report]);

  const submitAssessment = useCallback(
    async (autoSubmitted = false) => {
      if (submittedRef.current || !assessment) return;
      submittedRef.current = true;
      setSubmitting(true);
      try {
        const payload = {
          startedAt: startedAtRef.current,
          autoSubmitted,
          answers: questions.map((q) => ({
            questionId: q._id,
            selectedAnswer: answers[q._id] || '',
          })),
        };
        const res = await api.post(`/assessments/${assessment._id}/submit`, payload);
        setReport(res.data);
      } catch (err) {
        submittedRef.current = false;
        alert(err.response?.data?.error || 'Failed to submit assessment.');
      } finally {
        setSubmitting(false);
      }
    },
    [assessment, questions, answers]
  );

  // Countdown tick + auto-submit when timer expires
  useEffect(() => {
    if (secondsLeft === null || report) return;
    if (secondsLeft <= 0) {
      submitAssessment(true);
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, report, submitAssessment]);

  async function handleRetake() {
    setRetaking(true);
    try {
      const res = await api.post(`/assessments/${assessment._id}/retake`);
      navigate(`/assessments/${res.data.assessment._id}`, {
        state: { assessment: res.data.assessment, questions: res.data.questions },
      });
    } catch (err) {
      alert(err.response?.data?.error || 'Could not generate a retake.');
    } finally {
      setRetaking(false);
    }
  }

  if (loading) return <div className="p-8 text-center text-slate-500">Loading assessment...</div>;
  if (!assessment) return <div className="p-8 text-center text-rose-600">Assessment not found.</div>;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div>
          <Link to="/dashboard" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline mb-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Dashboard
          </Link>
          <h1 className="text-xl font-bold text-navy-900">{assessment.title}</h1>
          <p className="text-xs text-slate-500">
            {assessment.type} · {questions.length} Questions
          </p>
        </div>

        {secondsLeft !== null && !report && (
          <div
            className={`flex items-center gap-2 px-4 py-2 rounded-xl font-mono text-base font-bold border ${
              secondsLeft <= 60
                ? 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse'
                : 'bg-navy-900 border-navy-900 text-amber-400'
            }`}
          >
            <Clock className="w-4 h-4" />
            {formatCountdown(secondsLeft)}
          </div>
        )}
      </div>

      {/* Results Report */}
      {report ? (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">
                {report.attempt.autoSubmitted ? 'Time Expired — Auto-Submitted' : 'Assessment Complete'}
              </p>
              <h2 className="text-3xl font-extrabold text-navy-900 mt-1">
                Score: {report.attempt.score}%{' '}
                <span className="text-base font-medium text-slate-500">
                  ({report.attempt.correctCount}/{report.attempt.totalQuestions} correct)
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={retaking}
                onClick={handleRetake}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm disabled:opacity-60"
              >
                {retaking ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                Retake with New Questions
              </button>
              <Link
                to="/dashboard"
                className="px-4 py-2.5 rounded-xl bg-navy-900 text-white text-sm font-semibold"
              >
                View Dashboard
              </Link>
            </div>
          </div>

          {report.weakTopics?.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5">
              <h3 className="text-sm font-bold text-rose-900 flex items-center gap-2 mb-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Weak Topics Detected (Saved to Dashboard)
              </h3>
              <div className="flex flex-wrap gap-2">
                {report.weakTopics.map((wt) => (
                  <span
                    key={wt.topic}
                    className="px-3 py-1 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-rose-800"
                  >
                    {wt.topic} ({wt.wrongCount} missed)
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-4">
            {report.results.map((r, idx) => (
              <div
                key={r.questionId}
                className={`bg-white rounded-2xl border p-5 shadow-sm ${
                  r.isCorrect ? 'border-emerald-200' : 'border-rose-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold text-navy-900">
                    {idx + 1}. {r.questionText}
                  </p>
                  {r.isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">Topic: {r.topic}</p>
                <div className="mt-3 text-xs space-y-1">
                  <p>
                    <span className="font-semibold">Your Answer:</span>{' '}
                    <span className={r.isCorrect ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                      {r.selectedAnswer || '(No answer)'}
                    </span>
                  </p>
                  {!r.isCorrect && (
                    <p>
                      <span className="font-semibold">Correct Answer:</span>{' '}
                      <span className="text-emerald-700 font-semibold">{r.correctAnswer}</span>
                    </p>
                  )}
                  <p className="text-slate-600 pt-1">{r.feedback}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Active Question List */
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAssessment(false);
          }}
          className="space-y-5"
        >
          {questions.map((q, idx) => (
            <div key={q._id} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold text-teal-700 uppercase">
                  Question {idx + 1} · {q.type}
                </span>
                <span>Topic: {q.topic}</span>
              </div>

              <p className="text-sm font-semibold text-navy-900">{q.text}</p>

              {q.type === 'Short' ? (
                <textarea
                  rows={3}
                  value={answers[q._id] || ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q._id]: e.target.value }))}
                  placeholder="Write a concise technical answer..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              ) : (
                <div className="space-y-2">
                  {q.options.map((opt) => {
                    const selected = answers[q._id] === opt;
                    return (
                      <label
                        key={opt}
                        className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer text-sm transition ${
                          selected
                            ? 'border-teal-600 bg-teal-50 text-teal-950 font-medium'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q_${q._id}`}
                          value={opt}
                          checked={selected}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q._id]: opt }))}
                          className="accent-teal-600"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow-sm disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Grading Answers...' : 'Submit Answers & Grade'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
