import React, { useState, useEffect, lazy, Suspense } from 'react';
import {
  Search,
  History,
  Globe,
  Cloud,
  Settings,
  LogIn,
  ArrowLeft,
  LayoutGrid,
  ChevronRight,
  Orbit,
  PawPrint,
  Navigation,
  Download,
} from 'lucide-react';
import { SciVerseLogoMark } from './SciVerseLogoMark';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useTheme } from '../contexts/ThemeContext';
import { useAppLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { getHistory } from '../services/historyStorage';
import { getToolById, getCategoryMeta, getLocalizedToolName } from '../data/navigationCatalog';
import { prefetchTab } from '../utils/tabPrefetch';

const InstallAppModal = lazy(() =>
  import('./InstallAppModal').then((m) => ({ default: m.InstallAppModal }))
);
const CloudSyncModal = lazy(() =>
  import('./CloudSyncModal').then((m) => ({ default: m.CloudSyncModal }))
);
const SettingsModal = lazy(() =>
  import('./SettingsModal').then((m) => ({ default: m.SettingsModal }))
);

interface Props {
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onOpenSearch: () => void;
  onOpenHistory: () => void;
  onOpenDirectory?: () => void;
  canGoBack?: boolean;
  backLabel?: string;
  onGoBack?: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Header: React.FC<Props> = ({
  onOpenSearch,
  onOpenHistory,
  onOpenDirectory,
  canGoBack,
  backLabel,
  onGoBack,
  activeTab,
  setActiveTab,
}) => {
  const { isInstalled, canInstall, triggerInstall } = usePWAInstall();
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCloudSyncOpen, setIsCloudSyncOpen] = useState(false);
  const { currentLanguage, setIsLanguageModalOpen, t } = useAppLanguage();
  const { user, profile, openAuthModal } = useAuth();
  const [historyCount, setHistoryCount] = useState<number>(() => {
    try {
      return getHistory().length;
    } catch {
      return 0;
    }
  });

  const { themePreference, resolvedTheme, accentPalette } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const currentTool = getToolById(activeTab);
  const currentCategory = currentTool ? getCategoryMeta(currentTool.category) : undefined;
  const activeToolLabel = currentTool ? getLocalizedToolName(currentTool, t) : 'Calculator';

  const accountDisplayName =
    profile?.fullName?.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    'Profile';
  const accountAvatarUrl = profile?.photoUrl || user?.photoURL || '';
  const accountInitials =
    accountDisplayName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'U';

  useEffect(() => {
    const updateCount = () => {
      try {
        setHistoryCount(getHistory().length);
      } catch {
        // ignore
      }
    };
    updateCount();
    window.addEventListener('smartsolve_history_changed', updateCount);

    const handleOpenSettings = () => setIsSettingsOpen(true);
    window.addEventListener('smartsolve_open_theme_modal', handleOpenSettings);
    window.addEventListener('smartsolve_open_settings_modal', handleOpenSettings);

    return () => {
      window.removeEventListener('smartsolve_history_changed', updateCount);
      window.removeEventListener('smartsolve_open_theme_modal', handleOpenSettings);
      window.removeEventListener('smartsolve_open_settings_modal', handleOpenSettings);
    };
  }, []);

  const handleInstallClick = async () => {
    if (canInstall) {
      const installed = await triggerInstall();
      if (!installed) {
        setIsInstallModalOpen(true);
      }
    } else {
      setIsInstallModalOpen(true);
    }
  };

  return (
    <>
      <header
        className={`sticky top-0 z-[1000] border-b transition-colors ${
          isDark
            ? 'bg-[#090B10]/95 text-white border-[#1E2430]'
            : 'bg-white/95 text-slate-900 border-slate-200/90'
        }`}
      >
        <div className="w-full px-3 sm:px-5 lg:px-6">
          <div className="flex items-center justify-between h-[54px] sm:h-[60px] gap-2 sm:gap-4">
            {/* Left Zone: Back trigger (if deep) + Brand Logo + Contextual Breadcrumb */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
              {canGoBack && onGoBack && (
                <button
                  type="button"
                  onClick={onGoBack}
                  title={backLabel ? `Back to ${backLabel}` : 'Go Back'}
                  aria-label={backLabel ? `Back to ${backLabel}` : 'Go Back'}
                  className={`studio-press p-2 rounded-xl border transition-colors cursor-pointer shrink-0 h-9 w-9 sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center ${
                    isDark
                      ? 'bg-[#12161F] hover:bg-[#191F2C] border-[#232A38] text-white'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-900'
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('scientific')}
                className="studio-press flex items-center gap-2 sm:gap-2.5 cursor-pointer select-none min-w-0 text-left group"
              >
                <div
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-[1.04] ${
                    isDark
                      ? 'bg-[#0B1018] border-[#22C55E]/40'
                      : 'bg-slate-950 border-emerald-500/45'
                  }`}
                >
                  <SciVerseLogoMark className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div className="min-w-0">
                  <span
                    className={`font-display text-[16px] sm:text-[19px] font-extrabold tracking-tight block leading-none truncate ${
                      isDark ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    Sci<span className="text-[#22C55E]">Verse</span>
                  </span>
                </div>
              </button>

              {/* Contextual Breadcrumb (desktop & tablet) */}
              <div
                className={`hidden sm:flex items-center gap-1.5 pl-3 border-l text-xs min-w-0 ${
                  isDark ? 'border-[#232A38]' : 'border-slate-200'
                }`}
              >
                {currentCategory && (
                  <>
                    <span
                      className={`hidden xl:inline font-medium whitespace-nowrap ${
                        isDark ? 'text-zinc-400' : 'text-slate-500'
                      }`}
                    >
                      {currentCategory.shortLabel}
                    </span>
                    <ChevronRight
                      className={`hidden xl:inline w-3.5 h-3.5 shrink-0 ${
                        isDark ? 'text-zinc-600' : 'text-slate-400'
                      }`}
                    />
                  </>
                )}
                <span
                  className={`font-semibold truncate max-w-[160px] lg:max-w-[200px] ${
                    isDark ? 'text-zinc-100' : 'text-slate-800'
                  }`}
                >
                  {activeToolLabel}
                </span>
              </div>
            </div>

            {/* Center Zone: Global Command Search */}
            <div className="hidden md:flex items-center justify-center flex-1 max-w-md">
              <button
                type="button"
                onClick={onOpenSearch}
                className={`studio-press w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#11151E] hover:bg-[#161B26] border-[#232A38] text-zinc-400 hover:text-zinc-100'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-500 hover:text-slate-900'
                }`}
                title="Search formulas, laws, equations, and all tools (Ctrl+K)"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                  <span className="truncate">Search formulas, laws, animals, or tools...</span>
                </span>
                <kbd
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 border ${
                    isDark
                      ? 'bg-[#191F2C] border-[#293244] text-zinc-400'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  ⌘K
                </kbd>
              </button>
            </div>

            {/* Right Zone: Essential Utilities */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Mobile Search Trigger */}
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label="Search formulas and tools"
                title="Search formulas and tools"
                className={`studio-press md:hidden p-2 rounded-xl border transition-colors cursor-pointer h-9 w-9 sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center ${
                  isDark
                    ? 'bg-[#12161F] hover:bg-[#191F2C] text-zinc-300 border-[#232A38]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                }`}
              >
                <Search className="w-4 h-4 text-[#22C55E]" />
              </button>

              {/* Dedicated GPS Map Quick Launcher (sm+ in Header; mobile via Bottom Dock) */}
              <button
                type="button"
                onClick={() => setActiveTab('gps_map')}
                onMouseEnter={() => prefetchTab('gps_map')}
                onFocus={() => prefetchTab('gps_map')}
                title="Open Live GPS Map & Smart Navigator"
                aria-label="Open GPS Map"
                className={`studio-press hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer min-h-[40px] shrink-0 ${
                  activeTab === 'gps_map'
                    ? 'bg-[#22C55E] text-white border-[#22C55E]'
                    : isDark
                    ? 'bg-[#12161F] hover:bg-[#191F2C] text-zinc-100 border-[#232A38]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                }`}
              >
                <Navigation className={`w-4 h-4 shrink-0 ${activeTab === 'gps_map' ? 'text-white' : 'text-[#22C55E]'}`} />
                <span className="hidden lg:inline">GPS Map</span>
              </button>

              {/* Dedicated Solar System Quick Launcher (sm+ in Header; mobile via Bottom Dock) */}
              <button
                type="button"
                onClick={() => setActiveTab('solar_system')}
                onMouseEnter={() => prefetchTab('solar_system')}
                onFocus={() => prefetchTab('solar_system')}
                title="Open Dedicated 3D Solar System & Planet Sections"
                aria-label="Open 3D Solar System"
                className={`studio-press hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer min-h-[40px] shrink-0 ${
                  activeTab === 'solar_system'
                    ? 'bg-[#22C55E] text-white border-[#22C55E]'
                    : isDark
                    ? 'bg-[#12161F] hover:bg-[#191F2C] text-zinc-100 border-[#232A38]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                }`}
              >
                <Orbit className={`w-4 h-4 shrink-0 ${activeTab === 'solar_system' ? 'text-white' : 'text-[#22C55E]'}`} />
                <span className="hidden lg:inline">Solar System</span>
              </button>

              {/* Dedicated Animals & Subspecies Room Launcher (sm+ in Header; mobile via Bottom Dock) */}
              <button
                type="button"
                onClick={() => setActiveTab('animals_room')}
                onMouseEnter={() => prefetchTab('animals_room')}
                onFocus={() => prefetchTab('animals_room')}
                title="Open Dedicated Animals & Subspecies Room"
                aria-label="Open Animals Room"
                className={`studio-press hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer min-h-[40px] shrink-0 ${
                  activeTab === 'animals_room'
                    ? 'bg-[#22C55E] text-white border-[#22C55E]'
                    : isDark
                    ? 'bg-[#12161F] hover:bg-[#191F2C] text-zinc-100 border-[#232A38]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                }`}
              >
                <PawPrint className={`w-4 h-4 shrink-0 ${activeTab === 'animals_room' ? 'text-white' : 'text-[#22C55E]'}`} />
                <span className="hidden lg:inline">Animals</span>
              </button>

              {/* Visible PC / Desktop Install App Button (hidden when already installed) */}
              {!isInstalled && (
                <button
                  type="button"
                  onClick={handleInstallClick}
                  title={canInstall ? 'Install SciVerse App on this PC' : 'How to install SciVerse on PC or phone'}
                  aria-label="Install SciVerse App"
                  className={`studio-press hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer min-h-[40px] shrink-0 ${
                    canInstall
                      ? 'bg-[#22C55E] hover:bg-[#16A34A] text-white border-[#22C55E] shadow-sm shadow-emerald-500/20'
                      : isDark
                      ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                  }`}
                >
                  <Download className={`w-4 h-4 shrink-0 ${canInstall ? 'text-white' : 'text-[#22C55E]'}`} />
                  <span className="hidden md:inline">Install App</span>
                </button>
              )}

              {/* All Tools Directory Trigger */}
              {onOpenDirectory && (
                <button
                  type="button"
                  onClick={onOpenDirectory}
                  title="Browse All SciVerse Tools"
                  className={`studio-press hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer min-h-[40px] shrink-0 ${
                    isDark
                      ? 'bg-[#12161F] hover:bg-[#191F2C] text-zinc-100 border-[#232A38]'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                  <span>Tools</span>
                </button>
              )}

              {/* History Button */}
              <button
                type="button"
                onClick={onOpenHistory}
                title="Calculation & Chat History"
                aria-label="Open History"
                className={`studio-press flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:px-2.5 sm:py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer sm:min-h-[40px] shrink-0 ${
                  isDark
                    ? 'bg-[#12161F] hover:bg-[#191F2C] text-zinc-100 border-[#232A38]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                }`}
              >
                <History className="w-4 h-4 text-[#22C55E] shrink-0" />
                <span className="hidden lg:inline">{t('history', 'History')}</span>
                {historyCount > 0 && (
                  <span className="hidden sm:inline font-mono text-[11px] font-bold text-[#22C55E] tabular-nums">
                    {historyCount > 99 ? '99+' : historyCount}
                  </span>
                )}
              </button>

              {/* Cloud Sync (desktop xl+) */}
              <button
                type="button"
                onClick={() => setIsCloudSyncOpen(true)}
                title="Cloud Workspace Sync & Exam Countdowns"
                aria-label="Open Cloud Sync"
                className={`studio-press hidden xl:flex items-center justify-center p-2 rounded-xl border transition-colors cursor-pointer min-h-[40px] min-w-[40px] shrink-0 ${
                  isDark
                    ? 'bg-[#12161F] hover:bg-[#191F2C] text-white border-[#232A38]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                }`}
              >
                <Cloud className="w-4 h-4 text-[#22C55E]" />
              </button>

              {/* App Language (desktop xl+) */}
              <button
                type="button"
                onClick={() => setIsLanguageModalOpen(true)}
                title={`App Language: ${currentLanguage.name}`}
                aria-label="Change App Language"
                className={`studio-press hidden xl:flex items-center gap-1 px-2.5 py-2 rounded-xl border transition-colors cursor-pointer min-h-[40px] shrink-0 ${
                  isDark
                    ? 'bg-[#12161F] hover:bg-[#191F2C] text-white border-[#232A38]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                }`}
              >
                <span className="text-sm leading-none">{currentLanguage.flag}</span>
                <Globe className="w-3.5 h-3.5 text-[#22C55E]" />
              </button>

              {/* Settings Room */}
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                title={`Settings Room · Mode: ${themePreference} · Color: ${accentPalette.name}`}
                aria-label="Open Settings Room"
                className={`studio-press flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:px-2.5 sm:py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer sm:min-h-[40px] shrink-0 ${
                  isDark
                    ? 'bg-[#12161F] hover:bg-[#191F2C] text-zinc-100 border-[#232A38]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                }`}
              >
                <Settings className="w-4 h-4 text-[#22C55E] shrink-0" />
                <span className="hidden sm:inline">Settings</span>
              </button>

              {/* Account / Sign In */}
              {user ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  title={`Signed in as ${user.email || accountDisplayName}`}
                  className={`studio-press flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:px-2 sm:py-1.5 rounded-xl border transition-colors cursor-pointer sm:min-h-[40px] shrink-0 ${
                    activeTab === 'profile'
                      ? 'bg-[#22C55E] text-white border-[#22C55E]'
                      : isDark
                      ? 'bg-[#12161F] hover:bg-[#191F2C] text-white border-[#232A38]'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                  }`}
                >
                  {accountAvatarUrl ? (
                    <img
                      src={accountAvatarUrl}
                      alt={accountDisplayName}
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  ) : (
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center ${
                        activeTab === 'profile'
                          ? 'bg-white/25 text-white'
                          : 'bg-[#22C55E] text-white'
                      }`}
                    >
                      {accountInitials}
                    </span>
                  )}
                  <span className="text-xs font-bold hidden lg:inline max-w-[84px] truncate">
                    {accountDisplayName}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal('profile')}
                  title="Sign in with Google for Profile & Vault"
                  className={`studio-press flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:px-2.5 sm:py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer sm:min-h-[40px] shrink-0 ${
                    activeTab === 'profile'
                      ? 'bg-[#22C55E] text-white border-[#22C55E]'
                      : isDark
                      ? 'bg-[#12161F] hover:bg-[#191F2C] text-white border-[#232A38]'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                  }`}
                >
                  <LogIn className="w-4 h-4 text-[#22C55E] shrink-0" />
                  <span className="hidden sm:inline">Sign In</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <Suspense fallback={null}>
        {isSettingsOpen && (
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            onOpenCloudSync={() => setIsCloudSyncOpen(true)}
            onOpenProfile={() => setActiveTab('profile')}
            isInstalled={isInstalled}
            onTriggerInstall={handleInstallClick}
          />
        )}

        {isInstallModalOpen && (
          <InstallAppModal
            isOpen={isInstallModalOpen}
            onClose={() => setIsInstallModalOpen(false)}
          />
        )}

        {isCloudSyncOpen && (
          <CloudSyncModal
            isOpen={isCloudSyncOpen}
            onClose={() => setIsCloudSyncOpen(false)}
          />
        )}
      </Suspense>
    </>
  );
};
