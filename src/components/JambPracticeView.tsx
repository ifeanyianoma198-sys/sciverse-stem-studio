import React, { useState, useEffect, useRef } from 'react';
import { buildApiUrl } from '../lib/apiClient';
import { JAMB_QUESTIONS } from '../data/jambQuestions';
import { JambQuestion } from '../types';
import { MathRenderer } from './MathRenderer';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { repairAndParseJson } from '../utils/latexSanitizer';
import {
  GraduationCap,
  CheckCircle2,
  XCircle,
  HelpCircle,
  RotateCcw,
  Award,
  BookOpen,
  Filter,
  Lightbulb,
  Clock,
  Sparkles,
  Loader2,
  AlertCircle,
  Check,
  TrendingUp,
  Target,
  Flame,
  ChevronRight,
  Eye,
  Zap,
  ArrowLeft,
  X,
  Layers,
  Pause,
  Play,
} from 'lucide-react';
import { ExamHubCrestLogo } from './ExamHubCrestLogo';

import { generateProceduralQuestion } from '../services/proceduralExamGenerator';

interface JambPracticeViewProps {
  onOpenInGemini?: (prompt: string, subject?: string) => void;
}

export const TOPIC_PRESETS: Record<string, string[]> = {
  Mathematics: [
    'Calculus (Differentiation & Integration)',
    'Quadratic Equations & Polynomials',
    'Trigonometry & Bearing',
    'Indices, Logarithms & Surds',
    'Matrices & Determinants',
    'Sequences & Series (AP & GP)',
    'Coordinate Geometry & Circle',
    'Statistics & Probability',
    'Vectors & 3D Geometry',
    'Commercial Arithmetic & Percentages',
  ],
  Physics: [
    'Projectiles & Equations of Motion',
    "Newton's Laws, Momentum & Impulse",
    'Work, Energy, Power & Friction',
    "Current Electricity & Ohm's Law",
    'Electromagnetic Induction & Transformers',
    'Waves, Sound & Light Optics',
    'Thermal Physics, Heat & Gas Laws',
    'Atomic, Nuclear & Photoelectric Physics',
    'Gravitational & Electric Fields',
    'Simple Harmonic Motion (SHM)',
  ],
  Chemistry: [
    'Mole Concept & Stoichiometry',
    'Gas Laws & Kinetic Theory',
    'Atomic Structure & Periodicity',
    'Chemical Bonding & Hybridization',
    'Acids, Bases & Salts (pH & Titration)',
    'Electrochemistry, Redox & Faraday Laws',
    'Chemical Equilibrium & Le Chatelier',
    'Thermochemistry & Enthalpy of Reaction',
    'Organic Chemistry & Hydrocarbons',
    'Qualitative Analysis & Salt Tests',
  ],
  Biology: [
    'Cell Biology & Organelles',
    'Genetics, Heredity & DNA',
    'Ecology, Ecosystems & Biomes',
    'Plant Physiology & Photosynthesis',
    'Human Circulatory & Digestive Systems',
    'Nervous System & Sense Organs',
    'Evolution & Natural Selection',
    'Reproduction & Embryology',
    'Microorganisms & Infectious Diseases',
  ],
  English: [
    'Lexis & Structure',
    'Concord & Subject-Verb Agreement',
    'Idioms & Figurative Expressions',
    'Antonyms & Synonyms',
    'Sentence Completion & Fillers',
    'Reading Comprehension & Analysis',
    'Oral English, Stress & Vowel Patterns',
    'Prepositions & Phrasal Verbs',
  ],
  Literature: [
    'Literary Appreciation & Figures of Speech',
    'African Prose (Achebe, Soyinka, Emecheta)',
    'Non-African Prose & Classical Novels',
    'African Poetry (Structure, Tone & Imagery)',
    'Non-African Poetry & Romantic Verses',
    'African Drama & Traditional Spectacle',
    'Shakespearean Drama & Tragic Flaws (Hamartia)',
    'Unseen Prose & Poetry Analysis',
    'Literary Terms (Irony, Satire, Soliloquy, Metaphor)',
  ],
  Economics: [
    'Theory of Demand & Supply and Price Determination',
    'Elasticity of Demand & Supply (Price, Income & Cross)',
    'Theory of Consumer Behaviour & Utility',
    'Theory of Production & Law of Diminishing Returns',
    'Cost & Revenue Analysis (TC, MC, AC, MR)',
    'Market Structures (Perfect Competition, Monopoly, Oligopoly)',
    'National Income Accounting (GDP, GNP, NNP & Multiplier)',
    'Money, Banking & Central Bank Monetary Policy',
    'Inflation, Deflation & Unemployment in Nigeria',
    'Public Finance, Taxation & Government Budget',
    'International Trade & Balance of Payments (BOP)',
    'Petroleum & The Nigerian Economy',
  ],
  Government: [
    'Basic Concepts of Government & Rule of Law',
    'Constitutional Developments in Nigeria (1922-1999)',
    'Federalism, Decentralization & State Creation',
    'Arms of Government: Legislature, Executive & Judiciary',
    'Political Parties, Pressure Groups & Electoral Systems',
    'Public Administration & Civil Service Reforms',
    'Nigeria Foreign Policy & International Organizations (ECOWAS, AU, UN)',
    'Local Government Administration in Nigeria',
  ],
  Commerce: [
    'Introduction to Commerce, Trade & Aids to Trade',
    'Home Trade (Wholesale & Retail Distributions)',
    'Foreign Trade, Export, Import & Customs',
    'Banking, Financial Institutions & Capital Markets',
    'Insurance & Principles of Indemnity',
    'Advertising, Sales Promotion & Consumer Protection',
  ],
  Accounting: [
    'Principles of Double Entry & Ledger Accounts',
    'Cash Book, Petty Cash & Bank Reconciliation',
    'Trial Balance & Correction of Errors',
    'Final Accounts of Sole Trader (Trading, P&L, Balance Sheet)',
    'Partnership Accounts (Appropriation & Goodwill)',
    'Company Accounts, Shares & Debentures',
    'Manufacturing Accounts & Production Costs',
  ],
  'Agricultural Science': [
    'Basic Concepts, Soil Formation & Fertility',
    'Crop Production, Agronomy & Pest Control',
    'Animal Science, Nutrition & Livestock Diseases',
    'Agricultural Economics & Extension Services',
    'Farm Mechanization, Surveying & Irrigation',
  ],
  Geography: [
    'Earth Surface, Rotation, Revolution & Latitudes/Longitudes',
    'Rocks, Weathering & Landforms',
    'Climatology, Weather Elements & Vegetation Zones',
    'Map Reading, Contours & Scale Interpretation',
    'Economic Geography of Nigeria & Mineral Resources',
  ],
  'Computer Studies': [
    'Computer Hardware, Architecture & Logic Gates',
    'System Software, Operating Systems & File Management',
    'Data Processing, Number Systems & Binary Conversions',
    'Networking, Internet & Cyber Security',
    'Algorithms, Flowcharts & Programming Concepts',
  ],
  CRS: [
    'Sovereignty of God & Creation',
    'Leadership Qualities (Moses, Joshua, Deborah, Gideon)',
    'The Early Life, Ministry & Teachings of Jesus Christ',
    'Passion, Death, Resurrection & Ascension of Christ',
    'Fellowship in the Early Church & Mission of Paul',
  ],
  IRS: [
    'Tawheed (Faith & Oneness of Allah)',
    'The Holy Quran: Revelation, Preservation & Exegesis',
    'Hadith: Authenticity, Six Canonical Books & Sunnah',
    'Fiqh (Islamic Jurisprudence): Taharah, Salat, Zakat & Hajj',
    'Sirah (Life of Prophet Muhammad SAW in Makkah & Madinah)',
  ],
  'Civic Education': [
    'Values, Moral Obligations & Youth Empowerment',
    'Human Rights, Universal Declaration of Human Rights (UDHR)',
    'Democracy, Rule of Law & Citizen Participation',
    'Combating Social Vices (Cultism, Drug Abuse, Human Trafficking)',
    'Structure of Governance & National Consciousness in Nigeria',
  ],
};

const CBT_STORAGE_KEY = 'smartsolve_cbt_session_v3';

interface CbtPersistedSession {
  activeMode?: 'ai_exam' | 'bank';
  examType?: 'JAMB (UTME)' | 'WAEC' | 'JAMB/UTME' | 'WAEC/WASSCE' | 'JUPEB' | 'University Practice' | string;
  courseDuration?: number;
  alwaysShowDerivations?: boolean;
  aiSubject?: 'Mathematics' | 'Physics' | 'Chemistry' | 'Biology' | 'English' | 'Literature' | 'Economics' | string;
  isCustomSubject?: boolean;
  customSubjectName?: string;
  levelClass?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard' | 'Very Hard';
  aiTopic?: string;
  aiCount?: number;
  subjectFilter?: 'All' | 'Mathematics' | 'Physics' | 'Chemistry' | 'Biology' | 'English' | 'Literature' | 'Economics' | string;
  aiQuestions?: JambQuestion[];
  currentIndex?: number;
  selectedAnswers?: Record<string, 'A' | 'B' | 'C' | 'D'>;
  submittedQuestions?: Record<string, boolean>;
  showSolution?: Record<string, boolean>;
  examSubmitted?: boolean;
  showResultsModal?: boolean;
  resultsFilter?: 'all' | 'wrong' | 'correct';
  studyMode?: boolean;
  initialDuration?: number;
  timeLeft?: number;
  isTimerRunning?: boolean;
  lastSavedTimestamp?: number;
}

const loadPersistedCbtSession = (): CbtPersistedSession | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CBT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const JambPracticeView: React.FC<JambPracticeViewProps> = ({ onOpenInGemini }) => {
  const topicPresets = TOPIC_PRESETS;
  const initialSession = useRef(loadPersistedCbtSession()).current;

  // Mode: AI Custom Exam Generator vs Standard Questions Bank (Restored from localStorage)
  const [activeMode, setActiveMode] = useState<'ai_exam' | 'bank'>(
    () => initialSession?.activeMode || 'ai_exam'
  );

  // Exam Configuration Settings (Flow: Exam -> Subject -> Level/Class -> Topic -> Difficulty -> Number of Questions)
  const [examType, setExamType] = useState<'JAMB (UTME)' | 'WAEC' | 'JUPEB' | 'University Practice'>(() => {
    const saved = initialSession?.examType;
    if (saved === 'JAMB/UTME' || saved === 'JAMB (UTME)') return 'JAMB (UTME)';
    if (saved === 'WAEC/WASSCE' || saved === 'WAEC') return 'WAEC';
    if (saved === 'JUPEB') return 'JUPEB';
    if (saved === 'University Practice') return 'University Practice';
    return 'JAMB (UTME)';
  });
  const [courseDuration, setCourseDuration] = useState<number>(
    () => initialSession?.courseDuration || 4
  );
  const [alwaysShowDerivations, setAlwaysShowDerivations] = useState<boolean>(
    () => Boolean(initialSession?.alwaysShowDerivations)
  );
  const [aiSubject, setAiSubject] = useState<'Mathematics' | 'Physics' | 'Chemistry' | 'Biology' | 'English' | 'Literature' | 'Economics' | string>(
    () => initialSession?.aiSubject || 'Mathematics'
  );
  const [isCustomSubject, setIsCustomSubject] = useState<boolean>(
    () => Boolean(initialSession?.isCustomSubject)
  );
  const [customSubjectName, setCustomSubjectName] = useState<string>(
    () => initialSession?.customSubjectName || ''
  );
  const [levelClass, setLevelClass] = useState<string>(
    () => initialSession?.levelClass || 'UTME Candidate'
  );
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>(() => {
    const d = initialSession?.difficulty;
    if (d === 'Easy' || d === 'Hard') return d;
    return 'Medium';
  });
  const [aiTopic, setAiTopic] = useState<string>(
    () => initialSession?.aiTopic || ''
  );
  const [aiCount, setAiCount] = useState<number>(
    () => (typeof initialSession?.aiCount === 'number' ? initialSession.aiCount : 10)
  );
  const [isCustomCount, setIsCustomCount] = useState<boolean>(() => {
    const c = initialSession?.aiCount;
    return typeof c === 'number' && ![5, 10, 20, 30, 40, 50].includes(c);
  });
  const [customCountInput, setCustomCountInput] = useState<string>(() => {
    const c = initialSession?.aiCount;
    return typeof c === 'number' && ![5, 10, 20, 30, 40, 50].includes(c) ? String(c) : '';
  });
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [aiQuestions, setAiQuestions] = useState<JambQuestion[]>(
    () => (Array.isArray(initialSession?.aiQuestions) ? initialSession.aiQuestions : [])
  );

  // Effective Subject Name (evaluates typed custom subject or selected standard subject)
  const effectiveSubject = (isCustomSubject && customSubjectName.trim() ? customSubjectName.trim() : aiSubject).trim() || 'Mathematics';

  // Bank Filter
  const [subjectFilter, setSubjectFilter] = useState<'All' | 'Mathematics' | 'Physics' | 'Chemistry' | 'Biology' | 'English' | 'Literature' | 'Economics' | string>(
    () => (initialSession?.subjectFilter as any) || 'All'
  );

  // Helper for available levels per examination target (supports official syllabus standards)
  const getLevelsForExam = (exam: string, duration: number = 4): string[] => {
    switch (exam) {
      case 'JUPEB':
        return [
          '100 Level (001)',
          '200 Level (002)',
          '300 Level (003)',
          '400 Level (004)',
        ];
      case 'WAEC':
      case 'WAEC/WASSCE':
        return ['SS1 (Senior Secondary 1)', 'SS2 (Senior Secondary 2)', 'SS3 (Senior Secondary 3)'];
      case 'University Practice':
        if (duration === 6) {
          return ['100L (100 Level)', '200L (200 Level)', '300L (300 Level)', '400L (400 Level)', '500L (500 Level)', '600L (600 Level)'];
        }
        if (duration === 5) {
          return ['100L (100 Level)', '200L (200 Level)', '300L (300 Level)', '400L (400 Level)', '500L (500 Level)'];
        }
        return ['100L (100 Level)', '200L (200 Level)', '300L (300 Level)', '400L (400 Level)'];
      case 'JAMB (UTME)':
      case 'JAMB/UTME':
      default:
        return ['UTME Candidate', 'Pre-Degree / Post-UTME Preparatory'];
    }
  };

  const handleExamChange = (newExam: 'JAMB (UTME)' | 'WAEC' | 'JUPEB' | 'University Practice') => {
    setExamType(newExam);
    const levels = getLevelsForExam(newExam, courseDuration);
    setLevelClass(levels[0]);
  };

  const handleCourseDurationChange = (newDuration: number) => {
    setCourseDuration(newDuration);
    const levels = getLevelsForExam(examType, newDuration);
    if (!levels.includes(levelClass)) {
      setLevelClass(levels[0]);
    }
  };

  const handleSubjectChange = (newSubject: string) => {
    if (newSubject === 'CUSTOM') {
      setIsCustomSubject(true);
      return;
    }
    setIsCustomSubject(false);
    setAiSubject(newSubject as any);
    setAiTopic('');
  };

  // Active Questions List
  const questions: JambQuestion[] =
    activeMode === 'ai_exam' && aiQuestions.length > 0
      ? aiQuestions
      : JAMB_QUESTIONS.filter((q) => {
          if (subjectFilter === 'All') return true;
          const qSub = (q.subject || '').toLowerCase();
          const fSub = subjectFilter.toLowerCase();
          return (
            qSub === fSub ||
            (fSub.includes('lit') && qSub.includes('lit')) ||
            (fSub.includes('econ') && qSub.includes('econ'))
          );
        });

  // Exam Interaction States (Restored seamlessly from localStorage)
  const [currentIndex, setCurrentIndex] = useState<number>(
    () => (typeof initialSession?.currentIndex === 'number' ? initialSession.currentIndex : 0)
  );
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>(
    () => initialSession?.selectedAnswers || {}
  );
  const [submittedQuestions, setSubmittedQuestions] = useState<Record<string, boolean>>(
    () => initialSession?.submittedQuestions || {}
  );
  const [showSolution, setShowSolution] = useState<Record<string, boolean>>(
    () => initialSession?.showSolution || {}
  );
  const [examSubmitted, setExamSubmitted] = useState<boolean>(
    () => Boolean(initialSession?.examSubmitted)
  );
  const [showResultsModal, setShowResultsModal] = useState<boolean>(
    () => Boolean(initialSession?.showResultsModal)
  );
  const [showSubmitConfirmModal, setShowSubmitConfirmModal] = useState<boolean>(false);
  const [showDerivationAlert, setShowDerivationAlert] = useState<boolean>(false);
  const [resultsFilter, setResultsFilter] = useState<'all' | 'wrong' | 'correct'>(
    () => initialSession?.resultsFilter || 'all'
  );
  const [studyMode, setStudyMode] = useState<boolean>(
    () => Boolean(initialSession?.studyMode)
  );
  const savedApiKey = typeof window !== 'undefined'
    ? (import.meta as any).env?.VITE_GEMINI_API_KEY || localStorage.getItem('gemini_user_api_key') || ''
    : '';

  // CBT Countdown Timer (in seconds)
  const [initialDuration, setInitialDuration] = useState<number>(
    () => initialSession?.initialDuration || 40 * 60
  );
  const [timeLeft, setTimeLeft] = useState<number>(() => {
    if (!initialSession) return 40 * 60;
    if (initialSession.examSubmitted) return typeof initialSession.timeLeft === 'number' ? initialSession.timeLeft : 0;
    if (initialSession.isTimerRunning && initialSession.lastSavedTimestamp) {
      const elapsed = Math.floor((Date.now() - initialSession.lastSavedTimestamp) / 1000);
      return Math.max(0, (initialSession.timeLeft ?? 40 * 60) - elapsed);
    }
    return initialSession.timeLeft ?? 40 * 60;
  });
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(() => {
    if (!initialSession || initialSession.examSubmitted) return false;
    return Boolean(initialSession.isTimerRunning);
  });

  // Handle back gesture / history back when results or submit confirm modal is open
  useEffect(() => {
    if (!showResultsModal && !showSubmitConfirmModal) return;

    try {
      window.history.pushState({ modal: 'cbt_modal' }, '', window.location.href);
    } catch {
      // ignore
    }

    const handlePopState = () => {
      setShowResultsModal(false);
      setShowSubmitConfirmModal(false);
    };

    window.addEventListener('popstate', handlePopState, { once: true });
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [showResultsModal, showSubmitConfirmModal]);

  // Persistent Storage Sync: Keep localStorage updated on every state change
  useEffect(() => {
    try {
      const sessionData: CbtPersistedSession = {
        activeMode,
        examType,
        courseDuration,
        alwaysShowDerivations,
        aiSubject,
        levelClass,
        difficulty,
        aiTopic,
        aiCount,
        subjectFilter,
        aiQuestions,
        currentIndex,
        selectedAnswers,
        submittedQuestions,
        showSolution,
        examSubmitted,
        showResultsModal,
        resultsFilter,
        studyMode,
        initialDuration,
        timeLeft,
        isTimerRunning,
        lastSavedTimestamp: Date.now(),
      };
      localStorage.setItem(CBT_STORAGE_KEY, JSON.stringify(sessionData));
    } catch {
      // ignore
    }
  }, [
    activeMode,
    examType,
    courseDuration,
    alwaysShowDerivations,
    aiSubject,
    levelClass,
    difficulty,
    aiTopic,
    aiCount,
    subjectFilter,
    aiQuestions,
    currentIndex,
    selectedAnswers,
    submittedQuestions,
    showSolution,
    examSubmitted,
    showResultsModal,
    resultsFilter,
    studyMode,
    initialDuration,
    timeLeft,
    isTimerRunning,
  ]);

  // App Lifecycle / Visibility handler: Flush and recalculate timer when app goes to background/foreground
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        try {
          const raw = localStorage.getItem(CBT_STORAGE_KEY);
          const current = raw ? JSON.parse(raw) : {};
          current.lastSavedTimestamp = Date.now();
          current.timeLeft = timeLeft;
          current.isTimerRunning = isTimerRunning;
          localStorage.setItem(CBT_STORAGE_KEY, JSON.stringify(current));
        } catch {
          // ignore
        }
      } else if (document.visibilityState === 'visible') {
        try {
          const raw = localStorage.getItem(CBT_STORAGE_KEY);
          if (raw) {
            const saved = JSON.parse(raw);
            if (saved.isTimerRunning && !saved.examSubmitted && saved.lastSavedTimestamp) {
              const elapsed = Math.floor((Date.now() - saved.lastSavedTimestamp) / 1000);
              if (elapsed > 0) {
                setTimeLeft((prev) => {
                  const updated = Math.max(0, prev - elapsed);
                  if (updated === 0) {
                    setExamSubmitted(true);
                    setIsTimerRunning(false);
                    setShowResultsModal(true);
                  }
                  return updated;
                });
              }
            }
          }
        } catch {
          // ignore
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleVisibility);
    window.addEventListener('beforeunload', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleVisibility);
      window.removeEventListener('beforeunload', handleVisibility);
    };
  }, [timeLeft, isTimerRunning]);

  // Timer Tick Effect
  useEffect(() => {
    let interval: any = null;
    if (isTimerRunning && !examSubmitted) {
      interval = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            setExamSubmitted(true);
            setIsTimerRunning(false);
            setShowResultsModal(true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, examSubmitted]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const currentQ = questions[currentIndex] || questions[0];
  const userChoice = currentQ ? selectedAnswers[currentQ.id] : undefined;
  const isRevealed = currentQ ? showSolution[currentQ.id] : false;

  // Score Calculation
  const totalQuestions = questions.length;
  let correctCount = 0;
  let wrongCount = 0;
  questions.forEach((q) => {
    const userAns = selectedAnswers[q.id];
    if (userAns === q.correctAnswer) {
      correctCount++;
    } else if (userAns) {
      wrongCount++;
    }
  });
  const unansweredCount = totalQuestions - Object.keys(selectedAnswers).length;
  const scorePercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const jambScaledScore = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const timeSpentSeconds = initialDuration - timeLeft;
  const timeSpentFormatted = `${Math.floor(timeSpentSeconds / 60)}m ${timeSpentSeconds % 60}s`;

  // Finalize & Calculate Results: Candidate finishes test and submits -> Now reveal all answers & derivations!
  const handleFinalizeExam = () => {
    setExamSubmitted(true);
    setIsTimerRunning(false);
    setShowSubmitConfirmModal(false);
    setShowResultsModal(true);

    // Automatically reveal all solutions and mark all as evaluated for post-exam review
    const allSolutions: Record<string, boolean> = {};
    const allSubmitted: Record<string, boolean> = {};
    questions.forEach((q) => {
      allSolutions[q.id] = true;
      allSubmitted[q.id] = true;
    });
    setShowSolution(allSolutions);
    setSubmittedQuestions(allSubmitted);
  };

  // Option Selection: Candidate picks an option (A, B, C, D)
  // In CBT Centers: candidate can freely change their answer among A, B, C, D before final submission.
  // The answer is NOT revealed or graded until final exam submission!
  const handleSelectOption = (opt: 'A' | 'B' | 'C' | 'D') => {
    if (examSubmitted) return;
    if (!currentQ) return;
    if (studyMode && submittedQuestions[currentQ.id]) return;

    setSelectedAnswers((prev) => ({
      ...prev,
      [currentQ.id]: opt,
    }));
  };

  // Clear Option: Allows candidate to deselect their choice (just like 'Clear' / 'R' key in JAMB CBT)
  const handleClearOption = () => {
    if (examSubmitted) return;
    if (!currentQ) return;
    if (studyMode && submittedQuestions[currentQ.id]) return;

    setSelectedAnswers((prev) => {
      const copy = { ...prev };
      delete copy[currentQ.id];
      return copy;
    });
  };

  // Submit Answer for the current question: Used specifically in Study Mode for instant checking
  const handleSubmitQuestionAnswer = () => {
    if (!currentQ) return;
    if (!selectedAnswers[currentQ.id]) return;

    setSubmittedQuestions((prev) => ({
      ...prev,
      [currentQ.id]: true,
    }));

    setShowSolution((prev) => ({
      ...prev,
      [currentQ.id]: true,
    }));
  };

  const handleToggleSolution = () => {
    if (!currentQ) return;
    if (!examSubmitted && !studyMode) {
      setShowDerivationAlert(true);
      setTimeout(() => setShowDerivationAlert(false), 5000);
      return;
    }
    setShowSolution((prev) => ({
      ...prev,
      [currentQ.id]: !prev[currentQ.id],
    }));
  };

  const handleResetExam = () => {
    setSelectedAnswers({});
    setSubmittedQuestions({});
    setShowSolution({});
    setExamSubmitted(false);
    setShowResultsModal(false);
    setCurrentIndex(0);
    const dur = questions.length * 60;
    setInitialDuration(dur);
    setTimeLeft(dur);
    setIsTimerRunning(true);
  };

  const handleClearAndStartFresh = () => {
    setSelectedAnswers({});
    setSubmittedQuestions({});
    setShowSolution({});
    setExamSubmitted(false);
    setShowResultsModal(false);
    setCurrentIndex(0);
    setIsTimerRunning(false);
    setAiQuestions([]);
    const dur = aiCount * 60;
    setInitialDuration(dur);
    setTimeLeft(dur);
    try {
      localStorage.removeItem(CBT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const questionCardRef = useRef<HTMLDivElement>(null);

  const handleNavigateQuestion = (newIndex: number) => {
    setCurrentIndex(newIndex);
    if (questionCardRef.current) {
      questionCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  // Generate 10, 20, or 40 questions with AI
  const handleGenerateAiExam = async (
    overrideCount?: number,
    overrideTopic?: string,
    overrideSubject?: string
  ) => {
    setIsGenerating(true);
    setGenerationError(null);

    const effectiveCount = overrideCount || aiCount;
    if (overrideCount && overrideCount !== aiCount) {
      setAiCount(overrideCount);
    }
    if (overrideTopic && overrideTopic !== aiTopic) {
      setAiTopic(overrideTopic);
    }
    const targetSubject = (
      overrideSubject !== undefined
        ? overrideSubject
        : isCustomSubject && customSubjectName.trim()
        ? customSubjectName.trim()
        : aiSubject
    ).trim() || 'Mathematics';

    const targetTopic = (
      overrideTopic !== undefined ? overrideTopic : aiTopic
    ).trim() || 'General Syllabus';

    const randomNonce = `${Date.now()}_${Math.floor(Math.random() * 100000)}_${Math.random().toString(36).substring(2, 7)}`;

    try {
      const storedKey = typeof localStorage !== 'undefined' ? localStorage.getItem('gemini_user_api_key') || '' : '';

      // 1. Direct browser call if user entered key
      if (storedKey) {
        try {
          const ai = new GoogleGenAI({ apiKey: storedKey });
          const batchCount = Math.ceil(effectiveCount / 10);
          const partDescriptions = [
            'Part 1: Key concepts, fundamental laws, definitions and primary formula applications',
            'Part 2: Direct calculations, standard problem types, value substitutions and units',
            'Part 3: Multi-step derivations, combined formulas, algebraic rearrangements and graphs',
            'Part 4: High-yield past examination problems, subtle distractors and comprehensive synthesis',
          ];

          const batchPromises = Array.from({ length: batchCount }, async (_, idx) => {
            const batchSize = Math.min(10, effectiveCount - idx * 10);
            const partFocus = partDescriptions[idx] || `Part ${idx + 1}: Core topic questions`;

            const promptText = `
You are SmartSolve AI, an expert examination tutor and university professor for ${examType} in ${targetSubject}.
Target Level / Class: ${levelClass}
Selected Difficulty: ${difficulty}
Topic / Formula / Scope: "${targetTopic}"
Section / Subtopic Focus: ${partFocus}
Uniqueness Nonce / Seed: ${randomNonce}_${idx}
Number of Questions in this section: Exactly ${batchSize}

CRITICAL RULES:
1. Generate EXACTLY ${batchSize} realistic, distinct multiple-choice questions for ${examType}. Do NOT repeat previous questions; provide a FRESH, UNIQUE test on "${targetTopic}".
2. Format all formulas, powers, fractions, and symbols using standard LaTeX notation ($...$, \\frac{a}{b}, \\sqrt{...}, x^2, \\text{₦}).
3. For Literature in English: test figures of speech (personification, oxymoron, paradox, metaphor), dramatic terms (soliloquy, aside, comic relief), and African/Non-African prose/poetry.
4. For Economics: test price elasticity, demand/supply functions, market equilibrium, cost/revenue, national income multiplier, inflation, and monetary/fiscal policy.
5. Every question must have exactly 4 plausible options labeled A, B, C, D with 1 unambiguous correct answer.
6. Keep step derivations concise (1-2 lines per step) and clear.

Respond with ONLY a valid JSON object matching this exact structure:
{
  "questions": [
    {
      "id": "q${idx * 10 + 1}",
      "question": "Question statement in LaTeX notation...",
      "options": {
        "A": "Option A text with math",
        "B": "Option B text with math",
        "C": "Option C text with math",
        "D": "Option D text with math"
      },
      "correctAnswer": "A",
      "givenValues": "Given values with units (e.g. m = 2 kg, v = 10 m/s)",
      "whatIsRequired": "Required quantity and symbol",
      "formula": "Governing formula in LaTeX",
      "substitution": "Formula with numbers plugged in",
      "steps": [
        "Given: ...",
        "Formula: ...",
        "Substitution: ...",
        "Calculation: ...",
        "Final: ..."
      ],
      "explanation": "Educational explanation of why Option A is the correct answer",
      "examTip": "Useful exam advice or common pitfall to avoid"
    }
  ]
}
`.trim();

            const candidateModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
            for (let i = 0; i < candidateModels.length; i++) {
              const model = candidateModels[i];
              try {
                const config: any = {
                  responseMimeType: 'application/json',
                };
                if (model === 'gemini-3.1-flash-lite') {
                  config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
                  config.temperature = 0.85;
                } else if (model === 'gemini-4-hydrogen') {
                  config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
                }
                const generatePromise = ai.models.generateContent({
                  model,
                  contents: [{ text: promptText }],
                  config,
                });
                const timeoutPromise = new Promise((_, reject) =>
                  setTimeout(() => reject(new Error('Batch timeout')), 20000)
                );
                const response = await Promise.race([generatePromise, timeoutPromise]) as any;

                const resultText = response.text?.trim() || '{}';
                const parsed = repairAndParseJson(resultText);
                return Array.isArray(parsed.questions) ? parsed.questions : [];
              } catch {
                if (i < candidateModels.length - 1) {
                  continue;
                }
                return [];
              }
            }
            return [];
          });

          const results = await Promise.all(batchPromises);
          const allQuestions = results.flat();

          if (allQuestions.length > 0) {
            let formatted = allQuestions.map((q: any, i: number) => ({
              ...q,
              id: `ai_${Date.now()}_${i + 1}`,
              subject: targetSubject,
              exam: examType,
              level: levelClass,
              difficulty: difficulty,
              topic: targetTopic,
              examYear: `${examType} (${levelClass}) AI Mock`,
            }));

            // Top up if any batch returned short using procedural topic generator
            while (formatted.length < effectiveCount) {
              const freshQ = generateProceduralQuestion(
                targetSubject,
                targetTopic,
                examType,
                levelClass,
                difficulty,
                formatted.length + 1
              );
              formatted.push(freshQ);
            }

            const guaranteedQuestions = formatted.slice(0, effectiveCount);
            setAiQuestions(guaranteedQuestions);
            setActiveMode('ai_exam');
            setSelectedAnswers({});
            setShowSolution({});
            setExamSubmitted(false);
            setShowResultsModal(false);
            setCurrentIndex(0);
            const duration = guaranteedQuestions.length * 60;
            setInitialDuration(duration);
            setTimeLeft(duration);
            setIsTimerRunning(true);
            return;
          }
        } catch (clientErr) {
          console.warn('Client direct generate fallback to server:', clientErr);
        }
      }

      // 2. Serverless API call
      const reqHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedKey) {
        reqHeaders['x-gemini-key'] = storedKey;
      }

      let response = await fetch(buildApiUrl('/api/solve'), {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          action: 'generate_questions',
          subject: targetSubject,
          exam: examType,
          level: levelClass,
          difficulty: difficulty,
          topic: targetTopic,
          count: effectiveCount,
          seed: randomNonce,
          nonce: randomNonce,
          apiKey: storedKey || undefined,
        }),
      });

      if (response.status === 404) {
        response = await fetch(buildApiUrl('/api/ai/solve'), {
          method: 'POST',
          headers: reqHeaders,
          body: JSON.stringify({
            action: 'generate_questions',
            subject: targetSubject,
            exam: examType,
            level: levelClass,
            difficulty: difficulty,
            topic: targetTopic,
            count: effectiveCount,
            seed: randomNonce,
            nonce: randomNonce,
            apiKey: storedKey || undefined,
          }),
        });
      }

      const resText = await response.text();
      let data: any = null;
      try {
        data = JSON.parse(resText);
      } catch {
        throw new Error('AI examination setter is currently unavailable. Please try again in a few moments.');
      }

      if (!response.ok || !data?.success || !data?.questions || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error(data?.error || 'Unable to generate questions right now. Please try again shortly.');
      }

      let formatted = data.questions.map((q: any, i: number) => ({
        ...q,
        id: `ai_${Date.now()}_${i + 1}`,
        subject: targetSubject,
        exam: examType,
        level: levelClass,
        difficulty: difficulty,
        topic: targetTopic,
        examYear: `${examType} (${levelClass}) AI Mock`,
      }));

      // Top up if short
      while (formatted.length < effectiveCount) {
        const freshQ = generateProceduralQuestion(
          targetSubject,
          targetTopic,
          examType,
          levelClass,
          difficulty,
          formatted.length + 1
        );
        formatted.push(freshQ);
      }

      const guaranteedQuestions = formatted.slice(0, effectiveCount);
      setAiQuestions(guaranteedQuestions);
      setActiveMode('ai_exam');
      setSelectedAnswers({});
      setSubmittedQuestions({});
      setShowSolution({});
      setExamSubmitted(false);
      setShowResultsModal(false);
      setCurrentIndex(0);
      const duration = guaranteedQuestions.length * 60;
      setInitialDuration(duration);
      setTimeLeft(duration);
      setIsTimerRunning(true);
    } catch (err: any) {
      console.warn('AI exam generation fell back to topic-specific procedural questions:', err);
      handleLoadInstantBank(effectiveCount, targetTopic, targetSubject);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLoadInstantBank = (
    overrideCount?: number,
    targetTopicOverride?: string,
    targetSubjectOverride?: string
  ) => {
    const targetCount = overrideCount || aiCount;
    const activeTargetSubject = (
      targetSubjectOverride !== undefined
        ? targetSubjectOverride
        : isCustomSubject && customSubjectName.trim()
        ? customSubjectName.trim()
        : aiSubject
    ).trim() || 'Mathematics';

    const activeTargetTopic = (targetTopicOverride || aiTopic).trim();

    // 1. Filter bank matches for this subject (case-insensitive with aliases)
    const subjectMatches = JAMB_QUESTIONS.filter((q) => {
      const qSub = (q.subject || '').toLowerCase();
      const sSub = activeTargetSubject.toLowerCase();
      return (
        qSub === sSub ||
        (sSub.includes('lit') && qSub.includes('lit')) ||
        (sSub.includes('econ') && qSub.includes('econ'))
      );
    });

    // 2. Prioritize exact or partial topic matches
    const topicMatches = subjectMatches.filter((q) =>
      activeTargetTopic && (
        q.topic.toLowerCase().includes(activeTargetTopic.toLowerCase()) ||
        activeTargetTopic.toLowerCase().includes(q.topic.toLowerCase())
      )
    );

    // 3. Shuffle pool randomly so pressing again produces DIFFERENT questions!
    const pool = (topicMatches.length > 0 ? topicMatches : subjectMatches)
      .slice()
      .sort(() => Math.random() - 0.5);

    let formatted: JambQuestion[] = [];
    let poolIdx = 0;

    while (formatted.length < targetCount) {
      if (pool.length > 0 && poolIdx < pool.length) {
        const base = pool[poolIdx % pool.length];
        formatted.push({
          ...base,
          id: `bank_${Date.now()}_${formatted.length + 1}_${Math.random().toString(36).substring(2, 6)}`,
          subject: activeTargetSubject,
          level: levelClass,
          difficulty: difficulty,
          topic: activeTargetTopic || base.topic,
          examYear: `${examType} Official Practice`,
        });
        poolIdx++;
      } else {
        // Procedurally synthesize a fresh question matching this exact topic and subject
        const freshQ = generateProceduralQuestion(
          activeTargetSubject,
          activeTargetTopic,
          examType,
          levelClass,
          difficulty,
          formatted.length + 1
        );
        formatted.push(freshQ);
      }
    }

    const guaranteedQuestions = formatted.slice(0, targetCount);
    setAiQuestions(guaranteedQuestions);
    setActiveMode('ai_exam');
    setSelectedAnswers({});
    setSubmittedQuestions({});
    setShowSolution({});
    setExamSubmitted(false);
    setShowResultsModal(false);
    setCurrentIndex(0);
    const duration = guaranteedQuestions.length * 60;
    setInitialDuration(duration);
    setTimeLeft(duration);
    setIsTimerRunning(true);
    setGenerationError(null);
  };

  // Performance Badge & Assessment Feedback
  const getPerformanceFeedback = (percent: number) => {
    if (percent >= 85) {
      return {
        badge: '🏆 Distinction & Top 1% Percentile',
        color: 'text-[#22C55E]',
        bg: 'bg-[#22C55E]/15 border-[#22C55E]/30',
        message: 'Outstanding mastery! You comfortably exceed the cutoff for top university programs (Medicine, Engineering, Computer Science, Law).',
      };
    }
    if (percent >= 70) {
      return {
        badge: '🌟 Very Good Standing',
        color: 'text-[#38BDF8]',
        bg: 'bg-[#38BDF8]/15 border-[#38BDF8]/30',
        message: 'Strong score! You meet the admission threshold for most prestigious university departments. Review missed questions below to aim for 90%+.',
      };
    }
    if (percent >= 50) {
      return {
        badge: '⚡ Credit Standing (Average)',
        color: 'text-[#F59E0B]',
        bg: 'bg-[#F59E0B]/15 border-[#F59E0B]/30',
        message: 'You passed, but you need more practice with speed, formula substitutions, and units. Carefully review the step-by-step derivations below.',
      };
    }
    return {
      badge: '📚 Needs Intensive Revision',
      color: 'text-[#EF4444]',
      bg: 'bg-[#EF4444]/15 border-[#EF4444]/30',
      message: 'Below the desired exam cutoff. Do not worry—read each question\'s step-by-step solution, write down the governing formulas, and retake the test!',
    };
  };

  const feedback = getPerformanceFeedback(scorePercent);

  // Filtered review questions
  const filteredQuestions = questions.filter((q) => {
    const isCorrect = selectedAnswers[q.id] === q.correctAnswer;
    if (resultsFilter === 'correct') return isCorrect;
    if (resultsFilter === 'wrong') return !isCorrect;
    return true;
  });

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Banner */}
      <div className="bg-[#0A0A0A] border border-[#27272A] rounded-3xl p-6 text-white shadow-2xl space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 sm:gap-4">
            <ExamHubCrestLogo size={72} className="shrink-0 drop-shadow-md mt-0.5" />
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#22C55E]">
                <span className="px-2.5 py-0.5 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/30 flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>{examType} · AI CBT Simulator</span>
                </span>
                <span className="text-[#A1A1AA]">
                  · 7 Subjects: Maths, Physics, Chem, Bio, English, Literature &amp; Economics
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight">
                Nigerian Exam CBT Simulator &amp; AI Setter
              </h2>
              <p className="text-xs sm:text-sm text-[#A1A1AA] max-w-2xl leading-relaxed">
                Set customized 40-question mock exams on any JAMB, JUPEB or WAEC subject or formula with AI, auto-calculate your final score, and review verified step-by-step derivations!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 self-end md:self-center">
            {examSubmitted ? (
              <button
                type="button"
                onClick={() => setShowResultsModal(true)}
                className="px-4 py-3 rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] text-black font-black text-xs sm:text-sm flex items-center gap-2 shadow-lg transition-all active:scale-95 cursor-pointer"
                title="Open Submit Review Room & Results Breakdown"
              >
                <Award className="w-4 h-4 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="text-[10px] uppercase tracking-wider font-extrabold opacity-80">
                    Submit Review Room
                  </div>
                  <div className="font-mono tabular-nums text-sm">
                    {correctCount}/{totalQuestions} ({scorePercent}%)
                  </div>
                </div>
              </button>
            ) : (
              <>
                <div className="bg-[#000000] p-2.5 sm:p-3 rounded-2xl border border-[#27272A] min-w-[125px] text-center space-y-1">
                  <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                    <Clock className="w-3 h-3 text-[#22C55E]" />
                    <span>CBT Timer</span>
                    {!isTimerRunning && (
                      <span className="text-[#F59E0B] font-black ml-0.5">PAUSED</span>
                    )}
                  </div>
                  <div
                    className={`text-lg sm:text-xl font-black font-mono tabular-nums ${
                      !isTimerRunning ? 'text-[#F59E0B]' : 'text-white'
                    }`}
                  >
                    {formatTimer(timeLeft)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsTimerRunning((prev) => !prev)}
                    className="w-full py-1 px-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-[10px] font-bold text-[#A1A1AA] hover:text-white border border-[#27272A] flex items-center justify-center gap-1 cursor-pointer transition-all"
                  >
                    {isTimerRunning ? (
                      <>
                        <Pause className="w-2.5 h-2.5 fill-current" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-2.5 h-2.5 fill-current" />
                        <span>Resume</span>
                      </>
                    )}
                  </button>
                </div>

                {questions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSubmitConfirmModal(true)}
                    className="px-4 py-3.5 rounded-2xl bg-[#EF4444]/20 hover:bg-[#EF4444]/30 text-[#EF4444] border border-[#EF4444]/40 font-black text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                    title="Submit exam and view results"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Submit</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Bottom Mode Switcher & Persistence Row */}
        <div className="pt-3 border-t border-[#27272A] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveMode('ai_exam')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeMode === 'ai_exam'
                  ? 'bg-[#22C55E] text-black shadow-lg'
                  : 'bg-[#18181B] text-[#A1A1AA] hover:text-white border border-[#27272A]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Exam Setter ({aiCount} Questions)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveMode('bank')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeMode === 'bank'
                  ? 'bg-[#22C55E] text-black shadow-lg'
                  : 'bg-[#18181B] text-[#A1A1AA] hover:text-white border border-[#27272A]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Standard Question Bank</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/25 text-[11px] font-semibold text-[#22C55E] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Session Auto-Saved</span>
            </span>
            {aiQuestions.length > 0 && (
              <button
                type="button"
                onClick={handleClearAndStartFresh}
                className="px-2.5 py-1 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-[11px] font-semibold text-[#A1A1AA] hover:text-white cursor-pointer transition-all"
              >
                Start Fresh
              </button>
            )}
          </div>
        </div>
      </div>

      {/* AI EXAM GENERATOR CONTROL CARD */}
      {activeMode === 'ai_exam' && (
        <div className="bg-[#0A0A0A] border border-[#27272A] rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#27272A]">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#22C55E]" />
              <h3 className="text-base font-bold text-white">Configure AI Examination Setter</h3>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#18181B] border border-[#27272A] text-[11px] font-medium text-[#A1A1AA]">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>Flow: Exam → Subject → Level → Topic → Difficulty → Count</span>
            </span>
          </div>

          {/* 1. Examination Target Selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-[#A1A1AA] flex items-center justify-between">
              <span>1. Examination Type</span>
              <span className="text-[11px] font-semibold text-[#22C55E]">JAMB (UTME) · WAEC · JUPEB</span>
            </label>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                { id: 'JAMB (UTME)', label: 'JAMB (UTME)', desc: 'UTME Syllabus & Standards', icon: GraduationCap },
                { id: 'WAEC', label: 'WAEC', desc: 'WASSCE Curriculum & Standards', icon: BookOpen },
                { id: 'JUPEB', label: 'JUPEB', desc: 'A-Level & Foundation Standards', icon: Layers },
                { id: 'University Practice', label: 'University Practice', desc: 'Undergraduate Standards', icon: Target },
              ].map((item) => {
                const Icon = item.icon;
                const isSelected = examType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleExamChange(item.id as any)}
                    className={`p-3 rounded-2xl text-left transition-all border cursor-pointer active:scale-95 ${
                      isSelected
                        ? 'bg-[#22C55E] border-[#22C55E] text-black font-bold shadow-lg'
                        : 'bg-[#000000] border-[#27272A] text-white hover:border-[#22C55E]/50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-black' : 'text-[#22C55E]'}`} />
                      <span className="text-xs font-black">{item.label}</span>
                    </div>
                    <p className={`text-[11px] mt-1 line-clamp-1 ${isSelected ? 'text-black/80 font-medium' : 'text-[#A1A1AA]'}`}>
                      {item.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Academic Level / Class Selection */}
          <div className="space-y-2.5 p-4 rounded-2xl bg-[#000000] border border-[#27272A]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#A1A1AA]">
                2.{' '}
                {examType === 'JUPEB'
                  ? 'JUPEB Academic Level (Scales Academic Depth & Rigor)'
                  : examType === 'WAEC'
                  ? 'WAEC Senior Secondary Level'
                  : examType === 'University Practice'
                  ? 'Course Duration & University Level'
                  : 'Candidate Status / Level'}
              </label>

              {examType === 'University Practice' && (
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#0A0A0A] border border-[#27272A]">
                  <span className="text-[10px] uppercase font-bold px-1.5 text-[#A1A1AA]">Length:</span>
                  {[
                    { years: 4, label: '4-Year' },
                    { years: 5, label: '5-Year' },
                    { years: 6, label: '6-Year' },
                  ].map((dur) => (
                    <button
                      key={dur.years}
                      type="button"
                      onClick={() => handleCourseDurationChange(dur.years)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        courseDuration === dur.years
                          ? 'bg-[#22C55E] text-black'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {dur.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {getLevelsForExam(examType, courseDuration).map((lvl) => {
                const isSelected = levelClass === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevelClass(lvl)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border active:scale-95 ${
                      isSelected
                        ? 'bg-[#22C55E] border-[#22C55E] text-black font-black'
                        : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stepped Selection Grid: Subject, Difficulty & Question Count */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* 3. Subject Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#A1A1AA]">3. Subject</label>
              <select
                value={isCustomSubject ? 'CUSTOM' : aiSubject}
                onChange={(e) => handleSubjectChange(e.target.value)}
                className="w-full p-2.5 bg-[#000000] border border-[#27272A] rounded-xl text-xs font-bold text-white focus:outline-none focus:border-[#22C55E]"
              >
                <option value="Mathematics">Mathematics</option>
                <option value="Physics">Physics</option>
                <option value="Chemistry">Chemistry</option>
                <option value="Biology">Biology</option>
                <option value="English">English Language</option>
                <option value="Literature">Literature in English</option>
                <option value="Economics">Economics</option>
                <option value="Government">Government</option>
                <option value="Commerce">Commerce</option>
                <option value="Accounting">Accounting / Principles of Accounts</option>
                <option value="Agricultural Science">Agricultural Science</option>
                <option value="Geography">Geography</option>
                <option value="Computer Studies">Computer Studies</option>
                <option value="CRS">CRS (Christian Religious Studies)</option>
                <option value="IRS">IRS (Islamic Religious Studies)</option>
                <option value="Civic Education">Civic Education</option>
                <option value="CUSTOM">Other Subject (Type Custom Subject Below)...</option>
              </select>
              {isCustomSubject && (
                <div className="pt-1.5">
                  <input
                    type="text"
                    value={customSubjectName}
                    onChange={(e) => setCustomSubjectName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleGenerateAiExam(undefined, aiTopic, customSubjectName);
                      }
                    }}
                    placeholder="Enter subject name (e.g. Further Maths, Anatomy)..."
                    className="w-full p-2.5 bg-[#000000] border border-[#27272A] rounded-xl text-xs font-bold text-white focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
              )}
            </div>

            {/* 4. Difficulty Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#A1A1AA] flex items-center justify-between">
                <span>4. Difficulty Level</span>
                <span className="text-[10px] text-[#71717A]">Tap to select</span>
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'Easy', label: 'Easy', desc: 'Basic principles & applications' },
                  { id: 'Medium', label: 'Medium', desc: 'Standard exam calculations' },
                  { id: 'Hard', label: 'Hard', desc: 'Deep reasoning & complex work' },
                ].map((diff) => {
                  const isSelected = difficulty === diff.id;
                  return (
                    <button
                      key={diff.id}
                      type="button"
                      onClick={() => setDifficulty(diff.id as any)}
                      title={diff.desc}
                      className={`py-2 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer border active:scale-95 text-center ${
                        isSelected
                          ? 'bg-[#22C55E] border-[#22C55E] text-black font-black'
                          : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {diff.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#71717A] pt-0.5">
                {difficulty === 'Easy' && 'Easy: Basic understanding and simple applications.'}
                {difficulty === 'Medium' && 'Medium: Standard examination questions requiring proper calculations.'}
                {difficulty === 'Hard' && 'Hard: Advanced questions requiring deeper reasoning and complex calculations.'}
              </p>
            </div>

            {/* 5. Number of Questions Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#A1A1AA] flex items-center justify-between">
                <span>5. Number of Questions</span>
                <span className="text-[10px] font-bold text-[#22C55E]">{aiCount} Qs Selected</span>
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {[5, 10, 20, 30, 40, 50].map((count) => {
                  const isSelected = !isCustomCount && aiCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => {
                        setIsCustomCount(false);
                        setAiCount(count);
                      }}
                      className={`py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border active:scale-95 text-center ${
                        isSelected
                          ? 'bg-[#22C55E] border-[#22C55E] text-black font-black'
                          : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {count}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomCount(true);
                    if (!customCountInput) setCustomCountInput(String(aiCount));
                  }}
                  className={`col-span-2 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border active:scale-95 text-center ${
                    isCustomCount
                      ? 'bg-[#22C55E] border-[#22C55E] text-black font-black'
                      : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  Custom
                </button>
              </div>
              {isCustomCount && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={customCountInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomCountInput(val);
                      const num = parseInt(val, 10);
                      if (!isNaN(num) && num > 0) {
                        setAiCount(Math.min(num, 50));
                      }
                    }}
                    placeholder="Enter number (1-50)"
                    className="w-full p-2 bg-[#000000] border border-[#27272A] rounded-xl text-xs font-bold text-white focus:outline-none focus:border-[#22C55E]"
                  />
                  <span className="text-[11px] text-[#71717A] whitespace-nowrap">Qs (max 50)</span>
                </div>
              )}
            </div>
          </div>

          {/* 6. Custom Topic & Area Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#A1A1AA]">6. Custom Topic, Subtopic or Specific Area</label>
              {aiTopic && (
                <button
                  type="button"
                  onClick={() => setAiTopic('')}
                  className="text-[11px] text-[#71717A] hover:text-white cursor-pointer hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleGenerateAiExam(undefined, aiTopic, effectiveSubject);
                  }
                }}
                placeholder="Enter any academic topic or subtopic (e.g. Projectiles, Calculus, Photosynthesis, Elasticity)..."
                className="flex-1 p-3 bg-[#000000] border border-[#27272A] rounded-xl text-sm text-white placeholder-[#71717A] focus:outline-none focus:border-[#22C55E]"
              />
              <button
                type="button"
                onClick={() => handleGenerateAiExam(undefined, aiTopic, effectiveSubject)}
                disabled={isGenerating}
                className="px-4 py-3 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-black font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 disabled:opacity-50 shrink-0 shadow-md"
                title="Generate fresh questions for this topic immediately"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Set Topic</span>
              </button>
            </div>
            <p className="text-[11px] text-[#71717A]">
              The AI generates examination-standard questions tailored to any syllabus topic you enter.
            </p>
          </div>

          {/* Quick Topic Chips */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
              <span className="font-bold text-white">Suggested Syllabus Topics (Optional):</span>
              <span>Tap any topic to load</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(topicPresets[effectiveSubject] || topicPresets[aiSubject] || topicPresets['Literature'] || []).map((preset) => {
                const isSelected = aiTopic === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAiTopic(preset)}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer active:scale-95 border ${
                      isSelected
                        ? 'bg-[#22C55E]/20 border-[#22C55E] text-[#22C55E] font-bold'
                        : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                    }`}
                    title={`Tap to select: ${preset}`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Row */}
          <div className="pt-3 flex flex-col md:flex-row items-center justify-between gap-3 border-t border-[#27272A]">
            <span className="text-xs text-[#A1A1AA]">
              {examType} · {effectiveSubject} ({levelClass}) · {difficulty} · {aiCount} Questions
            </span>
            <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full md:w-auto">
              <button
                type="button"
                onClick={() => handleLoadInstantBank(undefined, aiTopic, effectiveSubject)}
                className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#22C55E] border border-[#22C55E]/40 active:scale-95 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                title="Practice instantly from the Nigerian syllabus question bank"
              >
                <Zap className="w-4 h-4" />
                <span>⚡ Instant {aiCount}-Question Mock (0.2s)</span>
              </button>

              <button
                onClick={() => handleGenerateAiExam(undefined, aiTopic, effectiveSubject)}
                disabled={isGenerating}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] active:scale-95 disabled:opacity-50 text-black font-black text-xs sm:text-sm shadow-lg flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating {aiCount} Questions with AI...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate {aiCount} Questions with AI</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Error notice with Multi-Option Recovery */}
          {generationError && (
            <div className="p-4 sm:p-5 bg-[#EF4444]/15 border border-[#EF4444]/30 rounded-2xl text-xs text-[#EF4444] space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold leading-relaxed">{generationError}</p>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Choose an action below to start practicing immediately without delay:
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EF4444]/20 justify-end">
                {aiCount > 10 && (
                  <button
                    type="button"
                    onClick={() => handleGenerateAiExam(10)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 text-[#F59E0B] border border-[#F59E0B]/30 font-bold text-xs cursor-pointer whitespace-nowrap transition-all active:scale-95 flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Try 10 Questions (~3s)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleLoadInstantBank()}
                  className="px-3.5 py-1.5 rounded-xl bg-[#22C55E]/20 hover:bg-[#22C55E]/30 text-[#22C55E] border border-[#22C55E]/30 font-bold text-xs cursor-pointer whitespace-nowrap transition-all active:scale-95 flex items-center gap-1"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Practice Instant Syllabus Bank</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateAiExam()}
                  className="px-3.5 py-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-black font-bold text-xs cursor-pointer whitespace-nowrap transition-all active:scale-95"
                >
                  Retry Live AI
                </button>
                <button
                  type="button"
                  onClick={() => setGenerationError(null)}
                  className="px-3 py-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#A1A1AA] hover:text-white font-semibold text-xs cursor-pointer whitespace-nowrap transition-all"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STANDARD QUESTION BANK CONTROLS */}
      {activeMode === 'bank' && (
        <div className="bg-[#0A0A0A] border border-[#27272A] rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-[#27272A]">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#22C55E]" />
              <h3 className="text-base font-bold text-white">Official Nigerian Exam Question Bank</h3>
            </div>
            <span className="text-xs text-[#A1A1AA]">
              {questions.length} questions available in current filter
            </span>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-[#A1A1AA] flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>Filter by Subject:</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['All', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'English', 'Literature', 'Economics'] as const).map((subj) => {
                const count = subj === 'All'
                  ? JAMB_QUESTIONS.length
                  : JAMB_QUESTIONS.filter((q) => {
                      const qSub = (q.subject || '').toLowerCase();
                      const sSub = subj.toLowerCase();
                      return (
                        qSub === sSub ||
                        (sSub.includes('lit') && qSub.includes('lit')) ||
                        (sSub.includes('econ') && qSub.includes('econ'))
                      );
                    }).length;
                const isSelected = subjectFilter === subj;
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => {
                      setSubjectFilter(subj);
                      setCurrentIndex(0);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border active:scale-95 ${
                      isSelected
                        ? 'bg-[#22C55E] border-[#22C55E] text-black'
                        : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {subj === 'Literature' ? 'Literature in English' : subj} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* CBT 40-QUESTION PALETTE WORKSTATION GRID */}
      {questions.length > 0 && (
        <div className="bg-[#0A0A0A] border border-[#27272A] rounded-3xl p-4 sm:p-5 shadow-lg space-y-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2 border-b border-[#27272A]">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#22C55E]" />
              <span className="text-xs font-black uppercase tracking-wider text-white">
                Exam Question Palette ({questions.length} Questions Total)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#A1A1AA]">
              {examSubmitted && (
                <button
                  type="button"
                  onClick={() => setShowResultsModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#22C55E]/15 hover:bg-[#22C55E]/25 border border-[#22C55E]/40 text-[#22C55E] font-bold text-xs transition-all cursor-pointer active:scale-95"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Submit Review Room</span>
                </button>
              )}
              <span className="flex items-center gap-1">
                <span className={`w-2.5 h-2.5 rounded-full inline-block ${examSubmitted ? 'bg-[#22C55E]' : 'bg-[#38BDF8]'}`}></span>
                <span>{Object.keys(selectedAnswers).length} Answered</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#27272A] inline-block"></span>
                <span>{questions.length - Object.keys(selectedAnswers).length} Remaining</span>
              </span>
              <span className="flex items-center gap-1">
                <span className={`w-2.5 h-2.5 rounded-full ring-2 bg-[#000000] inline-block ${examSubmitted ? 'ring-[#22C55E]' : 'ring-[#38BDF8]'}`}></span>
                <span className="text-white font-semibold">Q{currentIndex + 1} Current</span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-1.5 sm:gap-2 max-h-44 overflow-y-auto pr-1">
            {questions.map((q, idx) => {
              const isAnswered = Boolean(selectedAnswers[q.id]);
              const isCurrent = idx === currentIndex;
              const isCorrect = selectedAnswers[q.id] === q.correctAnswer;

              let style = 'bg-[#18181B] text-[#A1A1AA] border border-[#27272A] hover:border-[#38BDF8]/50 hover:text-white';

              if (examSubmitted) {
                if (isCurrent) {
                  style = isCorrect
                    ? 'bg-[#22C55E] text-black font-black ring-2 ring-white scale-105'
                    : isAnswered
                    ? 'bg-[#EF4444] text-white font-black ring-2 ring-white scale-105'
                    : 'bg-[#27272A] text-white font-black ring-2 ring-[#22C55E] scale-105';
                } else if (isCorrect) {
                  style = 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40 font-bold';
                } else if (isAnswered) {
                  style = 'bg-[#EF4444]/20 text-[#EF4444] border border-[#EF4444]/40 font-bold';
                }
              } else {
                if (isCurrent) {
                  style = isAnswered
                    ? 'bg-[#38BDF8] text-black font-black ring-2 ring-white scale-105 shadow-md'
                    : 'bg-[#18181B] text-white font-black ring-2 ring-[#38BDF8] scale-105';
                } else if (isAnswered) {
                  style = 'bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40 font-bold';
                }
              }

              return (
                <button
                  key={`jump-${q.id || idx}-${idx}`}
                  type="button"
                  onClick={() => handleNavigateQuestion(idx)}
                  className={`h-8 sm:h-9 rounded-xl text-xs font-mono tabular-nums flex items-center justify-center transition-all cursor-pointer active:scale-95 ${style}`}
                  title={`Jump to Question ${idx + 1}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* CBT EXAM QUESTION CARD */}
      {currentQ ? (
        <div ref={questionCardRef} className="bg-[#0A0A0A] border border-[#27272A] rounded-3xl p-5 sm:p-7 shadow-xl space-y-6">
          {/* Question Header & Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#27272A]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-3 py-1 rounded-lg bg-[#18181B] border border-[#27272A] text-white font-mono tabular-nums text-xs font-bold">
                Question {currentIndex + 1} of {questions.length}
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-[#22C55E]/15 border border-[#22C55E]/30 text-[#22C55E] text-xs font-bold uppercase tracking-wider">
                {currentQ.subject}
              </span>
              {currentQ.level && (
                <span className="px-2 py-0.5 rounded-md bg-[#18181B] border border-[#27272A] text-[#A1A1AA] text-[11px] font-semibold">
                  {currentQ.level}
                </span>
              )}
              {currentQ.difficulty && (
                <span className="px-2 py-0.5 rounded-md bg-[#18181B] border border-[#F59E0B]/20 text-[#F59E0B] text-[11px] font-semibold">
                  {currentQ.difficulty}
                </span>
              )}
              {currentQ.topic && (
                <span className="text-xs text-[#A1A1AA] hidden md:inline truncate max-w-xs">
                  · {currentQ.topic}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!examSubmitted && (
                <button
                  type="button"
                  onClick={() => setIsTimerRunning((prev) => !prev)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-mono tabular-nums font-bold transition-all cursor-pointer active:scale-95 ${
                    isTimerRunning
                      ? 'bg-[#18181B] border-[#27272A] text-white hover:border-[#22C55E]'
                      : 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#F59E0B]'
                  }`}
                  title={isTimerRunning ? 'Click to Pause Exam Timer' : 'Click to Resume Exam Timer'}
                >
                  <Clock className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>{formatTimer(timeLeft)}</span>
                  <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-black/40 uppercase flex items-center gap-1">
                    {isTimerRunning ? (
                      <>
                        <Pause className="w-2.5 h-2.5 fill-current" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-2.5 h-2.5 fill-current" />
                        <span>Resume</span>
                      </>
                    )}
                  </span>
                </button>
              )}

              {examSubmitted && (
                <button
                  type="button"
                  onClick={() => setShowResultsModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-black text-xs font-black shadow-md active:scale-95 transition-all cursor-pointer"
                  title="Return to the Submit Review Room"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Submit Review Room</span>
                </button>
              )}

              <button
                onClick={() => setStudyMode((prev) => !prev)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  studyMode
                    ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
                    : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                }`}
                title="Toggle between full CBT Center simulation and instant Study Mode"
              >
                {studyMode ? '📖 Study Mode: ON' : '🎯 CBT Exam Mode'}
              </button>

              <button
                onClick={handleResetExam}
                className="p-1.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                title="Reset Exam"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Exam Paused Notice Banner */}
          {!isTimerRunning && !examSubmitted && (
            <div className="p-3 rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#F59E0B]">
              <div className="flex items-center gap-2">
                <Pause className="w-4 h-4 fill-current shrink-0" />
                <span>
                  <strong>Exam Timer Paused ({formatTimer(timeLeft)} left).</strong> Solve on paper or review your question calmly.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsTimerRunning(true)}
                className="px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md active:scale-95"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Resume Timer</span>
              </button>
            </div>
          )}

          {/* Question Statement in KaTeX */}
          <div className="text-base sm:text-lg text-white font-medium leading-relaxed py-1 formula-scroll-container">
            <MathRenderer content={currentQ.question} />
          </div>

          {/* Multiple Choice Options A, B, C, D */}
          {(() => {
            const isFinished = examSubmitted;
            const isStudyEvaluated = studyMode && Boolean(submittedQuestions[currentQ.id]);
            const shouldRevealAnswer = isFinished || isStudyEvaluated;

            return (
              <div className="space-y-3">
                <div className="space-y-2.5">
                  {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                    const optText = currentQ.options[opt];
                    const isSelected = userChoice === opt;
                    const isCorrectOption = opt === currentQ.correctAnswer;

                    let style = 'bg-[#000000] border-[#27272A] text-[#A1A1AA] hover:border-[#38BDF8] hover:text-white';

                    if (shouldRevealAnswer) {
                      if (isCorrectOption) {
                        style = 'bg-[#22C55E]/20 border-[#22C55E] text-white font-bold';
                      } else if (isSelected && !isCorrectOption) {
                        style = 'bg-[#EF4444]/20 border-[#EF4444] text-white font-bold';
                      } else {
                        style = 'bg-[#000000] border-[#27272A] text-[#71717A] opacity-60';
                      }
                    } else if (isSelected) {
                      style = 'bg-[#38BDF8]/15 border-[#38BDF8] text-white font-bold ring-2 ring-[#38BDF8]';
                    }

                    return (
                      <button
                        key={opt}
                        disabled={shouldRevealAnswer}
                        onClick={() => handleSelectOption(opt)}
                        className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all flex items-start gap-3 cursor-pointer min-w-0 ${style}`}
                      >
                        <span
                          className={`w-7 h-7 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                            shouldRevealAnswer
                              ? isCorrectOption
                                ? 'bg-[#22C55E] text-black'
                                : isSelected
                                ? 'bg-[#EF4444] text-white'
                                : 'bg-[#18181B] text-[#71717A]'
                              : isSelected
                              ? 'bg-[#38BDF8] text-black font-black'
                              : 'bg-[#18181B] text-[#A1A1AA]'
                          }`}
                        >
                          {opt}
                        </span>
                        <div className="pt-0.5 text-sm sm:text-base flex-1 min-w-0 overflow-x-auto touch-pan-x overscroll-x-contain formula-scroll-container">
                          <MathRenderer content={optText} />
                        </div>
                        {shouldRevealAnswer && isCorrectOption && (
                          <span className="text-xs font-bold text-[#22C55E] bg-[#22C55E]/20 px-2.5 py-0.5 rounded-md border border-[#22C55E]/30 shrink-0">
                            ✓ Correct Answer
                          </span>
                        )}
                        {shouldRevealAnswer && isSelected && !isCorrectOption && (
                          <span className="text-xs font-bold text-[#EF4444] bg-[#EF4444]/20 px-2.5 py-0.5 rounded-md border border-[#EF4444]/30 shrink-0">
                            ✕ Your Choice
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Candidate Selection Status & CBT Center Controls */}
                {!shouldRevealAnswer ? (
                  <div className="pt-1 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 p-3 rounded-2xl bg-[#000000] border border-[#27272A] text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          userChoice ? 'bg-[#38BDF8]' : 'bg-[#71717A]'
                        }`}
                      ></span>
                      <span className="text-[#A1A1AA]">
                        {userChoice ? (
                          <>
                            Candidate Choice:{' '}
                            <strong className="text-[#38BDF8]">Option {userChoice}</strong>. Answer recorded.
                          </>
                        ) : (
                          <span>Tap any option A, B, C, or D to select your answer.</span>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                      {userChoice && (
                        <button
                          type="button"
                          onClick={handleClearOption}
                          className="px-2.5 py-1 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-[11px] font-semibold text-[#A1A1AA] hover:text-white cursor-pointer transition-all active:scale-95"
                          title="Clear this answer (Leave question blank)"
                        >
                          Clear Choice
                        </button>
                      )}
                      {studyMode && (
                        <button
                          type="button"
                          disabled={!userChoice}
                          onClick={handleSubmitQuestionAnswer}
                          className="px-3 py-1 rounded-lg bg-[#22C55E]/20 hover:bg-[#22C55E]/30 border border-[#22C55E]/40 text-[11px] font-bold text-[#22C55E] cursor-pointer disabled:opacity-40 transition-all active:scale-95"
                        >
                          Check Answer Now
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div
                    className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs sm:text-sm ${
                      userChoice === currentQ.correctAnswer
                        ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
                        : 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#EF4444]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {userChoice === currentQ.correctAnswer ? (
                        <CheckCircle2 className="w-6 h-6 shrink-0" />
                      ) : (
                        <AlertCircle className="w-6 h-6 shrink-0" />
                      )}
                      <div>
                        <span className="font-bold text-sm sm:text-base block">
                          {userChoice === currentQ.correctAnswer
                            ? '✓ Correct Answer (+1 Mark)'
                            : `✕ Incorrect Choice! You chose Option ${userChoice || 'None (Skipped)'}. Correct answer is Option ${currentQ.correctAnswer}.`}
                        </span>
                        <span className="text-xs text-[#A1A1AA]">
                          Step-by-step mathematical derivation and verified solution are shown below.
                        </span>
                      </div>
                    </div>

                    {currentIndex < questions.length - 1 && (
                      <button
                        type="button"
                        onClick={() => handleNavigateQuestion(currentIndex + 1)}
                        className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-black font-bold text-xs shrink-0 cursor-pointer transition-all shadow-md active:scale-95"
                      >
                        Next Question →
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Derivation Alert Toast */}
          {showDerivationAlert && (
            <div className="p-3.5 rounded-2xl bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-xs text-[#38BDF8] flex items-start sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 shrink-0" />
                <span>
                  <strong>CBT Exam Mode Active:</strong> Just like at a CBT center, derivations and verified answers will show after you finish and click <strong>Submit Examination</strong>. (You can also toggle Study Mode above to check answers individually).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowDerivationAlert(false)}
                className="cursor-pointer shrink-0 opacity-75 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Action Row: Derivations, Ask AI Solver & Navigation */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-[#27272A]">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleToggleSolution}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 ${
                  isRevealed
                    ? 'bg-[#22C55E]/20 border-[#22C55E] text-[#22C55E]'
                    : 'bg-[#18181B] border-[#27272A] text-white hover:border-[#22C55E]'
                }`}
                title={
                  examSubmitted || studyMode
                    ? isRevealed
                      ? 'Hide AI Solution & Derivation'
                      : 'Show AI Solution & Derivation'
                    : 'Derivations unlock upon submitting exam'
                }
              >
                <Lightbulb className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>
                  {examSubmitted || studyMode
                    ? isRevealed
                      ? 'Hide Derivation'
                      : 'Show Derivation'
                    : 'Derivation (Submit to View)'}
                </span>
              </button>

              {onOpenInGemini && (
                <button
                  type="button"
                  onClick={() => {
                    const fullQ = `Please act as an intelligent personal tutor and solve this academic question independently:

EXAMINATION: ${examType}
ACADEMIC LEVEL: ${currentQ.level || levelClass}
SUBJECT: ${currentQ.subject}
TOPIC: ${currentQ.topic || aiTopic}
DIFFICULTY: ${currentQ.difficulty || difficulty}

QUESTION:
${currentQ.question}

OPTIONS:
A. ${currentQ.options.A}
B. ${currentQ.options.B}
C. ${currentQ.options.C}
D. ${currentQ.options.D}

TUTOR INSTRUCTIONS:
1. Understand the exact question and solve it independently.
2. State the verified correct answer clearly.
3. Show all governing formulas and scientific principles in standard LaTeX.
4. Explain why each step is performed and substitute values clearly.
5. Explain difficult concepts in simple student-friendly language.
6. Provide alternative solving methods, shortcuts, and exam tips.
7. Be ready for follow-up questions or requests for simpler explanations.`;
                    onOpenInGemini(fullQ, currentQ.subject);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#22C55E]/15 hover:bg-[#22C55E]/25 border border-[#22C55E]/30 text-xs font-bold text-[#22C55E] transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                  title="Attach this exact question to SciVerse AI Solver for interactive tutoring and step-by-step assistance"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ask AI Solver</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              {examSubmitted && (
                <button
                  type="button"
                  onClick={() => setShowResultsModal(true)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#22C55E]/15 hover:bg-[#22C55E]/25 text-[#22C55E] border border-[#22C55E]/40 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  title="Return to the Submit Review Room"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Review Room</span>
                </button>
              )}

              <button
                disabled={currentIndex === 0}
                onClick={() => handleNavigateQuestion(Math.max(0, currentIndex - 1))}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#18181B] text-white disabled:opacity-30 hover:bg-[#27272A] transition-colors cursor-pointer"
              >
                Prev
              </button>

              {currentIndex < questions.length - 1 ? (
                <>
                  <button
                    onClick={() => handleNavigateQuestion(Math.min(questions.length - 1, currentIndex + 1))}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-[#22C55E] hover:bg-[#16A34A] text-black transition-colors cursor-pointer"
                  >
                    Next
                  </button>
                  {!examSubmitted && (
                    <button
                      type="button"
                      onClick={() => setShowSubmitConfirmModal(true)}
                      className="px-3.5 py-2 rounded-xl text-xs font-black bg-[#EF4444]/20 hover:bg-[#EF4444]/30 text-[#EF4444] border border-[#EF4444]/40 flex items-center gap-1 cursor-pointer active:scale-95"
                      title="Submit examination and calculate results"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Submit</span>
                    </button>
                  )}
                </>
              ) : (
                !examSubmitted && (
                  <button
                    onClick={() => setShowSubmitConfirmModal(true)}
                    className="px-5 py-2.5 rounded-xl text-xs font-black bg-[#22C55E] hover:bg-[#16A34A] text-black flex items-center gap-1.5 shadow-lg transition-all cursor-pointer active:scale-95"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Submit Examination</span>
                  </button>
                )
              )}
            </div>
          </div>

          {/* AI Solution & Derivation Independent Section */}
          {isRevealed && (
            <div className="p-5 sm:p-6 bg-[#000000] border border-[#22C55E]/30 rounded-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#27272A]">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#22C55E]" />
                  <h4 className="text-sm font-black text-white uppercase tracking-wider">AI Solution &amp; Derivation</h4>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 rounded-lg bg-[#22C55E]/20 border border-[#22C55E]/40 text-xs font-black text-[#22C55E] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Correct Answer: Option {currentQ.correctAnswer}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleSolution}
                    className="px-2.5 py-1 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-xs font-semibold text-[#A1A1AA] hover:text-white cursor-pointer"
                    title="Hide Derivation"
                  >
                    Hide Derivation
                  </button>
                </div>
              </div>

              {/* 1. Correct Answer Display */}
              <div className="p-3 bg-[#0A0A0A] border border-[#27272A] rounded-xl flex items-start gap-3">
                <span className="w-7 h-7 rounded-lg bg-[#22C55E] text-black font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                  {currentQ.correctAnswer}
                </span>
                <div className="text-sm sm:text-base text-white font-medium flex-1 formula-scroll-container pt-0.5">
                  <MathRenderer content={currentQ.options[currentQ.correctAnswer]} />
                </div>
              </div>

              {/* 2. Governing Law & Formula */}
              {currentQ.formula && (
                <div className="p-3.5 bg-[#0A0A0A] border border-[#27272A] rounded-xl space-y-2">
                  <span className="text-xs font-bold text-[#22C55E] uppercase tracking-wider block">
                    Governing Law &amp; Formula:
                  </span>
                  <div className="text-base py-1 text-center formula-scroll-container text-white">
                    <MathRenderer content={currentQ.formula} displayMode={true} />
                  </div>
                  {currentQ.whyFormula && (
                    <div className="pt-2 border-t border-[#27272A] text-xs text-[#A1A1AA] leading-relaxed">
                      <span className="font-bold text-white">Why This Formula is Used: </span>
                      {currentQ.whyFormula}
                    </div>
                  )}
                </div>
              )}

              {/* 3. Problem Parameters & Given Values */}
              {(currentQ.givenValues || currentQ.whatIsRequired) && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#A1A1AA] uppercase tracking-wider block">
                    Given Values &amp; Target:
                  </span>
                  <div className="text-xs sm:text-sm font-mono p-2.5 bg-[#0A0A0A] border border-[#27272A] rounded-xl space-y-1 text-[#A1A1AA]">
                    {currentQ.givenValues && <div>Given: {currentQ.givenValues}</div>}
                    {currentQ.whatIsRequired && <div>Required: {currentQ.whatIsRequired}</div>}
                  </div>
                </div>
              )}

              {/* 4. Value Substitution */}
              {currentQ.substitution && (
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-[#A1A1AA] uppercase tracking-wider block">
                    Value Substitution:
                  </span>
                  <div className="text-sm sm:text-base py-1 text-center formula-scroll-container p-2.5 bg-[#0A0A0A] border border-[#27272A] rounded-xl text-white">
                    <MathRenderer content={currentQ.substitution} displayMode={true} />
                  </div>
                </div>
              )}

              {/* 5. Step-by-Step Calculations */}
              {currentQ.steps && currentQ.steps.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#A1A1AA] uppercase tracking-wider block">
                    Step-by-Step Calculations &amp; Scientific Reasoning:
                  </span>
                  <div className="space-y-1.5 p-3 bg-[#0A0A0A] border border-[#27272A] rounded-xl">
                    {currentQ.steps.map((st, i) => (
                      <div key={i} className="text-sm text-white py-0.5 formula-scroll-container flex items-start gap-2">
                        <span className="text-xs font-bold text-[#22C55E] mt-0.5 shrink-0">{i + 1}.</span>
                        <div className="flex-1 min-w-0">
                          <MathRenderer content={st} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 6. Clear Final Answer */}
              <div className="pt-2 pb-1 text-center formula-scroll-container">
                <div className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A0A0A] border-2 border-[#22C55E] text-sm sm:text-base text-white shadow-lg">
                  <span className="font-bold text-[#22C55E]">
                    Final Answer (Option {currentQ.correctAnswer}):
                  </span>
                  <div className="inline-block font-semibold">
                    <MathRenderer content={currentQ.options[currentQ.correctAnswer]} />
                  </div>
                </div>
              </div>

              {/* 7. Explanation & Exam Trap Tip */}
              {(currentQ.explanation || currentQ.examTip) && (
                <div className="p-3.5 bg-[#0A0A0A] border border-[#27272A] rounded-xl space-y-2 text-xs text-[#A1A1AA]">
                  {currentQ.explanation && (
                    <p className="leading-relaxed">
                      <span className="font-bold text-white">Explanation (Student-Friendly): </span>
                      {currentQ.explanation}
                    </p>
                  )}
                  {currentQ.examTip && (
                    <p className="leading-relaxed pt-1.5 border-t border-[#27272A]">
                      <span className="font-bold text-[#F59E0B]">Exam Trap &amp; Strategy Tip: </span>
                      {currentQ.examTip}
                    </p>
                  )}
                </div>
              )}

              {/* Bottom Quick Controls */}
              <div className="flex items-center justify-between pt-2 border-t border-[#27272A]">
                <button
                  type="button"
                  onClick={handleToggleSolution}
                  className="px-3 py-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-xs font-bold text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  Hide Derivation
                </button>
                {onOpenInGemini && (
                  <button
                    type="button"
                    onClick={() => {
                      const solverPrompt = `Please act as an intelligent personal tutor and explain this question in simpler terms or show alternative solving methods:\n\nQuestion: ${currentQ.question}\nCorrect Answer: Option ${currentQ.correctAnswer} (${currentQ.options[currentQ.correctAnswer]})\n\nPlease provide alternative solving shortcuts and a simpler explanation.`;
                      onOpenInGemini(solverPrompt, currentQ.subject);
                    }}
                    className="text-xs text-[#22C55E] hover:underline flex items-center gap-1 cursor-pointer font-bold"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ask AI Solver for Alternative Methods</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Quick Question Number Navigator */}
          <div className="pt-3 border-t border-[#27272A]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-[#A1A1AA] uppercase tracking-wider block">
                Question Navigator ({Object.keys(selectedAnswers).length}/{questions.length} Attempted)
              </span>
              {examSubmitted && (
                <button
                  type="button"
                  onClick={() => setShowResultsModal(true)}
                  className="px-2.5 py-1 rounded-lg bg-[#22C55E]/15 hover:bg-[#22C55E]/25 border border-[#22C55E]/40 text-[#22C55E] text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  title="Return to the Submit Review Room"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Submit Review Room</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
              {questions.map((_, i) => {
                const isAns = !!selectedAnswers[questions[i].id];
                const isCurr = i === currentIndex;
                const isCorrect = selectedAnswers[questions[i].id] === questions[i].correctAnswer;

                let btnStyle = 'bg-[#18181B] text-[#A1A1AA] hover:text-white border border-[#27272A]';
                if (examSubmitted) {
                  btnStyle = isCorrect
                    ? 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40'
                    : 'bg-[#EF4444]/20 text-[#EF4444] border border-[#EF4444]/40';
                } else if (isAns) {
                  btnStyle = 'bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40 font-bold';
                }

                return (
                  <button
                    key={i}
                    onClick={() => setCurrentIndex(i)}
                    className={`w-7 h-7 rounded-lg text-xs font-mono tabular-nums font-bold transition-all cursor-pointer ${
                      isCurr ? 'ring-2 ring-white scale-110' : ''
                    } ${btnStyle}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="p-8 text-center bg-[#0A0A0A] border border-[#27272A] rounded-3xl text-[#A1A1AA]">
          No questions available. Click above to generate 40 questions on your topic!
        </div>
      )}

      {/* CBT EXAM SUBMISSION CONFIRMATION MODAL */}
      {showSubmitConfirmModal && (
        <div className="fixed inset-0 z-[1100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0A0A0A] border border-[#27272A] rounded-3xl max-w-lg w-full p-6 sm:p-7 text-white shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#27272A] pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#F59E0B]/20 border border-[#F59E0B]/40 text-[#F59E0B] flex items-center justify-center shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black">Ready to Submit Examination?</h3>
                  <p className="text-xs text-[#A1A1AA]">Nigerian Exam CBT Simulator · Final Submission</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitConfirmModal(false)}
                className="p-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#A1A1AA] hover:text-white cursor-pointer"
                title="Cancel and continue test"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 bg-[#000000] border border-[#27272A] rounded-2xl text-center font-mono">
              <div className="p-2 bg-[#0A0A0A] rounded-xl border border-[#27272A]">
                <span className="text-[10px] text-[#A1A1AA] uppercase tracking-wider block font-sans">Answered</span>
                <span className="text-xl sm:text-2xl font-black text-[#38BDF8] tabular-nums">
                  {Object.keys(selectedAnswers).length} / {questions.length}
                </span>
              </div>
              <div className="p-2 bg-[#0A0A0A] rounded-xl border border-[#27272A]">
                <span className="text-[10px] text-[#A1A1AA] uppercase tracking-wider block font-sans">Remaining</span>
                <span className="text-xl sm:text-2xl font-black text-[#F59E0B] tabular-nums">
                  {questions.length - Object.keys(selectedAnswers).length}
                </span>
              </div>
            </div>

            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              {questions.length - Object.keys(selectedAnswers).length > 0 ? (
                <>
                  You have answered <strong className="text-[#38BDF8]">{Object.keys(selectedAnswers).length}</strong> questions and left <strong className="text-[#F59E0B]">{questions.length - Object.keys(selectedAnswers).length} unanswered</strong>.
                  Just like at a real CBT center, once you submit, your test ends and all verified answers, your final score, and step-by-step mathematical solutions will now be displayed.
                </>
              ) : (
                <>
                  You have answered <strong className="text-[#22C55E]">all {questions.length} questions</strong>!
                  Once you submit, your test will be finalized and all verified answers, your final score, and step-by-step mathematical solutions will now be displayed.
                </>
              )}
            </p>

            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 pt-2 border-t border-[#27272A]">
              <button
                type="button"
                onClick={() => setShowSubmitConfirmModal(false)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-xs font-bold text-white transition-all cursor-pointer"
              >
                Continue Exam (Go Back)
              </button>
              <button
                type="button"
                onClick={handleFinalizeExam}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-black text-xs font-black shadow-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Yes, Submit Examination</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMPREHENSIVE CBT EXAM RESULTS MODAL */}
      {showResultsModal && (
        <div className="fixed inset-0 z-[1100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#0A0A0A] border border-[#27272A] rounded-3xl max-w-2xl w-full p-6 sm:p-8 text-white shadow-2xl relative space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#27272A]">
              <button
                type="button"
                onClick={() => setShowResultsModal(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#22C55E]/15 hover:bg-[#22C55E]/25 border border-[#22C55E]/40 text-[#22C55E] text-xs font-bold transition-all cursor-pointer active:scale-95"
                title="Go back to question workstation"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Questions</span>
              </button>
              <span className="text-[11px] font-bold text-[#A1A1AA] uppercase tracking-wider hidden sm:inline">
                Submit &amp; Review Room
              </span>
              <button
                type="button"
                onClick={() => setShowResultsModal(false)}
                className="p-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#A1A1AA] hover:text-white cursor-pointer"
                title="Close Review Room"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-center space-y-2">
              <div className="flex justify-center mb-1">
                <ExamHubCrestLogo size={64} />
              </div>
              <h3 className="font-display text-2xl sm:text-3xl font-black">
                {examType} Examination Result
              </h3>
              <p className="text-xs sm:text-sm text-[#A1A1AA]">
                {aiSubject} · {aiTopic} ({totalQuestions} Questions)
              </p>
            </div>

            {/* Score Showcase Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-4 bg-[#000000] border border-[#27272A] rounded-2xl">
                <span className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-wider block">
                  Raw Score
                </span>
                <div className="text-2xl font-black text-white mt-1 font-mono tabular-nums">
                  {correctCount} / {totalQuestions}
                </div>
              </div>

              <div className="p-4 bg-[#000000] border border-[#27272A] rounded-2xl">
                <span className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-wider block">
                  Percentage
                </span>
                <div className="text-2xl font-black text-[#22C55E] mt-1 font-mono tabular-nums">
                  {scorePercent}%
                </div>
              </div>

              <div className="p-4 bg-[#000000] border border-[#27272A] rounded-2xl">
                <span className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-wider block">
                  JAMB Scaled
                </span>
                <div className="text-2xl font-black text-[#38BDF8] mt-1 font-mono tabular-nums">
                  {jambScaledScore} / 100
                </div>
              </div>

              <div className="p-4 bg-[#000000] border border-[#27272A] rounded-2xl">
                <span className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-wider block">
                  Time Taken
                </span>
                <div className="text-lg font-black text-white mt-2 font-mono tabular-nums">
                  {timeSpentFormatted}
                </div>
              </div>
            </div>

            {/* Performance Grade Banner */}
            <div className={`p-4 rounded-2xl border ${feedback.bg} space-y-1 text-left`}>
              <div className="flex items-center gap-2">
                <Flame className={`w-4 h-4 ${feedback.color}`} />
                <span className={`text-sm font-black ${feedback.color}`}>{feedback.badge}</span>
              </div>
              <p className="text-xs text-[#E4E4E7] leading-relaxed">
                {feedback.message}
              </p>
            </div>

            {/* Diagnostic Breakdown */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#A1A1AA] uppercase tracking-wider">
                  Diagnostic Breakdown
                </span>
                <div className="flex items-center gap-1 bg-[#18181B] p-1 rounded-xl border border-[#27272A] text-xs">
                  <button
                    onClick={() => setResultsFilter('all')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-all ${
                      resultsFilter === 'all' ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    All ({totalQuestions})
                  </button>
                  <button
                    onClick={() => setResultsFilter('wrong')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-all ${
                      resultsFilter === 'wrong' ? 'bg-[#EF4444] text-white' : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    Wrong ({wrongCount + unansweredCount})
                  </button>
                  <button
                    onClick={() => setResultsFilter('correct')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-all ${
                      resultsFilter === 'correct' ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    Correct ({correctCount})
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {filteredQuestions.map((q, idx) => {
                  const userAns = selectedAnswers[q.id];
                  const isCorrect = userAns === q.correctAnswer;
                  const originalIndex = questions.findIndex((item) => item.id === q.id);

                  return (
                    <div
                      key={`modal-q-${q.id || idx}-${idx}`}
                      onClick={() => {
                        setCurrentIndex(originalIndex);
                        setShowResultsModal(false);
                        setShowSolution((prev) => ({ ...prev, [q.id]: true }));
                      }}
                      className="p-3 bg-[#000000] border border-[#27272A] hover:border-[#22C55E] rounded-xl flex items-center justify-between text-xs cursor-pointer transition-all"
                    >
                      <div className="flex items-center gap-2.5 truncate flex-1 pr-2">
                        {isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
                        )}
                        <span className="font-bold text-white shrink-0">
                          Q{originalIndex + 1}:
                        </span>
                        <span className="text-[#A1A1AA] truncate">{q.question}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-bold px-2 py-0.5 rounded-md ${
                            isCorrect ? 'bg-[#22C55E]/20 text-[#22C55E]' : 'bg-[#EF4444]/20 text-[#EF4444]'
                          }`}
                        >
                          {userAns ? `Your: ${userAns} | Ans: ${q.correctAnswer}` : `Skipped | Ans: ${q.correctAnswer}`}
                        </span>
                        <ChevronRight className="w-4 h-4 text-[#71717A]" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[#27272A]">
              <button
                onClick={handleResetExam}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retake This Exam</span>
              </button>

              <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setShowResultsModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Questions</span>
                </button>
                <button
                  onClick={() => setShowResultsModal(false)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-black text-xs font-black shadow-lg flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  <Eye className="w-4 h-4" />
                  <span>Review All Derivations</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
