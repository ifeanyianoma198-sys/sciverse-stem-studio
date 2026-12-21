import React, { useEffect, useState, useCallback } from 'react';
import { useTheme } from '../contexts/ThemeContext';
import { SciVerseLogoMark } from './SciVerseLogoMark';

type CurtainPhase = 'intro' | 'opening' | 'done';

const BRAND_LETTERS = ['S', 'c', 'i', 'V', 'e', 'r', 's', 'e'];

export const AppOpeningCurtain: React.FC = () => {
  const { isDark } = useTheme();
  const [phase, setPhase] = useState<CurtainPhase>(() => {
    try {
      if (typeof window !== 'undefined') {
        if (window.sessionStorage.getItem('sciverse_boot_seen') === '1') {
          return 'done';
        }
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
          return 'done';
        }
      }
    } catch {
      // ignore
    }
    return 'intro';
  });

  const triggerOpen = useCallback(() => {
    setPhase((prev) => (prev === 'intro' ? 'opening' : prev));
  }, []);

  useEffect(() => {
    // Hand off seamlessly from static pre-boot splash in index.html
    try {
      (window as unknown as { __SMARTSOLVE_MOUNTED__?: boolean }).__SMARTSOLVE_MOUNTED__ = true;
      const bootEl = document.getElementById('smartsolve-boot-splash');
      if (bootEl && bootEl.parentNode) {
        bootEl.parentNode.removeChild(bootEl);
      }
      window.sessionStorage.setItem('sciverse_boot_seen', '1');
    } catch {
      // ignore
    }

    if (phase === 'done') return;

    const handleKey = () => triggerOpen();
    window.addEventListener('keydown', handleKey, { once: true });

    // Snappy first-load reveal (~380ms intro + ~320ms split)
    const openTimer = window.setTimeout(() => {
      setPhase('opening');
    }, 380);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, 720);

    return () => {
      window.removeEventListener('keydown', handleKey);
      window.clearTimeout(openTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase, triggerOpen]);

  if (phase === 'done') return null;

  const isOpening = phase === 'opening';
  const surfaceBg = isDark ? 'bg-[#05070B]' : 'bg-[#F4F7FB]';
  const borderCol = isDark ? 'border-emerald-500/25' : 'border-emerald-500/30';
  const titleCol = isDark ? 'text-white' : 'text-slate-900';
  const subCol = isDark ? 'text-zinc-400' : 'text-slate-600';

  return (
    <div
      role="presentation"
      aria-hidden="true"
      onClick={triggerOpen}
      className={`fixed inset-0 z-[9999] overflow-hidden select-none ${
        isOpening ? 'pointer-events-none' : 'cursor-pointer'
      }`}
    >
      {/* Subtle Perspective Coordinate Grid on Shutters */}
      <div
        className={`absolute inset-x-0 top-0 h-1/2 ${surfaceBg} border-b ${borderCol} will-change-transform transition-transform duration-[320ms] ease-[cubic-bezier(0.76,0,0.24,1)] overflow-hidden ${
          isOpening ? '-translate-y-full' : 'translate-y-0'
        }`}
      >
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 50% 100%, rgba(34,197,94,0.28), transparent 62%), linear-gradient(to right, rgba(56,189,248,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.08) 1px, transparent 1px)'
              : 'radial-gradient(circle at 50% 100%, rgba(34,197,94,0.18), transparent 62%), linear-gradient(to right, rgba(15,23,42,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.05) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 40px 40px, 40px 40px',
          }}
        />
      </div>

      <div
        className={`absolute inset-x-0 bottom-0 h-1/2 ${surfaceBg} border-t ${borderCol} will-change-transform transition-transform duration-[320ms] ease-[cubic-bezier(0.76,0,0.24,1)] overflow-hidden ${
          isOpening ? 'translate-y-full' : 'translate-y-0'
        }`}
      >
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 50% 0%, rgba(56,189,248,0.24), transparent 62%), linear-gradient(to right, rgba(34,197,94,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,197,94,0.08) 1px, transparent 1px)'
              : 'radial-gradient(circle at 50% 0%, rgba(56,189,248,0.14), transparent 62%), linear-gradient(to right, rgba(15,23,42,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.05) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 40px 40px, 40px 40px',
          }}
        />
      </div>

      {/* Luminous Horizon Energy Seam */}
      <div
        className={`absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_20px_rgba(34,197,94,0.75)] transition-all duration-500 animate-curtainSeam ${
          isOpening ? 'opacity-0 scale-x-125' : 'opacity-100'
        }`}
      />

      {/* Centered Orbital Core + Staggered Brand Typography */}
      <div
        className={`absolute inset-0 flex flex-col items-center justify-center transition-all duration-[560ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isOpening ? 'opacity-0 scale-125' : 'opacity-100 scale-100'
        }`}
      >
        {/* Multi-ring Kinetic Atom / Space Core */}
        <div className="relative w-36 h-36 flex items-center justify-center mb-5 animate-curtainBadge">
          {/* Expanding pulse ring */}
          <div className="absolute inset-2 rounded-full border border-emerald-400/40 animate-curtainRipple" />

          {/* Outer tilted sky orbital track with orbiting electron */}
          <div className="absolute inset-0 animate-orbitSlow">
            <svg viewBox="0 0 128 128" className="w-full h-full">
              <ellipse
                cx="64"
                cy="64"
                rx="56"
                ry="24"
                transform="rotate(-28 64 64)"
                fill="none"
                stroke="rgba(56,189,248,0.5)"
                strokeWidth="1.75"
                strokeDasharray="6 4"
              />
              <circle cx="113" cy="38" r="4" fill="#38BDF8" />
            </svg>
          </div>

          {/* Inner counter-rotating emerald orbital track */}
          <div className="absolute inset-2 animate-orbitReverse">
            <svg viewBox="0 0 128 128" className="w-full h-full">
              <ellipse
                cx="64"
                cy="64"
                rx="52"
                ry="22"
                transform="rotate(34 64 64)"
                fill="none"
                stroke="rgba(34,197,94,0.58)"
                strokeWidth="2"
              />
              <circle cx="20" cy="34" r="4" fill="#4ADE80" />
            </svg>
          </div>

          {/* Core Emblem */}
          <div
            className={`relative w-20 h-20 rounded-2xl flex items-center justify-center border shadow-2xl ${
              isDark
                ? 'bg-[#090E17] border-emerald-400/45 shadow-emerald-500/30'
                : 'bg-slate-950 border-emerald-400/50 shadow-emerald-500/25'
            }`}
          >
            <SciVerseLogoMark className="w-12 h-12" />
          </div>
        </div>

        {/* Letter-by-letter crisp wordmark reveal */}
        <div className={`text-3xl sm:text-4xl font-display font-extrabold tracking-tight flex items-center ${titleCol}`}>
          {BRAND_LETTERS.map((ch, idx) => (
            <span
              key={idx}
              style={{ animationDelay: `${160 + idx * 65}ms` }}
              className={`inline-block animate-curtainLetter ${
                idx >= 3 ? 'text-[#22C55E]' : ''
              }`}
            >
              {ch}
            </span>
          ))}
        </div>

        <div
          style={{ animationDelay: '720ms' }}
          className={`text-xs sm:text-sm font-medium mt-2 tracking-wide animate-curtainLetter ${subCol}`}
        >
          Math · Physics · Biology · 3D Space
        </div>

        <div
          style={{ animationDelay: '1050ms' }}
          className={`text-[11px] font-medium mt-6 opacity-60 animate-curtainLetter ${subCol}`}
        >
          Tap anywhere to enter
        </div>
      </div>
    </div>
  );
};
