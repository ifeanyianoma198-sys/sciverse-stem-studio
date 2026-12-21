import React, { useState } from 'react';
import {
  Orbit,
  PawPrint,
  Dna,
  Box,
  TrendingUp,
  Layers,
  ChevronRight,
  ChevronDown,
  Zap,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Trophy,
  Terminal,
  Navigation,
  Atom,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

interface StemArcadePanelProps {
  onNavigateTab?: (tab: string) => void;
  compactMobile?: boolean;
}

interface QuickChallenge {
  id: string;
  domain: string;
  targetTab: string;
  targetLabel: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const QUICK_CHALLENGES: QuickChallenge[] = [
  {
    id: 'space-venus',
    domain: 'Astronomy',
    targetTab: 'solar_system',
    targetLabel: 'Open 3D Solar System',
    question: 'Which planet in our Solar System rotates so slowly backwards that its sidereal day is longer than its orbital year?',
    options: ['Mercury', 'Venus', 'Mars', 'Uranus'],
    correctIndex: 1,
    explanation: 'Venus takes ~243 Earth days to rotate once clockwise (retrograde), while orbiting the Sun in 224.7 Earth days.',
  },
  {
    id: 'bio-heart',
    domain: 'Human Anatomy',
    targetTab: 'biology_lab',
    targetLabel: 'Inspect 3D Heart',
    question: 'Why does the left ventricle have a muscular wall roughly three times thicker than the right ventricle?',
    options: [
      'It stores extra oxygenated plasma',
      'It pumps blood through the high-resistance systemic circuit',
      'It receives blood directly from the vena cava',
      'It contains faster pacemaker nodes',
    ],
    correctIndex: 1,
    explanation: 'The right ventricle pumps a short distance to the lungs, whereas the left ventricle drives blood around the entire body.',
  },
  {
    id: 'zoo-elephant',
    domain: 'Zoology',
    targetTab: 'animals_room',
    targetLabel: 'Explore Animals Room',
    question: 'How can African elephants detect distant herd calls or storms from several kilometers away?',
    options: [
      'Ultrasonic echolocation clicks',
      'Infrasonic waves felt through sensitive footpads',
      'Magnetoreception crystals in tusks',
      'Electroreceptors along the trunk',
    ],
    correctIndex: 1,
    explanation: 'Elephants produce low-frequency infrasound (14–24 Hz) that travels through air and ground and is sensed via cushion-like footpads.',
  },
  {
    id: 'phys-proj',
    domain: 'Physics',
    targetTab: 'physics_3d',
    targetLabel: 'Launch 3D Physics',
    question: 'On flat ground without air drag, which launch angle gives maximum horizontal range for a projectile?',
    options: ['30°', '45°', '60°', '75°'],
    correctIndex: 1,
    explanation: 'Range R = v² sin(2θ) / g peaks when sin(2θ) = 1, which occurs at 2θ = 90° → θ = 45°.',
  },
  {
    id: 'math-trig',
    domain: 'Mathematics',
    targetTab: 'grapher',
    targetLabel: 'Plot on 2D Grapher',
    question: 'What is the exact value of sin²(37°) + cos²(37°)?',
    options: ['0', '0.5', '1', '√2'],
    correctIndex: 2,
    explanation: 'By the Pythagorean trigonometric identity, sin²θ + cos²θ = 1 for every real angle θ.',
  },
  {
    id: 'chem-ph',
    domain: 'Chemistry',
    targetTab: 'titration',
    targetLabel: 'Open Titration Lab',
    question: 'A solution has pH 3 compared to pure water at pH 7. How many times more concentrated are its H⁺ ions?',
    options: ['4 times', '40 times', '1,000 times', '10,000 times'],
    correctIndex: 3,
    explanation: 'Every step of 1 on the logarithmic pH scale is a 10× factor: 10^(7−3) = 10⁴ = 10,000× more acidic.',
  },
  {
    id: 'zoo-octopus',
    domain: 'Marine Zoology',
    targetTab: 'animals_room',
    targetLabel: 'Search Octopus',
    question: 'How many hearts pump blue copper-rich blood inside a common octopus?',
    options: ['1 heart', '2 hearts', '3 hearts', '4 hearts'],
    correctIndex: 2,
    explanation: 'Octopuses have two branchial hearts pumping blood across the gills plus one systemic heart circulating blood to the body.',
  },
  {
    id: 'bio-nephron',
    domain: 'Physiology',
    targetTab: 'biology_lab',
    targetLabel: 'Open 3D Nephron',
    question: 'Where inside the kidney nephron does high-pressure ultrafiltration push water and small solutes out of blood plasma?',
    options: [
      'Collecting duct',
      'Glomerulus & Bowman capsule',
      'Loop of Henle ascending limb',
      'Distal convoluted tubule',
    ],
    correctIndex: 1,
    explanation: 'The wider afferent arteriole and narrower efferent arteriole create hydrostatic filtration pressure inside the glomerulus.',
  },
  {
    id: 'gps-speed',
    domain: 'Navigation Math',
    targetTab: 'gps_map',
    targetLabel: 'Open Live GPS Map',
    question: 'If your remaining road distance is 45 km and your rolling moving speed is 60 km/h, how much journey time remains?',
    options: ['30 minutes', '45 minutes', '60 minutes', '75 minutes'],
    correctIndex: 1,
    explanation: 'Remaining time equals distance divided by speed: 45 km ÷ 60 km/h = 0.75 hours = 45 minutes.',
  },
];

interface StudioTile {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  iconColorClass: string;
}

const INTERACTIVE_TILES: StudioTile[] = [
  {
    id: 'gps_map',
    title: 'Live GPS Map',
    subtitle: 'Speed, routes & ETA',
    icon: Navigation,
    accentClass: 'bg-emerald-500/12 border-emerald-500/30',
    iconColorClass: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'animals_room',
    title: 'Animals & Atlas',
    subtitle: 'Species, audio & range',
    icon: PawPrint,
    accentClass: 'bg-teal-500/12 border-teal-500/30',
    iconColorClass: 'text-teal-600 dark:text-teal-400',
  },
  {
    id: 'solar_system',
    title: '3D Solar System',
    subtitle: 'Planets, rings & orbits',
    icon: Orbit,
    accentClass: 'bg-amber-500/12 border-amber-500/30',
    iconColorClass: 'text-amber-500 dark:text-amber-400',
  },
  {
    id: 'biology_lab',
    title: '3D Human & Bio Lab',
    subtitle: 'Organs, cells & quizzes',
    icon: Dna,
    accentClass: 'bg-rose-500/12 border-rose-500/30',
    iconColorClass: 'text-rose-600 dark:text-rose-400',
  },
  {
    id: 'physics_3d',
    title: '3D Physics Sandbox',
    subtitle: 'Projectiles & fields',
    icon: Box,
    accentClass: 'bg-sky-500/12 border-sky-500/30',
    iconColorClass: 'text-sky-600 dark:text-sky-400',
  },
  {
    id: 'grapher',
    title: '2D Curve Grapher',
    subtitle: 'Plot & inspect functions',
    icon: TrendingUp,
    accentClass: 'bg-violet-500/12 border-violet-500/30',
    iconColorClass: 'text-violet-600 dark:text-violet-400',
  },
  {
    id: 'periodic_table',
    title: 'Periodic Table',
    subtitle: 'Elements & molar mass',
    icon: Atom,
    accentClass: 'bg-indigo-500/12 border-indigo-500/30',
    iconColorClass: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'flashcards',
    title: 'Memory Flashcards',
    subtitle: 'Flip cards & CBT prep',
    icon: Layers,
    accentClass: 'bg-cyan-500/12 border-cyan-500/30',
    iconColorClass: 'text-cyan-600 dark:text-cyan-400',
  },
];

export const StemArcadePanel: React.FC<StemArcadePanelProps> = ({
  onNavigateTab,
  compactMobile = false,
}) => {
  const { isDark } = useTheme();
  const [challengeIdx, setChallengeIdx] = useState<number>(() => {
    const todayOffset = new Date().getDate() % QUICK_CHALLENGES.length;
    return todayOffset;
  });
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [streak, setStreak] = useState<number>(0);
  const [showCasioGuide, setShowCasioGuide] = useState<boolean>(false);

  const activeChallenge = QUICK_CHALLENGES[challengeIdx];
  const isAnswered = selectedOption !== null;
  const isCorrect = selectedOption === activeChallenge.correctIndex;

  const handleSelectOption = (idx: number) => {
    if (isAnswered) return;
    setSelectedOption(idx);
    if (idx === activeChallenge.correctIndex) {
      setStreak((s) => s + 1);
    } else {
      setStreak(0);
    }
  };

  const handleNextChallenge = () => {
    setSelectedOption(null);
    setChallengeIdx((prev) => (prev + 1) % QUICK_CHALLENGES.length);
  };

  return (
    <div className="space-y-3 select-none">
      {/* Interactive Lab Launchpad */}
      <section
        className={`rounded-2xl border p-3.5 sm:p-4 studio-hero-wash ${
          isDark
            ? 'bg-[#0F131B] border-[#212836]'
            : 'bg-white border-slate-200/90'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3
              className={`font-display text-sm sm:text-base font-extrabold tracking-tight ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}
            >
              Interactive Discovery Labs
            </h3>
            <p className={`text-[11px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
              One tap into 3D simulations, live wildlife, and hands-on tools
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab?.('ai_solver')}
            className="studio-press px-2.5 py-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Zap className="w-3 h-3" />
            <span>AI Solver</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {INTERACTIVE_TILES.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => onNavigateTab?.(tile.id)}
                className={`studio-card-lift studio-press group rounded-xl border p-2.5 text-left flex items-start gap-2.5 cursor-pointer ${
                  isDark
                    ? 'bg-[#141924] border-[#232B3A] hover:border-[#22C55E]/55 hover:bg-[#192030]'
                    : 'bg-slate-50/90 border-slate-200 hover:border-emerald-400/70 hover:bg-white'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${tile.accentClass}`}
                >
                  <Icon className={`w-4 h-4 ${tile.iconColorClass}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-bold leading-snug truncate ${
                      isDark ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {tile.title}
                  </div>
                  <div
                    className={`text-[10px] leading-tight truncate mt-0.5 ${
                      isDark ? 'text-zinc-400' : 'text-slate-500'
                    }`}
                  >
                    {tile.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Playful Interactive STEM Brain-Teaser */}
      <section
        className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 ${
          isDark
            ? 'bg-[#0F131B] border-[#212836]'
            : 'bg-white border-slate-200/90'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
            <div className="min-w-0">
              <span
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-zinc-400' : 'text-slate-500'
                }`}
              >
                Quick Spark · {activeChallenge.domain}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-[11px] font-mono font-bold tabular-nums ${
                streak > 0
                  ? 'text-[#22C55E]'
                  : isDark
                  ? 'text-zinc-400'
                  : 'text-slate-500'
              }`}
            >
              Streak: {streak}
            </span>
            <button
              type="button"
              onClick={handleNextChallenge}
              title="Next quick challenge"
              className={`studio-press p-1.5 rounded-lg border text-xs cursor-pointer ${
                isDark
                  ? 'bg-[#151A25] border-[#232B3A] text-zinc-300 hover:text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <p
          className={`text-xs sm:text-[13px] font-semibold leading-relaxed ${
            isDark ? 'text-zinc-100' : 'text-slate-800'
          }`}
        >
          {activeChallenge.question}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {activeChallenge.options.map((opt, idx) => {
            const chosen = selectedOption === idx;
            const correctChoice = idx === activeChallenge.correctIndex;
            let stateClasses = isDark
              ? 'bg-[#141924] border-[#232B3A] text-zinc-200 hover:border-zinc-500'
              : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300';

            if (isAnswered) {
              if (correctChoice) {
                stateClasses =
                  'bg-emerald-500/15 border-emerald-500/60 text-emerald-700 dark:text-emerald-300 animate-celebrate';
              } else if (chosen) {
                stateClasses =
                  'bg-rose-500/15 border-rose-500/60 text-rose-700 dark:text-rose-300';
              } else {
                stateClasses = isDark
                  ? 'bg-[#11151E] border-[#1D2330] text-zinc-500 opacity-75'
                  : 'bg-slate-50 border-slate-200 text-slate-400 opacity-75';
              }
            }

            return (
              <button
                key={opt}
                type="button"
                disabled={isAnswered}
                onClick={() => handleSelectOption(idx)}
                className={`studio-press rounded-xl border px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:cursor-default ${stateClasses}`}
              >
                <span className="leading-snug">{opt}</span>
                {isAnswered && correctChoice && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
                {isAnswered && chosen && !correctChoice && (
                  <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {isAnswered && (
          <div
            className={`rounded-xl border p-2.5 space-y-2 animate-celebrate ${
              isCorrect
                ? isDark
                  ? 'bg-emerald-950/30 border-emerald-500/35'
                  : 'bg-emerald-50 border-emerald-200'
                : isDark
                ? 'bg-[#141822] border-[#232B3A]'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <p className={`text-[11px] leading-relaxed ${isDark ? 'text-zinc-200' : 'text-slate-700'}`}>
              <strong className={isCorrect ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                {isCorrect ? 'Spot on! ' : 'Concept note: '}
              </strong>
              {activeChallenge.explanation}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab?.(activeChallenge.targetTab)}
                className="text-[11px] font-bold text-[#22C55E] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{activeChallenge.targetLabel}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNextChallenge}
                className="studio-press px-2.5 py-1 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white text-[11px] font-bold cursor-pointer"
              >
                Next Challenge →
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Collapsible Casio fx-991CW Pro Shortcut Tips */}
      {!compactMobile && (
        <div
          className={`rounded-2xl border overflow-hidden ${
            isDark
              ? 'bg-[#0F131B] border-[#212836]'
              : 'bg-white border-slate-200/90'
          }`}
        >
          <button
            type="button"
            onClick={() => setShowCasioGuide((v) => !v)}
            className={`w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold cursor-pointer transition-colors ${
              isDark
                ? 'text-zinc-300 hover:bg-[#141924]'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>Casio fx-991CW Pro Key Shortcuts</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                showCasioGuide ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showCasioGuide && (
            <ul
              className={`px-4 pb-3 pt-1 space-y-1.5 text-[11px] leading-relaxed border-t ${
                isDark
                  ? 'border-[#212836] text-zinc-400'
                  : 'border-slate-100 text-slate-600'
              }`}
            >
              <li>
                <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>◀ ▶ D-Pad:</strong> Move cursor inside expressions or recall history with ▲ ▼.
              </li>
              <li>
                <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>S⇔D / FORMAT:</strong> Cycle Exact (π / √), Fraction, Mixed, Decimal &amp; DMS.
              </li>
              <li>
                <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>∫dx · d/dx · SOLVE:</strong> Try{' '}
                <code className="text-[#22C55E] font-mono">integrate(x^2,0,3)</code> or{' '}
                <code className="text-[#22C55E] font-mono">2x+5=17</code>.
              </li>
              <li>
                <strong className={isDark ? 'text-zinc-200' : 'text-slate-900'}>SHIFT → STO:</strong> Save values directly into A–F, M, x, y registers.
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
