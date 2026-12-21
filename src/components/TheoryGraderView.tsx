import React, { useState, useRef } from 'react';
import {
  FileCheck2,
  Camera,
  X,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  BookOpen,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { MathRenderer } from './MathRenderer';

interface MarkingBreakdownItem {
  criterion: string;
  type: string;
  awarded: number;
  max: number;
  status?: 'full' | 'partial' | 'missed';
  feedback: string;
}

interface TheoryGradingResult {
  totalAwarded: number;
  maxMarks: number;
  percentage: number;
  gradeBand: string;
  strengthSummary: string;
  breakdown: MarkingBreakdownItem[];
  missingKeywords: string[];
  modelSolutionSteps: string[];
  modelFinalAnswer: string;
}

interface SavedGradedScript {
  id: string;
  timestamp: number;
  subject: string;
  exam: string;
  question: string;
  grading: TheoryGradingResult;
}

const THEORY_HISTORY_KEY = 'sciverse_theory_grader_history_v1';

const SAMPLE_THEORY_PROMPTS = [
  {
    label: 'Physics: Projectile Motion (10 marks)',
    subject: 'Physics',
    exam: 'WAEC SSCE',
    maxMarks: 10,
    question:
      'A ball is projected horizontally from the top of a cliff 45 m high with a velocity of 20 m/s. Taking g = 10 m/s², calculate: (a) the time taken to reach the ground, (b) the horizontal distance from the foot of the cliff where it hits the ground, and (c) the vertical velocity just before impact.',
    sampleAnswer:
      '(a) h = 1/2 g t^2 => 45 = 5 t^2 => t^2 = 9 => t = 3 s.\n(b) Range = u * t = 20 * 3 = 60 m.\n(c) v_y = g * t = 10 * 3 = 30 m/s.',
  },
  {
    label: 'Chemistry: Titration & Molarity (8 marks)',
    subject: 'Chemistry',
    exam: 'WAEC SSCE',
    maxMarks: 8,
    question:
      '25.0 cm³ of a solution of Na₂CO₃ required 20.0 cm³ of 0.20 mol/dm³ HCl for complete neutralization according to: Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂. Calculate the concentration of the Na₂CO₃ solution in mol/dm³ and g/dm³ (Na=23, C=12, O=16).',
    sampleAnswer: '',
  },
  {
    label: 'Math: Quadratic & Turning Point (10 marks)',
    subject: 'Mathematics',
    exam: 'JUPEB',
    maxMarks: 10,
    question:
      'Given f(x) = 2x² - 8x + 5, find: (a) the coordinates of the stationary point using differentiation, (b) determine whether it is a minimum or maximum using the second derivative, and (c) find the roots of f(x) = 0 in surd form.',
    sampleAnswer: '',
  },
];

export const TheoryGraderView: React.FC = () => {
  const { isDark } = useTheme();
  const [subject, setSubject] = useState('Physics');
  const [exam, setExam] = useState('WAEC SSCE');
  const [maxMarks, setMaxMarks] = useState(10);
  const [question, setQuestion] = useState(SAMPLE_THEORY_PROMPTS[0].question);
  const [studentAnswer, setStudentAnswer] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');

  const [isGrading, setIsGrading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<TheoryGradingResult | null>(null);

  const [history, setHistory] = useState<SavedGradedScript[]>(() => {
    try {
      const raw = localStorage.getItem(THEORY_HISTORY_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return [];
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg('Please select an image smaller than 6 MB.');
      return;
    }
    setImageMimeType(file.type || 'image/jpeg');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImagePreview(reader.result);
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!question.trim()) {
      setErrorMsg('Enter the exam theory question first.');
      return;
    }
    if (!studentAnswer.trim() && !imagePreview) {
      setErrorMsg('Type your working or upload a photo of your handwritten script to grade.');
      return;
    }

    setIsGrading(true);
    try {
      const response = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'grade_theory',
          subject,
          exam,
          maxMarks,
          question: question.trim(),
          studentAnswer: studentAnswer.trim(),
          imageData: imagePreview || undefined,
          mimeType: imagePreview ? imageMimeType : undefined,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.grading) {
        throw new Error(data?.error || 'Unable to grade theory script right now. Please try again.');
      }

      const graded: TheoryGradingResult = data.grading;
      setResult(graded);

      const savedItem: SavedGradedScript = {
        id: `tg_${Date.now()}`,
        timestamp: Date.now(),
        subject,
        exam,
        question: question.trim(),
        grading: graded,
      };
      const updatedHistory = [savedItem, ...history].slice(0, 12);
      setHistory(updatedHistory);
      try {
        localStorage.setItem(THEORY_HISTORY_KEY, JSON.stringify(updatedHistory));
      } catch {
        // ignore
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Grading failed. Check your connection and retry.');
    } finally {
      setIsGrading(false);
    }
  };

  const cardBg = isDark
    ? 'bg-[#0B0F17] border-[#1E2430] text-zinc-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subCardBg = isDark
    ? 'bg-[#111723] border-[#1E2736]'
    : 'bg-slate-50 border-slate-200';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${cardBg}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
              <FileCheck2 className="w-5 h-5 text-sky-400" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-display font-bold tracking-tight">
                WAEC &amp; University Theory Script Grader
              </h1>
              <p className={`text-xs sm:text-sm mt-0.5 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                Grade typed workings or handwritten script photos against Method (M), Accuracy (A), and Units (U) marking schemes
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_THEORY_PROMPTS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setSubject(sample.subject);
                  setExam(sample.exam);
                  setMaxMarks(sample.maxMarks);
                  setQuestion(sample.question);
                  setStudentAnswer(sample.sampleAnswer || '');
                  setResult(null);
                  setErrorMsg(null);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  isDark
                    ? 'bg-[#121722] border-[#263042] text-zinc-300 hover:border-sky-500/40'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT: QUESTION + STUDENT WORKING FORM */}
        <form onSubmit={handleGrade} className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
          <div className="grid grid-cols-3 gap-2.5">
            <label className="text-xs space-y-1">
              <span className="font-semibold block">Exam Board</span>
              <select
                value={exam}
                onChange={(e) => setExam(e.target.value)}
                className={`w-full px-2.5 py-2 rounded-xl border text-xs font-semibold ${
                  isDark ? 'bg-[#121722] border-[#263042] text-white' : 'bg-white border-slate-300'
                }`}
              >
                <option value="WAEC SSCE">WAEC SSCE</option>
                <option value="NECO">NECO</option>
                <option value="JUPEB">JUPEB</option>
                <option value="JAMB / Post-UTME">Post-UTME</option>
                <option value="University 100L/200L">University</option>
              </select>
            </label>

            <label className="text-xs space-y-1">
              <span className="font-semibold block">Subject</span>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className={`w-full px-2.5 py-2 rounded-xl border text-xs font-semibold ${
                  isDark ? 'bg-[#121722] border-[#263042] text-white' : 'bg-white border-slate-300'
                }`}
              >
                <option value="Physics">Physics</option>
                <option value="Mathematics">Mathematics</option>
                <option value="Chemistry">Chemistry</option>
                <option value="Biology">Biology</option>
                <option value="Further Mathematics">Further Math</option>
              </select>
            </label>

            <label className="text-xs space-y-1">
              <span className="font-semibold block">Total Marks</span>
              <input
                type="number"
                min={4}
                max={25}
                value={maxMarks}
                onChange={(e) => setMaxMarks(Math.max(4, Math.min(25, Number(e.target.value) || 10)))}
                className={`w-full px-2.5 py-2 rounded-xl border text-xs font-mono font-bold ${
                  isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-slate-50 border-slate-300'
                }`}
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-xs">
            <span className="font-bold">1. Theory Question</span>
            <textarea
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Paste or type the WAEC / JUPEB / University theory question..."
              className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm outline-none focus:ring-2 focus:ring-sky-500/40 ${
                isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-slate-50 border-slate-300'
              }`}
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-bold">2. Your Working / Answer</span>
            <textarea
              rows={5}
              value={studentAnswer}
              onChange={(e) => setStudentAnswer(e.target.value)}
              placeholder="Write your step-by-step working, formulas, substitutions, and units here (or upload a photo of your handwritten notebook below)..."
              className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-slate-50 border-slate-300'
              }`}
            />
          </label>

          {/* Photo upload */}
          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageSelect}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  isDark
                    ? 'bg-[#121722] border-[#263042] text-zinc-200 hover:border-sky-500/40'
                    : 'bg-slate-100 border-slate-300 text-slate-700'
                }`}
              >
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                <span>{imagePreview ? 'Replace Script Photo' : 'Attach Handwritten Photo'}</span>
              </button>

              {imagePreview && (
                <button
                  type="button"
                  onClick={() => setImagePreview(null)}
                  className="text-xs text-rose-400 flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Remove photo
                </button>
              )}
            </div>

            {imagePreview && (
              <div className="rounded-xl border border-[#263042] overflow-hidden max-h-44">
                <img
                  src={imagePreview}
                  alt="Attached handwritten theory script"
                  className="w-full h-44 object-contain bg-black/50"
                />
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isGrading}
            className="w-full py-3 px-4 rounded-xl bg-[#22C55E] text-[#051109] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-60 cursor-pointer"
          >
            {isGrading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Marking against {exam} scheme...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Grade My Theory Script ({maxMarks} Marks)</span>
              </>
            )}
          </button>
        </form>

        {/* RIGHT: MARKING SCHEME REPORT + MODEL SOLUTION */}
        <div className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
          {!result ? (
            <div className="space-y-4">
              <div className={`rounded-2xl border p-6 text-center space-y-2 ${subCardBg}`}>
                <BookOpen className="w-7 h-7 text-sky-400 mx-auto" />
                <h2 className="text-sm font-bold">Ready to Mark Your Script</h2>
                <p className={`text-xs max-w-md mx-auto ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                  Submit your typed solution or handwritten photo on the left to see exact Method (M), Accuracy (A), and Units (U) marks earned, missing keywords, and the full-mark model answer.
                </p>
              </div>

              {history.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Recent Graded Scripts
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setHistory([]);
                        try {
                          localStorage.removeItem(THEORY_HISTORY_KEY);
                        } catch {
                          // ignore
                        }
                      }}
                      className="text-xs text-zinc-400 hover:text-rose-400 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {history.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSubject(item.subject);
                          setExam(item.exam);
                          setQuestion(item.question);
                          setResult(item.grading);
                        }}
                        className={`w-full text-left rounded-xl border p-3 flex items-center justify-between gap-3 cursor-pointer ${subCardBg}`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{item.question}</div>
                          <div className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                            {item.exam} · {item.subject}
                          </div>
                        </div>
                        <span className="text-sm font-mono font-extrabold text-emerald-400 shrink-0">
                          {item.grading.totalAwarded}/{item.grading.maxMarks}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Score Header */}
              <div className={`rounded-2xl border p-4 flex items-center justify-between gap-4 ${subCardBg}`}>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-sky-400">
                    {exam} · {subject} · {result.gradeBand}
                  </div>
                  <p className={`text-xs mt-1 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                    {result.strengthSummary}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-2xl sm:text-3xl font-mono font-extrabold ${
                      result.percentage >= 70
                        ? 'text-emerald-400'
                        : result.percentage >= 50
                          ? 'text-amber-400'
                          : 'text-rose-400'
                    }`}
                  >
                    {result.totalAwarded}/{result.maxMarks}
                  </div>
                  <div className="text-xs font-mono text-zinc-400">{result.percentage}%</div>
                </div>
              </div>

              {/* Criterion Breakdown */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Marking Scheme Breakdown
                </h3>
                {result.breakdown.map((b, idx) => {
                  const full = b.awarded >= b.max;
                  const zero = b.awarded <= 0;
                  return (
                    <div key={idx} className={`rounded-xl border p-3 space-y-1 ${subCardBg}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {full ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : zero ? (
                            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                          )}
                          <span className="text-xs font-bold truncate">
                            [{b.type}] {b.criterion}
                          </span>
                        </div>
                        <span
                          className={`text-xs font-mono font-extrabold shrink-0 ${
                            full ? 'text-emerald-400' : zero ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        >
                          {b.awarded} / {b.max}
                        </span>
                      </div>
                      <p className={`text-xs pl-6 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                        {b.feedback}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Missing Keywords */}
              {result.missingKeywords.length > 0 && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs space-y-1">
                  <div className="font-bold text-amber-400">Missing Keywords / Units</div>
                  <div className={isDark ? 'text-zinc-200' : 'text-slate-800'}>
                    {result.missingKeywords.join(' · ')}
                  </div>
                </div>
              )}

              {/* Model Solution */}
              <div className={`rounded-xl border p-3.5 space-y-2 ${subCardBg}`}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Full-Mark Model Solution
                </h3>
                <div className="space-y-1.5 text-xs sm:text-sm">
                  {result.modelSolutionSteps.map((step, idx) => (
                    <div key={idx} className="leading-relaxed">
                      <MathRenderer content={step} />
                    </div>
                  ))}
                </div>
                {result.modelFinalAnswer && (
                  <div className="pt-2 border-t border-slate-500/20 text-xs sm:text-sm font-bold text-emerald-400">
                    <MathRenderer content={`Final Answer: ${result.modelFinalAnswer}`} />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
