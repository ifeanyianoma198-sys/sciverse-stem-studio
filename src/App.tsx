import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Header } from './components/Header';
import { ScientificCalculator } from './components/ScientificCalculator';
import { AppOpeningCurtain } from './components/AppOpeningCurtain';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { usePWAInstall } from './hooks/usePWAInstall';
import { TAB_IMPORTERS, scheduleIdlePrefetch } from './utils/tabPrefetch';
import {
  VALID_TAB_IDS,
  STUDIO_TAB_IDS,
  QUICK_PIN_DEFAULTS,
  getToolById,
  getLocalizedToolName,
} from './data/navigationCatalog';
import {
  WifiOff,
  Download,
  ArrowLeft,
  LayoutGrid,
  Loader2,
} from 'lucide-react';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { LanguageProvider, useAppLanguage } from './contexts/LanguageContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import type { PlanetId } from './utils/solarSystemData';

const MathHub = lazy(TAB_IMPORTERS.math);
const PhysicsHub = lazy(TAB_IMPORTERS.physics);
const EquationSolverView = lazy(TAB_IMPORTERS.equation);
const UnitConverterView = lazy(TAB_IMPORTERS.converter);
const JambPracticeView = lazy(TAB_IMPORTERS.jamb);
const SmartInputView = lazy(TAB_IMPORTERS.smart_input);
const GeminiAiSolverView = lazy(TAB_IMPORTERS.ai_solver);
const AiChatAssistantView = lazy(TAB_IMPORTERS.ai_chat);
const FunctionGrapherView = lazy(TAB_IMPORTERS.grapher);
const PeriodicTableView = lazy(TAB_IMPORTERS.periodic_table);
const PhysicsSimulatorView = lazy(TAB_IMPORTERS.physics_sim);
const FlashcardsView = lazy(TAB_IMPORTERS.flashcards);
const CustomFormulaNotebookView = lazy(TAB_IMPORTERS.notebook);
const VectorLabView = lazy(TAB_IMPORTERS.vectors);
const CircuitLabView = lazy(TAB_IMPORTERS.circuits);
const OrganicChemistryView = lazy(TAB_IMPORTERS.organic);
const ExamDiagnosticsView = lazy(TAB_IMPORTERS.diagnostics);
const OpticsLabView = lazy(TAB_IMPORTERS.optics);
const GasLawsLabView = lazy(TAB_IMPORTERS.gas_laws);
const TitrationLabView = lazy(TAB_IMPORTERS.titration);
const StatisticsLabView = lazy(TAB_IMPORTERS.statistics);
const MatrixLabView = lazy(TAB_IMPORTERS.matrix);
const ChemistrySolverView = lazy(TAB_IMPORTERS.chem_balancer);
const RevisionSheetsView = lazy(TAB_IMPORTERS.revision);
const LearnAnyTopicView = lazy(TAB_IMPORTERS.learn_topic);
const ToolsDirectoryModal = lazy(() => import('./components/ToolsDirectoryModal').then((m) => ({ default: m.ToolsDirectoryModal })));
const HistoryDrawer = lazy(() => import('./components/HistoryDrawer').then((m) => ({ default: m.HistoryDrawer })));
const SearchModal = lazy(() => import('./components/SearchModal').then((m) => ({ default: m.SearchModal })));
const InstallAppModal = lazy(() => import('./components/InstallAppModal').then((m) => ({ default: m.InstallAppModal })));
const LanguageSettingsModal = lazy(() => import('./components/LanguageSettingsModal').then((m) => ({ default: m.LanguageSettingsModal })));
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const ProtectedRoute = lazy(() => import('./components/ProtectedRoute').then((m) => ({ default: m.ProtectedRoute })));
const UserProfileView = lazy(TAB_IMPORTERS.profile);

const AiWhiteboardView = lazy(TAB_IMPORTERS.ai_whiteboard);
const ThreePhysicsLabView = lazy(TAB_IMPORTERS.physics_3d);
const VoiceToMathView = lazy(TAB_IMPORTERS.voice_math);
const HandwritingSolverView = lazy(TAB_IMPORTERS.handwriting);
const SocraticTutorView = lazy(TAB_IMPORTERS.socratic_tutor);
const ScientificResearchView = lazy(TAB_IMPORTERS.scientific_research);
const FormulaExplorerView = lazy(TAB_IMPORTERS.formula_explorer);
const DocumentTutorView = lazy(TAB_IMPORTERS.document_tutor);
const PastQuestionSearchView = lazy(TAB_IMPORTERS.past_questions);
const BiologyLabView = lazy(TAB_IMPORTERS.biology_lab);
const EquationEditorView = lazy(TAB_IMPORTERS.equation_editor);
const CollaborativeStudyRoomView = lazy(TAB_IMPORTERS.study_rooms);
const CalculusLabView = lazy(TAB_IMPORTERS.calculus_lab);
const SolarSystem3DView = lazy(TAB_IMPORTERS.solar_system);
const AnimalsRoomView = lazy(TAB_IMPORTERS.animals_room);
const DigitalLogicLabView = lazy(TAB_IMPORTERS.logic_gates);
const StudyPlannerView = lazy(TAB_IMPORTERS.study_planner);
const TheoryGraderView = lazy(TAB_IMPORTERS.theory_grader);
const GpsMapView = lazy(TAB_IMPORTERS.gps_map);

const ModuleLoader = () => (
  <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-12 flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-500">
    <Loader2 className="w-5 h-5 animate-spin text-[#22C55E]" />
    <span>Loading SciVerse Studio module...</span>
  </div>
);

function MainApp() {
  const [activeTab, setActiveTab] = useState<string>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('roomCode') || urlParams.get('roomId')) {
        return 'study_rooms';
      }
      const tabParam = urlParams.get('tab');
      if (tabParam && VALID_TAB_IDS.includes(tabParam)) {
        return tabParam;
      }
      const savedTab = localStorage.getItem('smartsolve_active_tab');
      if (savedTab && VALID_TAB_IDS.includes(savedTab)) {
        return savedTab;
      }
    } catch {
      // fallback
    }
    return 'scientific';
  });

  const [visitedTabs, setVisitedTabs] = useState<string[]>(() => [activeTab]);
  const visitedTabsSet = React.useMemo(() => new Set(visitedTabs), [visitedTabs]);

  const [pinnedTabs, setPinnedTabs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('smartsolve_pinned_tabs');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((id) => VALID_TAB_IDS.includes(id));
        }
      }
    } catch {
      // fallback
    }
    return QUICK_PIN_DEFAULTS;
  });

  const [recentTabs, setRecentTabs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('smartsolve_recent_tabs');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((id) => VALID_TAB_IDS.includes(id));
        }
      }
    } catch {
      // fallback
    }
    return [activeTab];
  });

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('smartsolve_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setVisitedTabs((prev) => {
      const next = [activeTab, ...prev.filter((id) => id !== activeTab)].slice(0, 3);
      if (next.length === prev.length && next.every((v, i) => v === prev[i])) return prev;
      return next;
    });
    setRecentTabs((prev) => {
      const next = [activeTab, ...prev.filter((id) => id !== activeTab)].slice(0, 8);
      try {
        localStorage.setItem('smartsolve_recent_tabs', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    try {
      localStorage.setItem('smartsolve_active_tab', activeTab);
    } catch {
      // ignore
    }
  }, [activeTab]);

  const handleTogglePin = (tabId: string) => {
    setPinnedTabs((prev) => {
      const exists = prev.includes(tabId);
      const next = exists ? prev.filter((id) => id !== tabId) : [...prev, tabId];
      try {
        localStorage.setItem('smartsolve_pinned_tabs', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleToggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('smartsolve_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const [tabHistory, setTabHistory] = useState<string[]>([activeTab]);
  const tabHistoryRef = useRef<string[]>([activeTab]);
  tabHistoryRef.current = tabHistory;

  const activeTabRef = useRef<string>(activeTab);
  activeTabRef.current = activeTab;

  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isDirectoryOpen, setIsDirectoryOpen] = useState<boolean>(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState<boolean>(false);
  const [aiSolverInitialPrompt, setAiSolverInitialPrompt] = useState<string>('');
  const [aiSolverInitialSubject, setAiSolverInitialSubject] = useState<string>('All');
  const [selectedSolarPlanet, setSelectedSolarPlanet] = useState<PlanetId | null>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('planet') as PlanetId | null;
      return p || null;
    } catch {
      return null;
    }
  });
  const [solarPlanetSeq, setSolarPlanetSeq] = useState<number>(0);

  const isHistoryOpenRef = useRef<boolean>(isHistoryOpen);
  isHistoryOpenRef.current = isHistoryOpen;

  const isSearchOpenRef = useRef<boolean>(isSearchOpen);
  isSearchOpenRef.current = isSearchOpen;

  const isDirectoryOpenRef = useRef<boolean>(isDirectoryOpen);
  isDirectoryOpenRef.current = isDirectoryOpen;

  const isInstallModalOpenRef = useRef<boolean>(isInstallModalOpen);
  isInstallModalOpenRef.current = isInstallModalOpen;

  const navigateTab = (targetTab: string, replace = false) => {
    if (targetTab === activeTab) return;

    if (replace) {
      setTabHistory((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = targetTab;
        return copy;
      });
      try {
        window.history.replaceState({ tab: targetTab, time: Date.now() }, '', '?tab=' + targetTab);
      } catch {
        // ignore
      }
    } else {
      setTabHistory((prev) => [...prev, targetTab]);
      try {
        window.history.pushState({ tab: targetTab, time: Date.now() }, '', '?tab=' + targetTab);
      } catch {
        // ignore
      }
    }

    setActiveTab(targetTab);
    if (typeof window !== 'undefined' && window.scrollY > 80) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleGoBack = () => {
    // 1. If directory modal is open, close it
    if (isDirectoryOpenRef.current) {
      setIsDirectoryOpen(false);
      return;
    }
    // 2. If search modal is open, close it
    if (isSearchOpenRef.current) {
      setIsSearchOpen(false);
      return;
    }
    // 3. If history drawer is open, close it
    if (isHistoryOpenRef.current) {
      setIsHistoryOpen(false);
      return;
    }
    // 4. If install modal is open, close it
    if (isInstallModalOpenRef.current) {
      setIsInstallModalOpen(false);
      return;
    }

    // 5. Return to previous tab if available
    if (tabHistoryRef.current.length > 1) {
      const updated = [...tabHistoryRef.current];
      updated.pop();
      const prevTab = updated[updated.length - 1];
      setTabHistory(updated);
      setActiveTab(prevTab);
      try {
        window.history.replaceState({ tab: prevTab }, '', '?tab=' + prevTab);
      } catch {
        // ignore
      }
      return;
    }

    // 6. If at root tab but not scientific, return to scientific
    if (activeTabRef.current !== 'scientific') {
      setTabHistory(['scientific']);
      setActiveTab('scientific');
      try {
        window.history.replaceState({ tab: 'scientific' }, '', '?tab=scientific');
      } catch {
        // ignore
      }
    }
  };

  // Seed history state & intercept back navigation so app never closes on side gesture
  useEffect(() => {
    try {
      window.history.replaceState({ tab: activeTab, root: true }, '', window.location.search || '?tab=' + activeTab);
      window.history.pushState({ tab: activeTab, root: false }, '', window.location.search || '?tab=' + activeTab);
    } catch {
      // ignore
    }

    const handlePopState = () => {
      if (isDirectoryOpenRef.current) {
        setIsDirectoryOpen(false);
        try {
          window.history.pushState({ tab: activeTabRef.current }, '', '?tab=' + activeTabRef.current);
        } catch {
          // ignore
        }
        return;
      }
      // If modal is open, close it without exiting the app
      if (isSearchOpenRef.current) {
        setIsSearchOpen(false);
        try {
          window.history.pushState({ tab: activeTabRef.current }, '', '?tab=' + activeTabRef.current);
        } catch {
          // ignore
        }
        return;
      }
      if (isHistoryOpenRef.current) {
        setIsHistoryOpen(false);
        try {
          window.history.pushState({ tab: activeTabRef.current }, '', '?tab=' + activeTabRef.current);
        } catch {
          // ignore
        }
        return;
      }
      if (isInstallModalOpenRef.current) {
        setIsInstallModalOpen(false);
        try {
          window.history.pushState({ tab: activeTabRef.current }, '', '?tab=' + activeTabRef.current);
        } catch {
          // ignore
        }
        return;
      }

      // Check tab history
      if (tabHistoryRef.current.length > 1) {
        const updated = [...tabHistoryRef.current];
        updated.pop();
        const prevTab = updated[updated.length - 1];
        setTabHistory(updated);
        setActiveTab(prevTab);
      } else {
        // Root: re-push so user remains in the app
        try {
          window.history.pushState({ tab: activeTabRef.current, root: true }, '', '?tab=' + activeTabRef.current);
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Edge swipe touch listener: swiping from the left side goes back to previous screen
  useEffect(() => {
    let touchStartX = 0;
    let touchStartY = 0;
    let isEdgeSwipeCandidate = false;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      // Touch starts within 50px of the left edge
      if (touch.clientX <= 50) {
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        isEdgeSwipeCandidate = true;
      } else {
        isEdgeSwipeCandidate = false;
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!isEdgeSwipeCandidate) return;
      if (e.changedTouches.length !== 1) return;
      const touch = e.changedTouches[0];
      const deltaX = touch.clientX - touchStartX;
      const deltaY = Math.abs(touch.clientY - touchStartY);

      // Distinct swipe right (>= 42px) with horizontal dominance
      if (deltaX > 42 && deltaY < deltaX * 0.8) {
        handleGoBack();
      }
      isEdgeSwipeCandidate = false;
    };

    const handleTouchCancel = () => {
      isEdgeSwipeCandidate = false;
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, []);

  const handleOpenInGemini = (prompt: string, subject?: string) => {
    setAiSolverInitialPrompt(prompt);
    if (subject) setAiSolverInitialSubject(subject);
    navigateTab('ai_solver');
  };
  
  const { isInstalled, canInstall, triggerInstall } = usePWAInstall();
  const { isDark } = useTheme();
  const { t, isLanguageModalOpen } = useAppLanguage();
  const { authModalOpen } = useAuth();

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleGmpQuota = () => setGmpQuotaExceeded(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('gmp-quota-exceeded', handleGmpQuota);

    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);

    const cancelIdlePrefetch = scheduleIdlePrefetch([
      'ai_chat',
      'gps_map',
      'animals_room',
      'ai_solver',
      'solar_system',
    ]);

    return () => {
      cancelIdlePrefetch();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('gmp-quota-exceeded', handleGmpQuota);
      window.removeEventListener('keydown', handleGlobalKey);
    };
  }, []);

  const handleSelectFromSearch = (tab: string) => {
    navigateTab(tab);
  };

  const handleTriggerInstall = async () => {
    if (canInstall) {
      const installed = await triggerInstall();
      if (!installed) {
        setIsInstallModalOpen(true);
      }
    } else {
      setIsInstallModalOpen(true);
    }
  };

  const getTabName = (tabId: string) => {
    const tool = getToolById(tabId);
    return tool ? getLocalizedToolName(tool, t) : 'Previous';
  };

  const prevTabId = tabHistory.length > 1 ? tabHistory[tabHistory.length - 2] : '';
  const prevTabName = prevTabId ? getTabName(prevTabId) : '';
  const isChatMode = activeTab === 'ai_chat';

  return (
    <div
      className={`${
        isChatMode
          ? 'h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-hidden'
          : 'min-h-screen'
      } w-full max-w-full overflow-x-clip flex flex-col font-sans ${
        isDark ? 'bg-[#07090D] text-[#F8FAFC]' : 'bg-[#F4F7FB] text-[#0F172A]'
      }`}
    >
      {/* Google Maps Platform Quota Warning Banner */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Offline Status Toast */}
      {!isOnline && (
        <div className="bg-[#EF4444] text-[#FFFFFF] text-xs font-semibold py-1.5 px-4 text-center flex items-center justify-center space-x-2 shrink-0">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Offline Mode — SciVerse is fully operational offline without internet.</span>
        </div>
      )}

      {/* Clean Single-Row Sticky Header */}
      <Header
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenHistory={() => setIsHistoryOpen(true)}
        onOpenDirectory={() => setIsDirectoryOpen(true)}
        canGoBack={tabHistory.length > 1}
        backLabel={prevTabName}
        onGoBack={handleGoBack}
        activeTab={activeTab}
        setActiveTab={navigateTab}
      />

      {/* Workspace Shell: Collapsible Sidebar (Desktop) + Main Viewport */}
      <div className={`flex-1 flex w-full min-w-0 ${isChatMode ? 'min-h-0 overflow-hidden' : ''}`}>
        <WorkspaceSidebar
          activeTab={activeTab}
          onSelectTab={navigateTab}
          activePlanet={selectedSolarPlanet}
          onSelectPlanet={(planetId) => {
            setSelectedSolarPlanet(planetId);
            setSolarPlanetSeq((n) => n + 1);
            if (activeTab !== 'solar_system') {
              navigateTab('solar_system');
            }
          }}
          pinnedTabs={pinnedTabs}
          recentTabs={recentTabs}
          onTogglePin={handleTogglePin}
          onOpenDirectory={() => setIsDirectoryOpen(true)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebarCollapse}
          isInstalled={isInstalled}
          onTriggerInstall={handleTriggerInstall}
        />

        <div className={`flex-1 min-w-0 flex flex-col ${isChatMode ? 'min-h-0 overflow-hidden' : ''}`}>
          {/* Main Content Area: Lazy-mounted on first visit and preserved across navigation */}
          <main
            className={`flex-1 w-full mx-auto ${
              isChatMode
                ? 'min-h-0 flex flex-col max-w-6xl px-1.5 sm:px-6 lg:px-8 pt-1.5 sm:pt-3 pb-[calc(58px+env(safe-area-inset-bottom,0px))] lg:pb-3 overflow-hidden'
                : `px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-20 lg:pb-8 ${
                    activeTab === 'solar_system' ? 'max-w-[1440px]' : 'max-w-6xl'
                  }`
            }`}
          >
            {/* Inline non-sticky context/back link when user navigated from another tool */}
            {tabHistory.length > 1 && !isChatMode && (
              <div className="mb-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleGoBack}
                  className={`studio-press inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
                    isDark
                      ? 'bg-[#11151E] hover:bg-[#171C28] text-zinc-200 border-[#232A38]'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Back to {prevTabName}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDirectoryOpen(true)}
                  className={`studio-press inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors cursor-pointer ${
                    isDark
                      ? 'text-zinc-400 hover:text-white hover:bg-[#141822]'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Browse All Tools</span>
                </button>
              </div>
            )}

            <AppErrorBoundary
              key={activeTab}
              fallbackTitle="Module Could Not Load"
              onResetToHome={() => navigateTab('scientific', true)}
            >
        {visitedTabsSet.has('scientific') && (
          <div className={activeTab === 'scientific' ? 'block animate-tabEnter' : 'hidden'}>
            <ScientificCalculator
              onOpenHistory={() => setIsHistoryOpen(true)}
              onOpenSearch={() => setIsSearchOpen(true)}
              onNavigateTab={navigateTab}
            />
          </div>
        )}
        {visitedTabsSet.has('ai_chat') && (
          <div className={activeTab === 'ai_chat' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <AiChatAssistantView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('ai_solver') && (
          <div className={activeTab === 'ai_solver' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <GeminiAiSolverView
                initialPrompt={aiSolverInitialPrompt}
                initialSubject={aiSolverInitialSubject}
                onClearInitialPrompt={() => setAiSolverInitialPrompt('')}
              />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('learn_topic') && (
          <div className={activeTab === 'learn_topic' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <LearnAnyTopicView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('grapher') && (
          <div className={activeTab === 'grapher' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <FunctionGrapherView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('periodic_table') && (
          <div className={activeTab === 'periodic_table' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <PeriodicTableView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('physics_sim') && (
          <div className={activeTab === 'physics_sim' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <PhysicsSimulatorView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('flashcards') && (
          <div className={activeTab === 'flashcards' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <FlashcardsView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('notebook') && (
          <div className={activeTab === 'notebook' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <CustomFormulaNotebookView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('math') && (
          <div className={activeTab === 'math' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <MathHub />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('physics') && (
          <div className={activeTab === 'physics' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <PhysicsHub />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('equation') && (
          <div className={activeTab === 'equation' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <EquationSolverView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('converter') && (
          <div className={activeTab === 'converter' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <UnitConverterView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('jamb') && (
          <div className={activeTab === 'jamb' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <JambPracticeView onOpenInGemini={handleOpenInGemini} />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('smart_input') && (
          <div className={activeTab === 'smart_input' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <SmartInputView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('vectors') && (
          <div className={activeTab === 'vectors' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <VectorLabView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('circuits') && (
          <div className={activeTab === 'circuits' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <CircuitLabView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('organic') && (
          <div className={activeTab === 'organic' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <OrganicChemistryView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('diagnostics') && (
          <div className={activeTab === 'diagnostics' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <ExamDiagnosticsView onNavigateTab={navigateTab} />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('optics') && (
          <div className={activeTab === 'optics' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <OpticsLabView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('gas_laws') && (
          <div className={activeTab === 'gas_laws' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <GasLawsLabView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('titration') && (
          <div className={activeTab === 'titration' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <TitrationLabView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('chem_balancer') && (
          <div className={activeTab === 'chem_balancer' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <ChemistrySolverView onOpenInGemini={handleOpenInGemini} />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('statistics') && (
          <div className={activeTab === 'statistics' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <StatisticsLabView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('matrix') && (
          <div className={activeTab === 'matrix' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <MatrixLabView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('revision') && (
          <div className={activeTab === 'revision' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <RevisionSheetsView />
            </Suspense>
          </div>
        )}
        {visitedTabsSet.has('profile') && (
          <div className={activeTab === 'profile' ? 'block animate-tabEnter' : 'hidden'}>
            <Suspense fallback={<ModuleLoader />}>
              <ProtectedRoute
                routeTitle="Student Profile & Private Vault"
                routeDescription="Sign in with your Google account to sync your academic profile and store private study vault notes secured by Firebase Authentication and Cloud Firestore."
                onBackToCalculator={() => navigateTab('scientific')}
              >
                <UserProfileView onNavigateTab={navigateTab} />
              </ProtectedRoute>
            </Suspense>
          </div>
        )}

        {/* 13 Lazy-Loaded SmartSolve Studio Modules */}
        {STUDIO_TAB_IDS.has(activeTab) && (
          <Suspense fallback={<ModuleLoader />}>
            <div key={activeTab} className="animate-tabEnter">
              {activeTab === 'ai_whiteboard' && <AiWhiteboardView />}
              {activeTab === 'physics_3d' && <ThreePhysicsLabView />}
              {activeTab === 'solar_system' && (
                <SolarSystem3DView
                  requestedPlanet={selectedSolarPlanet}
                  requestedPlanetSeq={solarPlanetSeq}
                  onActivePlanetChange={setSelectedSolarPlanet}
                />
              )}
              {activeTab === 'animals_room' && <AnimalsRoomView />}
              {activeTab === 'voice_math' && <VoiceToMathView onOpenInGemini={handleOpenInGemini} />}
              {activeTab === 'handwriting' && <HandwritingSolverView onOpenInGemini={handleOpenInGemini} />}
              {activeTab === 'socratic_tutor' && <SocraticTutorView />}
              {activeTab === 'scientific_research' && <ScientificResearchView />}
              {activeTab === 'formula_explorer' && <FormulaExplorerView />}
              {activeTab === 'document_tutor' && <DocumentTutorView />}
              {activeTab === 'past_questions' && <PastQuestionSearchView />}
              {activeTab === 'biology_lab' && <BiologyLabView />}
              {activeTab === 'calculus_lab' && <CalculusLabView />}
              {activeTab === 'equation_editor' && <EquationEditorView onOpenInGemini={handleOpenInGemini} />}
              {activeTab === 'study_rooms' && <CollaborativeStudyRoomView />}
              {activeTab === 'logic_gates' && <DigitalLogicLabView />}
              {activeTab === 'study_planner' && <StudyPlannerView onNavigateTab={navigateTab} />}
              {activeTab === 'theory_grader' && <TheoryGraderView />}
              {activeTab === 'gps_map' && <GpsMapView onBack={() => navigateTab('scientific')} />}
            </div>
          </Suspense>
        )}
            </AppErrorBoundary>
          </main>

          {/* Footer (omitted in locked full-height AI Chat mode to prevent vertical bounce) */}
          {!isChatMode && (
            <footer
              className={`border-t py-4 pb-20 lg:pb-5 text-center text-xs ${
                isDark
                  ? 'border-[#1E2430] bg-[#07090D] text-zinc-400'
                  : 'border-slate-200/90 bg-white/80 text-slate-600'
              }`}
            >
              <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <span className={`font-display font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    SciVerse Studio
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Math, Physics, Biology, Animals &amp; 3D Space</span>
                </div>
                <div className="flex items-center gap-4">
                  {!isInstalled && (
                    <button
                      type="button"
                      onClick={handleTriggerInstall}
                      className={`hover:underline font-bold flex items-center gap-1.5 cursor-pointer ${
                        isDark ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5 text-[#22C55E]" />
                      <span>Install App</span>
                    </button>
                  )}
                  <span className={`font-medium ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                    Offline-Ready STEM Workbench
                  </span>
                </div>
              </div>
            </footer>
          )}
        </div>
      </div>

      {/* Mobile Bottom Thumb Dock */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={navigateTab}
        onOpenDirectory={() => setIsDirectoryOpen(true)}
      />

      {/* All Tools Categorized Directory + Global Modals / Drawers (lazy-loaded & only mounted when opened) */}
      <Suspense fallback={null}>
        {isDirectoryOpen && (
          <ToolsDirectoryModal
            isOpen={isDirectoryOpen}
            onClose={() => setIsDirectoryOpen(false)}
            activeTab={activeTab}
            onSelectTab={navigateTab}
            pinnedTabs={pinnedTabs}
            recentTabs={recentTabs}
            onTogglePin={handleTogglePin}
            isInstalled={isInstalled}
            onTriggerInstall={handleTriggerInstall}
          />
        )}
        {isHistoryOpen && (
          <HistoryDrawer isOpen={isHistoryOpen} onClose={() => setIsHistoryOpen(false)} />
        )}
        {isSearchOpen && (
          <SearchModal
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
            onSelectAction={handleSelectFromSearch}
          />
        )}
        {isInstallModalOpen && (
          <InstallAppModal
            isOpen={isInstallModalOpen}
            onClose={() => setIsInstallModalOpen(false)}
          />
        )}
        {isLanguageModalOpen && <LanguageSettingsModal />}
        {authModalOpen && (
          <AuthModal
            onAuthenticated={(redirectTab) => {
              if (redirectTab) navigateTab(redirectTab);
            }}
          />
        )}
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary fallbackTitle="SciVerse Recovery">
      <ThemeProvider>
        <LanguageProvider>
          <AuthProvider>
            <AppOpeningCurtain />
            <AppErrorBoundary fallbackTitle="SciVerse View Recovery">
              <MainApp />
            </AppErrorBoundary>
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
