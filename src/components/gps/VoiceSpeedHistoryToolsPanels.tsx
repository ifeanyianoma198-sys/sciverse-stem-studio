import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Radio,
  Gauge,
  RotateCcw,
  BatteryCharging,
  History,
  Star,
  Trash2,
  Map as MapIcon,
  Ruler,
  Mountain,
  ArrowLeftRight,
  Loader2,
  Play,
  Square,
  Undo2,
  Navigation,
  Download,
  AlertTriangle,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import {
  AnnouncementDistancesConfig,
  AnnouncementThresholdKey,
  DynamicJourneySnapshot,
  GpsTelemetry,
  JourneyRecord,
  LatLngPoint,
  MeasurementToolMode,
  VoiceLanguageChoice,
  VoiceLogEntry,
} from './gpsTypes';
import {
  compassLabel,
  decimalToDms,
  dmsToDecimal,
  formatClockTime,
  formatDurationMs,
  formatDurationSeconds,
  kmToMiles,
  parseDecimalPair,
} from './gpsMath';
import { downloadJourneyAsCsv, downloadJourneyAsGpx } from './gpsExport';
import { VoicePersona } from '../../services/voicePersonaEngine';

/* ==================== 1. AI VOICE ASSISTANT PANEL ==================== */
interface GpsVoiceAssistantPanelProps {
  isDark: boolean;
  cardBg: string;
  subCardBg: string;
  isListening: boolean;
  isTranscribing: boolean;
  isSpeaking: boolean;
  isThinkingReply?: boolean;
  interimTranscript: string;
  voiceError: string | null;
  handsFreeLoop: boolean;
  isMuted: boolean;
  volume: number;
  speechRate: number;
  autoTurnByTurn: boolean;
  autoStartGuidance: boolean;
  autoJourneyAnnouncements: boolean;
  announcementDistances: AnnouncementDistancesConfig;
  voiceLanguage: VoiceLanguageChoice;
  voiceLanguages: Array<{ code: VoiceLanguageChoice; label: string }>;
  personaId: string;
  personas: VoicePersona[];
  logs: VoiceLogEntry[];
  hasActiveRoute: boolean;
  activeDestinationLabel?: string;
  currentStepSummary?: string;
  distanceToNextTurnMeters?: number | null;
  turnWindowArmed?: boolean;
  lastInstruction?: string;
  onToggleListening: () => void;
  onToggleHandsFree: () => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onChangeSpeechRate: (rate: number) => void;
  onToggleAutoTurnByTurn: () => void;
  onToggleAutoStartGuidance: () => void;
  onToggleAutoJourneyAnnouncements: () => void;
  onToggleDistanceThreshold: (key: AnnouncementThresholdKey) => void;
  onChangeVoiceLanguage: (lang: VoiceLanguageChoice) => void;
  onChangePersona: (id: string) => void;
  onSubmitCommand: (text: string) => void;
  onStopSpeaking: () => void;
  onStartVoiceGuidance: () => void;
  onRepeatLastInstruction: () => void;
  onReadWalkthrough: () => void;
  onSpeakNextTurn: () => void;
  onTestVoice: () => void;
}

const SAMPLE_VOICE_COMMANDS = [
  'Guide me',
  'Where am I?',
  'Navigate from Lagos to Ibadan',
  'What is my next turn?',
  'What is my current speed?',
  'How much time will I save if I travel at 100 kilometres per hour?',
  'Find the nearest hospital',
  'Take me to the nearest filling station',
  'Repeat the last direction',
  'Stop navigation',
];

export const GpsVoiceAssistantPanel: React.FC<GpsVoiceAssistantPanelProps> = ({
  isDark,
  cardBg,
  subCardBg,
  isListening,
  isTranscribing,
  isSpeaking,
  isThinkingReply,
  interimTranscript,
  voiceError,
  handsFreeLoop,
  isMuted,
  volume,
  speechRate,
  autoTurnByTurn,
  autoStartGuidance,
  autoJourneyAnnouncements,
  announcementDistances,
  voiceLanguage,
  voiceLanguages,
  personaId,
  personas,
  logs,
  hasActiveRoute,
  activeDestinationLabel,
  currentStepSummary,
  distanceToNextTurnMeters,
  turnWindowArmed,
  lastInstruction,
  onToggleListening,
  onToggleHandsFree,
  onToggleMute,
  onChangeVolume,
  onChangeSpeechRate,
  onToggleAutoTurnByTurn,
  onToggleAutoStartGuidance,
  onToggleAutoJourneyAnnouncements,
  onToggleDistanceThreshold,
  onChangeVoiceLanguage,
  onChangePersona,
  onSubmitCommand,
  onStopSpeaking,
  onStartVoiceGuidance,
  onRepeatLastInstruction,
  onReadWalkthrough,
  onSpeakNextTurn,
  onTestVoice,
}) => {
  const [typedCmd, setTypedCmd] = useState('');

  const submitTyped = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = typedCmd.trim();
    if (!cleaned) return;
    setTypedCmd('');
    onSubmitCommand(cleaned);
  };

  return (
    <div className={`rounded-2xl border p-4 space-y-3.5 ${cardBg}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-sky-400" />
          <span>AI Voice GPS Co-Pilot</span>
        </h2>

        <div className="flex items-center gap-1.5">
          {isSpeaking && (
            <button
              type="button"
              onClick={onStopSpeaking}
              className="px-2 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-[11px] font-semibold cursor-pointer"
            >
              Stop Voice
            </button>
          )}
          <button
            type="button"
            onClick={onTestVoice}
            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              isDark
                ? 'bg-[#121825] border-[#263042] text-sky-300 hover:border-sky-500/50'
                : 'bg-slate-100 border-slate-200 text-sky-700'
            }`}
            title="Hear a sample spoken greeting"
          >
            Test Audio
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
              isMuted
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : isDark
                  ? 'bg-[#121825] border-[#263042] text-emerald-400'
                  : 'bg-slate-100 border-slate-200 text-emerald-700'
            }`}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{isMuted ? 'Muted' : 'Audio On'}</span>
          </button>
        </div>
      </div>

      {/* Dedicated Guided Navigation Action Bar */}
      <div className={`rounded-xl border p-3 space-y-2.5 ${subCardBg}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className={`text-[10px] font-semibold uppercase tracking-wider ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                {hasActiveRoute ? `Guiding to ${activeDestinationLabel || 'Destination'}` : 'Ready to Guide'}
              </div>
              {hasActiveRoute && distanceToNextTurnMeters !== null && distanceToNextTurnMeters !== undefined && (
                <span className={`text-[10px] font-mono font-bold tabular-nums ${turnWindowArmed ? 'text-amber-300' : 'text-emerald-400'}`}>
                  {turnWindowArmed
                    ? 'In turn zone'
                    : distanceToNextTurnMeters >= 1000
                      ? `${(distanceToNextTurnMeters / 1000).toFixed(1)} km to turn`
                      : `${Math.round(distanceToNextTurnMeters)} m to turn`}
                </span>
              )}
            </div>
            <div className="text-xs font-semibold truncate mt-0.5">
              {currentStepSummary || 'Select a destination or speak where you are going.'}
            </div>
            {lastInstruction && (
              <div className={`text-[11px] truncate mt-0.5 ${isDark ? 'text-sky-300/90' : 'text-sky-700'}`}>
                Last cue: &ldquo;{lastInstruction}&rdquo;
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onStartVoiceGuidance}
            className="flex-1 min-w-[130px] py-2 px-3 rounded-xl bg-sky-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 hover:brightness-105 cursor-pointer"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>{hasActiveRoute ? 'Resume Guidance' : 'Start Voice Guidance'}</span>
          </button>

          <button
            type="button"
            onClick={onRepeatLastInstruction}
            className={`px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
              isDark
                ? 'bg-[#151D2B] border-[#263042] text-sky-300 hover:border-sky-500/50'
                : 'bg-white border-slate-300 text-sky-700'
            }`}
            title="Repeat the last spoken navigation instruction"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Repeat Last</span>
          </button>

          {hasActiveRoute && (
            <>
              <button
                type="button"
                onClick={onSpeakNextTurn}
                className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  isDark
                    ? 'bg-[#151D2B] border-[#263042] text-emerald-300 hover:border-emerald-500/50'
                    : 'bg-white border-slate-300 text-emerald-700'
                }`}
              >
                Next Turn
              </button>
              <button
                type="button"
                onClick={onReadWalkthrough}
                className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  isDark
                    ? 'bg-[#151D2B] border-[#263042] text-zinc-200 hover:border-sky-500/50'
                    : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                Preview Route
              </button>
            </>
          )}
        </div>
      </div>

      {/* Primary Mic + Hands-Free Controls */}
      <div className={`rounded-xl border p-3 space-y-3 ${subCardBg}`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isTranscribing}
            onClick={onToggleListening}
            className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
              isListening
                ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/25'
                : 'bg-[#22C55E] text-[#051109] hover:brightness-105'
            }`}
          >
            {isTranscribing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing Voice...</span>
              </>
            ) : isListening ? (
              <>
                <MicOff className="w-4 h-4" />
                <span>Stop Listening</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                <span>Tap &amp; Speak Command</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleHandsFree}
            className={`px-3 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              handsFreeLoop
                ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                : isDark
                  ? 'bg-[#151D2B] border-[#263042] text-zinc-300'
                  : 'bg-white border-slate-300 text-slate-700'
            }`}
            title="Automatically keep listening after each spoken answer"
          >
            <Radio className={`w-3.5 h-3.5 ${handsFreeLoop ? 'animate-pulse' : ''}`} />
            <span>Hands-Free</span>
          </button>
        </div>

        {interimTranscript && (
          <div className="text-xs italic text-sky-300 bg-sky-500/10 rounded-lg px-2.5 py-1.5">
            &ldquo;{interimTranscript}&rdquo;
          </div>
        )}

        {isThinkingReply && (
          <div className="text-xs text-emerald-300 bg-emerald-500/10 rounded-lg px-2.5 py-1.5 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Checking live route &amp; telemetry...</span>
          </div>
        )}

        {voiceError && (
          <div className="text-[11px] text-amber-300 bg-amber-500/10 rounded-lg px-2.5 py-1.5">
            {voiceError}
          </div>
        )}

        {/* Voice Language, Persona, Speed & Volume */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div>
            <label className={`block text-[10px] mb-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Voice Language
            </label>
            <select
              value={voiceLanguage}
              onChange={(e) => onChangeVoiceLanguage(e.target.value as VoiceLanguageChoice)}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${
                isDark
                  ? 'bg-[#070A10] border-[#263042] text-zinc-100'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            >
              {voiceLanguages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`block text-[10px] mb-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Navigator Voice
            </label>
            <select
              value={personaId}
              onChange={(e) => onChangePersona(e.target.value)}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${
                isDark
                  ? 'bg-[#070A10] border-[#263042] text-zinc-100'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.accent})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`block text-[10px] mb-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Speaking Pace
            </label>
            <select
              value={speechRate}
              onChange={(e) => onChangeSpeechRate(Number(e.target.value))}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${
                isDark
                  ? 'bg-[#070A10] border-[#263042] text-zinc-100'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            >
              <option value={0.85}>0.85x Clear</option>
              <option value={1}>1.0x Natural</option>
              <option value={1.15}>1.15x Brisk</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between text-[10px] mb-1">
              <span className={isDark ? 'text-zinc-400' : 'text-slate-600'}>Volume</span>
              <span className="font-mono font-semibold tabular-nums">{Math.round(volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>
        </div>

        {/* Configurable Distance Trigger Points */}
        <div className="space-y-1.5 pt-1">
          <div className={`text-[10px] font-semibold uppercase tracking-wider ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
            Turn Announcement Distances
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: '3km', label: '3 km' },
                { key: '1km', label: '1 km' },
                { key: '500m', label: '500 m' },
                { key: '100m', label: '100 m' },
                { key: 'turn_now', label: 'At Turn' },
              ] as Array<{ key: AnnouncementThresholdKey; label: string }>
            ).map((item) => {
              const active = announcementDistances[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onToggleDistanceThreshold(item.key)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    active
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                      : isDark
                        ? 'bg-[#0C111B] border-[#232D3F] text-zinc-500 line-through'
                        : 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center justify-between text-xs cursor-pointer">
            <span className={isDark ? 'text-zinc-300' : 'text-slate-700'}>
              Enable distance-based turn announcements
            </span>
            <input
              type="checkbox"
              checked={autoTurnByTurn}
              onChange={onToggleAutoTurnByTurn}
              className="rounded border-zinc-600 text-emerald-500 focus:ring-0"
            />
          </label>

          <label className="flex items-center justify-between text-xs cursor-pointer">
            <span className={isDark ? 'text-zinc-300' : 'text-slate-700'}>
              Auto-start voice guidance when route starts
            </span>
            <input
              type="checkbox"
              checked={autoStartGuidance}
              onChange={onToggleAutoStartGuidance}
              className="rounded border-zinc-600 text-sky-500 focus:ring-0"
            />
          </label>

          <label className="flex items-center justify-between text-xs cursor-pointer">
            <span className={isDark ? 'text-zinc-300' : 'text-slate-700'}>
              Announce speed, remaining time &amp; arrival updates
            </span>
            <input
              type="checkbox"
              checked={autoJourneyAnnouncements}
              onChange={onToggleAutoJourneyAnnouncements}
              className="rounded border-zinc-600 text-sky-500 focus:ring-0"
            />
          </label>
        </div>
      </div>

      {/* Type Command Fallback */}
      <form onSubmit={submitTyped} className="flex items-center gap-2">
        <input
          type="text"
          value={typedCmd}
          onChange={(e) => setTypedCmd(e.target.value)}
          placeholder="Ask anything or give a command (e.g. Guide me to Ibadan)"
          className={`flex-1 px-3 py-2 rounded-xl border text-xs outline-none focus:ring-2 focus:ring-sky-500/40 ${
            isDark
              ? 'bg-[#070A10] border-[#263042] text-white placeholder:text-zinc-500'
              : 'bg-slate-50 border-slate-300 text-slate-900'
          }`}
        />
        <button
          type="submit"
          className="p-2.5 rounded-xl bg-sky-500 text-slate-950 font-bold hover:brightness-105 cursor-pointer"
          aria-label="Send command"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>

      {/* Quick Tap Voice Commands */}
      <div className="space-y-1.5">
        <div className={`text-[10px] font-semibold uppercase tracking-wider ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
          Quick Voice Commands
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_VOICE_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => onSubmitCommand(cmd)}
              className={`px-2 py-1 rounded-lg border text-[11px] text-left cursor-pointer ${
                isDark
                  ? 'bg-[#121825] border-[#253042] text-zinc-300 hover:border-sky-500/50'
                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
              }`}
            >
              &ldquo;{cmd}&rdquo;
            </button>
          ))}
        </div>
      </div>

      {/* Transcript & Assistant Feed */}
      <div className={`rounded-xl border p-2.5 max-h-52 overflow-y-auto space-y-2 ${subCardBg}`}>
        {logs.map((entry) => (
          <div
            key={entry.id}
            className={`text-xs px-2.5 py-2 rounded-lg ${
              entry.role === 'user'
                ? 'bg-sky-500/15 text-sky-200 ml-4'
                : isDark
                  ? 'bg-[#0D131F] text-zinc-200 mr-2'
                  : 'bg-white text-slate-800 mr-2'
            }`}
          >
            <div className="text-[10px] opacity-65 mb-0.5 font-semibold">
              {entry.role === 'user' ? 'You' : 'SciVerse Navigator'}
            </div>
            <div className="leading-relaxed">{entry.text}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ==================== 2. ADVANCED SPEEDOMETER PANEL ==================== */
interface GpsSpeedometerPanelProps {
  isDark: boolean;
  cardBg: string;
  subCardBg: string;
  gps: GpsTelemetry | null;
  isLiveTracking: boolean;
  batterySaverMode: boolean;
  maxSpeedMs: number;
  avgSpeedKmh: number;
  rollingAvgSpeedKmh?: number;
  dynamicSnapshot?: DynamicJourneySnapshot | null;
  currentTimeMs?: number;
  destinationLabel?: string | null;
  tripDistanceKm: number;
  tripDurationSec: number;
  isRecordingJourney: boolean;
  speedLimitKmh?: number;
  speedAlertEnabled?: boolean;
  onChangeSpeedLimitKmh?: (limit: number) => void;
  onToggleSpeedAlert?: () => void;
  onToggleLiveTracking: () => void;
  onToggleBatterySaver: () => void;
  onResetTrip: () => void;
  onToggleRecordJourney: () => void;
}

const SPEED_LIMIT_PRESETS = [40, 60, 80, 100, 120];

export const GpsSpeedometerPanel: React.FC<GpsSpeedometerPanelProps> = ({
  isDark,
  cardBg,
  subCardBg,
  gps,
  isLiveTracking,
  batterySaverMode,
  maxSpeedMs,
  avgSpeedKmh,
  rollingAvgSpeedKmh = 0,
  dynamicSnapshot,
  currentTimeMs,
  destinationLabel,
  tripDistanceKm,
  tripDurationSec,
  isRecordingJourney,
  speedLimitKmh = 80,
  speedAlertEnabled = false,
  onChangeSpeedLimitKmh,
  onToggleSpeedAlert,
  onToggleLiveTracking,
  onToggleBatterySaver,
  onResetTrip,
  onToggleRecordJourney,
}) => {
  const { accentPalette } = useTheme();
  const accentPrimary = isDark ? accentPalette.primary : accentPalette.primaryLightMode;
  const accentText = isDark ? (accentPalette.darkText || accentPalette.light) : accentPalette.primaryLightMode;

  const speedKmh = gps?.speedMs !== null && gps?.speedMs !== undefined ? gps.speedMs * 3.6 : 0;
  const speedMs = gps?.speedMs ?? 0;
  const speedMph = speedMs * 2.236936292;
  const peakKmh = maxSpeedMs * 3.6;
  const isOverLimit = Boolean(speedAlertEnabled && isLiveTracking && speedKmh > speedLimitKmh + 0.5);

  // Radial gauge arc progress (0 to 180 km/h range)
  const clampedPct = Math.min(1, Math.max(0, speedKmh / 180));
  const dashLength = 220;
  const dashOffset = dashLength * (1 - clampedPct);

  return (
    <div className={`rounded-2xl border p-4 space-y-3.5 ${cardBg}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Gauge className="w-4 h-4 text-emerald-400 shrink-0" />
          <h2 className="text-sm font-bold truncate">Advanced GPS Speedometer</h2>
          {isLiveTracking && (
            <span className="text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
              · Auto-Live GPS
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleBatterySaver}
          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
            batterySaverMode
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : isDark
                ? 'bg-[#121825] border-[#263042] text-zinc-400'
                : 'bg-slate-100 border-slate-200 text-slate-600'
          }`}
          title="Throttle background updates when stationary or tab hidden"
        >
          <BatteryCharging className="w-3.5 h-3.5" />
          <span>{batterySaverMode ? 'Eco GPS' : 'High Rate'}</span>
        </button>
      </div>

      {/* SVG Speedometer Dial */}
      <div
        className={`rounded-xl border p-4 flex flex-col items-center ${
          isOverLimit ? 'border-rose-500 bg-rose-500/10' : subCardBg
        }`}
      >
        <div className="relative w-52 h-32 flex items-end justify-center">
          <svg viewBox="0 0 180 105" className="w-full h-full overflow-visible">
            <path
              d="M 20 90 A 70 70 0 0 1 160 90"
              fill="none"
              stroke={isDark ? '#1E293B' : '#CBD5E1'}
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 20 90 A 70 70 0 0 1 160 90"
              fill="none"
              stroke={isOverLimit ? '#F43F5E' : accentPrimary}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={dashLength}
              strokeDashoffset={dashOffset}
              className="transition-all duration-300"
            />
          </svg>
          <div className="absolute bottom-1 text-center">
            <div
              className="text-3xl font-mono font-extrabold tabular-nums leading-none"
              style={{ color: isOverLimit ? '#FB7185' : accentText }}
            >
              {speedKmh.toFixed(1)}
            </div>
            <div className={`text-[11px] font-semibold mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              km/h
            </div>
          </div>
        </div>

        <div className={`mt-2 flex items-center gap-3 text-xs font-mono tabular-nums ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
          <span>{speedMs.toFixed(2)} m/s</span>
          <span>&middot;</span>
          <span>{speedMph.toFixed(1)} mph</span>
          <span>&middot;</span>
          <span className="text-sky-400">
            {!isLiveTracking
              ? 'Paused'
              : !gps
                ? 'Acquiring GPS...'
                : gps.speedSource === 'sensor'
                  ? 'GPS Sensor'
                  : gps.speedSource === 'computed'
                    ? 'Δd/Δt Live'
                    : 'Stationary'}
          </span>
        </div>

        {isOverLimit && (
          <div className="mt-2 px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-500/45 text-rose-300 text-xs font-bold inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Exceeding {speedLimitKmh} km/h Speed Limit</span>
          </div>
        )}
      </div>

      {/* Speed Limit Alert Threshold Controls */}
      {onToggleSpeedAlert && onChangeSpeedLimitKmh && (
        <div className={`rounded-xl border p-3 space-y-2 ${subCardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              <span>Speed Limit Chime &amp; Warning</span>
            </span>
            <button
              type="button"
              onClick={onToggleSpeedAlert}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                speedAlertEnabled
                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                  : isDark
                    ? 'bg-[#0E1420] border-[#263042] text-zinc-400'
                    : 'bg-white border-slate-300 text-slate-600'
              }`}
            >
              {speedAlertEnabled ? 'Alert On' : 'Alert Off'}
            </button>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {SPEED_LIMIT_PRESETS.map((lim) => (
              <button
                key={lim}
                type="button"
                onClick={() => onChangeSpeedLimitKmh(lim)}
                className={`py-1 rounded-lg border text-[11px] font-mono font-bold cursor-pointer ${
                  speedLimitKmh === lim
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : isDark
                      ? 'border-[#222C3F] bg-[#0B1019] text-zinc-400 hover:text-zinc-200'
                      : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {lim}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Telemetry Readout Grid */}
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className={`rounded-xl border p-2.5 ${subCardBg}`}>
          <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>Max Speed</div>
          <div className="font-mono font-bold text-sky-400 tabular-nums mt-0.5">
            {peakKmh.toFixed(1)} km/h
          </div>
        </div>
        <div className={`rounded-xl border p-2.5 ${subCardBg}`}>
          <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>Rolling Avg Speed</div>
          <div className="font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
            {(rollingAvgSpeedKmh > 0 ? rollingAvgSpeedKmh : avgSpeedKmh).toFixed(1)} km/h
          </div>
        </div>
        <div className={`rounded-xl border p-2.5 ${subCardBg}`}>
          <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>Distance</div>
          <div className="font-mono font-bold tabular-nums mt-0.5">
            {tripDistanceKm.toFixed(2)} km
          </div>
        </div>
        <div className={`rounded-xl border p-2.5 ${subCardBg}`}>
          <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>Duration</div>
          <div className="font-mono font-bold tabular-nums mt-0.5">
            {formatDurationSeconds(tripDurationSec)}
          </div>
        </div>
        <div className={`rounded-xl border p-2.5 ${subCardBg}`}>
          <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>Altitude</div>
          <div className="font-mono font-bold tabular-nums mt-0.5">
            {gps?.altitude !== null && gps?.altitude !== undefined ? `${gps.altitude} m` : 'N/A'}
          </div>
        </div>
        <div className={`rounded-xl border p-2.5 ${subCardBg}`}>
          <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>Accuracy / Hdg</div>
          <div className="font-mono font-bold tabular-nums mt-0.5">
            {gps?.accuracy ? `±${gps.accuracy}m` : '--'} ·{' '}
            {gps?.heading !== null && gps?.heading !== undefined ? compassLabel(gps.heading) : '--'}
          </div>
        </div>
      </div>

      {/* Connected Navigation Dynamic Speed-Adjusted ETA Strip */}
      {dynamicSnapshot ? (
        <div className={`rounded-xl border p-3 space-y-2 ${subCardBg}`}>
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold truncate" style={{ color: accentText }}>
              To {destinationLabel || 'Destination'}
            </span>
            <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
              {dynamicSnapshot.estimatedArrivalMs
                ? `ETA ${formatClockTime(dynamicSnapshot.estimatedArrivalMs, currentTimeMs)}`
                : '--'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
            <div>
              <span className="block text-[9px] font-sans opacity-65">Remaining</span>
              <strong>{dynamicSnapshot.remainingDistanceKm.toFixed(1)} km</strong>
            </div>
            <div>
              <span className="block text-[9px] font-sans opacity-65">Time Left</span>
              <strong className="text-amber-400">
                {dynamicSnapshot.estimatedRemainingMs !== null
                  ? formatDurationMs(dynamicSnapshot.estimatedRemainingMs)
                  : '--'}
              </strong>
            </div>
            <div>
              <span className="block text-[9px] font-sans opacity-65">Calc Speed</span>
              <strong>{dynamicSnapshot.effectiveSpeedKmh.toFixed(1)} km/h</strong>
            </div>
          </div>
          <div className={`text-[10px] pt-1 border-t border-slate-500/20 flex items-center justify-between gap-2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            <span>
              {dynamicSnapshot.etaBasis === 'live_rolling'
                ? 'Live speedometer speed dynamically updating ETA'
                : dynamicSnapshot.etaBasis === 'paused_avg'
                  ? 'Blended from recent rolling speed & route pace'
                  : 'Traffic baseline pace until movement detected'}
            </span>
            {dynamicSnapshot.trafficArrivalMs && (
              <span className="font-mono shrink-0">
                Traffic: {formatClockTime(dynamicSnapshot.trafficArrivalMs, currentTimeMs)}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className={`rounded-xl border p-3 text-xs ${subCardBg} ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          Plan a route in <strong>Route Planner</strong> to calculate live speed-adjusted Estimated Time of Arrival from this speedometer.
        </div>
      )}

      {/* Live Tracking & Recording Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onToggleLiveTracking}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            isLiveTracking
              ? 'bg-sky-500 text-slate-950'
              : 'bg-[#22C55E] text-[#051109]'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>{isLiveTracking ? 'Pause Live GPS' : 'Resume Live GPS'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleRecordJourney}
          className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            isRecordingJourney
              ? 'bg-rose-500 border-rose-400 text-white'
              : isDark
                ? 'bg-[#121825] border-[#263042] text-zinc-200 hover:border-emerald-500/40'
                : 'bg-slate-100 border-slate-300 text-slate-800'
          }`}
        >
          {isRecordingJourney ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isRecordingJourney ? 'Stop & Save Trip' : 'Record Journey'}</span>
        </button>

        <button
          type="button"
          onClick={onResetTrip}
          className={`p-2 rounded-xl border cursor-pointer ${
            isDark ? 'bg-[#121825] border-[#263042] text-zinc-400 hover:text-white' : 'bg-slate-100 border-slate-300'
          }`}
          title="Reset odometer stats"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

/* ==================== 3. JOURNEY HISTORY PANEL ==================== */
interface GpsJourneyHistoryPanelProps {
  isDark: boolean;
  cardBg: string;
  subCardBg: string;
  journeys: JourneyRecord[];
  activeReviewId: string | null;
  isRecordingJourney: boolean;
  onToggleRecordJourney: () => void;
  onReviewJourney: (record: JourneyRecord) => void;
  onClearReview: () => void;
  onToggleFavorite: (id: string) => void;
  onDeleteJourney: (id: string) => void;
}

export const GpsJourneyHistoryPanel: React.FC<GpsJourneyHistoryPanelProps> = ({
  isDark,
  cardBg,
  subCardBg,
  journeys,
  activeReviewId,
  isRecordingJourney,
  onToggleRecordJourney,
  onReviewJourney,
  onClearReview,
  onToggleFavorite,
  onDeleteJourney,
}) => {
  const sorted = [...journeys].sort((a, b) => {
    if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
    return b.endedAt - a.endedAt;
  });

  return (
    <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <History className="w-4 h-4 text-sky-400" />
          <span>Journey History ({journeys.length})</span>
        </h2>

        <button
          type="button"
          onClick={onToggleRecordJourney}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
            isRecordingJourney
              ? 'bg-rose-500 text-white'
              : 'bg-[#22C55E] text-[#051109]'
          }`}
        >
          {isRecordingJourney ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{isRecordingJourney ? 'Finish & Save' : 'Record Live Trip'}</span>
        </button>
      </div>

      {activeReviewId && (
        <div className="flex items-center justify-between text-xs bg-sky-500/10 border border-sky-500/35 rounded-xl px-3 py-2">
          <span className="text-sky-300 font-semibold">Showing saved journey trail on map</span>
          <button
            type="button"
            onClick={onClearReview}
            className="text-zinc-300 hover:text-white underline cursor-pointer"
          >
            Hide
          </button>
        </div>
      )}

      {sorted.length === 0 ? (
        <div className={`rounded-xl border p-4 text-xs text-center space-y-1.5 ${subCardBg}`}>
          <p className="font-semibold">No saved journeys yet</p>
          <p className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
            Tap <strong>Record Live Trip</strong> while moving, or save any planned route from the Route Planner.
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {sorted.map((j) => {
            const isReviewing = j.id === activeReviewId;
            return (
              <div
                key={j.id}
                className={`rounded-xl border p-3 space-y-2 ${
                  isReviewing ? 'border-sky-500 bg-sky-500/10' : subCardBg
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{j.title}</div>
                    <div className={`text-[11px] mt-0.5 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                      {new Date(j.endedAt).toLocaleDateString()} · {j.travelMode}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(j.id)}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        j.isFavorite ? 'text-amber-400' : 'text-zinc-500 hover:text-amber-300'
                      }`}
                      title={j.isFavorite ? 'Remove favorite' : 'Save favorite'}
                    >
                      <Star className={`w-3.5 h-3.5 ${j.isFavorite ? 'fill-amber-400' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteJourney(j.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 cursor-pointer"
                      title="Delete record"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-[11px] font-mono tabular-nums">
                  <div>
                    <span className="block text-[10px] font-sans opacity-65">Dist</span>
                    <strong>{j.distanceKm.toFixed(2)} km</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] font-sans opacity-65">Time</span>
                    <strong>{formatDurationSeconds(j.durationSec)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] font-sans opacity-65">Avg</span>
                    <strong>{j.avgSpeedKmh.toFixed(1)} km/h</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] font-sans opacity-65">Max</span>
                    <strong className="text-sky-400">{j.maxSpeedKmh.toFixed(1)} km/h</strong>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => (isReviewing ? onClearReview() : onReviewJourney(j))}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      isReviewing
                        ? 'bg-sky-500 text-slate-950 font-bold'
                        : isDark
                          ? 'bg-[#182235] text-sky-300 hover:bg-[#1E2A40]'
                          : 'bg-white border border-slate-200 text-sky-700'
                    }`}
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    <span>{isReviewing ? 'Showing on Map' : 'Review Route'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadJourneyAsGpx(j)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      isDark
                        ? 'bg-[#121927] border-[#243149] text-emerald-300 hover:border-emerald-400'
                        : 'bg-white border-slate-200 text-emerald-700'
                    }`}
                    title="Export journey track as GPX"
                  >
                    <Download className="w-3 h-3" />
                    <span>GPX</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadJourneyAsCsv(j)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      isDark
                        ? 'bg-[#121927] border-[#243149] text-sky-300 hover:border-sky-400'
                        : 'bg-white border-slate-200 text-sky-700'
                    }`}
                    title="Export journey telemetry & coordinates as CSV"
                  >
                    <Download className="w-3 h-3" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ==================== 4. MAP MEASUREMENT & CONVERTER TOOLS ==================== */
interface GpsMapToolsPanelProps {
  isDark: boolean;
  cardBg: string;
  subCardBg: string;
  toolMode: MeasurementToolMode;
  onChangeToolMode: (mode: MeasurementToolMode) => void;
  measurePoints: LatLngPoint[];
  measureLineKm: number;
  measureRoadMeters: number | null;
  measureRoadDurationMs: number | null;
  measureAreaSqM: number;
  measurePerimeterKm: number;
  altitudeResult: {
    lat: number;
    lng: number;
    elevationMeters: number | null;
    resolutionMeters: number | null;
    loading: boolean;
    error: string | null;
  } | null;
  gps: GpsTelemetry | null;
  onUndoMeasurePoint: () => void;
  onClearMeasurePoints: () => void;
  onComputeMeasureRoadDistance: () => void;
  onLookupGpsAltitude: () => void;
  onJumpMapToCoord: (pt: LatLngPoint) => void;
}

export const GpsMapToolsPanel: React.FC<GpsMapToolsPanelProps> = ({
  isDark,
  cardBg,
  subCardBg,
  toolMode,
  onChangeToolMode,
  measurePoints,
  measureLineKm,
  measureRoadMeters,
  measureRoadDurationMs,
  measureAreaSqM,
  measurePerimeterKm,
  altitudeResult,
  gps,
  onUndoMeasurePoint,
  onClearMeasurePoints,
  onComputeMeasureRoadDistance,
  onLookupGpsAltitude,
  onJumpMapToCoord,
}) => {
  const { accentPalette } = useTheme();
  const accentPrimary = isDark ? accentPalette.primary : accentPalette.primaryLightMode;
  const accentOnSolid = accentPalette.onSolid;

  const [decimalInput, setDecimalInput] = useState('6.5244, 3.3792');
  const [dmsLatDeg, setDmsLatDeg] = useState('6');
  const [dmsLatMin, setDmsLatMin] = useState('31');
  const [dmsLatSec, setDmsLatSec] = useState('27.84');
  const [dmsLatHem, setDmsLatHem] = useState<'N' | 'S'>('N');
  const [dmsLngDeg, setDmsLngDeg] = useState('3');
  const [dmsLngMin, setDmsLngMin] = useState('22');
  const [dmsLngSec, setDmsLngSec] = useState('45.12');
  const [dmsLngHem, setDmsLngHem] = useState<'E' | 'W'>('E');

  const parsedDec = parseDecimalPair(decimalInput);

  const syncDecimalToDms = (pt: LatLngPoint) => {
    setDecimalInput(`${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}`);
    const latDms = decimalToDms(pt.lat, true);
    const lngDms = decimalToDms(pt.lng, false);
    setDmsLatDeg(String(latDms.degrees));
    setDmsLatMin(String(latDms.minutes));
    setDmsLatSec(String(latDms.seconds));
    setDmsLatHem(latDms.hemisphere as 'N' | 'S');
    setDmsLngDeg(String(lngDms.degrees));
    setDmsLngMin(String(lngDms.minutes));
    setDmsLngSec(String(lngDms.seconds));
    setDmsLngHem(lngDms.hemisphere as 'E' | 'W');
  };

  const applyDmsToDecimal = () => {
    const lat = dmsToDecimal(Number(dmsLatDeg) || 0, Number(dmsLatMin) || 0, Number(dmsLatSec) || 0, dmsLatHem);
    const lng = dmsToDecimal(Number(dmsLngDeg) || 0, Number(dmsLngMin) || 0, Number(dmsLngSec) || 0, dmsLngHem);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      setDecimalInput(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    }
  };

  return (
    <div className={`rounded-2xl border p-4 space-y-3.5 ${cardBg}`}>
      <h2 className="text-sm font-bold flex items-center gap-2">
        <Ruler className="w-4 h-4" style={{ color: accentPrimary }} />
        <span>Map Measurement &amp; Surveying Tools</span>
      </h2>

      {/* Unique Map Tool Tabs (no duplicate Compass or Speed controls) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {[
          { id: 'distance_line' as MeasurementToolMode, label: 'Line Dist' },
          { id: 'distance_road' as MeasurementToolMode, label: 'Road Dist' },
          { id: 'area' as MeasurementToolMode, label: 'Area & Perim' },
          { id: 'altitude' as MeasurementToolMode, label: 'Altitude' },
          { id: 'converter' as MeasurementToolMode, label: 'Coords DMS' },
        ].map((t) => {
          const active = toolMode === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeToolMode(t.id)}
              style={
                active
                  ? {
                      backgroundColor: accentPrimary,
                      borderColor: accentPrimary,
                      color: accentOnSolid,
                    }
                  : undefined
              }
              className={`py-2 px-2 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                active
                  ? 'font-bold shadow-sm'
                  : isDark
                    ? 'bg-[#121825] border-[#263042] text-slate-300'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Point-based tools: Straight Line, Road Distance, Area */}
      {(toolMode === 'distance_line' || toolMode === 'distance_road' || toolMode === 'area') && (
        <div className={`rounded-xl border p-3 space-y-3 ${subCardBg}`}>
          <div className="text-xs leading-relaxed">
            {toolMode === 'distance_line' &&
              'Click anywhere on the map to add measurement vertices and calculate exact straight-line geodesic distance.'}
            {toolMode === 'distance_road' &&
              'Click two or more road points on the map, then calculate actual drivable road distance between Start and End.'}
            {toolMode === 'area' &&
              'Click 3 or more boundary points on the map to measure enclosed land Area and Perimeter.'}
          </div>

          <div className="flex items-center justify-between text-xs font-mono">
            <span>Points plotted: {measurePoints.length}</span>
            <div className="flex items-center gap-2">
              {measurePoints.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={onUndoMeasurePoint}
                    className="px-2 py-1 rounded-lg bg-zinc-700/40 hover:bg-zinc-700/60 text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearMeasurePoints}
                    className="px-2 py-1 rounded-lg bg-rose-500/20 text-rose-300 cursor-pointer"
                  >
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>

          {toolMode === 'distance_line' && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className={`rounded-lg p-2.5 border ${isDark ? 'border-[#253042] bg-[#0B1019]' : 'border-slate-200 bg-white'}`}>
                <div className="text-[10px] opacity-70">Straight-Line (Metric)</div>
                <div className="text-sm font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                  {measureLineKm < 1
                    ? `${Math.round(measureLineKm * 1000)} m`
                    : `${measureLineKm.toFixed(3)} km`}
                </div>
              </div>
              <div className={`rounded-lg p-2.5 border ${isDark ? 'border-[#253042] bg-[#0B1019]' : 'border-slate-200 bg-white'}`}>
                <div className="text-[10px] opacity-70">Straight-Line (Miles)</div>
                <div className="text-sm font-mono font-bold text-sky-400 tabular-nums mt-0.5">
                  {kmToMiles(measureLineKm).toFixed(3)} mi
                </div>
              </div>
            </div>
          )}

          {toolMode === 'distance_road' && (
            <div className="space-y-2">
              <button
                type="button"
                disabled={measurePoints.length < 2}
                onClick={onComputeMeasureRoadDistance}
                className="w-full py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs disabled:opacity-40 cursor-pointer"
              >
                Calculate Road Distance ({measurePoints.length >= 2 ? 'Ready' : 'Pick 2+ pts'})
              </button>
              {measureRoadMeters !== null && (
                <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                  <div className={`rounded-lg p-2.5 border ${isDark ? 'border-[#253042] bg-[#0B1019]' : 'border-slate-200 bg-white'}`}>
                    <div className="text-[10px] font-sans opacity-70">Road Distance</div>
                    <strong className="text-emerald-400">
                      {(measureRoadMeters / 1000).toFixed(2)} km ({kmToMiles(measureRoadMeters / 1000).toFixed(2)} mi)
                    </strong>
                  </div>
                  <div className={`rounded-lg p-2.5 border ${isDark ? 'border-[#253042] bg-[#0B1019]' : 'border-slate-200 bg-white'}`}>
                    <div className="text-[10px] font-sans opacity-70">Drive Time</div>
                    <strong className="text-sky-400">
                      {measureRoadDurationMs ? `${Math.max(1, Math.round(measureRoadDurationMs / 60000))} min` : '--'}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          )}

          {toolMode === 'area' && (
            <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
              <div className={`rounded-lg p-2.5 border ${isDark ? 'border-[#253042] bg-[#0B1019]' : 'border-slate-200 bg-white'}`}>
                <div className="text-[10px] font-sans opacity-70">Polygon Area</div>
                <strong className="text-emerald-400">
                  {measureAreaSqM >= 1_000_000
                    ? `${(measureAreaSqM / 1_000_000).toFixed(3)} km²`
                    : measureAreaSqM >= 10_000
                      ? `${(measureAreaSqM / 10_000).toFixed(2)} ha`
                      : `${Math.round(measureAreaSqM).toLocaleString()} m²`}
                </strong>
                <div className="text-[10px] opacity-65 mt-0.5">
                  {(measureAreaSqM / 4046.856).toFixed(2)} acres
                </div>
              </div>
              <div className={`rounded-lg p-2.5 border ${isDark ? 'border-[#253042] bg-[#0B1019]' : 'border-slate-200 bg-white'}`}>
                <div className="text-[10px] font-sans opacity-70">Perimeter</div>
                <strong className="text-sky-400">
                  {measurePerimeterKm < 1
                    ? `${Math.round(measurePerimeterKm * 1000)} m`
                    : `${measurePerimeterKm.toFixed(3)} km`}
                </strong>
                <div className="text-[10px] opacity-65 mt-0.5">
                  {kmToMiles(measurePerimeterKm).toFixed(2)} mi
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Altitude Lookup Tool */}
      {toolMode === 'altitude' && (
        <div className={`rounded-xl border p-3 space-y-3 ${subCardBg}`}>
          <div className="text-xs leading-relaxed">
            Tap any spot on the map to query real terrain elevation above sea level, or inspect your current GPS altitude.
          </div>

          <button
            type="button"
            disabled={!gps}
            onClick={onLookupGpsAltitude}
            className="w-full py-2 rounded-xl bg-sky-500 text-slate-950 font-bold text-xs disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Mountain className="w-3.5 h-3.5" />
            <span>Check Elevation at My Current GPS</span>
          </button>

          {altitudeResult?.loading && (
            <div className="text-xs text-sky-300 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Querying terrain elevation...</span>
            </div>
          )}

          {altitudeResult?.error && (
            <div className="text-xs text-amber-300">{altitudeResult.error}</div>
          )}

          {altitudeResult && altitudeResult.elevationMeters !== null && (
            <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
              <div className={`rounded-lg p-2.5 border ${isDark ? 'border-[#253042] bg-[#0B1019]' : 'border-slate-200 bg-white'}`}>
                <div className="text-[10px] font-sans opacity-70">Terrain Elevation</div>
                <strong className="text-base text-emerald-400">
                  {altitudeResult.elevationMeters.toFixed(1)} m
                </strong>
                <div className="text-[10px] opacity-70">
                  {(altitudeResult.elevationMeters * 3.28084).toFixed(0)} ft ASL
                </div>
              </div>
              <div className={`rounded-lg p-2.5 border ${isDark ? 'border-[#253042] bg-[#0B1019]' : 'border-slate-200 bg-white'}`}>
                <div className="text-[10px] font-sans opacity-70">Sample Point</div>
                <div className="text-[11px] font-semibold mt-0.5">
                  {altitudeResult.lat.toFixed(5)}, {altitudeResult.lng.toFixed(5)}
                </div>
                {gps?.altitude !== null && gps?.altitude !== undefined && (
                  <div className="text-[10px] opacity-70 mt-0.5">Device GPS: {gps.altitude} m</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Coordinate Converter */}
      {toolMode === 'converter' && (
        <div className={`rounded-xl border p-3 space-y-3 ${subCardBg}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400" />
              Decimal &harr; DMS Converter
            </span>
            {gps && (
              <button
                type="button"
                onClick={() => syncDecimalToDms({ lat: gps.lat, lng: gps.lng })}
                className="text-[11px] text-sky-400 hover:underline cursor-pointer"
              >
                Use Current GPS
              </button>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[10px] opacity-75">Decimal Degrees (Lat, Lng)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={decimalInput}
                onChange={(e) => setDecimalInput(e.target.value)}
                className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs font-mono outline-none ${
                  isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-white border-slate-300'
                }`}
              />
              <button
                type="button"
                disabled={!parsedDec}
                onClick={() => parsedDec && syncDecimalToDms(parsedDec)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[11px] disabled:opacity-40 cursor-pointer"
              >
                &rarr; DMS
              </button>
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <label className="text-[10px] opacity-75">Degrees, Minutes, Seconds (DMS)</label>
            <div className="grid grid-cols-4 gap-1">
              <input value={dmsLatDeg} onChange={(e) => setDmsLatDeg(e.target.value)} className={`px-2 py-1 rounded border font-mono text-xs ${isDark ? 'bg-[#070A10] border-[#263042]' : 'bg-white'}`} placeholder="Deg" />
              <input value={dmsLatMin} onChange={(e) => setDmsLatMin(e.target.value)} className={`px-2 py-1 rounded border font-mono text-xs ${isDark ? 'bg-[#070A10] border-[#263042]' : 'bg-white'}`} placeholder="Min" />
              <input value={dmsLatSec} onChange={(e) => setDmsLatSec(e.target.value)} className={`px-2 py-1 rounded border font-mono text-xs ${isDark ? 'bg-[#070A10] border-[#263042]' : 'bg-white'}`} placeholder="Sec" />
              <select value={dmsLatHem} onChange={(e) => setDmsLatHem(e.target.value as 'N' | 'S')} className={`px-2 py-1 rounded border font-mono text-xs ${isDark ? 'bg-[#070A10] border-[#263042]' : 'bg-white'}`}>
                <option value="N">N</option>
                <option value="S">S</option>
              </select>
            </div>
            <div className="grid grid-cols-4 gap-1">
              <input value={dmsLngDeg} onChange={(e) => setDmsLngDeg(e.target.value)} className={`px-2 py-1 rounded border font-mono text-xs ${isDark ? 'bg-[#070A10] border-[#263042]' : 'bg-white'}`} placeholder="Deg" />
              <input value={dmsLngMin} onChange={(e) => setDmsLngMin(e.target.value)} className={`px-2 py-1 rounded border font-mono text-xs ${isDark ? 'bg-[#070A10] border-[#263042]' : 'bg-white'}`} placeholder="Min" />
              <input value={dmsLngSec} onChange={(e) => setDmsLngSec(e.target.value)} className={`px-2 py-1 rounded border font-mono text-xs ${isDark ? 'bg-[#070A10] border-[#263042]' : 'bg-white'}`} placeholder="Sec" />
              <select value={dmsLngHem} onChange={(e) => setDmsLngHem(e.target.value as 'E' | 'W')} className={`px-2 py-1 rounded border font-mono text-xs ${isDark ? 'bg-[#070A10] border-[#263042]' : 'bg-white'}`}>
                <option value="E">E</option>
                <option value="W">W</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={applyDmsToDecimal}
              className={`flex-1 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                isDark ? 'bg-[#172133] border-[#2A3950] text-sky-300' : 'bg-white border-slate-300'
              }`}
            >
              DMS &rarr; Decimal
            </button>
            <button
              type="button"
              disabled={!parsedDec}
              onClick={() => parsedDec && onJumpMapToCoord(parsedDec)}
              className="flex-1 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold text-xs disabled:opacity-40 cursor-pointer"
            >
              Locate on Map
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
