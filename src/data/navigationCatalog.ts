import type { LucideIcon } from 'lucide-react';
import {
  Calculator,
  FunctionSquare,
  Atom,
  Cpu,
  Scale,
  GraduationCap,
  MessageSquareCode,
  Sparkles,
  MessageSquare,
  TrendingUp,
  FlaskConical,
  Activity,
  Layers,
  BookOpen,
  Compass,
  Zap,
  Award,
  Eye,
  Gauge,
  BarChart2,
  FileText,
  PenTool,
  Box,
  Mic,
  ScanLine,
  HelpCircle,
  Microscope,
  SlidersHorizontal,
  Search,
  Dna,
  Sigma,
  Users,
  UserCheck,
  Globe,
  PawPrint,
  CalendarClock,
  FileCheck2,
  Navigation,
} from 'lucide-react';

export type ToolCategoryId =
  | 'core_ai'
  | 'gps_map'
  | 'solar_system'
  | 'animals_room'
  | 'calculators'
  | 'mathematics'
  | 'physics'
  | 'chemistry_bio'
  | 'exam_study';

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
}

export interface SmartSolveTool {
  id: string;
  i18nKey?: string;
  name: string;
  shortName: string;
  description: string;
  category: ToolCategoryId;
  icon: LucideIcon;
  keywords: string[];
  isStudio?: boolean;
}

export const TOOL_CATEGORIES: ToolCategoryMeta[] = [
  {
    id: 'core_ai',
    label: 'Core & AI Tutors',
    shortLabel: 'Core & AI',
    description: 'Scientific calculator, multimodal AI chat, step solver & voice/vision input',
    icon: Sparkles,
  },
  {
    id: 'gps_map',
    label: 'GPS & Navigation',
    shortLabel: 'GPS Map',
    description: 'Dedicated real-time GPS map, live speedometer, road routing & arrival clock',
    icon: Navigation,
  },
  {
    id: 'solar_system',
    label: 'Solar System 3D',
    shortLabel: 'Solar System',
    description: 'Dedicated interactive 3D Solar System with individual planet sections & physics',
    icon: Globe,
  },
  {
    id: 'animals_room',
    label: 'Animals Room',
    shortLabel: 'Animals Room',
    description: 'Dedicated Zoology Sanctuary for searching any animal species or subspecies worldwide',
    icon: PawPrint,
  },
  {
    id: 'calculators',
    label: 'Equations & Input',
    shortLabel: 'Equations',
    description: 'Algebra solvers, unit converters, LaTeX editor & formula sliders',
    icon: FunctionSquare,
  },
  {
    id: 'mathematics',
    label: 'Mathematics Labs',
    shortLabel: 'Math Labs',
    description: 'Calculus, 2D graphing, 3x3 matrices, statistics & revision cards',
    icon: TrendingUp,
  },
  {
    id: 'physics',
    label: 'Physics & Engineering',
    shortLabel: 'Physics',
    description: '3D physics WebGL studio, circuits, vectors, optics & thermodynamics',
    icon: Atom,
  },
  {
    id: 'chemistry_bio',
    label: 'Chemistry & Biology',
    shortLabel: 'Chem & Bio',
    description: 'Chemical stoichiometry, organic structures, titration, periodic table & 3D anatomy',
    icon: FlaskConical,
  },
  {
    id: 'exam_study',
    label: 'Exam Prep & Study',
    shortLabel: 'Exam Prep',
    description: 'JAMB/WAEC/JUPEB CBT drills, past papers, flashcards, study rooms & vault',
    icon: GraduationCap,
  },
];

export const SMARTSOLVE_TOOLS: SmartSolveTool[] = [
  // Core & AI Tutors
  {
    id: 'scientific',
    i18nKey: 'scientific',
    name: 'Scientific Calculator',
    shortName: 'Scientific',
    description: 'Full FX scientific calculator with step-by-step evaluation and memory',
    category: 'core_ai',
    icon: Calculator,
    keywords: ['calc', 'fx', 'trig', 'sin', 'cos', 'log', 'home'],
  },
  {
    id: 'ai_solver',
    i18nKey: 'ai_solver',
    name: 'AI Step Solver',
    shortName: 'AI Solver',
    description: 'Photo, text & diagram solver for Physics, Math, and Chemistry problems',
    category: 'core_ai',
    icon: Sparkles,
    keywords: ['ai', 'step', 'diagram', 'homework', 'solve', 'camera'],
  },
  {
    id: 'ai_chat',
    i18nKey: 'ai_chat',
    name: 'AI Chat Assistant',
    shortName: 'AI Chat',
    description: 'Multimodal tutor supporting voice notes, multiple images, code & STEM',
    category: 'core_ai',
    icon: MessageSquare,
    keywords: ['chat', 'assistant', 'voice', 'images', 'multimodal', 'tutor'],
  },
  {
    id: 'learn_topic',
    name: 'Learn Any Topic',
    shortName: 'Learn Topic',
    description: 'Structured masterclasses with formulas, SI units, diagrams & practice sets',
    category: 'core_ai',
    icon: GraduationCap,
    keywords: ['masterclass', 'lesson', 'explain', 'study', 'concept'],
  },
  {
    id: 'socratic_tutor',
    name: 'Socratic Tutor',
    shortName: 'Socratic',
    description: 'Guided coaching with progressive hints before showing the full answer',
    category: 'core_ai',
    icon: HelpCircle,
    keywords: ['hints', 'guided', 'coach', 'reasoning'],
    isStudio: true,
  },
  {
    id: 'document_tutor',
    name: 'Document Tutor',
    shortName: 'Doc Tutor',
    description: 'Upload PDFs or notes for chapter summaries, quizzes & cited Q&A',
    category: 'core_ai',
    icon: FileText,
    keywords: ['pdf', 'notes', 'upload', 'summary', 'reading'],
    isStudio: true,
  },
  {
    id: 'ai_whiteboard',
    name: 'AI Whiteboard',
    shortName: 'Whiteboard',
    description: 'Interactive chalkboard with step-by-step diagrams & board saving',
    category: 'core_ai',
    icon: PenTool,
    keywords: ['draw', 'board', 'sketch', 'chalkboard', 'canvas'],
    isStudio: true,
  },
  {
    id: 'voice_math',
    name: 'Voice-to-Math',
    shortName: 'Voice Math',
    description: 'Speak equations naturally, format to LaTeX, and solve instantly',
    category: 'core_ai',
    icon: Mic,
    keywords: ['speech', 'microphone', 'dictate', 'latex'],
    isStudio: true,
  },
  {
    id: 'handwriting',
    name: 'Handwriting OCR',
    shortName: 'Handwriting',
    description: 'Recognize handwritten fractions, integrals & powers from pad or photo',
    category: 'core_ai',
    icon: ScanLine,
    keywords: ['ocr', 'scan', 'write', 'stylus', 'pen'],
    isStudio: true,
  },

  // Calculators & Input
  {
    id: 'math',
    i18nKey: 'math_hub',
    name: 'Mathematics Hub',
    shortName: 'Math Hub',
    description: '19 built-in solvers: quadratics, logs, progressions, finance & geometry',
    category: 'calculators',
    icon: FunctionSquare,
    keywords: ['quadratic', 'linear', 'simultaneous', 'ap', 'gp', 'interest', 'binomial'],
  },
  {
    id: 'equation',
    i18nKey: 'equations',
    name: 'Equation Solver',
    shortName: 'Equations',
    description: 'Automatic algebraic solver with symbolic step-by-step working',
    category: 'calculators',
    icon: Cpu,
    keywords: ['algebra', 'roots', 'solve', 'x'],
  },
  {
    id: 'converter',
    i18nKey: 'converter',
    name: 'Unit Converter',
    shortName: 'Converter',
    description: '16 unit categories for SI, imperial, energy, pressure & data conversion',
    category: 'calculators',
    icon: Scale,
    keywords: ['units', 'si', 'meters', 'joules', 'pressure', 'mass', 'temperature'],
  },
  {
    id: 'equation_editor',
    name: 'Equation Editor',
    shortName: 'LaTeX Editor',
    description: 'Visual LaTeX keyboard for fractions, integrals, matrices & Greek symbols',
    category: 'calculators',
    icon: Sigma,
    keywords: ['latex', 'keyboard', 'symbols', 'type', 'typeset'],
    isStudio: true,
  },
  {
    id: 'smart_input',
    i18nKey: 'smart_input',
    name: 'Smart Input',
    shortName: 'Smart Input',
    description: 'Natural language math & physics parser for word problems',
    category: 'calculators',
    icon: MessageSquareCode,
    keywords: ['natural language', 'parser', 'word problem'],
  },
  {
    id: 'formula_explorer',
    name: 'Formula Explorer',
    shortName: 'Formula Lab',
    description: 'Interactive variable sliders with live response curves & sensitivity',
    category: 'calculators',
    icon: SlidersHorizontal,
    keywords: ['sliders', 'relationships', 'variables', 'sensitivity'],
    isStudio: true,
  },

  // Mathematics Labs
  {
    id: 'calculus_lab',
    name: 'Calculus Lab',
    shortName: 'Calculus',
    description: 'Offline symbolic derivatives, tangent lines, Riemann area & limits',
    category: 'mathematics',
    icon: TrendingUp,
    keywords: ['derivative', 'integral', 'riemann', 'tangent', 'limit'],
    isStudio: true,
  },
  {
    id: 'grapher',
    i18nKey: 'grapher',
    name: '2D Grapher',
    shortName: '2D Grapher',
    description: 'Plot functions, inspect roots, derivatives & trig curves interactively',
    category: 'mathematics',
    icon: TrendingUp,
    keywords: ['plot', 'chart', 'curve', 'axes', 'function'],
  },
  {
    id: 'matrix',
    i18nKey: 'matrix',
    name: 'Matrix Lab',
    shortName: 'Matrix Lab',
    description: '2x2 & 3x3 determinants, minors, inverses & 3-variable Gaussian solver',
    category: 'mathematics',
    icon: Cpu,
    keywords: ['determinant', 'inverse', 'gauss', 'linear system'],
  },
  {
    id: 'statistics',
    i18nKey: 'statistics',
    name: 'Stats & Ogive Lab',
    shortName: 'Stats & Ogive',
    description: 'Grouped frequency tables, cumulative Ogive curve, quartiles & Z-score',
    category: 'mathematics',
    icon: BarChart2,
    keywords: ['mean', 'median', 'variance', 'ogive', 'normal', 'z-score'],
  },
  {
    id: 'revision',
    i18nKey: 'revision',
    name: 'Cheat-Sheets',
    shortName: 'Cheat-Sheets',
    description: 'Printable 1-page formula summary sheets with SI units & exam pitfalls',
    category: 'mathematics',
    icon: BookOpen,
    keywords: ['pdf', 'print', 'summary', 'reference'],
  },

  // Physics & Engineering
  {
    id: 'physics',
    i18nKey: 'physics_hub',
    name: 'Physics Formula Hub',
    shortName: 'Physics Hub',
    description: '44 physics formulas across mechanics, waves, E&M, optics & thermal',
    category: 'physics',
    icon: Atom,
    keywords: ['kinematics', 'newton', 'ohm', 'energy', 'momentum', 'waves'],
  },
  {
    id: 'physics_3d',
    name: '3D Physics Studio',
    shortName: '3D Physics',
    description: 'Interactive WebGL 3D simulations for projectile, gravity, waves & fields',
    category: 'physics',
    icon: Box,
    keywords: ['webgl', '3d', 'simulation', 'projectile', 'orbit', 'waves'],
    isStudio: true,
  },
  {
    id: 'solar_system',
    name: '3D Solar System',
    shortName: 'Solar System',
    description: 'Photorealistic 3D Solar System with dedicated planet sections, moons, rings & physics',
    category: 'solar_system',
    icon: Globe,
    keywords: ['planet', 'planets', 'sun', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'space', 'astronomy', '3d', 'orbit'],
    isStudio: true,
  },
  {
    id: 'animals_room',
    name: 'Animals & Subspecies Room',
    shortName: 'Animals Room',
    description: 'Search any animal species or subspecies worldwide for full taxonomy, habitat & conservation dossiers',
    category: 'animals_room',
    icon: PawPrint,
    keywords: ['animal', 'animals', 'subspecies', 'zoology', 'wildlife', 'tiger', 'wolf', 'leopard', 'bird', 'shark', 'taxonomy', 'species', 'mammal', 'reptile'],
    isStudio: true,
  },
  {
    id: 'physics_sim',
    i18nKey: 'physics_sim',
    name: 'Physics Lab 2D',
    shortName: 'Physics Lab',
    description: 'Real-time projectile motion, pendulum & kinetic/potential energy graphs',
    category: 'physics',
    icon: Activity,
    keywords: ['pendulum', 'projectile', 'energy', 'motion'],
  },
  {
    id: 'vectors',
    i18nKey: 'vectors',
    name: 'Vector & Force Lab',
    shortName: 'Vector Lab',
    description: 'Vector addition, Fx/Fy resolution, resultant, equilibrant & inclined plane',
    category: 'physics',
    icon: Compass,
    keywords: ['forces', 'resultant', 'inclined', 'components', 'polygon'],
  },
  {
    id: 'circuits',
    i18nKey: 'circuits',
    name: 'DC Circuit Lab',
    shortName: 'Circuit Lab',
    description: 'Series & parallel resistors, EMF, internal resistance & live multimeter',
    category: 'physics',
    icon: Zap,
    keywords: ['ohm', 'resistor', 'voltage', 'current', 'emf'],
  },
  {
    id: 'optics',
    i18nKey: 'optics',
    name: 'Optics & Ray Lab',
    shortName: 'Optics Lab',
    description: 'Lenses, mirrors, Snell’s law refraction, critical angle & TIR tracer',
    category: 'physics',
    icon: Eye,
    keywords: ['lens', 'mirror', 'refraction', 'snell', 'ray'],
  },
  {
    id: 'gas_laws',
    i18nKey: 'gas_laws',
    name: 'Kinetic Gas Lab',
    shortName: 'Gas Lab',
    description: 'Boyle, Charles & ideal gas PV=nRT piston chamber with bouncing particles',
    category: 'physics',
    icon: Gauge,
    keywords: ['pv=nrt', 'boyle', 'charles', 'pressure', 'thermo'],
  },
  {
    id: 'logic_gates',
    name: 'Digital Logic Lab',
    shortName: 'Logic Gates',
    description: 'Interactive AND/OR/XOR/NAND gates, adders, truth tables & binary/hex converter',
    category: 'physics',
    icon: Cpu,
    keywords: ['logic gates', 'binary', 'hex', 'truth table', 'adder', 'boolean', 'computer science'],
    isStudio: true,
  },
  {
    id: 'gps_map',
    name: 'Live GPS Map & Navigator',
    shortName: 'GPS Map',
    description: 'Real-time GPS coordinates, live speedometer, road routing & accurate arrival time',
    category: 'gps_map',
    icon: Navigation,
    keywords: ['gps', 'map', 'google maps', 'location', 'coordinates', 'directions', 'route', 'navigation', 'speedometer', 'eta', 'arrival', 'traffic', 'geography'],
    isStudio: true,
  },

  // Chemistry & Biology
  {
    id: 'chem_balancer',
    i18nKey: 'chemistry_solver',
    name: 'Chemistry Solver',
    shortName: 'Chem Solver',
    description: '5-step stoichiometry, empirical formula, ICE tables & equation balancer',
    category: 'chemistry_bio',
    icon: FlaskConical,
    keywords: ['stoichiometry', 'balance', 'moles', 'ice table', 'electrochemistry'],
  },
  {
    id: 'periodic_table',
    i18nKey: 'periodic_table',
    name: 'Periodic Table',
    shortName: 'Periodic Table',
    description: 'Interactive elements explorer, molar mass & % composition calculator',
    category: 'chemistry_bio',
    icon: FlaskConical,
    keywords: ['elements', 'molar mass', 'atomic', 'chemistry'],
  },
  {
    id: 'organic',
    i18nKey: 'organic',
    name: 'Organic Chem Lab',
    shortName: 'Organic Chem',
    description: 'Lewis & skeletal structures, IUPAC naming, alkanes, alkenes & esters',
    category: 'chemistry_bio',
    icon: FlaskConical,
    keywords: ['iupac', 'alkane', 'alkene', 'ester', 'isomer', 'molecule'],
  },
  {
    id: 'titration',
    i18nKey: 'titration',
    name: 'Titration & pH Lab',
    shortName: 'Titration Lab',
    description: 'Burette volumetric analysis, indicator color changes & CA·VA/CB·VB solver',
    category: 'chemistry_bio',
    icon: FlaskConical,
    keywords: ['acid', 'base', 'ph', 'burette', 'phenolphthalein'],
  },
  {
    id: 'biology_lab',
    name: '3D Biology Lab',
    shortName: 'Biology Lab',
    description: '12 interactive 3D anatomy & cell models including full human body anatomy',
    category: 'chemistry_bio',
    icon: Dna,
    keywords: ['anatomy', 'human body', 'skeleton', 'heart', 'lung', 'cell', 'neuron', 'nephron'],
    isStudio: true,
  },
  {
    id: 'scientific_research',
    name: 'Research Mode',
    shortName: 'Research',
    description: 'Explore laws, experiments & consensus vs frontier science questions',
    category: 'chemistry_bio',
    icon: Microscope,
    keywords: ['laws', 'experiments', 'theory', 'evidence'],
    isStudio: true,
  },

  // Exam Prep & Study Tools
  {
    id: 'jamb',
    i18nKey: 'exam_prep',
    name: 'JAMB / WAEC CBT',
    shortName: 'JAMB / WAEC',
    description: 'Timed CBT exam simulator across Chemistry, Physics & Mathematics',
    category: 'exam_study',
    icon: GraduationCap,
    keywords: ['cbt', 'exam', 'mock', 'waec', 'jamb', 'jupeb'],
  },
  {
    id: 'past_questions',
    name: 'Past Questions',
    shortName: 'Past Papers',
    description: 'Filter verified JAMB, WAEC & JUPEB past questions & build drills',
    category: 'exam_study',
    icon: Search,
    keywords: ['archive', 'past', 'drill', 'questions'],
    isStudio: true,
  },
  {
    id: 'diagnostics',
    i18nKey: 'diagnostics',
    name: 'Exam Radar',
    shortName: 'Exam Radar',
    description: 'Mastery radar across Physics, Math & Chemistry with weak-topic alerts',
    category: 'exam_study',
    icon: Award,
    keywords: ['radar', 'readiness', 'analytics', 'weakness'],
  },
  {
    id: 'flashcards',
    i18nKey: 'flashcards',
    name: 'Formula Flashcards',
    shortName: 'Flashcards',
    description: 'Interactive memory flashcards with mastery tracking & exam tips',
    category: 'exam_study',
    icon: Layers,
    keywords: ['memory', 'cards', 'review', 'spaced'],
  },
  {
    id: 'notebook',
    i18nKey: 'notebook',
    name: 'My Formulas',
    shortName: 'My Formulas',
    description: 'Save custom formulas with live variable sliders & offline persistence',
    category: 'exam_study',
    icon: BookOpen,
    keywords: ['custom', 'notes', 'notebook', 'saved'],
  },
  {
    id: 'study_rooms',
    name: 'Study Rooms',
    shortName: 'Study Rooms',
    description: 'Collaborative live quiz battles, synced whiteboards & peer study',
    category: 'exam_study',
    icon: Users,
    keywords: ['multiplayer', 'quiz', 'collaborate', 'room'],
    isStudio: true,
  },
  {
    id: 'theory_grader',
    name: 'Theory Script Grader',
    shortName: 'Theory Grader',
    description: 'WAEC & University theory marking-scheme scorer for typed or handwritten scripts',
    category: 'exam_study',
    icon: FileCheck2,
    keywords: ['waec', 'theory', 'essay', 'marking scheme', 'grade', 'handwritten', 'jupeb'],
    isStudio: true,
  },
  {
    id: 'study_planner',
    name: 'Study Planner & Challenge',
    shortName: 'Study Planner',
    description: 'Exam countdown, smart weak-topic study tasks & daily 3-question STEM sprint',
    category: 'exam_study',
    icon: CalendarClock,
    keywords: ['countdown', 'planner', 'schedule', 'daily challenge', 'streak', 'jamb', 'waec'],
    isStudio: true,
  },
  {
    id: 'profile',
    name: 'Profile & Vault',
    shortName: 'Profile',
    description: 'Protected student profile, synced history & private study vault',
    category: 'exam_study',
    icon: UserCheck,
    keywords: ['account', 'vault', 'profile', 'google'],
  },
];

export const VALID_TAB_IDS = SMARTSOLVE_TOOLS.map((t) => t.id);

export const STUDIO_TAB_IDS = new Set(
  SMARTSOLVE_TOOLS.filter((t) => t.isStudio).map((t) => t.id)
);

export const QUICK_PIN_DEFAULTS = ['scientific', 'ai_solver', 'ai_chat', 'gps_map', 'solar_system', 'learn_topic'];

export const getToolById = (id: string): SmartSolveTool | undefined =>
  SMARTSOLVE_TOOLS.find((t) => t.id === id);

export const getCategoryMeta = (categoryId: ToolCategoryId): ToolCategoryMeta | undefined =>
  TOOL_CATEGORIES.find((c) => c.id === categoryId);

export const getLocalizedToolName = (
  tool: SmartSolveTool,
  t: (key: string, fallback?: string) => string
): string => {
  if (tool.i18nKey) {
    return t(tool.i18nKey, tool.shortName);
  }
  return tool.shortName;
};
