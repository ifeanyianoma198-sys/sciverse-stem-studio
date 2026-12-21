import React from 'react';
import { RefreshCw, Trash2, AlertTriangle, Calculator } from 'lucide-react';

interface Props {
  children: React.ReactNode;
  fallbackTitle?: string;
  onResetToHome?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('SmartSolve ErrorBoundary caught:', error, info);
    try {
      const splash = document.getElementById('smartsolve-boot-splash');
      if (splash && splash.parentNode) {
        splash.parentNode.removeChild(splash);
      }
    } catch {
      // ignore
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleClearCacheAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore cleanup failures
    }
    window.location.reload();
  };

  private handleResetView = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onResetToHome) {
      this.props.onResetToHome();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isChunkError =
      /dynamically imported module|Loading chunk|ChunkLoadError|Failed to fetch/i.test(
        this.state.errorMessage
      );

    return (
      <div className="min-h-[60vh] w-full flex items-center justify-center p-4 bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-white">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0C] p-6 shadow-xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold">
                {this.props.fallbackTitle || 'SciVerse Encountered a Display Issue'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {isChunkError
                  ? 'A newer update was deployed. Reloading will fetch the latest files.'
                  : 'Your saved calculations are safe. Choose a quick recovery option below.'}
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-xl bg-slate-100 dark:bg-[#121216] border border-slate-200 dark:border-[#27272A] px-3 py-2 text-[11px] font-mono text-slate-600 dark:text-zinc-400 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reload App</span>
            </button>

            {this.props.onResetToHome && (
              <button
                type="button"
                onClick={this.handleResetView}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#18181B] hover:bg-slate-200 dark:hover:bg-[#27272A] border border-slate-200 dark:border-[#27272A] text-xs font-bold cursor-pointer transition-colors"
              >
                <Calculator className="w-3.5 h-3.5 text-[#22C55E]" />
                <span>Calculator</span>
              </button>
            )}

            <button
              type="button"
              onClick={this.handleClearCacheAndReload}
              className="w-full flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#18181B] hover:bg-slate-200 dark:hover:bg-[#27272A] border border-slate-200 dark:border-[#27272A] text-xs font-semibold text-slate-600 dark:text-zinc-300 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Offline Cache &amp; Reload</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
