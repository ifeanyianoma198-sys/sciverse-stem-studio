import React, { useState, useEffect, useMemo } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  Flame,
  Plus,
  Trash2,
  ArrowRight,
  Timer,
  Trophy,
  Sparkles,
  RotateCcw,
  BookOpen,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { getHistory } from '../services/historyStorage';
import {
  loadTutorProgress,
  getProgressSummary,
} from '../services/tutorProgressService';
import { MathRenderer } from './MathRenderer';

interface StudyPlannerViewProps {
  onNavigateTab?: (tabId: string) => void;
}

interface ExamConfig {
  examName: string;
  targetDate: string; // YYYY-MM-DD
  dailyGoalMinutes: number;
}

interface StudyTask {
  id: string;
  title: string;
  subject: string;
  minutes: number;
  targetTab: string;
  done: boolean;
  source: 'smart' | 'custom';
}

interface DailyChallengeQuestion {
  id: string;
  subject: 'Physics' | 'Mathematics' | 'Chemistry';
  topic: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface DailyChallengeState {
  lastCompletedDate: string | null;
  streak: number;
  bestScore: number;
  todayScore: number | null;
  todayDurationSec: number | null;
}

const EXAM_STORAGE_KEY = 'sciverse_study_exam_v1';
const TASKS_STORAGE_KEY = 'sciverse_study_tasks_v1';
const CHALLENGE_STORAGE_KEY = 'sciverse_daily_challenge_v1';

const EXAM_PRESETS = [
  { label: 'JAMB UTME', defaultDays: 45 },
  { label: 'WAEC SSCE', defaultDays: 60 },
  { label: 'JUPEB Final', defaultDays: 75 },
  { label: 'Post-UTME', defaultDays: 30 },
];

const CHALLENGE_BANK: DailyChallengeQuestion[] = [
  {
    id: 'dc_1',
    subject: 'Physics',
    topic: 'Projectiles',
    question: 'A projectile is launched at $30^\\circ$ to the horizontal with speed $40\\text{ m/s}$. Taking $g = 10\\text{ m/s}^2$, what is the maximum height reached?',
    options: ['$20\\text{ m}$', '$40\\text{ m}$', '$60\\text{ m}$', '$80\\text{ m}$'],
    correctIndex: 0,
    explanation: 'Maximum height $H = \\frac{u^2 \\sin^2\\theta}{2g} = \\frac{40^2 \\times (0.5)^2}{2 \\times 10} = \\frac{1600 \\times 0.25}{20} = 20\\text{ m}$.',
  },
  {
    id: 'dc_2',
    subject: 'Mathematics',
    topic: 'Calculus',
    question: 'Find the derivative $\\frac{dy}{dx}$ of $y = 3x^4 - 5x^2 + 7x - 2$ at $x = 1$.',
    options: ['$9$', '$11$', '$15$', '$19$'],
    correctIndex: 0,
    explanation: '$\\frac{dy}{dx} = 12x^3 - 10x + 7$. Substituting $x = 1$ gives $12(1) - 10(1) + 7 = 9$.',
  },
  {
    id: 'dc_3',
    subject: 'Chemistry',
    topic: 'Stoichiometry',
    question: 'How many moles of $\\text{H}_2\\text{SO}_4$ are contained in $250\\text{ cm}^3$ of a $0.4\\text{ mol/dm}^3$ solution?',
    options: ['$0.05\\text{ mol}$', '$0.10\\text{ mol}$', '$0.25\\text{ mol}$', '$0.40\\text{ mol}$'],
    correctIndex: 1,
    explanation: 'Volume in $\\text{dm}^3 = \\frac{250}{1000} = 0.25\\text{ dm}^3$. Moles $n = C \\times V = 0.4 \\times 0.25 = 0.10\\text{ mol}$.',
  },
  {
    id: 'dc_4',
    subject: 'Physics',
    topic: 'Electricity',
    question: 'Three resistors $2\\,\\Omega$, $3\\,\\Omega$, and $6\\,\\Omega$ are connected in parallel. What is their equivalent resistance?',
    options: ['$1.0\\,\\Omega$', '$1.5\\,\\Omega$', '$3.7\\,\\Omega$', '$11.0\\,\\Omega$'],
    correctIndex: 0,
    explanation: '$\\frac{1}{R} = \\frac{1}{2} + \\frac{1}{3} + \\frac{1}{6} = \\frac{3 + 2 + 1}{6} = 1$, so $R = 1.0\\,\\Omega$.',
  },
  {
    id: 'dc_5',
    subject: 'Mathematics',
    topic: 'Quadratic Equations',
    question: 'If $\\alpha$ and $\\beta$ are the roots of $2x^2 - 6x + 5 = 0$, find the value of $\\alpha + \\beta$.',
    options: ['$-3$', '$2.5$', '$3$', '$6$'],
    correctIndex: 2,
    explanation: 'For $ax^2 + bx + c = 0$, sum of roots $\\alpha + \\beta = -\\frac{b}{a} = -\\frac{-6}{2} = 3$.',
  },
  {
    id: 'dc_6',
    subject: 'Chemistry',
    topic: 'Gas Laws',
    question: 'A gas occupies $300\\text{ cm}^3$ at $27^\\circ\\text{C}$ and constant pressure. What volume will it occupy at $127^\\circ\\text{C}$?',
    options: ['$225\\text{ cm}^3$', '$400\\text{ cm}^3$', '$600\\text{ cm}^3$', '$1411\\text{ cm}^3$'],
    correctIndex: 1,
    explanation: 'Convert to Kelvin: $T_1 = 300\\text{ K}$, $T_2 = 400\\text{ K}$. By Charles’ Law, $V_2 = V_1\\frac{T_2}{T_1} = 300 \\times \\frac{400}{300} = 400\\text{ cm}^3$.',
  },
  {
    id: 'dc_7',
    subject: 'Physics',
    topic: 'Waves & Optics',
    question: 'A wave of frequency $500\\text{ Hz}$ travels with velocity $340\\text{ m/s}$. What is its wavelength?',
    options: ['$0.68\\text{ m}$', '$1.47\\text{ m}$', '$160\\text{ m}$', '$840\\text{ m}$'],
    correctIndex: 0,
    explanation: 'Using $v = f\\lambda$, $\\lambda = \\frac{v}{f} = \\frac{340}{500} = 0.68\\text{ m}$.',
  },
  {
    id: 'dc_8',
    subject: 'Mathematics',
    topic: 'Logarithms',
    question: 'Solve for $x$: $\\log_2(x - 1) = 3$.',
    options: ['$7$', '$8$', '$9$', '$10$'],
    correctIndex: 2,
    explanation: 'Converting to exponential form: $x - 1 = 2^3 = 8$, therefore $x = 9$.',
  },
  {
    id: 'dc_9',
    subject: 'Chemistry',
    topic: 'Acids, Bases & pH',
    question: 'What is the $\\text{pH}$ of a $0.001\\text{ mol/dm}^3$ aqueous solution of $\\text{HCl}$?',
    options: ['$1$', '$2$', '$3$', '$4$'],
    correctIndex: 2,
    explanation: '$[\\text{H}^+] = 10^{-3}\\text{ mol/dm}^3$, so $\\text{pH} = -\\log_{10}(10^{-3}) = 3$.',
  },
  {
    id: 'dc_10',
    subject: 'Physics',
    topic: 'Work, Energy & Power',
    question: 'A $4\\text{ kg}$ object moves at $5\\text{ m/s}$. What is its kinetic energy?',
    options: ['$10\\text{ J}$', '$20\\text{ J}$', '$50\\text{ J}$', '$100\\text{ J}$'],
    correctIndex: 2,
    explanation: '$KE = \\frac{1}{2}mv^2 = \\frac{1}{2}(4)(5^2) = 2 \\times 25 = 50\\text{ J}$.',
  },
  {
    id: 'dc_11',
    subject: 'Mathematics',
    topic: 'Trigonometry',
    question: 'In a right-angled triangle, $\\sin\\theta = \\frac{3}{5}$. What is $\\cos\\theta$ (for acute $\\theta$)?',
    options: ['$\\frac{3}{4}$', '$\\frac{4}{5}$', '$\\frac{5}{4}$', '$\\frac{2}{5}$'],
    correctIndex: 1,
    explanation: 'By Pythagoras ($3^2 + 4^2 = 5^2$), adjacent $= 4$, so $\\cos\\theta = \\frac{4}{5}$.',
  },
  {
    id: 'dc_12',
    subject: 'Chemistry',
    topic: 'Atomic Structure',
    question: 'An element has atomic number $17$ and mass number $35$. How many neutrons are in its nucleus?',
    options: ['$17$', '$18$', '$35$', '$52$'],
    correctIndex: 1,
    explanation: 'Neutrons $= \\text{Mass number} - \\text{Atomic number} = 35 - 17 = 18$.',
  },
];

function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysDateStr(days: number): string {
  const d = new Date(Date.now() + days * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function pickDailyQuestions(dateStr: string): DailyChallengeQuestion[] {
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash * 31 + dateStr.charCodeAt(i)) >>> 0;
  }
  const picked: DailyChallengeQuestion[] = [];
  const used = new Set<number>();
  for (let k = 0; k < 3; k++) {
    let idx = (hash + k * 5) % CHALLENGE_BANK.length;
    while (used.has(idx)) {
      idx = (idx + 1) % CHALLENGE_BANK.length;
    }
    used.add(idx);
    picked.push(CHALLENGE_BANK[idx]);
  }
  return picked;
}

export const StudyPlannerView: React.FC<StudyPlannerViewProps> = ({ onNavigateTab }) => {
  const { isDark } = useTheme();
  const todayStr = getTodayDateStr();

  const [examConfig, setExamConfig] = useState<ExamConfig>(() => {
    try {
      const raw = localStorage.getItem(EXAM_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // fallback
    }
    return {
      examName: 'JAMB UTME',
      targetDate: addDaysDateStr(45),
      dailyGoalMinutes: 60,
    };
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(EXAM_STORAGE_KEY, JSON.stringify(examConfig));
    } catch {
      // ignore
    }
  }, [examConfig]);

  // Real progress snapshot from user's history & tutor progress
  const progressSnapshot = useMemo(() => {
    const tutorState = loadTutorProgress();
    const summary = getProgressSummary(tutorState);
    const history = getHistory();
    return { summary, history };
  }, []);

  const buildSmartDefaultTasks = (): StudyTask[] => {
    const tasks: StudyTask[] = [];
    const weakTopics = progressSnapshot.summary.topicsNeedingRevision;
    if (weakTopics.length > 0) {
      weakTopics.slice(0, 2).forEach((t, i) => {
        tasks.push({
          id: `smart_weak_${i}`,
          title: `Revise weak topic: ${t.topic}`,
          subject: t.subject || 'STEM',
          minutes: 20,
          targetTab: 'jamb',
          done: false,
          source: 'smart',
        });
      });
    }

    if (progressSnapshot.summary.missedQuestions.length > 0) {
      tasks.push({
        id: 'smart_missed',
        title: `Retry ${progressSnapshot.summary.missedQuestions.length} missed practice question(s)`,
        subject: 'Exam Prep',
        minutes: 15,
        targetTab: 'diagnostics',
        done: false,
        source: 'smart',
      });
    }

    if (progressSnapshot.history.length > 0) {
      const latest = progressSnapshot.history[0];
      const latestLabel = latest.subCategory || latest.category || 'STEM';
      tasks.push({
        id: 'smart_recent_hist',
        title: `Review solved ${latestLabel} notes & grade a theory script`,
        subject: latestLabel,
        minutes: 15,
        targetTab: 'theory_grader',
        done: false,
        source: 'smart',
      });
    }

    if (tasks.length < 3) {
      tasks.push(
        {
          id: 'smart_cbt',
          title: 'Complete a 10-question JAMB/WAEC timed drill',
          subject: 'Physics & Math',
          minutes: 20,
          targetTab: 'jamb',
          done: false,
          source: 'smart',
        },
        {
          id: 'smart_flash',
          title: 'Review 10 core Physics & Chemistry formula cards',
          subject: 'Formulas',
          minutes: 15,
          targetTab: 'flashcards',
          done: false,
          source: 'smart',
        },
        {
          id: 'smart_theory',
          title: 'Submit 1 handwritten/typed theory answer for AI marking',
          subject: 'Theory Exam',
          minutes: 20,
          targetTab: 'theory_grader',
          done: false,
          source: 'smart',
        }
      );
    }
    return tasks.slice(0, 5);
  };

  const [tasks, setTasks] = useState<StudyTask[]>(() => {
    try {
      const raw = localStorage.getItem(TASKS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return buildSmartDefaultTasks();
  });

  useEffect(() => {
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }
  }, [tasks]);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskSubject, setNewTaskSubject] = useState('Mathematics');
  const [newTaskMinutes, setNewTaskMinutes] = useState(20);
  const [newTaskTargetTab, setNewTaskTargetTab] = useState('jamb');

  // Countdown math
  const countdown = useMemo(() => {
    const targetMs = new Date(`${examConfig.targetDate}T08:00:00`).getTime();
    const diff = targetMs - nowMs;
    if (isNaN(targetMs) || diff <= 0) {
      return { days: 0, hours: 0, passed: true };
    }
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    return { days, hours, passed: false };
  }, [examConfig.targetDate, nowMs]);

  const completedMinutes = useMemo(
    () => tasks.filter((t) => t.done).reduce((sum, t) => sum + t.minutes, 0),
    [tasks]
  );
  const goalPct = Math.min(
    100,
    Math.round((completedMinutes / Math.max(15, examConfig.dailyGoalMinutes)) * 100)
  );

  // Daily 3-Question STEM Speed Challenge State
  const dailyQuestions = useMemo(() => pickDailyQuestions(todayStr), [todayStr]);
  const [challengeState, setChallengeState] = useState<DailyChallengeState>(() => {
    try {
      const raw = localStorage.getItem(CHALLENGE_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // fallback
    }
    return {
      lastCompletedDate: null,
      streak: 0,
      bestScore: 0,
      todayScore: null,
      todayDurationSec: null,
    };
  });

  const [challengeActive, setChallengeActive] = useState(false);
  const [challengeIdx, setChallengeIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [elapsedSec, setElapsedSec] = useState(0);
  const [challengeFinished, setChallengeFinished] = useState(false);

  useEffect(() => {
    if (!challengeActive || challengeFinished) return;
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [challengeActive, challengeFinished]);

  const handleStartChallenge = () => {
    setSelectedAnswers({});
    setChallengeIdx(0);
    setElapsedSec(0);
    setChallengeFinished(false);
    setChallengeActive(true);
  };

  const handleAnswerDaily = (qId: string, optIdx: number) => {
    if (selectedAnswers[qId] !== undefined) return;
    const nextAnswers = { ...selectedAnswers, [qId]: optIdx };
    setSelectedAnswers(nextAnswers);

    if (Object.keys(nextAnswers).length === dailyQuestions.length) {
      const score = dailyQuestions.reduce(
        (acc, q) => acc + (nextAnswers[q.id] === q.correctIndex ? 1 : 0),
        0
      );
      setChallengeFinished(true);

      const yesterday = addDaysDateStr(-1);
      const isNewDay = challengeState.lastCompletedDate !== todayStr;
      const nextStreak = !isNewDay
        ? Math.max(1, challengeState.streak)
        : challengeState.lastCompletedDate === yesterday
          ? challengeState.streak + 1
          : 1;

      const updated: DailyChallengeState = {
        lastCompletedDate: todayStr,
        streak: nextStreak,
        bestScore: Math.max(challengeState.bestScore, score),
        todayScore: score,
        todayDurationSec: elapsedSec,
      };
      setChallengeState(updated);
      try {
        localStorage.setItem(CHALLENGE_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
    }
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;
    setTasks((prev) => [
      {
        id: `custom_${Date.now()}`,
        title: trimmed,
        subject: newTaskSubject,
        minutes: Math.max(5, Math.min(180, newTaskMinutes || 20)),
        targetTab: newTaskTargetTab,
        done: false,
        source: 'custom',
      },
      ...prev,
    ]);
    setNewTaskTitle('');
  };

  const cardBg = isDark
    ? 'bg-[#0B0F17] border-[#1E2430] text-zinc-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subCardBg = isDark
    ? 'bg-[#111723] border-[#1E2736]'
    : 'bg-slate-50 border-slate-200';

  const currentQ = dailyQuestions[challengeIdx];
  const currentSelected = currentQ ? selectedAnswers[currentQ.id] : undefined;

  return (
    <div className="space-y-4">
      {/* Top Banner + Exam Countdown */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${cardBg}`}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-display font-bold tracking-tight">
                  Exam Countdown &amp; Smart Study Planner
                </h1>
                <p className={`text-xs sm:text-sm mt-0.5 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                  Track exam days left, turn weak topics into actionable study tasks, and complete your daily STEM speed challenge
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {EXAM_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setExamConfig((prev) => ({
                      ...prev,
                      examName: preset.label,
                      targetDate: addDaysDateStr(preset.defaultDays),
                    }))
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    examConfig.examName === preset.label
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                      : isDark
                        ? 'bg-[#121722] text-zinc-300 border-[#242C3D] hover:border-amber-500/40'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Countdown & Settings */}
          <div className={`lg:col-span-5 rounded-2xl border p-4 space-y-3 ${subCardBg}`}>
            <div className="flex items-center justify-between">
              <div>
                <div className={`text-xs font-semibold ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  Target Exam
                </div>
                <div className="text-base font-bold">{examConfig.examName}</div>
              </div>
              <div className="text-right">
                <div className="text-2xl sm:text-3xl font-mono font-extrabold text-amber-400">
                  {countdown.passed ? 'Today!' : `${countdown.days}d ${countdown.hours}h`}
                </div>
                <div className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                  {countdown.passed ? 'Exam date reached' : 'Time remaining'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="text-[11px] space-y-1">
                <span className={isDark ? 'text-zinc-400' : 'text-slate-600'}>Exam Date</span>
                <input
                  type="date"
                  value={examConfig.targetDate}
                  onChange={(e) =>
                    setExamConfig((prev) => ({ ...prev, targetDate: e.target.value }))
                  }
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                    isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-white border-slate-300'
                  }`}
                />
              </label>
              <label className="text-[11px] space-y-1">
                <span className={isDark ? 'text-zinc-400' : 'text-slate-600'}>Daily Goal (min)</span>
                <input
                  type="number"
                  min={15}
                  max={360}
                  step={15}
                  value={examConfig.dailyGoalMinutes}
                  onChange={(e) =>
                    setExamConfig((prev) => ({
                      ...prev,
                      dailyGoalMinutes: Math.max(15, Number(e.target.value) || 60),
                    }))
                  }
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                    isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-white border-slate-300'
                  }`}
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT: SMART DAILY STUDY CHECKLIST */}
        <div className={`lg:col-span-7 rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold">Today’s Study Checklist</h2>
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                {completedMinutes} / {examConfig.dailyGoalMinutes} mins completed ({goalPct}%)
                {progressSnapshot.summary.uniqueAnswered > 0 &&
                  ` · Practice accuracy ${progressSnapshot.summary.overallAccuracyPct}%`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setTasks(buildSmartDefaultTasks())}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                isDark
                  ? 'border-[#263042] text-zinc-300 hover:bg-[#141B29]'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              title="Refresh tasks from your recent missed topics and solved history"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>Sync Smart Tasks</span>
            </button>
          </div>

          {/* Progress Bar */}
          <div className={`h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-[#151C29]' : 'bg-slate-200'}`}>
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${goalPct}%` }}
            />
          </div>

          {/* Add Task Form */}
          <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add study task (e.g. Solve 15 Projectile questions)..."
              className={`sm:col-span-5 px-3 py-2 rounded-xl border text-xs outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-slate-50 border-slate-300'
              }`}
            />
            <select
              value={newTaskSubject}
              onChange={(e) => setNewTaskSubject(e.target.value)}
              className={`sm:col-span-3 px-2.5 py-2 rounded-xl border text-xs font-semibold ${
                isDark ? 'bg-[#121722] border-[#263042] text-zinc-200' : 'bg-white border-slate-300'
              }`}
            >
              <option value="Mathematics">Mathematics</option>
              <option value="Physics">Physics</option>
              <option value="Chemistry">Chemistry</option>
              <option value="Biology">Biology</option>
              <option value="Computer Science">Computer Science</option>
            </select>
            <select
              value={newTaskTargetTab}
              onChange={(e) => setNewTaskTargetTab(e.target.value)}
              className={`sm:col-span-2 px-2 py-2 rounded-xl border text-xs font-semibold ${
                isDark ? 'bg-[#121722] border-[#263042] text-zinc-200' : 'bg-white border-slate-300'
              }`}
            >
              <option value="jamb">CBT</option>
              <option value="theory_grader">Theory</option>
              <option value="flashcards">Cards</option>
              <option value="past_questions">Past Q</option>
              <option value="ai_solver">Solver</option>
              <option value="logic_gates">Logic</option>
            </select>
            <button
              type="submit"
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#22C55E] text-[#051109] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer hover:brightness-105"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>

          {/* Task List */}
          <div className="space-y-2">
            {tasks.length === 0 ? (
              <div className={`rounded-xl border p-6 text-center text-xs ${subCardBg}`}>
                No study tasks yet. Add one above or click Sync Smart Tasks.
              </div>
            ) : (
              tasks.map((task) => (
                <div
                  key={task.id}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-3 transition-all ${
                    task.done
                      ? isDark
                        ? 'bg-emerald-500/10 border-emerald-500/30 opacity-80'
                        : 'bg-emerald-50 border-emerald-200'
                      : subCardBg
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setTasks((prev) =>
                        prev.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t))
                      )
                    }
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    {task.done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className={`text-xs sm:text-sm font-semibold ${task.done ? 'line-through opacity-75' : ''}`}>
                        {task.title}
                      </div>
                      <div className={`text-[11px] mt-0.5 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                        {task.subject} · {task.minutes} min
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(task.targetTab)}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400 text-xs font-semibold flex items-center gap-1 hover:bg-sky-500/25 cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setTasks((prev) => prev.filter((t) => t.id !== task.id))}
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        isDark
                          ? 'border-[#263042] text-zinc-400 hover:text-rose-400'
                          : 'border-slate-200 text-slate-400 hover:text-rose-600'
                      }`}
                      title="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* RIGHT: DAILY 3-QUESTION STEM SPEED CHALLENGE */}
        <div className={`lg:col-span-5 rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                Daily STEM Challenge
              </h2>
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                3 curated questions for {todayStr}
              </p>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
              <Flame className="w-4 h-4" />
              <span>{challengeState.streak} day streak</span>
            </div>
          </div>

          {!challengeActive ? (
            <div className={`rounded-2xl border p-4 space-y-4 ${subCardBg}`}>
              <div className="grid grid-cols-2 gap-2.5 text-center">
                <div className={`rounded-xl border p-3 ${cardBg}`}>
                  <div className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Best Score
                  </div>
                  <div className="text-xl font-mono font-extrabold text-emerald-400">
                    {challengeState.bestScore} / 3
                  </div>
                </div>
                <div className={`rounded-xl border p-3 ${cardBg}`}>
                  <div className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Today’s Status
                  </div>
                  <div className="text-sm font-bold mt-1">
                    {challengeState.lastCompletedDate === todayStr
                      ? `Scored ${challengeState.todayScore}/3 (${challengeState.todayDurationSec}s)`
                      : 'Not attempted'}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="font-semibold">Today’s Mix:</div>
                {dailyQuestions.map((dq, i) => (
                  <div key={dq.id} className={`flex items-center gap-2 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                    <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>Q{i + 1}: {dq.subject} — {dq.topic}</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleStartChallenge}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs sm:text-sm hover:brightness-105 transition-all cursor-pointer"
              >
                {challengeState.lastCompletedDate === todayStr
                  ? 'Replay Today’s 3-Question Sprint'
                  : 'Start Today’s Speed Challenge'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Progress + Stopwatch */}
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="font-bold text-sky-400">
                  Question {challengeIdx + 1} of {dailyQuestions.length} · {currentQ.subject}
                </span>
                <span className="flex items-center gap-1 text-zinc-400">
                  <Timer className="w-3.5 h-3.5" />
                  {elapsedSec}s
                </span>
              </div>

              <div className={`rounded-xl border p-3.5 text-xs sm:text-sm ${subCardBg}`}>
                <MathRenderer content={currentQ.question} />
              </div>

              <div className="space-y-2">
                {currentQ.options.map((opt, oIdx) => {
                  const answered = currentSelected !== undefined;
                  const isCorrectOpt = oIdx === currentQ.correctIndex;
                  const isUserPick = oIdx === currentSelected;

                  let style = isDark
                    ? 'bg-[#121722] border-[#263042] hover:border-sky-500/40'
                    : 'bg-white border-slate-200 hover:border-sky-400';

                  if (answered) {
                    if (isCorrectOpt) {
                      style = 'bg-emerald-500/20 border-emerald-500 text-emerald-300';
                    } else if (isUserPick) {
                      style = 'bg-rose-500/20 border-rose-500 text-rose-300';
                    }
                  }

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={answered}
                      onClick={() => handleAnswerDaily(currentQ.id, oIdx)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-all cursor-pointer flex items-center gap-2.5 ${style}`}
                    >
                      <span className="font-mono font-bold w-5 shrink-0">
                        {String.fromCharCode(65 + oIdx)}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <MathRenderer content={opt} />
                      </div>
                    </button>
                  );
                })}
              </div>

              {currentSelected !== undefined && (
                <div className={`rounded-xl border p-3 text-xs space-y-2 ${subCardBg}`}>
                  <div className="font-bold text-sky-400">Worked Solution</div>
                  <MathRenderer content={currentQ.explanation} />
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                {challengeIdx < dailyQuestions.length - 1 ? (
                  <button
                    type="button"
                    disabled={currentSelected === undefined}
                    onClick={() => setChallengeIdx((i) => i + 1)}
                    className="ml-auto px-4 py-2 rounded-xl bg-sky-500 text-slate-950 font-bold text-xs disabled:opacity-40 cursor-pointer"
                  >
                    Next Question →
                  </button>
                ) : (
                  challengeFinished && (
                    <div className="w-full flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-400">
                        Completed! Score: {challengeState.todayScore}/3 in {challengeState.todayDurationSec}s
                      </span>
                      <button
                        type="button"
                        onClick={() => setChallengeActive(false)}
                        className="px-3 py-1.5 rounded-xl border border-[#263042] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Done
                      </button>
                    </div>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
