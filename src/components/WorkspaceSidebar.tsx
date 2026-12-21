import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Star,
  LayoutGrid,
  X,
  Globe,
  PawPrint,
  Navigation,
  Download,
} from 'lucide-react';
import {
  TOOL_CATEGORIES,
  SMARTSOLVE_TOOLS,
  ToolCategoryId,
  getLocalizedToolName,
  getToolById,
} from '../data/navigationCatalog';
import { SOLAR_SYSTEM_BODIES, type PlanetId } from '../utils/solarSystemData';
import { useTheme } from '../contexts/ThemeContext';
import { useAppLanguage } from '../contexts/LanguageContext';
import { prefetchTab } from '../utils/tabPrefetch';

interface WorkspaceSidebarProps {
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  activePlanet?: PlanetId | null;
  onSelectPlanet?: (planetId: PlanetId | null) => void;
  pinnedTabs: string[];
  recentTabs: string[];
  onTogglePin: (tabId: string) => void;
  onOpenDirectory: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isInstalled?: boolean;
  onTriggerInstall?: () => void;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  activeTab,
  onSelectTab,
  activePlanet = null,
  onSelectPlanet,
  pinnedTabs,
  recentTabs,
  onTogglePin,
  onOpenDirectory,
  isCollapsed,
  onToggleCollapse,
  isInstalled = false,
  onTriggerInstall,
}) => {
  const { isDark } = useTheme();
  const { t } = useAppLanguage();
  const [filterText, setFilterText] = useState('');

  const activeTool = getToolById(activeTab);
  const [expandedCategories, setExpandedCategories] = useState<Record<ToolCategoryId, boolean>>({
    core_ai: true,
    gps_map: true,
    solar_system: true,
    animals_room: true,
    calculators: activeTool?.category === 'calculators',
    mathematics: activeTool?.category === 'mathematics',
    physics: activeTool?.category === 'physics',
    chemistry_bio: activeTool?.category === 'chemistry_bio',
    exam_study: activeTool?.category === 'exam_study',
  });

  useEffect(() => {
    if (activeTool) {
      setExpandedCategories((prev) =>
        prev[activeTool.category] ? prev : { ...prev, [activeTool.category]: true }
      );
    }
  }, [activeTool?.category]);

  const toggleCategory = (catId: ToolCategoryId) => {
    setExpandedCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const normalizedQuery = filterText.trim().toLowerCase();

  const filteredTools = useMemo(() => {
    if (!normalizedQuery) return [];
    return SMARTSOLVE_TOOLS.filter((tool) => {
      const localized = getLocalizedToolName(tool, t).toLowerCase();
      return (
        localized.includes(normalizedQuery) ||
        tool.name.toLowerCase().includes(normalizedQuery) ||
        tool.description.toLowerCase().includes(normalizedQuery) ||
        tool.keywords.some((k) => k.includes(normalizedQuery))
      );
    });
  }, [normalizedQuery, t]);

  const quickTools = useMemo(() => {
    const merged = Array.from(new Set([...pinnedTabs, 'gps_map', ...recentTabs])).slice(0, 7);
    return merged.map((id) => getToolById(id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [pinnedTabs, recentTabs]);

  if (isCollapsed) {
    return (
      <aside
        aria-label="Workspace navigation rail"
        className={`hidden lg:flex flex-col w-[68px] shrink-0 border-r select-none sticky top-[60px] h-[calc(100vh-60px)] z-30 transition-colors ${
          isDark
            ? 'bg-[#090B10] border-[#1E2430]'
            : 'bg-white border-slate-200/90'
        }`}
      >
        <div className="p-2.5 flex flex-col items-center gap-2 border-b border-slate-200 dark:border-[#1E2430]">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand Workspace Sidebar"
            aria-label="Expand Workspace Sidebar"
            className={`studio-press w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              isDark
                ? 'text-zinc-400 hover:text-white hover:bg-[#141822]'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenDirectory}
            title={`Browse All ${SMARTSOLVE_TOOLS.length} Tools`}
            aria-label={`Browse All ${SMARTSOLVE_TOOLS.length} Tools`}
            className={`studio-press w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer border ${
              isDark
                ? 'bg-[#11151E] border-[#232A38] text-[#22C55E] hover:bg-[#181E2B]'
                : 'bg-slate-50 border-slate-200 text-[#15803D] hover:bg-slate-100'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto scrollbar-none py-2.5 px-2 flex flex-col items-center gap-1.5">
          {quickTools.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeTab === tool.id;
            const label = getLocalizedToolName(tool, t);
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTab(tool.id)}
                onMouseEnter={() => prefetchTab(tool.id)}
                onFocus={() => prefetchTab(tool.id)}
                title={label}
                aria-label={label}
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#22C55E] text-white shadow-sm shadow-emerald-500/25'
                    : isDark
                    ? 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          {!quickTools.some((qt) => qt.id === 'solar_system') && (
            <button
              type="button"
              onClick={() => {
                if (onSelectPlanet) onSelectPlanet(null);
                else onSelectTab('solar_system');
              }}
              title="3D Solar System"
              aria-label="3D Solar System"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                activeTab === 'solar_system'
                  ? 'bg-[#22C55E] text-white shadow-sm shadow-emerald-500/25'
                  : isDark
                  ? 'text-zinc-300 hover:text-white hover:bg-[#18181B]'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Globe className="w-4 h-4 text-[#22C55E]" />
            </button>
          )}

          {!quickTools.some((qt) => qt.id === 'animals_room') && (
            <button
              type="button"
              onClick={() => onSelectTab('animals_room')}
              title="Animals & Subspecies Room"
              aria-label="Animals & Subspecies Room"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                activeTab === 'animals_room'
                  ? 'bg-[#22C55E] text-white shadow-sm shadow-emerald-500/25'
                  : isDark
                  ? 'text-zinc-300 hover:text-white hover:bg-[#18181B]'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <PawPrint className={`w-4 h-4 ${activeTab === 'animals_room' ? 'text-white' : 'text-[#22C55E]'}`} />
            </button>
          )}

          {!quickTools.some((qt) => qt.id === 'gps_map') && (
            <button
              type="button"
              onClick={() => onSelectTab('gps_map')}
              title="Live GPS Map & Navigator"
              aria-label="Live GPS Map & Navigator"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                activeTab === 'gps_map'
                  ? 'bg-[#22C55E] text-white shadow-sm shadow-emerald-500/25'
                  : isDark
                  ? 'text-zinc-300 hover:text-white hover:bg-[#18181B]'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Navigation className={`w-4 h-4 ${activeTab === 'gps_map' ? 'text-white' : 'text-[#22C55E]'}`} />
            </button>
          )}

          {activeTool && !quickTools.some((qt) => qt.id === activeTool.id) && activeTool.id !== 'solar_system' && activeTool.id !== 'animals_room' && activeTool.id !== 'gps_map' && (
            <>
              <div className="w-6 h-px bg-slate-200 dark:bg-[#27272A] my-1" />
              <button
                type="button"
                onClick={() => onSelectTab(activeTool.id)}
                title={getLocalizedToolName(activeTool, t)}
                className="w-10 h-10 rounded-xl flex items-center justify-center bg-[#22C55E] text-white shadow-sm cursor-pointer"
              >
                <activeTool.icon className="w-4 h-4" />
              </button>
            </>
          )}
        </nav>
        {!isInstalled && onTriggerInstall && (
          <div className="p-2 border-t border-slate-200 dark:border-[#1E2430] flex justify-center">
            <button
              type="button"
              onClick={onTriggerInstall}
              title="Install SciVerse on PC"
              aria-label="Install SciVerse on PC"
              className={`studio-press w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer border ${
                isDark
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <Download className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside
      aria-label="Workspace navigation"
      className={`hidden lg:flex flex-col w-[264px] shrink-0 border-r select-none sticky top-[60px] h-[calc(100vh-60px)] z-30 transition-colors ${
        isDark
          ? 'bg-[#090B10] border-[#1E2430]'
          : 'bg-white border-slate-200/90'
      }`}
    >
      {/* Top Controls + Filter */}
      <div className="p-3 border-b border-slate-200 dark:border-[#1E2430] space-y-2.5">
        <div className="flex items-center justify-between">
          <span
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? 'text-zinc-400' : 'text-slate-500'
            }`}
          >
            Workspace
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenDirectory}
              title={`Open All ${SMARTSOLVE_TOOLS.length} Tools Directory`}
              className={`studio-press px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                isDark
                  ? 'text-zinc-300 hover:text-white hover:bg-[#141822]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[#22C55E]" />
              <span className="tabular-nums">All {SMARTSOLVE_TOOLS.length}</span>
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse Sidebar"
              aria-label="Collapse Sidebar"
              className={`studio-press p-1.5 rounded-lg transition-colors cursor-pointer ${
                isDark
                  ? 'text-zinc-400 hover:text-white hover:bg-[#141822]'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline Sidebar Search Filter */}
        <div
          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
            isDark
              ? 'bg-[#121216] border-[#27272A] focus-within:border-[#22C55E]/60'
              : 'bg-slate-50 border-slate-200 focus-within:border-[#22C55E]'
          }`}
        >
          <Search className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-zinc-500' : 'text-slate-400'}`} />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter tools..."
            aria-label="Filter navigation tools"
            className={`input-bare flex-1 min-w-0 bg-transparent text-xs font-medium focus:outline-none ${
              isDark ? 'text-white placeholder:text-zinc-500' : 'text-slate-900 placeholder:text-slate-400'
            }`}
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              aria-label="Clear filter"
              className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Tool List */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {normalizedQuery ? (
          <div className="space-y-1">
            <div
              className={`px-2 text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${
                isDark ? 'text-zinc-500' : 'text-slate-400'
              }`}
            >
              Matches ({filteredTools.length})
            </div>
            {filteredTools.length === 0 ? (
              <div className={`px-2 py-4 text-xs ${isDark ? 'text-zinc-500' : 'text-slate-500'}`}>
                No tools match "{filterText}".
              </div>
            ) : (
              filteredTools.map((tool) => {
                const Icon = tool.icon;
                const isActive = activeTab === tool.id;
                const isPinned = pinnedTabs.includes(tool.id);
                return (
                  <div key={tool.id} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectTab(tool.id)}
                      onMouseEnter={() => prefetchTab(tool.id)}
                      onFocus={() => prefetchTab(tool.id)}
                      className={`flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#22C55E] text-white shadow-xs'
                          : isDark
                          ? 'text-zinc-300 hover:text-white hover:bg-[#18181B]'
                          : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{getLocalizedToolName(tool, t)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePin(tool.id)}
                      title={isPinned ? 'Unpin tool' : 'Pin tool to top'}
                      className={`p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                        isPinned
                          ? 'opacity-100 text-amber-400'
                          : isDark
                          ? 'text-zinc-500 hover:text-zinc-200'
                          : 'text-slate-400 hover:text-slate-700'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-amber-400' : ''}`} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <>
            {/* Quick Access (Pinned + Recent) */}
            {quickTools.length > 0 && (
              <div className="space-y-1">
                <div
                  className={`px-2 text-[10px] font-bold uppercase tracking-wider ${
                    isDark ? 'text-zinc-500' : 'text-slate-400'
                  }`}
                >
                  Quick Access
                </div>
                {quickTools.map((tool) => {
                  const Icon = tool.icon;
                  const isActive = activeTab === tool.id;
                  const isPinned = pinnedTabs.includes(tool.id);
                  return (
                    <div key={`quick-${tool.id}`} className="group flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectTab(tool.id)}
                        onMouseEnter={() => prefetchTab(tool.id)}
                        onFocus={() => prefetchTab(tool.id)}
                        className={`flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#22C55E] text-white shadow-xs'
                            : isDark
                            ? 'text-zinc-200 hover:text-white hover:bg-[#18181B]'
                            : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{getLocalizedToolName(tool, t)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePin(tool.id)}
                        title={isPinned ? 'Unpin' : 'Pin to top'}
                        className={`p-1.5 rounded-lg transition-opacity cursor-pointer ${
                          isPinned
                            ? 'text-amber-400 opacity-85 hover:opacity-100'
                            : 'opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <Star className={`w-3 h-3 ${isPinned ? 'fill-amber-400' : ''}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Category Groups */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#27272A]">
              {TOOL_CATEGORIES.map((category) => {
                const CatIcon = category.icon;
                const toolsInCat = SMARTSOLVE_TOOLS.filter((item) => item.category === category.id);
                const isExpanded = expandedCategories[category.id];
                const hasActiveChild = toolsInCat.some((item) => item.id === activeTab);

                return (
                  <div key={category.id} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => toggleCategory(category.id)}
                      className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        hasActiveChild
                          ? isDark
                            ? 'text-white bg-[#141418]'
                            : 'text-slate-900 bg-slate-100'
                          : isDark
                          ? 'text-zinc-400 hover:text-white hover:bg-[#141418]'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <CatIcon className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                        <span className="truncate">{category.label}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span className={`text-[10px] font-mono ${isDark ? 'text-zinc-500' : 'text-slate-400'}`}>
                          {toolsInCat.length}
                        </span>
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="pl-2 space-y-0.5 mt-0.5">
                        {toolsInCat.map((tool) => {
                          const Icon = tool.icon;
                          const isActive = activeTab === tool.id && (tool.id !== 'solar_system' || activePlanet === null);
                          const isPinned = pinnedTabs.includes(tool.id);
                          return (
                            <div key={tool.id} className="group flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (tool.id === 'solar_system' && onSelectPlanet) {
                                    onSelectPlanet(null);
                                  } else {
                                    onSelectTab(tool.id);
                                  }
                                }}
                                onMouseEnter={() => prefetchTab(tool.id)}
                                onFocus={() => prefetchTab(tool.id)}
                                title={tool.description}
                                className={`flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                                  isActive
                                    ? 'bg-[#22C55E] text-white font-semibold shadow-xs'
                                    : isDark
                                    ? 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {tool.id === 'solar_system' ? 'Full Solar System' : getLocalizedToolName(tool, t)}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onTogglePin(tool.id)}
                                title={isPinned ? 'Unpin tool' : 'Pin tool to quick access'}
                                className={`p-1 rounded-md transition-opacity cursor-pointer ${
                                  isPinned
                                    ? 'opacity-85 hover:opacity-100 text-amber-400'
                                    : 'opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                <Star className={`w-3 h-3 ${isPinned ? 'fill-amber-400' : ''}`} />
                              </button>
                            </div>
                          );
                        })}

                        {/* Per-planet section links inside the separate Solar System category */}
                        {category.id === 'solar_system' && onSelectPlanet && (
                          <div className="pt-1 mt-1 border-t border-slate-200/70 dark:border-[#27272A]/80 grid grid-cols-2 gap-1 pr-1">
                            {SOLAR_SYSTEM_BODIES.map((body) => {
                              const planetActive =
                                activeTab === 'solar_system' && activePlanet === body.id;
                              return (
                                <button
                                  key={body.id}
                                  type="button"
                                  onClick={() => onSelectPlanet(body.id)}
                                  title={`Open ${body.name} 3D section`}
                                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold text-left transition-colors cursor-pointer ${
                                    planetActive
                                      ? 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40'
                                      : isDark
                                      ? 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
                                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                  }`}
                                >
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: body.accentHex }}
                                  />
                                  <span className="truncate">
                                    {body.id === 'sun' ? 'Sun' : body.name}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </nav>

      {/* Sidebar Bottom Launcher */}
      <div className="p-2.5 border-t border-slate-200 dark:border-[#1E2430] space-y-2">
        {!isInstalled && onTriggerInstall && (
          <button
            type="button"
            onClick={onTriggerInstall}
            className={`studio-press w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              isDark
                ? 'bg-emerald-500/12 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-300'
                : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800'
            }`}
          >
            <Download className="w-3.5 h-3.5 text-[#22C55E]" />
            <span>Install SciVerse on PC</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenDirectory}
          className={`studio-press w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
            isDark
              ? 'bg-[#11151E] hover:bg-[#171C28] border-[#232A38] text-white'
              : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5 text-[#22C55E]" />
          <span>Explore All {SMARTSOLVE_TOOLS.length} Tools</span>
        </button>
      </div>
    </aside>
  );
};
