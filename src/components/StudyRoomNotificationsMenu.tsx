import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  MessageCircle,
  Sparkles,
  Swords,
  Volume2,
  Hand,
  X,
  Smartphone,
} from 'lucide-react';
import {
  isDevPreviewHost,
  isIosDevice,
  isRunningStandalone,
  type NotificationPrefs,
} from '../services/studyRoomNotifications';

interface StudyRoomNotificationsMenuProps {
  prefs: NotificationPrefs;
  permission: NotificationPermission | 'unsupported';
  bgPushEnabled: boolean;
  bgPushSupported: boolean;
  bgPushBusy: boolean;
  bgPushStatusMsg: string;
  isMod: boolean;
  onUpdatePrefs: (next: NotificationPrefs) => void;
  onRequestPermission: () => Promise<void>;
  onEnableBgPush: () => Promise<void>;
  onDisableBgPush: () => Promise<void>;
  onSendBgPushTest: () => Promise<void>;
  onSendTest: () => Promise<void>;
}

export const StudyRoomNotificationsMenu: React.FC<StudyRoomNotificationsMenuProps> = ({
  prefs,
  permission,
  bgPushEnabled,
  bgPushSupported,
  bgPushBusy,
  bgPushStatusMsg,
  isMod,
  onUpdatePrefs,
  onRequestPermission,
  onEnableBgPush,
  onDisableBgPush,
  onSendBgPushTest,
  onSendTest,
}) => {
  const [open, setOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testSent, setTestSent] = useState(false);

  const showIosInstallHint = isIosDevice() && !isRunningStandalone() && permission !== 'granted';
  const onDevHost = isDevPreviewHost();
  const active = prefs.enabled;

  const toggleKey = (key: keyof NotificationPrefs) => {
    onUpdatePrefs({ ...prefs, [key]: !prefs[key] });
  };

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    setTestSent(false);
    try {
      await onSendTest();
      setTestSent(true);
      window.setTimeout(() => setTestSent(false), 2500);
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Notification settings"
        className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
          active && (bgPushEnabled || permission === 'granted')
            ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#15803D] dark:text-[#4ADE80]'
            : active
            ? 'border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-200 hover:border-[#22C55E]'
            : 'border-slate-200 dark:border-[#27272A] text-slate-400 hover:border-slate-400'
        }`}
      >
        {!active ? (
          <BellOff className="w-3.5 h-3.5" />
        ) : bgPushEnabled || permission === 'granted' ? (
          <BellRing className="w-3.5 h-3.5" />
        ) : (
          <Bell className="w-3.5 h-3.5" />
        )}
        <span>Alerts</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0E0E12] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#22C55E]" />
                  <span>Free Notifications</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Instant pop-up alerts, chimes & background push — completely free.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications menu"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C1C22] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Closed-App Background Web Push Card */}
            <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-900 dark:text-white">
                  Background Push (Even When Closed)
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    bgPushEnabled
                      ? 'bg-[#22C55E]/15 text-[#15803D] dark:text-[#4ADE80]'
                      : 'bg-slate-200 dark:bg-[#23232B] text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {bgPushEnabled ? 'Active' : 'Off'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {onDevHost
                  ? 'Available on your shared/published app URL (development preview disables background workers).'
                  : showIosInstallHint
                  ? 'On iPhone/iPad, tap Share → Add to Home Screen first, then open from your home screen to turn this on.'
                  : !bgPushSupported
                  ? 'This browser does not support closed-app Web Push. Open-tab alerts still work.'
                  : bgPushEnabled
                  ? 'Your device will wake up with alerts for new DMs, voice notes, group chat, and AI Quiz Battles even if the app is closed.'
                  : 'Receive free phone and desktop alerts even after you close this browser tab.'}
              </p>
              {!onDevHost && bgPushSupported && !showIosInstallHint && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {!bgPushEnabled ? (
                    <button
                      type="button"
                      disabled={bgPushBusy}
                      onClick={() => void onEnableBgPush()}
                      className="px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {bgPushBusy ? 'Enabling...' : 'Enable Background Push'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={bgPushBusy}
                        onClick={() => void onSendBgPushTest()}
                        className="px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {bgPushBusy ? 'Sending...' : 'Send Test Push'}
                      </button>
                      <button
                        type="button"
                        disabled={bgPushBusy}
                        onClick={() => void onDisableBgPush()}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32323B] text-slate-600 dark:text-zinc-300 hover:text-rose-500 text-[11px] font-semibold cursor-pointer"
                      >
                        Turn Off
                      </button>
                    </>
                  )}
                </div>
              )}
              {bgPushStatusMsg && (
                <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  {bgPushStatusMsg}
                </div>
              )}
            </div>

            {/* Browser / System permission status banner */}
            {permission === 'granted' ? (
              <div className="rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/10 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Browser pop-up alerts are active</span>
                </span>
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void handleTest()}
                  className="px-2.5 py-1 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white text-[11px] font-bold cursor-pointer shrink-0"
                >
                  {testSent ? 'Sent!' : testing ? 'Sending...' : 'Test Alert'}
                </button>
              </div>
            ) : permission === 'denied' ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                <div className="font-bold">Pop-up alerts are blocked in your browser</div>
                <p className="text-[11px] opacity-90">
                  Open your browser site settings (tap the lock/info icon next to the URL) and set Notifications to <strong>Allow</strong>. In-app banners and chimes still work right now.
                </p>
              </div>
            ) : showIosInstallHint ? (
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-xs text-sky-700 dark:text-sky-300 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span>On iPhone / iPad</span>
                </div>
                <p className="text-[11px] opacity-90">
                  Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>, open SciVerse from your home screen, then enable alerts above. In-app banners & chimes work immediately inside this tab.
                </p>
              </div>
            ) : permission === 'default' ? (
              <div className="rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/10 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-700 dark:text-zinc-200 font-medium">
                  Allow free phone/desktop pop-up alerts while this tab is open.
                </span>
                <button
                  type="button"
                  onClick={() => void onRequestPermission()}
                  className="px-3.5 py-2 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  Enable Alerts
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] px-3 py-2.5 text-xs text-slate-600 dark:text-zinc-400">
                This browser doesn’t support system pop-ups, so in-app alert banners and chimes will notify you instead.
              </div>
            )}

            {/* Toggle switches */}
            <div className="space-y-2">
              {[
                {
                  key: 'enabled' as const,
                  label: 'Notifications On',
                  desc: 'Master switch for all room alerts',
                  icon: Bell,
                },
                {
                  key: 'dms' as const,
                  label: 'Private DMs & Voice Notes',
                  desc: 'Alert when someone messages you privately',
                  icon: MessageCircle,
                },
                {
                  key: 'groupChat' as const,
                  label: 'Group Chat & Media',
                  desc: 'Alert for new room messages, photos & voice notes',
                  icon: Sparkles,
                },
                {
                  key: 'quizBattles' as const,
                  label: 'AI Quiz Battles',
                  desc: 'Alert when a host starts a new quiz round',
                  icon: Swords,
                },
                ...(isMod
                  ? [
                      {
                        key: 'handRaises' as const,
                        label: 'Raised Hands',
                        desc: 'Alert when a student raises their hand',
                        icon: Hand,
                      },
                    ]
                  : []),
                {
                  key: 'sound' as const,
                  label: 'Alert Chime',
                  desc: 'Play a soft sound when alerts arrive',
                  icon: Volume2,
                },
              ].map((item) => {
                const Icon = item.icon;
                const checked = prefs[item.key];
                const disabled = item.key !== 'enabled' && !prefs.enabled;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleKey(item.key)}
                    className={`w-full rounded-xl border px-3 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:opacity-45 ${
                      checked && !disabled
                        ? 'border-[#22C55E]/35 bg-[#22C55E]/5'
                        : 'border-slate-200 dark:border-[#27272A] bg-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          checked && !disabled ? 'text-[#22C55E]' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                          {item.desc}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                        checked ? 'bg-[#22C55E] justify-end' : 'bg-slate-300 dark:bg-zinc-700 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </span>
                  </button>
                );
              })}
            </div>

            {permission !== 'granted' && (
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleTest()}
                className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-[#27272A] hover:border-[#22C55E] text-xs font-bold text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                {testSent ? 'Test alert sent!' : 'Preview In-App Alert & Chime'}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
