import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BrainCircuit,
  CheckCircle2,
  Download,
  Lightbulb,
  Loader2,
  Sparkles,
} from 'lucide-react';
import api from '../api/client';

export default function MaterialStudyPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [material, setMaterial] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const [explanations, setExplanations] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('summary');
  const [summarizing, setSummarizing] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [explaining, setExplaining] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/materials/${id}`)
      .then((res) => {
        setMaterial(res.data.material);
        setSummaries(res.data.summaries || []);
        setExplanations(res.data.explanations || []);
      })
      .finally(() => setLoading(false));
  }, [id]);

  function handleTextSelection() {
    const selection = window.getSelection()?.toString().trim();
    if (selection && selection.length >= 4) {
      setSelectedText(selection);
      setActiveTab('explain');
    }
  }

  async function handleToggleSaveMaterial() {
    const res = await api.post(`/materials/${id}/save`);
    setMaterial((prev) => (prev ? { ...prev, isSaved: res.data.saved } : prev));
  }

  async function handleGenerateSummary() {
    setSummarizing(true);
    try {
      const res = await api.post(`/ai/summarize/${id}`);
      setSummaries((prev) => [res.data.summary, ...prev]);
      setActiveTab('summary');
    } catch (err) {
      alert(err.response?.data?.error || 'Could not generate summary.');
    } finally {
      setSummarizing(false);
    }
  }

  async function handleToggleSaveSummary(summaryId, currentSaved) {
    const res = await api.patch(`/ai/summaries/${summaryId}/save`, { isSaved: !currentSaved });
    setSummaries((prev) => prev.map((s) => (s._id === summaryId ? res.data.summary : s)));
  }

  async function handleExplain(level = 1, textOverride = null) {
    const textToExplain = (textOverride ?? selectedText).trim();
    if (!textToExplain) {
      alert('Highlight any difficult sentence from the lecture or paste it in the box first.');
      return;
    }
    setExplaining(true);
    try {
      const res = await api.post(`/ai/explain/${id}`, {
        selectedText: textToExplain,
        simplificationLevel: level,
      });
      setExplanations((prev) => [res.data.explanation, ...prev]);
      setActiveTab('explain');
    } catch (err) {
      alert(err.response?.data?.error || 'Could not generate explanation.');
    } finally {
      setExplaining(false);
    }
  }

  async function handleStartQuiz() {
    setGeneratingQuiz(true);
    try {
      const res = await api.post('/assessments/quiz', { materialId: id, questionCount: 6 });
      navigate(`/assessments/${res.data.assessment._id}`, {
        state: { assessment: res.data.assessment, questions: res.data.questions },
      });
    } catch (err) {
      alert(err.response?.data?.error || 'Could not generate quiz.');
    } finally {
      setGeneratingQuiz(false);
    }
  }

  if (loading) return <div className="p-8 text-center text-slate-500">Opening lecture workspace...</div>;
  if (!material) return <div className="p-8 text-center text-rose-600">Material not found.</div>;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div>
          <Link
            to={`/courses/${material.courseId?._id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {material.courseId?.code} — {material.courseId?.name}
          </Link>
          <h1 className="text-xl font-bold text-navy-900">{material.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {material.type} · {material.fileFormat} · Highlight any part of the lecture to ask AI for a simple explanation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleSaveMaterial}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
              material.isSaved
                ? 'bg-teal-50 border-teal-600 text-teal-800'
                : 'border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {material.isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            {material.isSaved ? 'Saved' : 'Save Material'}
          </button>

          <a
            href={material.fileUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            Original File
          </a>

          <button
            type="button"
            disabled={generatingQuiz}
            onClick={handleStartQuiz}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 disabled:opacity-60"
          >
            {generatingQuiz ? <Loader2 className="w-4 h-4 animate-spin" /> : <BrainCircuit className="w-4 h-4" />}
            {generatingQuiz ? 'Generating Quiz...' : 'Take AI Quiz'}
          </button>
        </div>
      </div>

      {/* Split Workspace */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Lecture Content Reader */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Extracted Lecture Content
            </span>
            <span className="text-xs text-teal-700 font-medium">Tip: Highlight text to explain</span>
          </div>
          <div
            onMouseUp={handleTextSelection}
            className="p-6 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap max-h-[70vh] overflow-y-auto selection:bg-amber-200 selection:text-navy-900"
          >
            {material.extractedText || 'No readable text extracted for this material.'}
          </div>
        </div>

        {/* Right: AI Tools (Summary + Explainer) */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          <div className="flex border-b border-slate-200 bg-slate-50 p-1.5 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition ${
                activeTab === 'summary' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <Sparkles className="w-4 h-4 text-amber-400" />
              AI Summary ({summaries.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('explain')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition ${
                activeTab === 'explain' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <Lightbulb className="w-4 h-4 text-teal-400" />
              AI Explainer ({explanations.length})
            </button>
          </div>

          <div className="p-5 flex-1 overflow-y-auto max-h-[68vh] space-y-4">
            {activeTab === 'summary' ? (
              <>
                <button
                  type="button"
                  disabled={summarizing}
                  onClick={handleGenerateSummary}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {summarizing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {summarizing ? 'Summarizing Lecture Sections...' : 'Generate AI Summary'}
                </button>

                {summaries.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    Click &ldquo;Generate AI Summary&rdquo; to create a grounded summary with key points.
                  </p>
                ) : (
                  summaries.map((s) => (
                    <div key={s._id} className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {s.grounded ? `Grounded (${Math.round((s.groundingScore ?? 1) * 100)}%)` : 'Reviewed'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleSaveSummary(s._id, s.isSaved)}
                          className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition ${
                            s.isSaved
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {s.isSaved ? 'Saved to Dashboard' : 'Save Summary'}
                        </button>
                      </div>

                      <p className="text-sm text-slate-800 leading-relaxed">{s.content}</p>

                      {s.keyPoints?.length > 0 && (
                        <div>
                          <p className="text-xs font-bold uppercase text-slate-500 mb-1.5">Key Points</p>
                          <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                            {s.keyPoints.map((kp, i) => (
                              <li key={i}>{kp}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase text-slate-500">
                    Selected Text to Explain (US-06)
                  </label>
                  <textarea
                    rows={3}
                    value={selectedText}
                    onChange={(e) => setSelectedText(e.target.value)}
                    placeholder="Highlight text in the lecture on the left, or paste any difficult part here..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-xs focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                  <button
                    type="button"
                    disabled={explaining}
                    onClick={() => handleExplain(1)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold disabled:opacity-60"
                  >
                    {explaining ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />}
                    {explaining ? 'Explaining...' : 'Explain with Example'}
                  </button>
                </div>

                {explanations.map((exp) => (
                  <div key={exp._id} className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-navy-900 text-white">
                        Level {exp.simplificationLevel}/3
                      </span>
                      {exp.simplificationLevel < 3 && (
                        <button
                          type="button"
                          disabled={explaining}
                          onClick={() => handleExplain(exp.simplificationLevel + 1, exp.selectedText)}
                          className="text-xs font-semibold text-teal-700 hover:underline"
                        >
                          Make Simpler →
                        </button>
                      )}
                    </div>
                    <p className="text-xs italic text-slate-500 line-clamp-2">&ldquo;{exp.selectedText}&rdquo;</p>
                    <p className="text-sm text-slate-800">{exp.content}</p>
                    {exp.example && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                        {exp.example}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
