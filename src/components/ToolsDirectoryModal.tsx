import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  X,
  Star,
  Download,
  LayoutGrid,
  Check,
} from 'lucide-react';
import {
  TOOL_CATEGORIES,
  SMARTSOLVE_TOOLS,
  ToolCategoryId,
  getLocalizedToolName,
  getToolById,
} from '../data/navigationCatalog';
import { useTheme } from '../contexts/ThemeContext';
import { useAppLanguage } from '../contexts/LanguageContext';

interface ToolsDirectoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  pinnedTabs: string[];
  recentTabs: string[];
  onTogglePin: (tabId: string) => void;
  isInstalled?: boolean;
  onTriggerInstall?: () => void;
}

export const ToolsDirectoryModal: React.FC<ToolsDirectoryModalProps> = ({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  pinnedTabs,
  recentTabs,
  onTogglePin,
  isInstalled,
  onTriggerInstall,
}) => {
  const { isDark } = useTheme();
  const { t } = useAppLanguage();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | ToolCategoryId>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    const focusTimer = window.setTimeout(() => searchInputRef.current?.focus(), 60);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, onClose]);

  const normalizedQuery = query.trim().toLowerCase();

  const matchingTools = useMemo(() => {
    return SMARTSOLVE_TOOLS.filter((tool) => {
      if (selectedCategory !== 'all' && tool.category !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      const localized = getLocalizedToolName(tool, t).toLowerCase();
      return (
        localized.includes(normalizedQuery) ||
        tool.name.toLowerCase().includes(normalizedQuery) ||
        tool.description.toLowerCase().includes(normalizedQuery) ||
        tool.keywords.some((k) => k.includes(normalizedQuery))
      );
    });
  }, [selectedCategory, normalizedQuery, t]);

  const pinnedList = useMemo(
    () =>
      pinnedTabs
        .map((id) => getToolById(id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item)),
    [pinnedTabs]
  );

  const recentList = useMemo(
    () =>
      recentTabs
        .filter((id) => !pinnedTabs.includes(id))
        .slice(0, 4)
        .map((id) => getToolById(id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item)),
    [recentTabs, pinnedTabs]
  );

  if (!isOpen) return null;

  const visibleCategories =
    selectedCategory === 'all'
      ? TOOL_CATEGORIES
      : TOOL_CATEGORIES.filter((c) => c.id === selectedCategory);

  const handleSelect = (tabId: string) => {
    onSelectTab(tabId);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1100] bg-black/80 flex items-end sm:items-center justify-center sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="All SciVerse Tools Directory"
        className={`w-full sm:max-w-4xl max-h-[90vh] sm:max-h-[86vh] rounded-t-3xl sm:rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-[#0C0C0F] border-[#27272A] text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Mobile Sheet Grabber */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className={`w-10 h-1 rounded-full ${isDark ? 'bg-zinc-700' : 'bg-slate-300'}`} />
        </div>

        {/* Modal Header */}
        <div
          className={`px-4 sm:px-6 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'bg-[#101014] border-[#27272A]' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/30 flex items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4 text-[#22C55E]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-extrabold tracking-tight truncate">
                All SciVerse Tools ({SMARTSOLVE_TOOLS.length})
              </h2>
              <p className={`text-[11px] truncate ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Jump straight to any calculator, AI tutor, 3D simulation, or study lab
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isInstalled && onTriggerInstall && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onTriggerInstall();
                }}
                className="px-3 py-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Install App</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Tools Directory"
              className={`p-2 rounded-xl transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center ${
                isDark
                  ? 'bg-[#18181D] hover:bg-[#27272A] text-zinc-400 hover:text-white'
                  : 'bg-slate-200/80 hover:bg-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Category Tabs */}
        <div
          className={`px-4 sm:px-6 py-3 border-b space-y-3 shrink-0 ${
            isDark ? 'bg-[#0C0C0F] border-[#27272A]' : 'bg-white border-slate-200'
          }`}
        >
          <div
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl border ${
              isDark
                ? 'bg-[#141418] border-[#27272A] focus-within:border-[#22C55E]'
                : 'bg-slate-50 border-slate-200 focus-within:border-[#22C55E]'
            }`}
          >
            <Search className="w-4 h-4 text-[#22C55E] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools, labs, or topics (e.g. titration, 3D physics, calculus, JAMB)..."
              className={`input-bare flex-1 bg-transparent text-xs sm:text-sm font-medium focus:outline-none ${
                isDark ? 'text-white placeholder:text-zinc-500' : 'text-slate-900 placeholder:text-slate-400'
              }`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                selectedCategory === 'all'
                  ? 'bg-[#22C55E] text-white border-[#22C55E]'
                  : isDark
                  ? 'bg-[#141418] text-zinc-300 border-[#27272A] hover:text-white'
                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:text-slate-900'
              }`}
            >
              All ({SMARTSOLVE_TOOLS.length})
            </button>
            {TOOL_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                    active
                      ? 'bg-[#22C55E] text-white border-[#22C55E]'
                      : isDark
                      ? 'bg-[#141418] text-zinc-300 border-[#27272A] hover:text-white'
                      : 'bg-slate-100 text-slate-600 border-slate-200 hover:text-slate-900'
                  }`}
                >
                  {cat.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Directory Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 pb-8">
          {/* Pinned & Recent (only when unfiltered on All) */}
          {!normalizedQuery && selectedCategory === 'all' && (pinnedList.length > 0 || recentList.length > 0) && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3
                  className={`text-[11px] font-bold uppercase tracking-wider ${
                    isDark ? 'text-zinc-400' : 'text-slate-500'
                  }`}
                >
                  Pinned & Recent Shortcuts
                </h3>
                <span className={`text-[11px] ${isDark ? 'text-zinc-500' : 'text-slate-400'}`}>
                  Tap ★ on any tool to pin
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {[...pinnedList, ...recentList].map((tool) => {
                  const Icon = tool.icon;
                  const isActive = activeTab === tool.id;
                  const isPinned = pinnedTabs.includes(tool.id);
                  return (
                    <button
                      key={`shortcut-${tool.id}`}
                      type="button"
                      onClick={() => handleSelect(tool.id)}
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#22C55E] text-white border-[#22C55E]'
                          : isDark
                          ? 'bg-[#15151A] border-[#27272A] hover:bg-[#1E1E24] text-zinc-100'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#22C55E]'}`} />
                      <span>{getLocalizedToolName(tool, t)}</span>
                      {isPinned && (
                        <Star className={`w-3 h-3 ${isActive ? 'text-white fill-white' : 'text-amber-400 fill-amber-400'}`} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Category Sections */}
          {matchingTools.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-bold">No matching tools found</p>
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Try searching a broader keyword like "math", "physics", "chemistry", or "exam".
              </p>
            </div>
          ) : (
            visibleCategories.map((category) => {
              const tools = matchingTools.filter((item) => item.category === category.id);
              if (tools.length === 0) return null;
              const CatIcon = category.icon;

              return (
                <section key={category.id} className="space-y-3">
                  <div className="flex items-center justify-between border-b pb-2 border-slate-200 dark:border-[#27272A]">
                    <div className="flex items-center gap-2">
                      <CatIcon className="w-4 h-4 text-[#22C55E]" />
                      <h3 className="text-xs sm:text-sm font-extrabold tracking-tight">
                        {category.label}
                      </h3>
                    </div>
                    <span className={`text-[11px] font-mono ${isDark ? 'text-zinc-500' : 'text-slate-400'}`}>
                      {tools.length} tools
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {tools.map((tool) => {
                      const Icon = tool.icon;
                      const isActive = activeTab === tool.id;
                      const isPinned = pinnedTabs.includes(tool.id);

                      return (
                        <div
                          key={tool.id}
                          className={`studio-card-lift studio-press group rounded-2xl border p-3 transition-colors flex items-start gap-2 ${
                            isActive
                              ? 'border-[#22C55E] bg-[#22C55E]/10'
                              : isDark
                              ? 'bg-[#12161F] border-[#232A38] hover:bg-[#171C28] hover:border-zinc-700'
                              : 'bg-slate-50/90 border-slate-200 hover:bg-white hover:border-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelect(tool.id)}
                            className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer"
                          >
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                isActive
                                  ? 'bg-[#22C55E] text-white'
                                  : isDark
                                  ? 'bg-[#1C1C22] text-[#22C55E]'
                                  : 'bg-white border border-slate-200 text-[#15803D]'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs sm:text-sm font-bold truncate">
                                  {getLocalizedToolName(tool, t)}
                                </span>
                                {isActive && <Check className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />}
                              </div>
                              <p
                                className={`text-[11px] leading-snug line-clamp-2 mt-0.5 ${
                                  isDark ? 'text-zinc-400' : 'text-slate-500'
                                }`}
                              >
                                {tool.description}
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePin(tool.id);
                            }}
                            title={isPinned ? 'Unpin from quick access' : 'Pin to quick access'}
                            aria-label={isPinned ? `Unpin ${tool.name}` : `Pin ${tool.name}`}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                              isPinned
                                ? 'text-amber-400'
                                : isDark
                                ? 'text-zinc-600 hover:text-zinc-300'
                                : 'text-slate-400 hover:text-slate-700'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
