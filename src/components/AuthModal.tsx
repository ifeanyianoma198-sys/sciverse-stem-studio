import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AuthView } from './AuthView';
import { SciVerseLogoMark } from './SciVerseLogoMark';

interface AuthModalProps {
  onAuthenticated?: (redirectTab: string | null) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ onAuthenticated }) => {
  const {
    authModalOpen,
    closeAuthModal,
    pendingRedirectTab,
    clearPendingRedirectTab,
    user,
  } = useAuth();

  useEffect(() => {
    if (authModalOpen && user) {
      const targetTab = pendingRedirectTab;
      clearPendingRedirectTab();
      closeAuthModal();
      if (targetTab) {
        onAuthenticated?.(targetTab);
      }
    }
  }, [
    authModalOpen,
    user,
    pendingRedirectTab,
    clearPendingRedirectTab,
    closeAuthModal,
    onAuthenticated,
  ]);

  useEffect(() => {
    if (!authModalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[1150] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="SciVerse Google Sign-In"
        className="relative max-w-[690px] w-full max-h-[92vh] overflow-y-auto rounded-[2.75rem] border border-cyan-500/25 bg-[#08090e] text-white shadow-[0_0_80px_rgba(0,0,0,.75)]"
      >
        <div className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-emerald-500/20 blur-[70px]" />
        <div className="pointer-events-none absolute -bottom-20 -right-20 h-64 w-64 rounded-full bg-cyan-400/15 blur-[70px]" />
        <div className="pointer-events-none absolute inset-0 rounded-[2.75rem] border border-white/10" />

        <div
          className="relative flex items-center justify-between px-6 pt-5 sm:px-10 sm:pt-8"
        >
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close sign-in modal"
            className="ml-auto p-2 rounded-full text-zinc-100 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
          >
            <X className="w-8 h-8" strokeWidth={2.5} />
          </button>
        </div>

        <div className="relative px-7 pb-8 pt-10 sm:px-14 sm:pb-12 sm:pt-12 text-center">
          <div className="flex flex-col items-center">
            <SciVerseLogoMark className="w-36 h-36 sm:w-44 sm:h-44" />
            <div className="mt-2 text-5xl sm:text-6xl font-black tracking-tight">
              <span>Sci</span><span className="text-[#20cf67]">Verse</span>
            </div>
            <p className="mt-2 text-sm sm:text-base font-medium tracking-[0.28em] text-zinc-400">
              Learn · Solve · Excel
            </p>
          </div>

          <h1 className="mt-14 text-3xl sm:text-5xl font-black leading-tight">
            Continue to SciVerse
          </h1>
          <p className="mx-auto mt-5 max-w-md text-lg sm:text-xl leading-relaxed text-zinc-500">
            Access your account to unlock personalized learning.
          </p>

          <AuthView
            compact
            onSuccess={() => {
              const targetTab = pendingRedirectTab;
              clearPendingRedirectTab();
              closeAuthModal();
              if (targetTab) {
                onAuthenticated?.(targetTab);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
};
