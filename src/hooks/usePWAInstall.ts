import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __SCIVERSE_DEFERRED_PROMPT__?: BeforeInstallPromptEvent | null;
  }
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
    Boolean(window.matchMedia?.('(display-mode: window-controls-overlay)')?.matches) ||
    (window.navigator as unknown as { standalone?: boolean })?.standalone === true ||
    (document.referrer || '').includes('android-app://')
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== 'undefined' && window.__SCIVERSE_DEFERRED_PROMPT__) {
      return window.__SCIVERSE_DEFERRED_PROMPT__;
    }
    return null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [isIOS, setIsIOS] = useState(false);
  const [isIOSSafari, setIsIOSSafari] = useState(false);
  const [isIOSOtherBrowser, setIsIOSOtherBrowser] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isDesktop, setIsDesktop] = useState(true);
  const [canInstall, setCanInstall] = useState<boolean>(() => {
    return typeof window !== 'undefined' && Boolean(window.__SCIVERSE_DEFERRED_PROMPT__);
  });
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    // 0. Detect if running inside an iframe (e.g. AI Studio preview)
    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }
    setIsInIframe(inIframe);

    // 1. Detect standalone / window-controls-overlay mode (installed on PC or phone)
    setIsInstalled(checkIsStandalone());

    const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
    const wcoQuery = window.matchMedia?.('(display-mode: window-controls-overlay)');
    const handleDisplayModeChange = () => {
      setIsInstalled(checkIsStandalone());
    };
    standaloneQuery?.addEventListener?.('change', handleDisplayModeChange);
    wcoQuery?.addEventListener?.('change', handleDisplayModeChange);

    // 2. Detect platform & browser
    const userAgent = (window.navigator?.userAgent || '').toLowerCase();
    const isIPadOS = (navigator as unknown as { platform?: string; maxTouchPoints?: number }).platform === 'MacIntel' &&
      ((navigator as unknown as { maxTouchPoints?: number }).maxTouchPoints || 0) > 1;
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent) || isIPadOS;
    const isAndroidDevice = /android/.test(userAgent);
    const isSafari = /safari/.test(userAgent) && !/crios|fxios|opios|mercury|instagram|fbav|messenger/.test(userAgent);
    const isSafariOnIOS = isIOSDevice && isSafari;
    const isOtherOnIOS = isIOSDevice && !isSafari;

    setIsIOS(isIOSDevice);
    setIsIOSSafari(isSafariOnIOS);
    setIsIOSOtherBrowser(isOtherOnIOS);
    setIsAndroid(isAndroidDevice);
    setIsDesktop(!isIOSDevice && !isAndroidDevice);

    // 3. Consume any early beforeinstallprompt captured before React mounted
    if (window.__SCIVERSE_DEFERRED_PROMPT__) {
      setDeferredPrompt(window.__SCIVERSE_DEFERRED_PROMPT__);
      setCanInstall(true);
    }

    // 4. Capture future beforeinstallprompt (Chrome, Edge, Brave on PC & Android)
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__SCIVERSE_DEFERRED_PROMPT__ = promptEvent;
      setDeferredPrompt(promptEvent);
      setCanInstall(true);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      window.__SCIVERSE_DEFERRED_PROMPT__ = null;
      setDeferredPrompt(null);
      setCanInstall(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      standaloneQuery?.removeEventListener?.('change', handleDisplayModeChange);
      wcoQuery?.removeEventListener?.('change', handleDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerInstall = async (): Promise<boolean> => {
    const promptEvent = deferredPrompt || window.__SCIVERSE_DEFERRED_PROMPT__;
    if (!promptEvent) {
      return false;
    }
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        window.__SCIVERSE_DEFERRED_PROMPT__ = null;
        setDeferredPrompt(null);
        setCanInstall(false);
        return true;
      }
    } catch (err) {
      console.error('Install prompt error:', err);
    }
    return false;
  };

  return {
    canInstall,
    isInstalled,
    isIOS,
    isIOSSafari,
    isIOSOtherBrowser,
    isAndroid,
    isDesktop,
    isInIframe,
    triggerInstall,
    deferredPrompt,
  };
}
