// Shared lazy module importers so React.lazy() and hover/idle prefetching use the exact same chunks.
export const TAB_IMPORTERS = {
  math: () => import('../components/MathHub').then((m) => ({ default: m.MathHub })),
  physics: () => import('../components/PhysicsHub').then((m) => ({ default: m.PhysicsHub })),
  equation: () => import('../components/EquationSolverView').then((m) => ({ default: m.EquationSolverView })),
  converter: () => import('../components/UnitConverterView').then((m) => ({ default: m.UnitConverterView })),
  jamb: () => import('../components/JambPracticeView').then((m) => ({ default: m.JambPracticeView })),
  smart_input: () => import('../components/SmartInputView').then((m) => ({ default: m.SmartInputView })),
  ai_solver: () => import('../components/GeminiAiSolverView').then((m) => ({ default: m.GeminiAiSolverView })),
  ai_chat: () => import('../components/AiChatAssistantView').then((m) => ({ default: m.AiChatAssistantView })),
  grapher: () => import('../components/FunctionGrapherView').then((m) => ({ default: m.FunctionGrapherView })),
  periodic_table: () => import('../components/PeriodicTableView').then((m) => ({ default: m.PeriodicTableView })),
  physics_sim: () => import('../components/PhysicsSimulatorView').then((m) => ({ default: m.PhysicsSimulatorView })),
  flashcards: () => import('../components/FlashcardsView').then((m) => ({ default: m.FlashcardsView })),
  notebook: () => import('../components/CustomFormulaNotebookView').then((m) => ({ default: m.CustomFormulaNotebookView })),
  vectors: () => import('../components/VectorLabView').then((m) => ({ default: m.VectorLabView })),
  circuits: () => import('../components/CircuitLabView').then((m) => ({ default: m.CircuitLabView })),
  organic: () => import('../components/OrganicChemistryView').then((m) => ({ default: m.OrganicChemistryView })),
  diagnostics: () => import('../components/ExamDiagnosticsView').then((m) => ({ default: m.ExamDiagnosticsView })),
  optics: () => import('../components/OpticsLabView').then((m) => ({ default: m.OpticsLabView })),
  gas_laws: () => import('../components/GasLawsLabView').then((m) => ({ default: m.GasLawsLabView })),
  titration: () => import('../components/TitrationLabView').then((m) => ({ default: m.TitrationLabView })),
  statistics: () => import('../components/StatisticsLabView').then((m) => ({ default: m.StatisticsLabView })),
  matrix: () => import('../components/MatrixLabView').then((m) => ({ default: m.MatrixLabView })),
  chem_balancer: () => import('../components/ChemistrySolverView').then((m) => ({ default: m.ChemistrySolverView })),
  revision: () => import('../components/RevisionSheetsView').then((m) => ({ default: m.RevisionSheetsView })),
  learn_topic: () => import('../components/LearnAnyTopicView').then((m) => ({ default: m.LearnAnyTopicView })),
  profile: () => import('../components/UserProfileView').then((m) => ({ default: m.UserProfileView })),
  ai_whiteboard: () => import('../components/AiWhiteboardView').then((m) => ({ default: m.AiWhiteboardView })),
  physics_3d: () => import('../components/ThreePhysicsLabView').then((m) => ({ default: m.ThreePhysicsLabView })),
  voice_math: () => import('../components/VoiceToMathView').then((m) => ({ default: m.VoiceToMathView })),
  handwriting: () => import('../components/HandwritingSolverView').then((m) => ({ default: m.HandwritingSolverView })),
  socratic_tutor: () => import('../components/SocraticTutorView').then((m) => ({ default: m.SocraticTutorView })),
  scientific_research: () => import('../components/ScientificResearchView').then((m) => ({ default: m.ScientificResearchView })),
  formula_explorer: () => import('../components/FormulaExplorerView').then((m) => ({ default: m.FormulaExplorerView })),
  document_tutor: () => import('../components/DocumentTutorView').then((m) => ({ default: m.DocumentTutorView })),
  past_questions: () => import('../components/PastQuestionSearchView').then((m) => ({ default: m.PastQuestionSearchView })),
  biology_lab: () => import('../components/BiologyLabView').then((m) => ({ default: m.BiologyLabView })),
  equation_editor: () => import('../components/EquationEditorView').then((m) => ({ default: m.EquationEditorView })),
  study_rooms: () => import('../components/CollaborativeStudyRoomView').then((m) => ({ default: m.CollaborativeStudyRoomView })),
  calculus_lab: () => import('../components/CalculusLabView').then((m) => ({ default: m.CalculusLabView })),
  solar_system: () => import('../components/SolarSystem3DView').then((m) => ({ default: m.SolarSystem3DView })),
  animals_room: () => import('../components/AnimalsRoomView').then((m) => ({ default: m.AnimalsRoomView })),
  logic_gates: () => import('../components/DigitalLogicLabView').then((m) => ({ default: m.DigitalLogicLabView })),
  study_planner: () => import('../components/StudyPlannerView').then((m) => ({ default: m.StudyPlannerView })),
  theory_grader: () => import('../components/TheoryGraderView').then((m) => ({ default: m.TheoryGraderView })),
  gps_map: () => import('../components/GpsMapView').then((m) => ({ default: m.GpsMapView })),
} as const;

export type PrefetchableTabId = keyof typeof TAB_IMPORTERS;

const prefetchedTabs = new Set<string>();

export function prefetchTab(tabId: string): void {
  if (!tabId || prefetchedTabs.has(tabId)) return;
  const loader = (TAB_IMPORTERS as Record<string, (() => Promise<unknown>) | undefined>)[tabId];
  if (!loader) return;
  prefetchedTabs.add(tabId);
  loader().catch(() => {
    prefetchedTabs.delete(tabId);
  });
}

export function scheduleIdlePrefetch(tabIds: string[]): () => void {
  if (typeof window === 'undefined') return () => {};
  const conn = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
    return () => {};
  }

  let cancelled = false;
  let timerId: number | null = null;
  let idleId: number | null = null;
  let idx = 0;

  const runNext = () => {
    if (cancelled || idx >= tabIds.length) return;
    const nextId = tabIds[idx++];
    prefetchTab(nextId);
    if (idx < tabIds.length) {
      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      if (typeof ric === 'function') {
        idleId = ric(runNext, { timeout: 2500 });
      } else {
        timerId = window.setTimeout(runNext, 450);
      }
    }
  };

  timerId = window.setTimeout(() => {
    if (cancelled) return;
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof ric === 'function') {
      idleId = ric(runNext, { timeout: 2000 });
    } else {
      runNext();
    }
  }, 1200);

  return () => {
    cancelled = true;
    if (timerId !== null) window.clearTimeout(timerId);
    const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    if (idleId !== null && typeof cic === 'function') cic(idleId);
  };
}
