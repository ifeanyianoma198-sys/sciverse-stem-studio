import React from 'react';
import {
  Calculator,
  Sparkles,
  MessageSquare,
  Orbit,
  PawPrint,
  Navigation,
  LayoutGrid,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { useAppLanguage } from '../contexts/LanguageContext';
import { prefetchTab } from '../utils/tabPrefetch';

interface MobileBottomNavProps {
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  onOpenDirectory: () => void;
}

const PRIMARY_MOBILE_TABS = [
  { id: 'scientific', labelKey: 'scientific', fallback: 'Calc', icon: Calculator },
  { id: 'ai_solver', labelKey: 'ai_solver', fallback: 'Solver', icon: Sparkles },
  { id: 'ai_chat', labelKey: 'ai_chat', fallback: 'Chat', icon: MessageSquare },
  { id: 'gps_map', labelKey: '', fallback: 'GPS', icon: Navigation },
  { id: 'solar_system', labelKey: '', fallback: 'Solar', icon: Orbit },
  { id: 'animals_room', labelKey: '', fallback: 'Animals', icon: PawPrint },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenDirectory,
}) => {
  const { isDark } = useTheme();
  const { t } = useAppLanguage();

  const isPrimaryTab = PRIMARY_MOBILE_TABS.some((item) => item.id === activeTab);

  return (
    <nav
      aria-label="Mobile quick navigation"
      className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t pb-[env(safe-area-inset-bottom,0px)] ${
        isDark
          ? 'bg-[#090B10]/96 border-[#1E2430]'
          : 'bg-white/96 border-slate-200/90'
      }`}
    >
      <div className="grid grid-cols-7 items-center h-[54px] max-w-lg mx-auto px-0.5">
        {PRIMARY_MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const label = item.labelKey ? t(item.labelKey, item.fallback) : item.fallback;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              onPointerDown={() => prefetchTab(item.id)}
              onFocus={() => prefetchTab(item.id)}
              className={`studio-press relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer px-0.5 min-w-0 ${
                active
                  ? 'text-[#22C55E]'
                  : isDark
                  ? 'text-zinc-400 hover:text-white'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {active && (
                <span className="absolute top-0.5 w-6 h-[2px] rounded-full bg-[#22C55E]" />
              )}
              <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.4 : 1.9} />
              <span className="text-[10px] font-semibold tracking-tight leading-none truncate max-w-full">
                {label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenDirectory}
          className={`studio-press relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer px-0.5 min-w-0 ${
            !isPrimaryTab
              ? 'text-[#22C55E]'
              : isDark
              ? 'text-zinc-400 hover:text-white'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {!isPrimaryTab && (
            <span className="absolute top-0.5 w-6 h-[2px] rounded-full bg-[#22C55E]" />
          )}
          <LayoutGrid className="w-[18px] h-[18px] shrink-0" strokeWidth={!isPrimaryTab ? 2.4 : 1.9} />
          <span className="text-[10px] font-semibold tracking-tight leading-none truncate max-w-full">
            Tools
          </span>
        </button>
      </div>
    </nav>
  );
};
