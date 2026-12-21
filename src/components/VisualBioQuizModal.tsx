import React, { useMemo, useState } from 'react';
import {
  X,
  CheckCircle2,
  XCircle,
  Trophy,
  RotateCcw,
  BookmarkPlus,
  Check,
  Sparkles,
} from 'lucide-react';
import { CURATED_ANIMALS, type AnimalDossier } from '../data/animalsDatabase';
import { saveCustomFlashcard } from '../lib/studyCollections';

export interface AnatomyQuizQuestion {
  id: string;
  prompt: string;
  visualClue: string;
  imageUrl?: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  examTip: string;
}

const ANATOMY_VISUAL_BANK: AnatomyQuizQuestion[] = [
  {
    id: 'anat_q1',
    prompt: 'Which chamber of the human heart pumps oxygenated blood into the systemic aorta under the highest pressure?',
    visualClue: 'Identify the thick-walled inferior left chamber forming the cardiac apex.',
    options: ['Right Atrium', 'Right Ventricle', 'Left Ventricle', 'Left Atrium'],
    correctIndex: 2,
    explanation: 'The left ventricle has roughly 3x thicker myocardium than the right ventricle to propel oxygenated blood through the aortic valve to the entire body.',
    examTip: 'S1 ("lub") marks mitral & tricuspid closure at ventricular systole onset.',
  },
  {
    id: 'anat_q2',
    prompt: 'In the mammalian nephron, ultrafiltration under high hydrostatic pressure occurs across which capillary tuft?',
    visualClue: 'Located inside Bowman’s capsule at the proximal renal corpuscle.',
    options: ['Loop of Henle', 'Glomerulus', 'Collecting Duct', 'Distal Convoluted Tubule'],
    correctIndex: 1,
    explanation: 'The wider afferent arteriole and narrower efferent arteriole generate ~55 mmHg hydrostatic filtration pressure inside the glomerular capillaries.',
    examTip: 'Glucose and amino acids are 100% reabsorbed in the proximal convoluted tubule (PCT).',
  },
  {
    id: 'anat_q3',
    prompt: 'During myofibril sarcomere contraction, which zone remains CONSTANT in length while the sarcomere shortens?',
    visualClue: 'Inspect the overlapping dark band spanned by thick myosin filaments.',
    options: ['I-band (thin only)', 'H-zone (central myosin only)', 'A-band (entire myosin length)', 'Distance between Z-discs'],
    correctIndex: 2,
    explanation: 'In the sliding filament model, actin slides inward over myosin: the I-band, H-zone, and Z-disc distance narrow, whereas the A-band length stays unchanged.',
    examTip: 'Mnemonic: "A stays Always the same; H & I shorten Inside."',
  },
  {
    id: 'anat_q4',
    prompt: 'Which glial cells synthesize insulating myelin sheaths around myelinated axons in the peripheral nervous system (PNS)?',
    visualClue: 'Wrapped serially along the axon leaving exposed Nodes of Ranvier between segments.',
    options: ['Schwann Cells', 'Astrocytes', 'Microglia', 'Oligodendrocytes'],
    correctIndex: 0,
    explanation: 'Schwann cells wrap around single peripheral axons to allow rapid saltatory conduction across Nodes of Ranvier (up to ~120 m/s).',
    examTip: 'Oligodendrocytes myelinate the CNS; Schwann cells myelinate the PNS.',
  },
  {
    id: 'anat_q5',
    prompt: 'Which microscopic pore flanked by bean-shaped guard cells regulates CO₂ entry and transpiration in dicot leaves?',
    visualClue: 'Embedded in the lower epidermis bordered by photosynthetically active guard cells.',
    options: ['Palisade Mesophyll', 'Xylem Vessel', 'Stoma', 'Lenticel'],
    correctIndex: 2,
    explanation: 'Stomata open when K⁺ uptake draws water into guard cells by osmosis, increasing turgor pressure across radially oriented cellulose microfibrils.',
    examTip: 'Inner wall of each guard cell is thicker and less elastic than the outer wall.',
  },
  {
    id: 'anat_q6',
    prompt: 'Which heart valve guards the opening between the left atrium and left ventricle, preventing systolic backflow?',
    visualClue: 'The only heart valve featuring two cusps anchored by chordae tendineae.',
    options: ['Tricuspid Valve', 'Bicuspid (Mitral) Valve', 'Pulmonary Semilunar Valve', 'Aortic Semilunar Valve'],
    correctIndex: 1,
    explanation: 'The mitral (bicuspid) valve opens during ventricular diastole and snaps shut against papillary muscles & chordae tendineae during systole.',
    examTip: 'Right side = Tricuspid ("Tri = Right"); Left side = Bicuspid/Mitral.',
  },
  {
    id: 'anat_q7',
    prompt: 'Where in a long bone (such as the femur) does longitudinal bone lengthening happen during childhood & adolescence?',
    visualClue: 'Hyaline cartilage plate situated between the epiphysis and diaphysis.',
    options: ['Yellow Marrow Cavity', 'Periosteum', 'Epiphyseal Growth Plate', 'Compact Cortical Shaft'],
    correctIndex: 2,
    explanation: 'Chondrocytes divide and ossify on the diaphyseal side of the epiphyseal plate until growth fuses into an epiphyseal line in adulthood.',
    examTip: 'Spongy trabecular bone in the epiphysis houses red marrow for hematopoiesis.',
  },
];

interface SpeciesQuizQuestion {
  id: string;
  prompt: string;
  imageUrl?: string;
  clueText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  scientificName: string;
  title: string;
  examTip: string;
}

function buildSpeciesQuizQuestions(
  extraAnimals: AnimalDossier[],
  mediaImagesBySci: Record<string, string | undefined>
): SpeciesQuizQuestion[] {
  const pool = [...extraAnimals, ...CURATED_ANIMALS].filter(
    (a, idx, arr) =>
      arr.findIndex((x) => x.scientificName.toLowerCase() === a.scientificName.toLowerCase()) === idx
  );
  const picked = pool.slice(0, 12);
  const questions: SpeciesQuizQuestion[] = [];

  for (let i = 0; i < Math.min(7, picked.length); i++) {
    const target = picked[i];
    const distractors = pool
      .filter((p) => p.commonName !== target.commonName)
      .slice(0, 10)
      .sort((a, b) => a.commonName.localeCompare(b.commonName))
      .slice(0, 3);
    if (distractors.length < 3) continue;

    const img =
      mediaImagesBySci[target.scientificName.toLowerCase()] || target.imageUrl || undefined;
    const rawOpts = [target.commonName, ...distractors.map((d) => d.commonName)];
    const shift = i % rawOpts.length;
    const rotated = rawOpts.map((_, k) => rawOpts[(k + shift) % rawOpts.length]);
    const correctIndex = rotated.indexOf(target.commonName);

    const isPlant =
      target.taxonomy?.kingdom === 'Plantae' ||
      target.category === 'fruits' ||
      target.category === 'plants';

    questions.push({
      id: `sp_q_${target.id}`,
      prompt: img
        ? 'Identify this biological specimen shown in the photograph and field profile below:'
        : isPlant
        ? `Which botanical plant or fruit matches the taxonomy Family ${target.taxonomy.family} and diagnostic trait below?`
        : `Which animal species matches the taxonomy Family ${target.taxonomy.family} and diagnostic trait below?`,
      imageUrl: img,
      clueText: `${target.signatureTrait} · ${isPlant ? 'Botany' : 'Diet'}: ${target.diet}`,
      options: rotated,
      correctIndex,
      explanation: `${target.commonName} (${target.scientificName}) belongs to ${
        isPlant ? `Kingdom Plantae, ` : ''
      }Class ${target.taxonomy.className}, Order ${target.taxonomy.order}, Family ${target.taxonomy.family}.`,
      scientificName: target.scientificName,
      title: `${target.commonName} (${target.scientificName})`,
      examTip: `Habitat: ${target.habitat}. IUCN Conservation Code: ${target.iucnCode}.`,
    });
  }
  return questions;
}

interface VisualBioQuizModalProps {
  mode: 'anatomy' | 'species';
  onClose: () => void;
  extraQuestions?: AnatomyQuizQuestion[];
  extraAnimals?: AnimalDossier[];
  mediaImagesBySci?: Record<string, string | undefined>;
}

export const VisualBioQuizModal: React.FC<VisualBioQuizModalProps> = ({
  mode,
  onClose,
  extraQuestions = [],
  extraAnimals = [],
  mediaImagesBySci = {},
}) => {
  const questions = useMemo(() => {
    if (mode === 'anatomy') {
      return [...extraQuestions, ...ANATOMY_VISUAL_BANK];
    }
    return buildSpeciesQuizQuestions(extraAnimals, mediaImagesBySci);
  }, [mode, extraQuestions, extraAnimals, mediaImagesBySci]);

  const [idx, setIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [savedCardIds, setSavedCardIds] = useState<Record<string, boolean>>({});
  const [brokenQuizImg, setBrokenQuizImg] = useState<Record<string, boolean>>({});

  const current = questions[idx] || questions[0];
  const isFinished = answeredCount >= questions.length && selectedOpt === null && idx === 0 && answeredCount > 0;

  const handleSelectOption = (optIndex: number) => {
    if (selectedOpt !== null || !current) return;
    setSelectedOpt(optIndex);
    setAnsweredCount((c) => c + 1);
    if (optIndex === current.correctIndex) {
      setScore((s) => s + 1);
      setStreak((st) => {
        const next = st + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
    } else {
      setStreak(0);
    }
  };

  const handleNextQuestion = () => {
    setSelectedOpt(null);
    if (idx + 1 < questions.length) {
      setIdx((i) => i + 1);
    } else {
      setIdx(0);
    }
  };

  const handleRestart = () => {
    setIdx(0);
    setSelectedOpt(null);
    setScore(0);
    setStreak(0);
    setAnsweredCount(0);
  };

  const handleSaveToFlashcards = () => {
    if (!current) return;
    const answerLabel = current.options[current.correctIndex];
    const title = mode === 'species' ? (current as SpeciesQuizQuestion).title : answerLabel;
    const front = mode === 'species' ? (current as SpeciesQuizQuestion).scientificName : current.prompt;
    saveCustomFlashcard({
      id: `quiz_${current.id}`,
      category: 'Biology & Zoology',
      title,
      frontFormula: `\\text{${front.replace(/[\\{}]/g, '').slice(0, 72)}}`,
      explanation: current.explanation,
      examTip: current.examTip,
      variables: [`Correct Answer: ${answerLabel}`],
    });
    setSavedCardIds((prev) => ({ ...prev, [current.id]: true }));
  };

  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'anatomy' ? 'Visual Anatomy Quiz' : 'Visual Species Identification Quiz'}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[#27272A] bg-[#0B0D12] text-white overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#27272A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#22C55E]" />
            <h3 className="text-sm sm:text-base font-bold">
              {mode === 'anatomy' ? 'Visual Anatomy & Histology Challenge' : 'Visual Species Identification Quiz'}
            </h3>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono tabular-nums text-emerald-400 font-bold">
              Score: {score}/{answeredCount || 0} · Streak: {streak}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close quiz modal"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {isFinished ? (
            <div className="py-6 text-center space-y-4">
              <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
              <div>
                <h4 className="text-xl font-bold">Round Complete</h4>
                <p className="text-sm text-zinc-400 mt-1 font-mono tabular-nums">
                  Final Score: {score} / {questions.length} · Best Streak: {bestStreak}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRestart}
                className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-zinc-400 font-mono tabular-nums">
                <span>
                  Question {idx + 1} of {questions.length}
                </span>
                <span>Best Streak: {bestStreak}</span>
              </div>

              {current.imageUrl && !brokenQuizImg[current.imageUrl] && (
                <div className="h-52 rounded-xl border border-[#27272A] bg-[#06080B] flex items-center justify-center overflow-hidden">
                  <img
                    src={current.imageUrl}
                    alt="Specimen visual clue"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenQuizImg((prev) => ({
                        ...prev,
                        [current.imageUrl!]: true,
                      }))
                    }
                    className="max-w-full max-h-full w-auto h-auto object-contain"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-sm sm:text-base font-bold leading-snug">{current.prompt}</p>
                <p className="text-xs text-sky-400">
                  {'visualClue' in current ? current.visualClue : current.clueText}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {current.options.map((opt, oIdx) => {
                  const isCorrect = oIdx === current.correctIndex;
                  const isChosen = selectedOpt === oIdx;
                  let btnStyle =
                    'border-[#27272A] bg-[#13161E] hover:border-[#22C55E]/60 text-zinc-200';
                  if (selectedOpt !== null) {
                    if (isCorrect) {
                      btnStyle = 'border-[#22C55E] bg-[#22C55E]/15 text-emerald-300';
                    } else if (isChosen) {
                      btnStyle = 'border-rose-500 bg-rose-500/15 text-rose-300';
                    } else {
                      btnStyle = 'border-[#27272A] bg-[#111319] text-zinc-500';
                    }
                  }
                  return (
                    <button
                      key={`${opt}-${oIdx}`}
                      type="button"
                      disabled={selectedOpt !== null}
                      onClick={() => handleSelectOption(oIdx)}
                      className={`p-3 rounded-xl border text-left text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${btnStyle}`}
                    >
                      <span>{opt}</span>
                      {selectedOpt !== null && isCorrect && (
                        <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                      )}
                      {selectedOpt !== null && isChosen && !isCorrect && (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedOpt !== null && (
                <div className="rounded-xl border border-[#27272A] bg-[#12151C] p-3.5 space-y-2.5 text-xs">
                  <p className="text-zinc-200 leading-relaxed">{current.explanation}</p>
                  <p className="text-amber-300 font-medium">Exam Focus: {current.examTip}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleSaveToFlashcards}
                      disabled={Boolean(savedCardIds[current.id])}
                      className="px-3 py-1.5 rounded-lg border border-[#27272A] bg-[#191D26] hover:border-[#22C55E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-75"
                    >
                      {savedCardIds[current.id] ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                          <span className="text-emerald-300">Saved to Flashcards</span>
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="w-3.5 h-3.5 text-[#22C55E]" />
                          <span>Save to Flashcards</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleNextQuestion}
                      className="px-4 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white font-bold cursor-pointer"
                    >
                      {idx + 1 < questions.length ? 'Next Question →' : 'Finish Round'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
