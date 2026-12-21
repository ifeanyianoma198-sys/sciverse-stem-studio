import { useState, useEffect, useRef, useCallback } from 'react';
import { useVoiceInput } from '../../hooks/useVoiceInput';
import { VOICE_PERSONAS, scoreAndSelectVoice } from '../../services/voicePersonaEngine';
import { RouteStepItem, VoiceLanguageChoice, VoiceLogEntry } from './gpsTypes';

export const VOICE_LANGUAGE_OPTIONS: Array<{
  code: VoiceLanguageChoice;
  label: string;
}> = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-NG', label: 'English (Nigeria)' },
  { code: 'fr-FR', label: 'Français (French)' },
  { code: 'es-ES', label: 'Español (Spanish)' },
  { code: 'de-DE', label: 'Deutsch (German)' },
  { code: 'pt-BR', label: 'Português (Portuguese)' },
  { code: 'ar-SA', label: 'العربية (Arabic)' },
];

export const GPS_VOICE_PERSONA_IDS = ['breeze', 'cove', 'juniper', 'amara', 'chidi'];

/**
 * Expands road/distance abbreviations cleanly so browser TTS sounds natural and human-like.
 */
export function normalizeSpokenNavigationText(raw: string): string {
  let text = raw
    .replace(/\r\n|\r|\n/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';

  // Clean slashes between road names e.g. "Ikorodu Rd/A1" -> "Ikorodu Rd, A1"
  text = text.replace(/\s*\/\s*(?=[A-Z0-9])/g, ', ');

  // Expand street/road suffixes cleanly
  text = text
    .replace(/\bRd\.?(?=\s|,|\.|$)/gi, 'Road')
    .replace(/\bAve\.?(?=\s|,|\.|$)/gi, 'Avenue')
    .replace(/\bBlvd\.?(?=\s|,|\.|$)/gi, 'Boulevard')
    .replace(/\bExpy\.?(?=\s|,|\.|$)/gi, 'Expressway')
    .replace(/\bHwy\.?(?=\s|,|\.|$)/gi, 'Highway')
    .replace(/\bPkwy\.?(?=\s|,|\.|$)/gi, 'Parkway')
    .replace(/\bJct\.?(?=\s|,|\.|$)/gi, 'Junction')
    .replace(/\bCres\.?(?=\s|,|\.|$)/gi, 'Crescent')
    .replace(/\bLn\.?(?=\s|,|\.|$)/gi, 'Lane')
    .replace(/\bDr\.?(?=\s|,|\.|$)/gi, 'Drive')
    .replace(/\bSq\.?(?=\s|,|\.|$)/gi, 'Square')
    .replace(/\bkm\/h\b/gi, 'kilometres per hour')
    .replace(/\bmph\b/gi, 'miles per hour')
    .replace(/\b(\d+)\s*m\b/gi, '$1 metres')
    .replace(/\b(\d+(?:\.\d+)?)\s*km\b/gi, '$1 kilometres');

  // Expand single-letter compass words in turn directions ("Head N on..." / "Turn E...")
  text = text
    .replace(/\b(Head|Go|Continue|Keep|Turn)\s+N\b/g, '$1 north')
    .replace(/\b(Head|Go|Continue|Keep|Turn)\s+S\b/g, '$1 south')
    .replace(/\b(Head|Go|Continue|Keep|Turn)\s+E\b/g, '$1 east')
    .replace(/\b(Head|Go|Continue|Keep|Turn)\s+W\b/g, '$1 west')
    .replace(/\bNE\b/g, 'northeast')
    .replace(/\bNW\b/g, 'northwest')
    .replace(/\bSE\b/g, 'southeast')
    .replace(/\bSW\b/g, 'southwest');

  // Remove stray markdown symbols if AI reply or label contained any
  text = text.replace(/[*_`#]+/g, '');
  text = text.replace(/\.\s*\./g, '.').trim();
  return text;
}

export function formatDistanceSpoken(distanceMeters: number): string {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return '';
  if (distanceMeters >= 1000) {
    const km = distanceMeters / 1000;
    return km >= 10
      ? `${Math.round(km)} kilometres`
      : `${km.toFixed(1).replace(/\.0$/, '')} kilometres`;
  }
  const rounded = Math.max(20, Math.round(distanceMeters / 10) * 10);
  return `${rounded} metres`;
}

function lowerCaseFirst(s: string): string {
  if (!s) return '';
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function formatSpokenManeuver(instruction: string, distanceMeters: number): string {
  const cleanInst = normalizeSpokenNavigationText(instruction);
  if (!cleanInst) return '';
  if (distanceMeters <= 0) return cleanInst;
  const distPhrase = formatDistanceSpoken(distanceMeters);
  return `In ${distPhrase}, ${lowerCaseFirst(cleanInst)}`;
}

/**
 * Formats rich human co-pilot guidance: reads the active maneuver cleanly and previews the upcoming turn.
 */
export function formatCoPilotStepCue(
  currentStep: RouteStepItem,
  nextStep?: RouteStepItem | null,
  distanceRemainingMeters?: number,
  stage: 'step' | 'approaching' | 'turn_now' = 'step'
): string {
  const cleanCurr = normalizeSpokenNavigationText(currentStep.instruction);
  const cleanNext = nextStep ? normalizeSpokenNavigationText(nextStep.instruction) : '';

  if (stage === 'turn_now' && cleanNext) {
    return `Up ahead right now, ${lowerCaseFirst(cleanNext)}.`;
  }

  if (stage === 'approaching' && cleanNext) {
    const distPhrase = formatDistanceSpoken(distanceRemainingMeters ?? 200);
    return `In about ${distPhrase}, prepare to ${lowerCaseFirst(cleanNext)}.`;
  }

  const distPhrase = formatDistanceSpoken(distanceRemainingMeters ?? currentStep.distanceMeters);
  if (!cleanCurr) return '';

  const base = distPhrase
    ? `${cleanCurr} for ${distPhrase}`
    : cleanCurr;

  if (cleanNext) {
    return `${base}. After that, ${lowerCaseFirst(cleanNext)}.`;
  }
  return `${base}.`;
}

export function useGpsVoiceAssistant(onCommand: (transcript: string) => void | Promise<void>) {
  const [personaId, setPersonaId] = useState<string>('breeze');
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguageChoice>('en-US');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.95);
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [autoTurnByTurn, setAutoTurnByTurn] = useState<boolean>(true);
  const [autoStartGuidance, setAutoStartGuidance] = useState<boolean>(true);
  const [handsFreeLoop, setHandsFreeLoop] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [lastInstruction, setLastInstruction] = useState<string>('');
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [logs, setLogs] = useState<VoiceLogEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Voice GPS Co-Pilot ready. Start Live GPS on any active route to receive real-time distance-triggered turn instructions.',
      timestamp: Date.now(),
    },
  ]);

  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;

  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const speechRateRef = useRef(speechRate);
  speechRateRef.current = speechRate;
  const voiceLanguageRef = useRef<VoiceLanguageChoice>(voiceLanguage);
  voiceLanguageRef.current = voiceLanguage;
  const handsFreeRef = useRef(handsFreeLoop);
  handsFreeRef.current = handsFreeLoop;
  const isSpeakingRef = useRef(isSpeaking);
  isSpeakingRef.current = isSpeaking;
  const lastInstructionRef = useRef<string>('');

  const speakSeqRef = useRef<number>(0);
  const queueRef = useRef<string[]>([]);
  const speakTimerRef = useRef<number | null>(null);
  const watchdogTimerRef = useRef<number | null>(null);
  const resumePulseRef = useRef<number | null>(null);
  const audioUnlockedRef = useRef<boolean>(false);

  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const clearSpeechTimers = useCallback(() => {
    if (speakTimerRef.current !== null) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (watchdogTimerRef.current !== null) {
      window.clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
    if (resumePulseRef.current !== null) {
      window.clearInterval(resumePulseRef.current);
      resumePulseRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!speechSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      if (list.length > 0) setAvailableVoices(list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      clearSpeechTimers();
      window.speechSynthesis.onvoiceschanged = null;
      window.speechSynthesis.cancel();
    };
  }, [clearSpeechTimers, speechSupported]);

  /**
   * Unlocks browser SpeechSynthesis inside a direct user click so subsequent
   * async navigation events (like route calculation finishing) play reliably.
   */
  const unlockAudio = useCallback(() => {
    if (!speechSupported || audioUnlockedRef.current) return;
    audioUnlockedRef.current = true;
    try {
      window.speechSynthesis.resume();
      if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
        const primer = new SpeechSynthesisUtterance(' ');
        primer.volume = 0;
        primer.rate = 2;
        window.speechSynthesis.speak(primer);
      }
    } catch {
      // Ignore browser quirks
    }
  }, [speechSupported]);

  const appendLog = useCallback((role: 'user' | 'assistant', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLogs((prev) => [
      { id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, role, text: clean, timestamp: Date.now() },
      ...prev.slice(0, 39),
    ]);
  }, []);

  const stopSpeaking = useCallback(() => {
    speakSeqRef.current += 1;
    queueRef.current = [];
    clearSpeechTimers();
    if (speechSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
  }, [clearSpeechTimers, speechSupported]);

  const micRef = useRef<{
    isListening: boolean;
    toggleListening: () => void;
    stopListening: () => void;
  }>({
    isListening: false,
    toggleListening: () => {},
    stopListening: () => {},
  });

  const handleRecognizedSpeech = useCallback(
    (transcript: string) => {
      const cleaned = transcript.trim();
      if (!cleaned) return;
      // Ignore accidental mic feedback while TTS is actively speaking
      if (isSpeakingRef.current) return;
      appendLog('user', cleaned);
      void onCommandRef.current(cleaned);
    },
    [appendLog]
  );

  const voiceInput = useVoiceInput(handleRecognizedSpeech, {
    language: voiceLanguage,
    mode: 'general',
  });

  micRef.current = {
    isListening: voiceInput.isListening,
    toggleListening: voiceInput.toggleListening,
    stopListening: voiceInput.stopListening,
  };

  const dispatchUtterance = useCallback(
    (phrase: string, seqId: number) => {
      if (!speechSupported || isMutedRef.current || speakSeqRef.current !== seqId) {
        return;
      }

      const targetLang = voiceLanguageRef.current || 'en-US';
      const persona = VOICE_PERSONAS.find((p) => p.id === personaId) || VOICE_PERSONAS[0];
      const utterance = new SpeechSynthesisUtterance(phrase);
      const selectedVoice = scoreAndSelectVoice(availableVoices, persona, undefined, targetLang);
      utterance.lang = targetLang;
      if (selectedVoice) {
        utterance.voice = selectedVoice;
      }
      utterance.pitch = persona.pitch;
      utterance.rate = Math.max(0.7, Math.min(1.4, persona.rate * speechRateRef.current));
      utterance.volume = Math.max(0, Math.min(1, volumeRef.current));

      let settled = false;
      const finishCurrent = () => {
        if (settled) return;
        settled = true;
        if (watchdogTimerRef.current !== null) {
          window.clearTimeout(watchdogTimerRef.current);
          watchdogTimerRef.current = null;
        }
        if (resumePulseRef.current !== null) {
          window.clearInterval(resumePulseRef.current);
          resumePulseRef.current = null;
        }

        if (speakSeqRef.current !== seqId) return;

        // Play next queued step/clause if any remain
        if (queueRef.current.length > 0 && !isMutedRef.current) {
          const nextPhrase = queueRef.current.shift()!;
          speakTimerRef.current = window.setTimeout(() => {
            dispatchUtterance(nextPhrase, seqId);
          }, 180);
          return;
        }

        isSpeakingRef.current = false;
        setIsSpeaking(false);

        if (handsFreeRef.current && !isMutedRef.current) {
          window.setTimeout(() => {
            if (handsFreeRef.current && !micRef.current.isListening && !isSpeakingRef.current) {
              micRef.current.toggleListening();
            }
          }, 380);
        }
      };

      utterance.onstart = () => {
        if (speakSeqRef.current !== seqId) return;
        isSpeakingRef.current = true;
        setIsSpeaking(true);
      };
      utterance.onend = finishCurrent;
      utterance.onerror = finishCurrent;

      // Safety watchdog in case Chrome drops the onend event after long speech / tab backgrounding
      const estimatedMs = Math.max(6000, Math.min(28000, phrase.length * 95));
      watchdogTimerRef.current = window.setTimeout(finishCurrent, estimatedMs);

      // Chrome pause-bug keepalive pulse
      resumePulseRef.current = window.setInterval(() => {
        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch {
          // ignore
        }
      }, 3500);

      isSpeakingRef.current = true;
      setIsSpeaking(true);

      try {
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      } catch {
        finishCurrent();
      }
    },
    [availableVoices, personaId, speechSupported]
  );

  const speak = useCallback(
    (rawText: string, options?: { log?: boolean; interrupt?: boolean; isNavInstruction?: boolean }) => {
      const clean = normalizeSpokenNavigationText(rawText);
      if (!clean) return;
      if (options?.isNavInstruction) {
        lastInstructionRef.current = clean;
        setLastInstruction(clean);
      }
      if (options?.log !== false) {
        appendLog('assistant', rawText.trim());
      }
      if (isMutedRef.current || !speechSupported) {
        return;
      }

      // Pause active speech recognition briefly while assistant speaks so it does not hear itself
      if (micRef.current.isListening && handsFreeRef.current) {
        micRef.current.stopListening();
      }

      if (options?.interrupt === false && (isSpeakingRef.current || window.speechSynthesis.speaking)) {
        queueRef.current.push(clean);
        return;
      }

      speakSeqRef.current += 1;
      const mySeq = speakSeqRef.current;
      queueRef.current = [];
      clearSpeechTimers();

      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }

      // Small delay after cancel() prevents Chrome from swallowing the next utterance
      speakTimerRef.current = window.setTimeout(() => {
        dispatchUtterance(clean, mySeq);
      }, 45);
    },
    [appendLog, clearSpeechTimers, dispatchUtterance, speechSupported]
  );

  const speakSequence = useCallback(
    (items: string[], logSummary?: string, isNavInstruction = false) => {
      const cleaned = items.map((i) => normalizeSpokenNavigationText(i)).filter(Boolean);
      if (cleaned.length === 0) return;

      if (isNavInstruction) {
        const navPhrase = cleaned[cleaned.length - 1] || cleaned.join(' ');
        lastInstructionRef.current = navPhrase;
        setLastInstruction(navPhrase);
      }

      if (logSummary) {
        appendLog('assistant', logSummary);
      } else {
        appendLog('assistant', cleaned.join(' '));
      }

      if (isMutedRef.current || !speechSupported) return;

      if (micRef.current.isListening && handsFreeRef.current) {
        micRef.current.stopListening();
      }

      speakSeqRef.current += 1;
      const mySeq = speakSeqRef.current;
      queueRef.current = cleaned.slice(1);
      clearSpeechTimers();

      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }

      speakTimerRef.current = window.setTimeout(() => {
        dispatchUtterance(cleaned[0], mySeq);
      }, 50);
    },
    [appendLog, clearSpeechTimers, dispatchUtterance, speechSupported]
  );

  const repeatLastInstruction = useCallback(
    (fallbackInstruction?: string) => {
      const phrase = lastInstructionRef.current || fallbackInstruction || '';
      if (!phrase) {
        speak('No turn instruction has been announced yet. Start a route first.', { interrupt: true });
        return;
      }
      speak(phrase, { interrupt: true, isNavInstruction: true });
    },
    [speak]
  );

  const wrappedToggleListening = useCallback(() => {
    unlockAudio();
    // If assistant is currently talking when user taps mic, interrupt immediately to listen
    if (isSpeakingRef.current) {
      stopSpeaking();
    }
    voiceInput.toggleListening();
  }, [stopSpeaking, unlockAudio, voiceInput]);

  const toggleHandsFreeLoop = useCallback(() => {
    unlockAudio();
    setHandsFreeLoop((prev) => {
      const next = !prev;
      if (next) {
        if (!micRef.current.isListening && !voiceInput.isTranscribing) {
          micRef.current.toggleListening();
        }
      } else if (micRef.current.isListening) {
        micRef.current.stopListening();
      }
      return next;
    });
  }, [unlockAudio, voiceInput.isTranscribing]);

  return {
    personaId,
    setPersonaId,
    personas: VOICE_PERSONAS.filter((p) => GPS_VOICE_PERSONA_IDS.includes(p.id)),
    voiceLanguage,
    setVoiceLanguage,
    voiceLanguages: VOICE_LANGUAGE_OPTIONS,
    isMuted,
    setIsMuted: (next: boolean) => {
      setIsMuted(next);
      if (next) stopSpeaking();
      else unlockAudio();
    },
    volume,
    setVolume,
    speechRate,
    setSpeechRate,
    autoTurnByTurn,
    setAutoTurnByTurn,
    autoStartGuidance,
    setAutoStartGuidance,
    lastInstruction,
    repeatLastInstruction,
    handsFreeLoop,
    toggleHandsFreeLoop,
    isSpeaking,
    speechSupported,
    logs,
    appendLog,
    speak,
    speakSequence,
    stopSpeaking,
    unlockAudio,
    ...voiceInput,
    toggleListening: wrappedToggleListening,
  };
}
