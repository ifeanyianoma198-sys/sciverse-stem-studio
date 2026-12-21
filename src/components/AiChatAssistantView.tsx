import React, { useState, useRef, useEffect, useCallback } from 'react';
import { buildApiUrl, parseJsonResponse } from '../lib/apiClient';
import { ChatMessage, ChatAttachment, ChatSession, ChatExplanationImage } from '../types';
import {
  loadChatSessions,
  saveChatSessions,
  saveSingleSession,
  createNewSession,
  deleteChatSession,
  renameChatSession,
  getActiveSessionId,
  setActiveSessionId,
} from '../services/chatStorage';
import { ChatMessageRenderer } from './ChatMessageRenderer';
import { shouldFetchChatVisuals } from '../utils/chatBehavior';
import {
  VOICE_PERSONAS,
  VoicePersona,
  scoreAndSelectVoice,
  splitSpeechChunks,
  convertTextToConversationalSpeech,
} from '../services/voicePersonaEngine';
import { useAppLanguage } from '../contexts/LanguageContext';
import {
  ArrowUp,
  Square,
  Sparkles,
  Bot,
  User,
  Plus,
  Trash2,
  Edit2,
  Check,
  Copy,
  X,
  Camera,
  Image as ImageIcon,
  Mic,
  Volume2,
  RotateCcw,
  RotateCw,
  Sliders,
  Headphones,
  Play,
  Pause,
  AlertCircle,
  History,
  MessageSquare,
  FileAudio,
  Maximize2,
  ChevronDown,
  Globe,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import {
  createMediaRecorder,
  getAudioFileExtension,
  normalizeAudioMimeType,
  requestMicrophoneStream,
  transcribeAudioBlob,
} from '../lib/audioRecorder';
import {
  deduplicateTranscriptText,
  mergeTranscriptChunk,
} from '../lib/transcriptUtils';

const MAX_CHAT_IMAGES = 10;

// Helper to compress/resize high-resolution camera & screenshot images client-side before sending
const compressImageFile = (
  file: File,
  maxWidth = 896,
  maxHeight = 896,
  quality = 0.72
): Promise<{ dataUrl: string; size: string; mimeType: string }> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => {
      resolve({
        dataUrl: '',
        size: `${(file.size / 1024).toFixed(1)} KB`,
        mimeType: file.type || 'image/jpeg',
      });
    };
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => {
        const rawUrl = (e.target?.result as string) || '';
        resolve({
          dataUrl: rawUrl,
          size: `${(file.size / 1024).toFixed(1)} KB`,
          mimeType: file.type || 'image/jpeg',
        });
      };
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth || height > maxHeight) {
          if (width / height > maxWidth / maxHeight) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const rawUrl = (e.target?.result as string) || '';
          resolve({
            dataUrl: rawUrl,
            size: `${(file.size / 1024).toFixed(1)} KB`,
            mimeType: file.type || 'image/jpeg',
          });
          return;
        }

        // Fill white background so transparent PNGs/diagrams remain crisp and legible as compact JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = 'image/jpeg';
        let compressedDataUrl = canvas.toDataURL(mimeType, quality);
        // Ensure each image stays compact (~<= 280 KB) so uploading 3-10 images together never hits API size limits
        if (compressedDataUrl.length > 380_000) {
          compressedDataUrl = canvas.toDataURL(mimeType, Math.max(0.5, quality - 0.14));
        }
        if (compressedDataUrl.length > 420_000) {
          compressedDataUrl = canvas.toDataURL(mimeType, 0.45);
        }
        const approxSizeKb = (compressedDataUrl.length * 0.75) / 1024;

        resolve({
          dataUrl: compressedDataUrl,
          size: `${approxSizeKb.toFixed(1)} KB`,
          mimeType,
        });
      };
      img.src = (e.target?.result as string) || '';
    };
    reader.readAsDataURL(file);
  });
};

// WhatsApp-style Voice Note Audio Player with backwards/forwards seeking and speed control
export const VoiceNotePlayer: React.FC<{
  audioUrl: string;
  title?: string;
  duration?: number;
}> = ({ audioUrl, title, duration: initialDuration }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(initialDuration || 0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio(audioUrl);
    audioRef.current = audio;

    const onMeta = () => {
      if (audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
        setTotalDuration(Math.round(audio.duration));
      }
    };
    const onTime = () => setCurrentTime(audio.currentTime);
    const onEnd = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };
    const onErr = () => setIsPlaying(false);

    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnd);
    audio.addEventListener('error', onErr);

    return () => {
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnd);
      audio.removeEventListener('error', onErr);
      audio.pause();
      audioRef.current = null;
    };
  }, [audioUrl]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const seek = (seconds: number) => {
    if (!audioRef.current) return;
    const target = Math.max(0, Math.min(seconds, totalDuration || 100));
    audioRef.current.currentTime = target;
    setCurrentTime(target);
  };

  // Skip backwards 5 seconds
  const skipBackward5 = () => {
    if (!audioRef.current) return;
    seek(audioRef.current.currentTime - 5);
  };

  // Skip forward 5 seconds
  const skipForward5 = () => {
    if (!audioRef.current) return;
    seek(audioRef.current.currentTime + 5);
  };

  const cycleSpeed = () => {
    const nextRate = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const formatTime = (secs: number) => {
    const safeSecs = Math.max(0, Math.floor(secs || 0));
    const m = Math.floor(safeSecs / 60);
    const s = Math.floor(safeSecs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="rounded-2xl bg-[#1C1C22] border border-[#27272A] p-3 space-y-2 max-w-sm sm:max-w-md w-full shadow-md">
      <div className="flex items-center justify-between text-xs font-semibold text-white px-0.5">
        <span className="truncate flex items-center space-x-1.5">
          <Mic className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
          <span className="truncate">{title || 'Voice Note'}</span>
        </span>
        <span className="text-[10px] text-zinc-400 font-mono">
          {formatTime(currentTime)} / {formatTime(totalDuration)}
        </span>
      </div>

      {/* Scrubbable Range Slider (Backwards and Forwards Seeking) */}
      <div className="flex items-center space-x-2">
        <input
          type="range"
          min="0"
          max={totalDuration || 1}
          step="0.1"
          value={currentTime}
          onChange={(e) => seek(parseFloat(e.target.value))}
          className="w-full h-1.5 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-[#22C55E]"
          aria-label="Seek voice note backwards and forwards"
        />
      </div>

      {/* Playback Controls Row */}
      <div className="flex items-center justify-between pt-0.5">
        <div className="flex items-center space-x-1.5">
          {/* Play / Pause */}
          <button
            type="button"
            onClick={togglePlay}
            className="w-7 h-7 rounded-full bg-[#22C55E] hover:bg-[#16A34A] text-white flex items-center justify-center transition-all cursor-pointer shadow-sm"
            title={isPlaying ? 'Pause voice note' : 'Play voice note'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>

          {/* Rewind 5s (Backward) */}
          <button
            type="button"
            onClick={skipBackward5}
            className="px-2 py-1 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] text-zinc-300 hover:text-white flex items-center space-x-0.5 text-[10px] font-mono cursor-pointer transition-colors"
            title="Rewind 5 seconds"
          >
            <RotateCcw className="w-3 h-3 text-[#22C55E]" />
            <span>-5s</span>
          </button>

          {/* Forward 5s (Forward) */}
          <button
            type="button"
            onClick={skipForward5}
            className="px-2 py-1 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] text-zinc-300 hover:text-white flex items-center space-x-0.5 text-[10px] font-mono cursor-pointer transition-colors"
            title="Fast forward 5 seconds"
          >
            <RotateCw className="w-3 h-3 text-[#22C55E]" />
            <span>+5s</span>
          </button>
        </div>

        {/* Speed button */}
        <button
          type="button"
          onClick={cycleSpeed}
          className="px-2 py-1 rounded-md bg-[#27272A] hover:bg-[#3F3F46] text-[10px] font-bold text-zinc-300 hover:text-white cursor-pointer font-mono"
          title="Change playback speed"
        >
          {playbackRate}x
        </button>
      </div>
    </div>
  );
};

export interface LanguageOption {
  code: string;
  label: string;
  short: string;
  flag: string;
  greeting: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en-NG', label: 'English (Nigerian)', short: 'Nigerian', flag: '🇳🇬', greeting: 'Kedu! How you dey? I am ready to help you solve any question with step-by-step working.' },
  { code: 'en-US', label: 'English (United States)', short: 'US English', flag: '🇺🇸', greeting: 'Hello! I am your SciVerse AI tutor. What would you like to explore or solve today?' },
  { code: 'en-GB', label: 'English (British)', short: 'British', flag: '🇬🇧', greeting: 'Good day! I am delighted to help you explore any academic or technical problem.' },
  { code: 'yo-NG', label: 'Èdè Yorùbá (Nigeria)', short: 'Yorùbá', flag: '🇳🇬', greeting: 'Báwo ni! Mo wà níbí láti ràn ọ́ lọ́wọ́ pẹ̀lú gbogbo ẹ̀kọ́ àti ìbéèrè rẹ.' },
  { code: 'ig-NG', label: 'Asụsụ Igbo (Nigeria)', short: 'Igbo', flag: '🇳🇬', greeting: 'Ndewo! Abụ m onye inyeaka SciVerse gị. Kedu ajụjụ anyị ga-aza taa?' },
  { code: 'ha-NG', label: 'Harshen Hausa (Nigeria)', short: 'Hausa', flag: '🇳🇬', greeting: 'Sannu! Ina nan don in taimaka maka da lissafi da duk abin da kake buƙata.' },
  { code: 'fr-FR', label: 'Français (French)', short: 'Français', flag: '🇫🇷', greeting: 'Bonjour ! Je suis votre tuteur SciVerse. Comment puis-je vous aider aujourd’hui ?' },
  { code: 'es-ES', label: 'Español (Spanish)', short: 'Español', flag: '🇪🇸', greeting: '¡Hola! Soy tu tutor SciVerse. ¿En qué problema te puedo ayudar hoy?' },
  { code: 'de-DE', label: 'Deutsch (German)', short: 'Deutsch', flag: '🇩🇪', greeting: 'Hallo! Ich bin dein SciVerse Assistent. Wie kann ich dir heute helfen?' },
  { code: 'ar-SA', label: 'العربية (Arabic)', short: 'العربية', flag: '🇸🇦', greeting: 'مرحباً بك! أنا مساعدك الذكي في SciVerse، كيف أساعدك اليوم؟' },
  { code: 'pt-BR', label: 'Português (Portuguese)', short: 'Português', flag: '🇧🇷', greeting: 'Olá! Sou o seu tutor SciVerse. Como posso te ajudar hoje?' },
  { code: 'zh-CN', label: '中文 (Mandarin)', short: '中文', flag: '🇨🇳', greeting: '你好！我是你的 SciVerse 智能导师，今天有什么问题想解答？' },
];

export interface AiSpeechState {
  messageId: string;
  sentences: string[];
  currentIndex: number;
  isPlaying: boolean;
  isPaused: boolean;
  playbackRate: number;
  fullText: string;
}

export interface VoiceSettings {
  personaId: string;
  language: string;
  gender: 'female' | 'male';
  voiceURI: string;
  rate: number;
  pitch: number;
  autoSpeak: boolean;
}

const findBestVoice = (
  voices: SpeechSynthesisVoice[],
  languageCode: string,
  gender: 'female' | 'male',
  preferredVoiceURI?: string,
  personaId?: string
): SpeechSynthesisVoice | null => {
  const persona =
    (personaId && VOICE_PERSONAS.find((p) => p.id === personaId)) ||
    VOICE_PERSONAS.find((p) => p.gender === gender) ||
    VOICE_PERSONAS[0];
  return scoreAndSelectVoice(voices, persona, preferredVoiceURI, languageCode);
};



interface ChatBubbleRowProps {
  msg: ChatMessage;
  isLastMessage: boolean;
  activeSpeech: AiSpeechState | null;
  brokenExplanationUrls: Record<string, boolean>;
  fallbackIndexByUrl: Record<string, number>;
  isFetchingVisuals?: boolean;
  isGenerating?: boolean;
  onFullViewImage: (url: string) => void;
  onImageFallbackOrBroken: (primaryUrl: string, candidateCount: number, currentStep: number) => void;
  onSpeakMessage: (msgId: string, text: string) => void;
  onRegenerate: () => void;
  onSelectInteractiveOption: (followUpPrompt: string) => void;
  onRewindSpeech: () => void;
  onPauseSpeech: () => void;
  onResumeSpeech: () => void;
  onForwardSpeech: () => void;
  onStopSpeech: () => void;
}

const ChatBubbleRow: React.FC<ChatBubbleRowProps> = React.memo(
  ({
    msg,
    isLastMessage,
    activeSpeech,
    brokenExplanationUrls,
    fallbackIndexByUrl,
    isFetchingVisuals,
    isGenerating,
    onFullViewImage,
    onImageFallbackOrBroken,
    onSpeakMessage,
    onRegenerate,
    onSelectInteractiveOption,
    onRewindSpeech,
    onPauseSpeech,
    onResumeSpeech,
    onForwardSpeech,
    onStopSpeech,
  }) => {
    const [copied, setCopied] = useState(false);
    const isUser = msg.role === 'user';
    const visibleImgs =
      !isUser && Array.isArray(msg.explanationImages) && msg.explanationImages.length > 0
        ? msg.explanationImages.filter((img) => img?.url && !brokenExplanationUrls[img.url])
        : [];

    const handleCopyMessage = () => {
      if (!msg.content || !navigator?.clipboard) return;
      navigator.clipboard.writeText(msg.content).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }).catch(() => {});
    };

    return (
      <div
        className={`flex items-start space-x-2.5 sm:space-x-3 chat-msg-contain ${
          isUser ? 'flex-row-reverse space-x-reverse' : ''
        }`}
      >
        {/* Avatar */}
        <div
          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-2xl flex items-center justify-center shrink-0 text-xs font-bold ${
            isUser
              ? 'bg-[#22C55E] text-white'
              : 'bg-[#1C1C22] text-white border border-[#22C55E]/40'
          }`}
        >
          {isUser ? <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
        </div>

        {/* Message Bubble */}
        <div
          className={`max-w-[90%] sm:max-w-[82%] rounded-2xl sm:rounded-3xl px-3.5 py-3 sm:px-6 sm:py-5 text-sm leading-relaxed ${
            isUser
              ? 'bg-[#18181D] text-white rounded-tr-none border border-[#27272A]'
              : 'bg-[#111115] text-[#F4F4F5] rounded-tl-none border border-[#27272A]'
          }`}
        >
          {/* Attachments Section */}
          {msg.attachments && msg.attachments.length > 0 && (() => {
            const imgAtts = msg.attachments.filter((a) => a.type === 'image');
            const audioAtts = msg.attachments.filter((a) => a.type === 'audio');
            return (
              <div className="mb-3 space-y-2">
                {imgAtts.length > 0 && (
                  <div
                    className={
                      imgAtts.length === 1
                        ? 'grid grid-cols-1 max-w-sm'
                        : imgAtts.length === 2
                        ? 'grid grid-cols-2 gap-2 max-w-md'
                        : 'grid grid-cols-2 sm:grid-cols-3 gap-2 max-w-lg'
                    }
                  >
                    {imgAtts.map((att, aIdx) => (
                      <div
                        key={aIdx}
                        className="relative group rounded-2xl overflow-hidden border border-white/10 bg-black/50"
                      >
                        <img
                          src={att.data}
                          alt={att.name || `Attached picture ${aIdx + 1}`}
                          loading="lazy"
                          decoding="async"
                          className={`w-full cursor-pointer hover:opacity-95 transition-opacity ${
                            imgAtts.length === 1
                              ? 'max-h-60 object-contain'
                              : 'h-32 sm:h-36 object-cover'
                          }`}
                          onClick={() => onFullViewImage(att.data)}
                        />
                        <div className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => onFullViewImage(att.data)}
                            className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black transition-colors"
                            title="View Full Size"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {audioAtts.map((att, aIdx) => (
                  <div key={`audio_${aIdx}`} className="my-1.5">
                    <VoiceNotePlayer
                      audioUrl={att.data}
                      title={att.name || 'Voice Note'}
                      duration={att.duration}
                    />
                  </div>
                ))}
              </div>
            );
          })()}

          {/* Message Content */}
          {msg.error ? (
            <div className="space-y-3">
              <div className="flex items-start space-x-2 text-rose-400 font-medium text-xs leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <div>{msg.content}</div>
              </div>
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : (
            <ChatMessageRenderer
              content={msg.content}
              isStreaming={msg.isStreaming}
              onSelectOption={!isUser && msg.id !== 'welcome-msg' ? onSelectInteractiveOption : undefined}
              isInteractiveDisabled={isGenerating}
            />
          )}

          {/* Loading Indicator for Verified Images */}
          {!isUser && isFetchingVisuals && visibleImgs.length === 0 && (
            <div className="mt-3 px-3 py-2 rounded-xl border border-[#27272A] bg-[#0D1016] inline-flex items-center gap-2 text-[11px] text-zinc-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22C55E]" />
              <span>Searching the web for visual explanations...</span>
            </div>
          )}

          {/* Verified Explanatory Images Gallery */}
          {visibleImgs.length > 0 && (
            <div
              className={`mt-3.5 grid gap-3 ${
                visibleImgs.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 max-w-md'
              }`}
            >
              {visibleImgs.map((img, iIdx) => {
                const candidateUrls = [
                  img.url,
                  ...(Array.isArray(img.fallbackUrls) ? img.fallbackUrls : []),
                ].filter(Boolean);
                const step = fallbackIndexByUrl[img.url] || 0;
                const activeSrc = candidateUrls[step] || img.url;
                const mediaTypeLabel = img.mediaType || 'Verified Visual';
                const mediaTypeColor =
                  mediaTypeLabel === 'Real Photograph'
                    ? 'text-[#22C55E]'
                    : mediaTypeLabel === 'Microscopic Image'
                    ? 'text-purple-400'
                    : mediaTypeLabel === '3D Render / Model'
                    ? 'text-amber-400'
                    : 'text-sky-400';

                return (
                  <div
                    key={`${img.url}_${iIdx}`}
                    className="rounded-2xl overflow-hidden border border-[#27272A] bg-[#0A0A0E] group flex flex-col justify-between"
                  >
                    <div className="relative bg-black/50 flex items-center justify-center min-h-[120px]">
                      <img
                        src={activeSrc}
                        alt={img.caption || 'Visual explanation'}
                        referrerPolicy="no-referrer"
                        loading="eager"
                        decoding="async"
                        onClick={() => onFullViewImage(activeSrc)}
                        onError={() =>
                          onImageFallbackOrBroken(img.url, candidateUrls.length, step)
                        }
                        className="w-full max-h-60 object-contain cursor-pointer hover:opacity-95 transition-opacity"
                      />
                      <button
                        type="button"
                        onClick={() => onFullViewImage(activeSrc)}
                        className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        title="Zoom Visual Explanation"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="px-3 py-2.5 border-t border-[#27272A] space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className={`font-bold uppercase tracking-wider ${mediaTypeColor}`}>
                          {mediaTypeLabel}
                        </span>
                        {img.sourceName && (
                          <span className="text-zinc-400 truncate max-w-[60%]">{img.sourceName}</span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-200 leading-snug">{img.caption}</p>
                      {img.explanationStep && (
                        <p className="text-[11px] text-zinc-400 leading-snug border-l-2 border-[#22C55E]/60 pl-2">
                          {img.explanationStep}
                        </p>
                      )}
                      {img.sourceUrl && (
                        <div className="flex justify-end pt-0.5 text-[10px]">
                          <a
                            href={img.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#22C55E] hover:underline font-semibold"
                          >
                            <span>View Original Source</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Synchronized Voice Playback Indicator inside message bubble */}
          {activeSpeech && (
            <div className="mt-3 p-3 rounded-2xl bg-[#1C1C24] border border-[#22C55E]/40 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2 min-w-0 flex-1">
                  <Volume2 className="w-4 h-4 text-white shrink-0" />
                  <span className="font-bold text-white text-xs truncate">
                    {activeSpeech.isPlaying ? 'Speaking aloud' : 'Speech paused'} (sentence{' '}
                    {activeSpeech.currentIndex + 1}/{activeSpeech.sentences.length})
                  </span>
                </div>
                <span className="text-[10px] text-zinc-400 font-mono shrink-0 ml-1">
                  {Math.round(((activeSpeech.currentIndex + 1) / activeSpeech.sentences.length) * 100)}%
                </span>
              </div>
              <div className="text-xs text-white bg-black/40 p-2.5 rounded-xl italic border border-white/5">
                "{activeSpeech.sentences[activeSpeech.currentIndex]}"
              </div>
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={onRewindSpeech}
                    disabled={activeSpeech.currentIndex === 0}
                    className="px-2 py-1 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-30 text-white flex items-center space-x-0.5 text-[11px] font-mono cursor-pointer transition-colors"
                    title="Rewind 5s / previous sentence"
                  >
                    <RotateCcw className="w-3 h-3 text-white" />
                    <span>-5s</span>
                  </button>
                  <button
                    type="button"
                    onClick={activeSpeech.isPlaying ? onPauseSpeech : onResumeSpeech}
                    className="px-2.5 py-1 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white flex items-center space-x-1 text-xs font-bold cursor-pointer transition-colors"
                    title={activeSpeech.isPlaying ? 'Pause' : 'Resume'}
                  >
                    {activeSpeech.isPlaying ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>{activeSpeech.isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onForwardSpeech}
                    disabled={activeSpeech.currentIndex >= activeSpeech.sentences.length - 1}
                    className="px-2 py-1 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-30 text-white flex items-center space-x-0.5 text-[11px] font-mono cursor-pointer transition-colors"
                    title="Forward 5s / next sentence"
                  >
                    <RotateCw className="w-3 h-3 text-white" />
                    <span>+5s</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onStopSpeech}
                  className="px-2 py-1 rounded-lg bg-[#27272A] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-400 text-xs font-semibold cursor-pointer transition-colors"
                  title="Stop speaking"
                >
                  Stop
                </button>
              </div>
            </div>
          )}

          {/* Actions Bar for Assistant Bubble */}
          {!isUser && !msg.isStreaming && msg.id !== 'welcome-msg' && (
            <div className="mt-3.5 pt-2.5 border-t border-[#27272A] flex items-center justify-between text-xs text-zinc-400">
              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="flex items-center space-x-1 px-2.5 py-1 rounded-lg hover:bg-[#27272A] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  title="Copy response"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                      <span className="text-[#22C55E] font-semibold">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onSpeakMessage(msg.id, msg.content)}
                  className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg hover:bg-[#27272A] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  title={
                    activeSpeech
                      ? activeSpeech.isPlaying
                        ? 'Pause voice playback'
                        : 'Resume voice playback'
                      : 'Listen to Voice'
                  }
                >
                  {activeSpeech ? (
                    activeSpeech.isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5 text-white" />
                        <span className="text-white font-bold">Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 text-white" />
                        <span className="text-white font-bold">Resume</span>
                      </>
                    )
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-white" />
                      <span className="text-white">Listen</span>
                    </>
                  )}
                </button>

                {isLastMessage && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    className="flex items-center space-x-1 px-2.5 py-1 rounded-lg hover:bg-[#27272A] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                    title="Regenerate this response"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Regenerate</span>
                  </button>
                )}
              </div>

              <span className="text-[10px] text-zinc-500">
                {new Date(msg.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }
);

interface Props {
  initialPrompt?: string;
  onClearInitialPrompt?: () => void;
}

export const AiChatAssistantView: React.FC<Props> = ({
  initialPrompt,
  onClearInitialPrompt,
}) => {
  // Session State (load once cleanly without duplicate localStorage parsing)
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadChatSessions());
  const [activeSessionId, setActiveSessionState] = useState<string>(() => {
    const saved = getActiveSessionId();
    return saved || '';
  });

  // Fresh refs to prevent stale closure bugs in asynchronous stream processing
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const resolvedActiveSessionId =
    activeSessionId && sessions.some((s) => s.id === activeSessionId)
      ? activeSessionId
      : sessions[0]?.id || '';
  const activeSessionIdRef = useRef(resolvedActiveSessionId);
  activeSessionIdRef.current = resolvedActiveSessionId;

  const activeSession = sessions.find((s) => s.id === resolvedActiveSessionId) || sessions[0];

  // Optional user Gemini API key (for static GitHub Pages hosting or direct access)
  const [userApiKey, setUserApiKey] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const urlKey = new URLSearchParams(window.location.search).get('key');
      if (urlKey) {
        try {
          localStorage.setItem('gemini_user_api_key', urlKey);
        } catch {}
        return urlKey;
      }
      return (
        (import.meta as any).env?.VITE_GEMINI_API_KEY ||
        localStorage.getItem('gemini_user_api_key') ||
        ''
      );
    }
  });

  // Input & Messaging State
  const [inputText, setInputText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const attachmentsRef = useRef<ChatAttachment[]>([]);
  attachmentsRef.current = attachments;
  const [isDraggingImages, setIsDraggingImages] = useState(false);
  const [isProcessingImages, setIsProcessingImages] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Attached Image Preview Modal
  const [fullViewImage, setFullViewImage] = useState<string | null>(null);
  const [brokenExplanationUrls, setBrokenExplanationUrls] = useState<Record<string, boolean>>({});
  const [fallbackIndexByUrl, setFallbackIndexByUrl] = useState<Record<string, number>>({});
  const [fetchingVisualsMsgId, setFetchingVisualsMsgId] = useState<string | null>(null);

  // Sessions Drawer / Sidebar Modal (Mobile & Desktop)
  const [isSessionsDrawerOpen, setIsSessionsDrawerOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitleText, setEditingTitleText] = useState('');

  // Voice Note Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const transcriptionSeqRef = useRef(0);
  const [audioLevels, setAudioLevels] = useState<number[]>(() => Array(16).fill(24));
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<any>(null);
  const recordingSecondsRef = useRef(0);
  const recordingCancelledRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioLevelRafRef = useRef<number | null>(null);
  const inputTextRef = useRef('');
  inputTextRef.current = inputText;

  // Audio Preview Before Sending State
  const [pendingAudioPreview, setPendingAudioPreview] = useState<{
    url: string;
    blob: Blob;
    duration: number;
    mimeType: string;
    name?: string;
    transcript?: string;
  } | null>(null);
  const [isPlayingPendingAudio, setIsPlayingPendingAudio] = useState(false);
  const pendingAudioRef = useRef<HTMLAudioElement | null>(null);

  // Active playing audio for message attachments
  const [playingAttachmentUrl, setPlayingAttachmentUrl] = useState<string | null>(null);
  const messageAudioElementRef = useRef<HTMLAudioElement | null>(null);

  // Synchronized AI Voice Playback State (Sentence-accurate seeking, -5s rewind, +5s forward)
  const [aiSpeech, setAiSpeech] = useState<AiSpeechState | null>(null);
  const aiSpeechRef = useRef<AiSpeechState | null>(null);
  aiSpeechRef.current = aiSpeech;

  // Voice Settings & TTS State
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const speechTimeoutRef = useRef<any>(null);
  const speechPlaybackTokenRef = useRef<number>(0);

  const { currentLanguage, setIsLanguageModalOpen, t } = useAppLanguage();

  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => {
    try {
      const saved = localStorage.getItem('smartsolve_chat_voice_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        const resolvedPersona =
          parsed.personaId || (parsed.gender === 'male' ? 'cove' : 'breeze');
        return {
          personaId: resolvedPersona,
          language: parsed.language || currentLanguage?.voiceCode || 'en-US',
          gender: parsed.gender === 'male' ? 'male' : 'female',
          voiceURI: parsed.voiceURI || '',
          rate: typeof parsed.rate === 'number' ? parsed.rate : 1.0,
          pitch: typeof parsed.pitch === 'number' ? parsed.pitch : 1.0,
          autoSpeak: Boolean(parsed.autoSpeak),
        };
      }
    } catch {}
    return {
      personaId: 'breeze',
      language: currentLanguage?.voiceCode || 'en-US',
      gender: 'female',
      voiceURI: '',
      rate: 1.0,
      pitch: 1.0,
      autoSpeak: false,
    };
  });

  // Sync voiceSettings when user changes app language
  useEffect(() => {
    if (currentLanguage?.voiceCode) {
      setVoiceSettings((prev) => {
        if (prev.language === currentLanguage.voiceCode) return prev;
        const updated = { ...prev, language: currentLanguage.voiceCode };
        try {
          localStorage.setItem('smartsolve_chat_voice_settings', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    }
  }, [currentLanguage]);

  const currentPersona: VoicePersona =
    VOICE_PERSONAS.find((p) => p.id === voiceSettings.personaId) ||
    VOICE_PERSONAS.find((p) => p.gender === voiceSettings.gender) ||
    VOICE_PERSONAS[0];

  const voiceSettingsRef = useRef(voiceSettings);
  voiceSettingsRef.current = voiceSettings;
  const availableVoicesRef = useRef(availableVoices);
  availableVoicesRef.current = availableVoices;
  const currentPersonaRef = useRef(currentPersona);
  currentPersonaRef.current = currentPersona;
  const currentLanguageRef = useRef(currentLanguage);
  currentLanguageRef.current = currentLanguage;

  // Input pill attach popover & message windowing for low-budget Android phones
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
  const [visibleMessageLimit, setVisibleMessageLimit] = useState(35);

  // DOM Refs
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const forceScrollToBottomRef = useRef(true);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const audioFileInputRef = useRef<HTMLInputElement>(null);

  // Close + attachment menu on outside tap
  useEffect(() => {
    if (!isAttachMenuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setIsAttachMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isAttachMenuOpen]);

  // Revoke audio blob URLs when cleared or unmounted to save RAM on mobile
  useEffect(() => {
    const currentUrl = pendingAudioPreview?.url;
    return () => {
      if (currentUrl && currentUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(currentUrl);
        } catch {}
      }
    };
  }, [pendingAudioPreview?.url]);

  // Load available browser voices & cleanup speech on unmount
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const updateVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        setAvailableVoices(voices);
      }
    };
    updateVoices();
    window.speechSynthesis.onvoiceschanged = updateVoices;

    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Scroll ONLY inside the chat feed container (never scrollIntoView outer viewport/page!)
  useEffect(() => {
    const container = messagesScrollRef.current;
    if (!container) return;
    if (!forceScrollToBottomRef.current && !isNearBottomRef.current) return;

    const rafId = requestAnimationFrame(() => {
      const el = messagesScrollRef.current;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
      if (!isGenerating) {
        forceScrollToBottomRef.current = false;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [activeSession?.messages, isGenerating]);

  // Handle external initial prompt if passed
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      handleSendMessage(initialPrompt.trim());
      onClearInitialPrompt?.();
    }
  }, [initialPrompt]);

  // Persist in-memory sessions without blocking render or re-parsing localStorage
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const schedulePersistSessions = useCallback((nextSessions: ChatSession[]) => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      saveChatSessions(nextSessions);
    }, 120);
  }, []);

  useEffect(() => {
    return () => {
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
        saveChatSessions(sessionsRef.current);
      }
    };
  }, []);

  // Atomically update messages for a specific session without stale closures
  const updateSessionMessages = (
    targetSessionId: string,
    updater: (currentMessages: ChatMessage[]) => ChatMessage[],
    explicitTitle?: string,
    persist: boolean = true
  ) => {
    setSessions((prevSessions) => {
      const sessionIndex = prevSessions.findIndex((s) => s.id === targetSessionId);
      if (sessionIndex === -1) return prevSessions;

      const currentSession = prevSessions[sessionIndex];
      const newMessages = updater(currentSession.messages);

      let title = explicitTitle || currentSession.title;
      if (
        !explicitTitle &&
        (title === 'New Conversation' || title === 'Untitled Chat') &&
        newMessages.length > 1
      ) {
        const firstUserMsg = newMessages.find((m) => m.role === 'user');
        if (firstUserMsg && firstUserMsg.content) {
          title =
            firstUserMsg.content.slice(0, 36) +
            (firstUserMsg.content.length > 36 ? '...' : '');
        }
      }

      const updatedSession: ChatSession = {
        ...currentSession,
        title,
        messages: newMessages,
        updatedAt: Date.now(),
      };

      const next = [...prevSessions];
      next[sessionIndex] = updatedSession;
      sessionsRef.current = next;

      if (persist) {
        schedulePersistSessions(next);
      }

      return next;
    });
  };

  const updateCurrentSession = (messages: ChatMessage[], newTitle?: string) => {
    const targetId = activeSessionIdRef.current;
    updateSessionMessages(targetId, () => messages, newTitle);
  };

  // Switch session
  const handleSelectSession = (id: string) => {
    if (isGenerating) handleStopGeneration();
    setActiveSessionId(id);
    setActiveSessionState(id);
    setIsSessionsDrawerOpen(false);
    setIsAttachMenuOpen(false);
    setVisibleMessageLimit(35);
    forceScrollToBottomRef.current = true;
    isNearBottomRef.current = true;
    setChatError(null);
  };

  // Create new session
  const handleCreateNewSession = () => {
    if (isGenerating) handleStopGeneration();
    const fresh = createNewSession();
    const updatedSessions = [fresh, ...sessions];
    setSessions(updatedSessions);
    saveSingleSession(fresh);
    setActiveSessionId(fresh.id);
    setActiveSessionState(fresh.id);
    setIsSessionsDrawerOpen(false);
    setIsAttachMenuOpen(false);
    setVisibleMessageLimit(35);
    forceScrollToBottomRef.current = true;
    isNearBottomRef.current = true;
    setChatError(null);
    setInputText('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    setAttachments([]);
    setPendingAudioPreview(null);
  };

  // Delete session
  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (sessions.length <= 1) {
      handleCreateNewSession();
      return;
    }
    const updated = deleteChatSession(id);
    setSessions(updated);
    if (activeSessionId === id) {
      const nextActive = updated[0]?.id || '';
      setActiveSessionId(nextActive);
      setActiveSessionState(nextActive);
    }
  };

  // Start rename
  const handleStartRename = (id: string, currentTitle: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingSessionId(id);
    setEditingTitleText(currentTitle);
  };

  // Commit rename
  const handleSaveRename = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = renameChatSession(id, editingTitleText);
    setSessions(updated);
    setEditingSessionId(null);
  };

  const stopAudioMeter = () => {
    if (audioLevelRafRef.current !== null) {
      cancelAnimationFrame(audioLevelRafRef.current);
      audioLevelRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevels(Array(16).fill(24));
  };

  const cleanupRecordingStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const runPendingAudioTranscription = async (audioBlob: Blob, rawMimeType: string) => {
    const seq = ++transcriptionSeqRef.current;
    setIsTranscribingAudio(true);
    try {
      const { transcript, noSpeech } = await transcribeAudioBlob(audioBlob, rawMimeType, {
        language: currentLanguage?.name,
        mode: 'general',
      });
      if (seq !== transcriptionSeqRef.current) return;
      const cleanTranscript = deduplicateTranscriptText(transcript);
      if (cleanTranscript && !noSpeech) {
        setPendingAudioPreview((prev) =>
          prev && prev.blob === audioBlob ? { ...prev, transcript: cleanTranscript } : prev
        );
        setInputText((prevText) =>
          prevText.trim()
            ? mergeTranscriptChunk(prevText, cleanTranscript)
            : cleanTranscript
        );
      }
    } catch (transErr: any) {
      if (seq === transcriptionSeqRef.current) {
        console.warn('[AiChat] Auto-transcription warning:', transErr?.message);
      }
    } finally {
      if (seq === transcriptionSeqRef.current) {
        setIsTranscribingAudio(false);
      }
    }
  };

  // Voice Recording Handlers
  const startVoiceRecording = async () => {
    if (typeof window === 'undefined') return;
    setChatError(null);
    recordingCancelledRef.current = false;
    recordingSecondsRef.current = 0;
    setRecordingSeconds(0);
    audioChunksRef.current = [];

    try {
      const stream = await requestMicrophoneStream();
      mediaStreamRef.current = stream;

      const { recorder: mediaRecorder, mimeType: initialMime } = createMediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onerror = () => {
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        stopAudioMeter();
        cleanupRecordingStream();
        setIsRecording(false);
        setChatError('Audio recording encountered an error. Please tap the mic to try again.');
      };

      mediaRecorder.onstop = async () => {
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        stopAudioMeter();
        cleanupRecordingStream();
        setIsRecording(false);

        if (recordingCancelledRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const rawMime = mediaRecorder.mimeType || initialMime || 'audio/webm';
        const cleanMime = normalizeAudioMimeType(rawMime);
        const audioBlob = new Blob(audioChunksRef.current, { type: cleanMime });
        audioChunksRef.current = [];

        if (audioBlob.size < 150) {
          setChatError('Voice note was too short or silent. Please speak closer to the mic.');
          return;
        }

        const audioUrl = URL.createObjectURL(audioBlob);
        const ext = getAudioFileExtension(cleanMime);
        const dur = Math.max(recordingSecondsRef.current, 1);

        setPendingAudioPreview({
          url: audioUrl,
          blob: audioBlob,
          duration: dur,
          mimeType: cleanMime,
          name: `Voice_Note_${new Date().toLocaleTimeString().replace(/:/g, '-')}.${ext}`,
        });

        void runPendingAudioTranscription(audioBlob, cleanMime);
      };

      // Optional real-time Web Audio microphone level visualizer
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteFrequencyData(dataArr);
            const bars = Array.from({ length: 16 }, (_, i) => {
              const val = dataArr[i % dataArr.length] || 0;
              return Math.max(20, Math.min(100, Math.round((val / 255) * 100) + 18));
            });
            setAudioLevels(bars);
            audioLevelRafRef.current = requestAnimationFrame(tick);
          };
          audioLevelRafRef.current = requestAnimationFrame(tick);
        }
      } catch {
        // Fallback smoothly if Web Audio analyser is unavailable
      }

      mediaRecorder.start(250);
      setIsRecording(true);

      recordingTimerRef.current = setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSeconds(recordingSecondsRef.current);
      }, 1000);
    } catch (err: any) {
      stopAudioMeter();
      cleanupRecordingStream();
      setIsRecording(false);
      setChatError(err?.message || 'Microphone permission is required to record voice notes.');
    }
  };

  const cancelVoiceRecording = () => {
    recordingCancelledRef.current = true;
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    stopAudioMeter();
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupRecordingStream();
      }
    } else {
      cleanupRecordingStream();
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    recordingSecondsRef.current = 0;
    audioChunksRef.current = [];
  };

  const finishVoiceRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (rec.state !== 'inactive') {
      try {
        rec.requestData();
      } catch {}
      rec.stop();
    } else {
      stopAudioMeter();
      cleanupRecordingStream();
      setIsRecording(false);
    }
  };

  // Audio file upload (MP3, WAV, M4A, MP4, WebM, OGG, AAC, FLAC)
  const handleAudioFileUpload = (file: File) => {
    const allowedExt = /\.(mp3|wav|m4a|mp4|webm|ogg|aac|flac)$/i.test(file.name);
    const isAudioMime = file.type.toLowerCase().startsWith('audio/');
    if (!isAudioMime && !allowedExt) {
      setChatError('Please upload a supported audio format (MP3, WAV, M4A, MP4, WebM, OGG).');
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setChatError('Audio file is too large. Please select a recording under 25MB.');
      return;
    }

    const cleanMime = normalizeAudioMimeType(file.type || 'audio/mp3');
    const audioUrl = URL.createObjectURL(file);
    const tempAudio = new Audio(audioUrl);
    const finalizeAudio = (dur: number) => {
      setPendingAudioPreview({
        url: audioUrl,
        blob: file,
        duration: dur,
        mimeType: cleanMime,
        name: file.name,
      });
      void runPendingAudioTranscription(file, cleanMime);
    };
    tempAudio.onloadedmetadata = () => {
      const dur = Math.round(tempAudio.duration) || 5;
      finalizeAudio(dur);
    };
    tempAudio.onerror = () => {
      finalizeAudio(10);
    };
  };

  // Multi-Image Upload, Snap, Paste & Drop with client-side compression
  const handleMultipleImageFiles = async (rawFiles: FileList | File[]) => {
    const fileArray = Array.from(rawFiles || []);
    if (fileArray.length === 0) return;

    const currentImageCount = attachmentsRef.current.filter((a) => a.type === 'image').length;
    const remainingSlots = MAX_CHAT_IMAGES - currentImageCount;

    if (remainingSlots <= 0) {
      setChatError(`You can attach up to ${MAX_CHAT_IMAGES} images per message. Remove an image to add another.`);
      return;
    }

    const validFiles: File[] = [];
    let skippedInvalid = 0;
    let skippedTooLarge = 0;

    for (const file of fileArray) {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name)) {
        skippedInvalid += 1;
        continue;
      }
      if (file.size > 25 * 1024 * 1024) {
        skippedTooLarge += 1;
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      if (skippedTooLarge > 0) {
        setChatError('Selected image exceeds the 25MB per-image limit.');
      } else if (skippedInvalid > 0) {
        setChatError('Please select valid image files (PNG, JPG, JPEG, WEBP).');
      }
      return;
    }

    const filesToProcess = validFiles.slice(0, remainingSlots);
    const truncatedByLimit = validFiles.length > remainingSlots;
    const projectedTotal = currentImageCount + filesToProcess.length;
    // Scale down dimensions smoothly when attaching 3-10 images so total payload uploads fast
    const targetDim = projectedTotal > 2 ? 768 : 896;
    const targetQuality = projectedTotal > 4 ? 0.62 : projectedTotal > 2 ? 0.66 : 0.72;

    setIsProcessingImages(true);
    try {
      const processed = await Promise.all(
        filesToProcess.map(async (file, idx) => {
          const { dataUrl, size, mimeType } = await compressImageFile(file, targetDim, targetDim, targetQuality);
          if (!dataUrl) return null;
          const attachment: ChatAttachment = {
            type: 'image',
            data: dataUrl,
            mimeType,
            name: file.name || `Image_${Date.now()}_${idx + 1}.jpg`,
            size,
          };
          return attachment;
        })
      );

      const successful = processed.filter((item): item is ChatAttachment => item !== null);
      if (successful.length === 0) {
        setChatError('Failed to process selected images. Please try again.');
        return;
      }

      setAttachments((prev) => {
        const existingData = new Set(prev.map((p) => p.data));
        const uniqueNew = successful.filter((s) => !existingData.has(s.data));
        return [...prev, ...uniqueNew].slice(0, MAX_CHAT_IMAGES);
      });

      if (truncatedByLimit) {
        setChatError(`Maximum ${MAX_CHAT_IMAGES} images allowed per message. Added the first ${filesToProcess.length}.`);
      } else {
        setChatError(null);
      }
    } catch {
      setChatError('Failed to process images. Please try again with other photos.');
    } finally {
      setIsProcessingImages(false);
    }
  };

  const handleImagePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedImages: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) pastedImages.push(file);
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      void handleMultipleImageFiles(pastedImages);
    }
  };

  // Convert Blob to Base64
  const blobToBase64 = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  // Send Message
  const handleSendMessage = async (customMessageText?: string, customAttachments?: ChatAttachment[]) => {
    const text = (customMessageText !== undefined ? customMessageText : inputText).trim();

    // Check if we have pending audio to attach
    let messageAttachments = customAttachments ? [...customAttachments] : [...attachments];
    if (pendingAudioPreview && !customAttachments) {
      const audioBase64 = await blobToBase64(pendingAudioPreview.blob);
      messageAttachments.push({
        type: 'audio',
        data: audioBase64,
        mimeType: pendingAudioPreview.mimeType,
        name: pendingAudioPreview.name || 'Voice Note',
        duration: pendingAudioPreview.duration,
      });
    }

    if (!text && messageAttachments.length === 0) return;
    if (isGenerating) return;

    // Stop active audio / voice playback
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
    }

    const currentSessionId = activeSessionIdRef.current;
    const userMessage: ChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
      attachments: messageAttachments.length > 0 ? messageAttachments : undefined,
    };

    const assistantMessageId = `assistant_${Date.now() + 1}`;
    const initialAssistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: Date.now() + 1,
      isStreaming: true,
    };

    // Atomically append both user message and assistant placeholder to the active session
    forceScrollToBottomRef.current = true;
    isNearBottomRef.current = true;
    updateSessionMessages(currentSessionId, (msgs) => [...msgs, userMessage, initialAssistantMessage]);

    // Reset input states
    setInputText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    setIsAttachMenuOpen(false);
    setAttachments([]);
    setPendingAudioPreview(null);
    setChatError(null);
    setIsGenerating(true);

    // Setup abort controller
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    // Retrieve fresh current messages for history payload (prune heavy base64 from past turns for speed)
    const activeSess = sessionsRef.current.find((s) => s.id === currentSessionId);
    const historyPayload = (activeSess?.messages || [])
      .filter((m) => m.id !== 'welcome-msg' && !m.error && m.id !== assistantMessageId)
      .slice(-20)
      .map((m) => ({
        role: m.role,
        content: m.content,
        // Send lightweight metadata for past attachments to avoid megabytes of redundant base64 re-uploads
        attachments: m.attachments?.map((a) => ({ name: a.name, type: a.type })),
      }));

    const now = new Date();
    const clientTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const clientTime = now.toLocaleString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZone: clientTimeZone,
    });

    const requestPayload = {
      message: text,
      history: historyPayload,
      attachments: messageAttachments,
      preferredLanguage: currentLanguage.name,
      languageCode: voiceSettings.language || currentLanguage.voiceCode,
      preferredGender: voiceSettings.gender,
      persona: currentPersona.name,
      voicePersona: currentPersona.name,
      clientTime,
      clientTimeZone,
      clientIsoTime: now.toISOString(),
      stream: true,
    };

    const requestHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (userApiKey) {
      requestHeaders['x-gemini-key'] = userApiKey;
    }

    let accumulatedText = '';
    let receivedImages: ChatExplanationImage[] = [];

    try {
      // 1. Attempt POST to /api/chat
      let response: Response | null = null;
      let usedEndpoint = '/api/chat';

      try {
        response = await fetch(buildApiUrl('/api/chat'), {
          method: 'POST',
          headers: requestHeaders,
          body: JSON.stringify(requestPayload),
          signal: abortController.signal,
        });
      } catch (networkErr: any) {
        if (networkErr.name === 'AbortError') throw networkErr;
        console.warn('/api/chat fetch failed, trying /api/ai/chat...', networkErr);
      }

      // 2. Fall back to /api/ai/chat if /api/chat is 404 or failed
      if (!response || response.status === 404) {
        usedEndpoint = '/api/ai/chat';
        try {
          response = await fetch(buildApiUrl('/api/ai/chat'), {
            method: 'POST',
            headers: requestHeaders,
            body: JSON.stringify(requestPayload),
            signal: abortController.signal,
          });
        } catch (networkErr2: any) {
          if (networkErr2.name === 'AbortError') throw networkErr2;
          console.warn('/api/ai/chat fetch failed:', networkErr2);
        }
      }

      // 3. Handle server error cleanly
      if (!response || !response.ok) {
        if (!response) {
          throw new Error(
            'Cannot connect to the AI server. Please check your internet connection and tap Retry.'
          );
        }

        const errorText = await response.text();
        let parsedError = errorText;
        try {
          const jsonErr = JSON.parse(errorText);
          parsedError = jsonErr.error || jsonErr.message || errorText;
        } catch {}
        throw new Error(parsedError || `Server error (${response.status}) on ${usedEndpoint}`);
      }

      // Check if response is streaming SSE
      const contentType = response.headers.get('content-type') || '';
      let streamServerError = '';
      if (contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let lineBuffer = '';
        let lastRenderTime = 0;

        const processSseLine = (rawLine: string): boolean => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return false;
          const dataStr = trimmed.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') return false;

          let updated = false;
          try {
            const dataObj = JSON.parse(dataStr);
            if (dataObj.text) {
              accumulatedText += dataObj.text;
              updated = true;
            }
            if (Array.isArray(dataObj.images) && dataObj.images.length > 0) {
              receivedImages = dataObj.images.filter(
                (img: any) => img && typeof img.url === 'string' && /^https?:\/\//i.test(img.url)
              );
              if (receivedImages.length > 0) updated = true;
            }
            if (dataObj.error) {
              streamServerError = String(dataObj.error);
              console.warn('Stream received server error:', dataObj.error);
            }
          } catch {
            if (dataStr) {
              accumulatedText += dataStr;
              updated = true;
            }
          }
          return updated;
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          lineBuffer += decoder.decode(value, { stream: true });
          const lines = lineBuffer.split('\n');
          lineBuffer = lines.pop() || '';

          let hadUpdate = false;
          for (const line of lines) {
            if (processSseLine(line)) hadUpdate = true;
          }

          // Smooth throttled in-memory UI update (~38ms) while old messages remain memoized
          const nowTs = Date.now();
          if (hadUpdate && (nowTs - lastRenderTime > 38 || receivedImages.length > 0)) {
            lastRenderTime = nowTs;
            updateSessionMessages(
              currentSessionId,
              (msgs) =>
                msgs.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        content: accumulatedText,
                        explanationImages: receivedImages.length > 0 ? receivedImages : m.explanationImages,
                        isStreaming: true,
                      }
                    : m
                ),
              undefined,
              false
            );
          }
        }

        if (lineBuffer.trim()) {
          processSseLine(lineBuffer);
        }
      } else {
        // Standard JSON response
        const data = await parseJsonResponse<any>(response, 'AI Assistant returned an invalid response');
        accumulatedText = data?.reply || data?.text || 'I have analyzed your request.';
        if (Array.isArray(data?.images)) {
          receivedImages = data.images.filter(
            (img: any) => img && typeof img.url === 'string' && /^https?:\/\//i.test(img.url)
          );
        }
      }

      if (!accumulatedText && streamServerError) {
        throw new Error(streamServerError);
      }

      // Clean up any accidental raw tool-call JSON if the model ever emitted one
      let finalText = accumulatedText || 'I processed your question.';
      if (/^\s*\{\s*"action"\s*:\s*"dalle\.text2im"/i.test(finalText)) {
        finalText = `Here is a verified visual reference for **${text.trim()}**.`;
      }

      updateSessionMessages(currentSessionId, (msgs) =>
        msgs.map((m) =>
          m.id === assistantMessageId
            ? {
                ...m,
                content: finalText,
                explanationImages: receivedImages.length > 0 ? receivedImages : m.explanationImages,
                isStreaming: false,
                error: false,
              }
            : m
        )
      );

      // Non-blocking background web image search only when visuals genuinely help answer the query
      const allowVisualLookup = shouldFetchChatVisuals(
        text.trim(),
        finalText,
        undefined,
        historyPayload
      );

      if (receivedImages.length === 0 && (finalText.length >= 12 || text.trim().length >= 3) && allowVisualLookup) {
        setFetchingVisualsMsgId(assistantMessageId);
        fetch(buildApiUrl(usedEndpoint), {
          method: 'POST',
          headers: requestHeaders,
          body: JSON.stringify({
            action: 'fetch_images',
            message: text || finalText.slice(0, 220),
            reply: finalText.slice(0, 1200),
            history: historyPayload.slice(-2).map((h) => ({
              role: h.role,
              content: typeof h.content === 'string' ? h.content.slice(0, 600) : '',
            })),
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((imgData) => {
            const imgs = Array.isArray(imgData?.images)
              ? imgData.images.filter((img: any) => img && typeof img.url === 'string' && /^https?:\/\//i.test(img.url))
              : [];
            if (imgs.length > 0) {
              updateSessionMessages(currentSessionId, (msgs) =>
                msgs.map((m) =>
                  m.id === assistantMessageId && (!m.explanationImages || m.explanationImages.length === 0)
                    ? {
                        ...m,
                        explanationImages: imgs,
                      }
                    : m
                )
              );
            }
          })
          .catch(() => {})
          .finally(() => {
            setFetchingVisualsMsgId((curr) => (curr === assistantMessageId ? null : curr));
          });
      }

      // Auto-speak if enabled
      if (voiceSettings.autoSpeak && finalText) {
        setTimeout(() => {
          handleSpeakMessage(assistantMessageId, finalText);
        }, 300);
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        updateSessionMessages(currentSessionId, (msgs) =>
          msgs.map((m) =>
            m.id === assistantMessageId
              ? { ...m, content: accumulatedText || 'Generation stopped.', isStreaming: false }
              : m
          )
        );
      } else {
        console.error('Chat error:', err);
        const errMessage = err.message || 'The AI assistant encountered an issue. Please tap Retry.';
        setChatError(errMessage);
        updateSessionMessages(currentSessionId, (msgs) =>
          msgs.map((m) =>
            m.id === assistantMessageId
              ? {
                  ...m,
                  content: accumulatedText ? accumulatedText + '\n\n*(Generation interrupted)*' : errMessage,
                  isStreaming: false,
                  error: !accumulatedText,
                }
              : m
          )
        );
      }
    } finally {
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  const handleSendMessageRef = useRef(handleSendMessage);
  handleSendMessageRef.current = handleSendMessage;

  const handleSelectInteractiveOption = useCallback((followUpPrompt: string) => {
    handleSendMessageRef.current(followUpPrompt);
  }, []);

  const handleFullViewImage = useCallback((url: string) => {
    setFullViewImage(url);
  }, []);

  // Stable callbacks for memoized ChatBubbleRow items
  const handleImageFallbackOrBroken = useCallback(
    (primaryUrl: string, candidateCount: number, currentStep: number) => {
      if (currentStep + 1 < candidateCount) {
        setFallbackIndexByUrl((prev) => ({
          ...prev,
          [primaryUrl]: currentStep + 1,
        }));
      } else {
        setBrokenExplanationUrls((prev) => ({
          ...prev,
          [primaryUrl]: true,
        }));
      }
    },
    []
  );

  // Stop generation
  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setIsGenerating(false);
  };

  // Regenerate Response
  const handleRegenerate = useCallback(() => {
    if (isGenerating) return;
    const currentSessionId = activeSessionIdRef.current;
    const currentSession = sessionsRef.current.find((s) => s.id === currentSessionId);
    if (!currentSession) return;

    const msgs = currentSession.messages;
    const lastUserIdx = msgs.reduce((idx, m, i) => (m.role === 'user' ? i : idx), -1);
    if (lastUserIdx >= 0) {
      const userMsg = msgs[lastUserIdx];
      // Trim messages to exclude the last assistant response
      const trimmed = msgs.slice(0, lastUserIdx);
      updateSessionMessages(currentSessionId, () => trimmed);
      handleSendMessage(userMsg.content, userMsg.attachments);
    }
  }, [isGenerating]);

  // Clean text and split into sentences for synchronized audio playback & seeking
  const splitSpeechSentences = (rawText: string): string[] => {
    return splitSpeechChunks(rawText);
  };

  // Play a specific sentence in the sequence
  const playAiSpeechSentence = useCallback(
    (
      msgId: string,
      sentences: string[],
      targetIndex: number,
      rateOverride?: number
    ) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

      if (speechTimeoutRef.current) {
        clearTimeout(speechTimeoutRef.current);
        speechTimeoutRef.current = null;
      }

      const validIndex = Math.max(0, Math.min(targetIndex, sentences.length - 1));
      const sentence = sentences[validIndex];
      if (!sentence) {
        setAiSpeech(null);
        setSpeakingMessageId(null);
        return;
      }

      const activePersona = currentPersonaRef.current;
      const activeSettings = voiceSettingsRef.current;
      const activeLang = currentLanguageRef.current;
      const voicesList = availableVoicesRef.current;

      const currentRate =
        rateOverride ??
        aiSpeechRef.current?.playbackRate ??
        activeSettings.rate ??
        activePersona.rate ??
        1.0;

      // Increment playback token so any stale onend/onerror from a cancelled utterance is ignored
      const playbackToken = ++speechPlaybackTokenRef.current;

      // Cancel any active utterance before starting the next
      window.speechSynthesis.cancel();

      const updatedState: AiSpeechState = {
        messageId: msgId,
        sentences,
        currentIndex: validIndex,
        isPlaying: true,
        isPaused: false,
        playbackRate: currentRate,
        fullText: sentences.join(' '),
      };
      aiSpeechRef.current = updatedState;
      setAiSpeech(updatedState);
      setSpeakingMessageId(msgId);

      const targetLangCode = activeSettings.language || activeLang.voiceCode || 'en-US';
      const utterance = new SpeechSynthesisUtterance(sentence);
      utterance.lang = targetLangCode;

      // Use natural persona pitch without artificial multiplier distortions
      utterance.pitch = activePersona.pitch * (activeSettings.pitch || 1.0);
      utterance.rate = Math.max(0.7, Math.min(2.0, currentRate));

      if (voicesList.length > 0) {
        const bestVoice = scoreAndSelectVoice(
          voicesList,
          activePersona,
          activeSettings.voiceURI,
          targetLangCode
        );
        if (bestVoice) {
          utterance.voice = bestVoice;
          utterance.lang = bestVoice.lang || targetLangCode;
        }
      }

      utterance.onend = () => {
        if (speechPlaybackTokenRef.current !== playbackToken) return;
        const latest = aiSpeechRef.current;
        if (
          latest &&
          latest.messageId === msgId &&
          latest.currentIndex === validIndex &&
          latest.isPlaying &&
          !latest.isPaused
        ) {
          if (validIndex + 1 < sentences.length) {
            // Human-like inter-sentence breathing pause (110ms)
            speechTimeoutRef.current = setTimeout(() => {
              if (speechPlaybackTokenRef.current !== playbackToken) return;
              playAiSpeechSentence(msgId, sentences, validIndex + 1, currentRate);
            }, 110);
          } else {
            setAiSpeech(null);
            setSpeakingMessageId(null);
          }
        }
      };

      utterance.onerror = (e) => {
        if (speechPlaybackTokenRef.current !== playbackToken) return;
        if (e.error === 'interrupted' || e.error === 'canceled') {
          return;
        }
        setAiSpeech(null);
        setSpeakingMessageId(null);
      };

      window.speechSynthesis.speak(utterance);
    },
    []
  );

  // Pause AI voice playback
  const handlePauseAiSpeech = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    speechPlaybackTokenRef.current += 1;
    if (speechTimeoutRef.current) {
      clearTimeout(speechTimeoutRef.current);
      speechTimeoutRef.current = null;
    }
    window.speechSynthesis.cancel();
    if (aiSpeechRef.current) {
      const paused = { ...aiSpeechRef.current, isPlaying: false, isPaused: true };
      aiSpeechRef.current = paused;
      setAiSpeech(paused);
    }
  }, []);

  // Resume AI voice playback from the exact active sentence
  const handleResumeAiSpeech = useCallback(() => {
    const current = aiSpeechRef.current;
    if (!current) return;
    playAiSpeechSentence(
      current.messageId,
      current.sentences,
      current.currentIndex,
      current.playbackRate
    );
  }, [playAiSpeechSentence]);

  // Rewind / Backward (-5s / previous sentence)
  const handleRewindAiSpeech = useCallback(() => {
    const current = aiSpeechRef.current;
    if (!current) return;
    const target = Math.max(0, current.currentIndex - 1);
    playAiSpeechSentence(current.messageId, current.sentences, target, current.playbackRate);
  }, [playAiSpeechSentence]);

  // Forward / Fast-Forward (+5s / next sentence)
  const handleForwardAiSpeech = useCallback(() => {
    const current = aiSpeechRef.current;
    if (!current) return;
    const target = Math.min(current.sentences.length - 1, current.currentIndex + 1);
    playAiSpeechSentence(current.messageId, current.sentences, target, current.playbackRate);
  }, [playAiSpeechSentence]);

  // Stop AI voice playback
  const handleStopAiSpeech = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    speechPlaybackTokenRef.current += 1;
    if (speechTimeoutRef.current) {
      clearTimeout(speechTimeoutRef.current);
      speechTimeoutRef.current = null;
    }
    window.speechSynthesis.cancel();
    aiSpeechRef.current = null;
    setAiSpeech(null);
    setSpeakingMessageId(null);
  }, []);

  // Cycle playback speed (1.0x -> 1.25x -> 1.5x -> 2.0x -> 0.8x -> 1.0x)
  const handleCycleAiSpeechSpeed = () => {
    const current = aiSpeechRef.current;
    if (!current) return;
    const speeds = [0.8, 1.0, 1.25, 1.5, 2.0];
    const nextIdx = (speeds.indexOf(current.playbackRate) + 1) % speeds.length;
    const newRate = speeds[nextIdx] || 1.0;

    const updated = { ...current, playbackRate: newRate };
    aiSpeechRef.current = updated;
    setAiSpeech(updated);

    if (current.isPlaying) {
      playAiSpeechSentence(current.messageId, current.sentences, current.currentIndex, newRate);
    }
  };

  // Seek directly to a sentence index
  const handleSeekAiSpeech = (sentenceIndex: number) => {
    const current = aiSpeechRef.current;
    if (!current) return;
    playAiSpeechSentence(current.messageId, current.sentences, sentenceIndex, current.playbackRate);
  };

  // Trigger speech on an AI message
  const handleSpeakMessage = useCallback(
    (msgId: string, text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

      // If already active on this message, toggle play / pause
      if (aiSpeechRef.current && aiSpeechRef.current.messageId === msgId) {
        if (aiSpeechRef.current.isPlaying) {
          handlePauseAiSpeech();
        } else {
          handleResumeAiSpeech();
        }
        return;
      }

      const sentences = splitSpeechSentences(text);
      if (sentences.length === 0) return;

      playAiSpeechSentence(msgId, sentences, 0, voiceSettingsRef.current.rate);
    },
    [handlePauseAiSpeech, handleResumeAiSpeech, playAiSpeechSentence]
  );

  // Play audio attachment in message bubble
  const handleToggleAttachmentAudio = (dataUrl: string) => {
    if (playingAttachmentUrl === dataUrl && messageAudioElementRef.current) {
      messageAudioElementRef.current.pause();
      setPlayingAttachmentUrl(null);
      return;
    }

    if (messageAudioElementRef.current) {
      messageAudioElementRef.current.pause();
    }

    const audio = new Audio(dataUrl);
    messageAudioElementRef.current = audio;
    audio.play();
    setPlayingAttachmentUrl(dataUrl);

    audio.onended = () => setPlayingAttachmentUrl(null);
    audio.onerror = () => setPlayingAttachmentUrl(null);
  };

  // Play pending audio preview
  const handleTogglePendingAudio = () => {
    if (!pendingAudioPreview) return;
    if (isPlayingPendingAudio && pendingAudioRef.current) {
      pendingAudioRef.current.pause();
      setIsPlayingPendingAudio(false);
      return;
    }

    const audio = new Audio(pendingAudioPreview.url);
    pendingAudioRef.current = audio;
    audio.play();
    setIsPlayingPendingAudio(true);

    audio.onended = () => setIsPlayingPendingAudio(false);
    audio.onerror = () => setIsPlayingPendingAudio(false);
  };

  // Save Voice Settings
  const handleSaveVoiceSettings = (newSettings: typeof voiceSettings) => {
    setVoiceSettings(newSettings);
    try {
      localStorage.setItem('smartsolve_chat_voice_settings', JSON.stringify(newSettings));
    } catch {}
  };

  // Quick Inspiration Prompts
  const quickPrompts = [
    { label: '💡 Explain a complex topic simply', prompt: 'Explain quantum entanglement in simple terms with a real-world analogy.' },
    { label: '💻 Write clean code', prompt: 'Write a clean TypeScript debounce utility function with usage examples.' },
    { label: '✍️ Draft a clear email', prompt: 'Help me write a concise, polite follow-up email after a job interview.' },
    { label: '🧮 Step-by-step math', prompt: 'Solve 2x^2 - 5x - 3 = 0 step by step using the quadratic formula.' },
  ];

  const allMessages = activeSession?.messages || [];
  const hiddenCount = Math.max(0, allMessages.length - visibleMessageLimit);
  const displayedMessages = hiddenCount > 0 ? allMessages.slice(hiddenCount) : allMessages;
  const hasDraftToSend = Boolean(
    inputText.trim() || attachments.length > 0 || pendingAudioPreview
  );

  return (
    <div className="flex flex-1 h-full min-h-0 max-w-6xl mx-auto rounded-2xl sm:rounded-3xl overflow-hidden border border-[#27272A] bg-[#0A0A0C] shadow-xl relative font-sans w-full">
      {/* 1. SESSIONS SIDEBAR (DESKTOP) & DRAWER (MOBILE) */}
      <aside
        className={`${
          isSessionsDrawerOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } fixed md:static inset-y-0 left-0 z-[1100] md:z-auto w-72 sm:w-80 bg-[#0F0F12] border-r border-[#27272A] flex flex-col transition-transform duration-300 ease-in-out`}
      >
        {/* Sidebar Header */}
        <div className="p-4 border-b border-[#27272A] flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/40 flex items-center justify-center text-[#22C55E]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Chat History</h2>
              <p className="text-[10px] text-[#A1A1AA]">{sessions.length} conversation{sessions.length > 1 ? 's' : ''}</p>
            </div>
          </div>
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={handleCreateNewSession}
              className="p-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white transition-all cursor-pointer shadow-sm"
              title="New Chat"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsSessionsDrawerOpen(false)}
              className="md:hidden p-1.5 rounded-xl hover:bg-[#27272A] text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 scrollbar-thin">
          {sessions.map((s) => {
            const isActive = s.id === activeSessionId;
            const isEditing = editingSessionId === s.id;

            return (
              <div
                key={s.id}
                onClick={() => handleSelectSession(s.id)}
                className={`group relative flex items-center justify-between p-3 rounded-2xl text-xs transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#1C1C22] text-white border border-[#22C55E]/40 shadow-sm'
                    : 'text-[#A1A1AA] hover:bg-[#151518] hover:text-white'
                }`}
              >
                <div className="flex items-center space-x-2.5 min-w-0 flex-1 pr-2">
                  <MessageSquare
                    className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-[#22C55E]' : 'text-zinc-500'}`}
                  />
                  {isEditing ? (
                    <input
                      type="text"
                      value={editingTitleText}
                      onChange={(e) => setEditingTitleText(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveRename(s.id, e as any);
                        if (e.key === 'Escape') setEditingSessionId(null);
                      }}
                      autoFocus
                      className="w-full bg-black border border-[#22C55E] rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                    />
                  ) : (
                    <div className="truncate">
                      <div className="font-semibold truncate">{s.title}</div>
                      <div className="text-[10px] text-zinc-500">
                        {new Date(s.updatedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })} · {s.messages.length} msg{s.messages.length > 1 ? 's' : ''}
                      </div>
                    </div>
                  )}
                </div>

                {/* Session Actions */}
                <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {isEditing ? (
                    <button
                      type="button"
                      onClick={(e) => handleSaveRename(s.id, e)}
                      className="p-1 rounded-lg hover:bg-[#27272A] text-[#22C55E]"
                      title="Save Title"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => handleStartRename(s.id, s.title, e)}
                        className="p-1 rounded-lg hover:bg-[#27272A] text-zinc-400 hover:text-white"
                        title="Rename Chat"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(s.id, e)}
                        className="p-1 rounded-lg hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400"
                        title="Delete Chat"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-[#27272A] flex items-center justify-between text-xs text-zinc-400">
          <span className="flex items-center space-x-1">
            <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
            <span className="text-[11px] font-mono text-zinc-400">SciVerse AI</span>
          </span>
          <button
            type="button"
            onClick={handleCreateNewSession}
            className="flex items-center space-x-1 text-xs text-white hover:text-zinc-300 hover:underline font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
        </div>
      </aside>

      {/* Backdrop for mobile drawer */}
      {isSessionsDrawerOpen && (
        <div
          onClick={() => setIsSessionsDrawerOpen(false)}
          className="fixed inset-0 bg-black/70 z-[1090] md:hidden backdrop-blur-xs"
        />
      )}

      {/* 2. MAIN CHAT AREA (supports multi-image drag & drop) */}
      <main
        className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden bg-[#0A0A0C] relative"
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
            if (!isDraggingImages) setIsDraggingImages(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDraggingImages(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingImages(false);
          if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
            void handleMultipleImageFiles(e.dataTransfer.files);
          }
        }}
      >
        {isDraggingImages && (
          <div className="absolute inset-3 z-40 rounded-3xl border-2 border-dashed border-[#22C55E] bg-[#0A0A0C]/90 backdrop-blur-sm flex flex-col items-center justify-center pointer-events-none">
            <ImageIcon className="w-10 h-10 text-[#22C55E] mb-2" />
            <p className="text-sm font-bold text-white">Drop up to {MAX_CHAT_IMAGES} images here</p>
            <p className="text-xs text-zinc-400 mt-1">All selected images will be attached to your message</p>
          </div>
        )}
        {/* Chat Top Bar */}
        <header className="px-3 sm:px-4 py-2.5 sm:py-3 bg-[#111115] border-b border-[#27272A] flex items-center justify-between gap-2 overflow-x-auto scrollbar-none">
          <div className="flex items-center space-x-2 sm:space-x-3 min-w-0 shrink">
            {/* Chat History Button (Clear, prominent, with counter) */}
            <button
              type="button"
              onClick={() => setIsSessionsDrawerOpen((prev) => !prev)}
              className="flex items-center space-x-1.5 sm:space-x-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#1C1C22] hover:bg-[#27272A] text-white border border-[#27272A] hover:border-[#22C55E]/60 transition-all cursor-pointer shadow-sm group shrink-0"
              title="Open Chat History"
            >
              <History className="w-4 h-4 text-white group-hover:rotate-[-20deg] transition-transform" />
              <span className="text-xs font-bold text-white hidden xs:inline">History</span>
              <span className="px-1.5 py-0.2 rounded-full bg-[#22C55E]/20 text-white text-[10px] font-mono font-bold">
                {sessions.length}
              </span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center space-x-1.5 sm:space-x-2">
                <h1 className="text-xs sm:text-sm font-bold text-white truncate max-w-[120px] xs:max-w-[160px] sm:max-w-none">
                  {activeSession?.title || 'SciVerse Assistant'}
                </h1>
                <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#22C55E]/15 text-white border border-[#22C55E]/30 shrink-0">
                  Multimodal
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-zinc-400 truncate hidden md:block">
                Type, snap photo 📷, record voice note 🎙️, or upload files
              </p>
            </div>
          </div>

          {/* Chat Header Actions */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Auto Voice Toggle */}
            <button
              type="button"
              onClick={() => {
                const updated = { ...voiceSettings, autoSpeak: !voiceSettings.autoSpeak };
                handleSaveVoiceSettings(updated);
              }}
              className={`p-1.5 xs:px-2.5 xs:py-1.5 rounded-xl text-xs font-semibold border flex items-center space-x-1 transition-all cursor-pointer shrink-0 ${
                voiceSettings.autoSpeak
                  ? 'bg-[#22C55E]/20 text-white border-[#22C55E]/40 font-bold'
                  : 'bg-[#18181B] text-zinc-400 hover:text-white border-[#27272A]'
              }`}
              title="Automatically read aloud AI replies"
            >
              <Headphones className="w-3.5 h-3.5 text-inherit" />
              <span className="text-[10px] xs:text-xs font-bold">{voiceSettings.autoSpeak ? 'ON' : 'OFF'}</span>
            </button>

            {/* Active Language Selector Pill */}
            <button
              type="button"
              onClick={() => setIsLanguageModalOpen(true)}
              className="p-1.5 xs:px-2.5 xs:py-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-zinc-200 hover:text-white border border-[#27272A] hover:border-[#22C55E]/60 transition-all cursor-pointer flex items-center space-x-1 text-xs font-semibold shadow-xs shrink-0"
              title={`Active Language: ${currentLanguage.nativeName} (${currentLanguage.name}). Tap to change language.`}
            >
              <span className="text-sm leading-none">{currentLanguage.flag}</span>
              <span className="font-bold text-white hidden sm:inline">{currentLanguage.nativeName}</span>
              <ChevronDown className="w-3 h-3 text-[#22C55E]" />
            </button>

            {/* ChatGPT Voice Persona Pill */}
            <button
              type="button"
              onClick={() => setIsVoiceModalOpen(true)}
              className="p-1.5 xs:px-2.5 xs:py-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-zinc-200 hover:text-white border border-[#27272A] hover:border-[#22C55E]/60 transition-all cursor-pointer flex items-center space-x-1 text-xs font-semibold shadow-xs shrink-0"
              title={`Active Voice Persona: ${currentPersona.name} (${currentPersona.tagline}). Tap to customize voice.`}
            >
              <span className="text-sm">{currentPersona.emoji}</span>
              <span className="font-bold text-white hidden xs:inline">{currentPersona.name}</span>
              <Sliders className="w-3 h-3 text-[#22C55E]" />
            </button>

            {/* New Chat Button */}
            <button
              type="button"
              onClick={handleCreateNewSession}
              className="p-1.5 xs:px-2.5 xs:py-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold shadow-md shadow-emerald-500/20 flex items-center space-x-1 transition-all cursor-pointer shrink-0"
              title="Start a fresh conversation"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Chat</span>
            </button>
          </div>
        </header>

        {/* Messages Feed */}
        <div
          ref={messagesScrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 110;
          }}
          className="flex-1 min-h-0 overflow-y-auto chat-scroll-feed p-3 sm:p-6 space-y-4 sm:space-y-6 scrollbar-thin"
        >
          {hiddenCount > 0 && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleMessageLimit((n) => n + 35)}
                className="px-3.5 py-1.5 rounded-full bg-[#18181D] hover:bg-[#27272A] border border-[#27272A] text-xs font-semibold text-zinc-300 cursor-pointer transition-colors"
              >
                Load earlier messages ({hiddenCount})
              </button>
            </div>
          )}

          {displayedMessages.map((msg, idx) => (
            <ChatBubbleRow
              key={msg.id}
              msg={msg}
              isLastMessage={idx === displayedMessages.length - 1}
              activeSpeech={aiSpeech && aiSpeech.messageId === msg.id ? aiSpeech : null}
              brokenExplanationUrls={brokenExplanationUrls}
              fallbackIndexByUrl={fallbackIndexByUrl}
              isFetchingVisuals={fetchingVisualsMsgId === msg.id}
              isGenerating={isGenerating}
              onFullViewImage={handleFullViewImage}
              onImageFallbackOrBroken={handleImageFallbackOrBroken}
              onSpeakMessage={handleSpeakMessage}
              onRegenerate={handleRegenerate}
              onSelectInteractiveOption={handleSelectInteractiveOption}
              onRewindSpeech={handleRewindAiSpeech}
              onPauseSpeech={handlePauseAiSpeech}
              onResumeSpeech={handleResumeAiSpeech}
              onForwardSpeech={handleForwardAiSpeech}
              onStopSpeech={handleStopAiSpeech}
            />
          ))}

          {/* Generating Indicator (if not streaming yet) */}
          {isGenerating && !allMessages.some((m) => m.isStreaming && m.content) && (
            <div className="flex items-start space-x-2.5 sm:space-x-3">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-2xl bg-[#1C1C22] text-[#22C55E] border border-[#22C55E]/40 flex items-center justify-center shrink-0">
                <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
              <div className="bg-[#111115] border border-[#27272A] rounded-2xl sm:rounded-3xl rounded-tl-none px-4 py-3 flex items-center space-x-2 text-xs text-zinc-400">
                <Loader2 className="w-3.5 h-3.5 text-[#22C55E] animate-spin shrink-0" />
                <span>Thinking...</span>
              </div>
            </div>
          )}

          {/* Error Notice with Retry */}
          {chatError && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-3">
              <div className="flex items-center space-x-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span className="truncate">{chatError}</span>
              </div>
              <button
                type="button"
                onClick={() => handleSendMessage()}
                className="px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs cursor-pointer shrink-0 transition-colors"
              >
                Retry
              </button>
            </div>
          )}
        </div>

        {/* Quick Starter Inspiration Pills (compact horizontal strip on mobile, 2-col on desktop) */}
        {activeSession?.messages.length <= 1 && (
          <div className="px-2.5 sm:px-4 py-1.5 sm:py-2 border-t border-slate-200 dark:border-[#27272A]/60 bg-slate-50/90 dark:bg-[#0E0E12]/60 shrink-0">
            <div className="text-[10px] sm:text-[11px] font-semibold text-zinc-400 mb-1.5">
              Try asking:
            </div>
            <div className="flex sm:grid sm:grid-cols-2 gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none">
              {quickPrompts.map((q, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSendMessage(q.prompt)}
                  className="shrink-0 sm:shrink px-2.5 py-1.5 sm:p-2.5 rounded-xl bg-[#141418] hover:bg-[#1C1C22] border border-[#27272A] text-left text-[11px] sm:text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer flex items-center justify-between gap-2 group"
                >
                  <span className="truncate">{q.label}</span>
                  <span className="hidden sm:inline text-[10px] text-white font-bold group-hover:translate-x-0.5 transition-transform ml-1">
                    Ask →
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* DOCKED AI VOICE CONTROLS BAR (Mobile & Desktop with Rewind, Forward, Pause, Resume, Stop, Speed, & Scrub Slider) */}
        {aiSpeech && (
          <div className="bg-[#15151A] border-t border-[#27272A] p-3 sm:px-4 sm:py-3 shadow-2xl animate-fadeIn space-y-2.5">
            <div className="flex items-center justify-between text-xs text-white">
              <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                <div className="w-7 h-7 rounded-xl bg-[#22C55E]/20 border border-[#22C55E]/40 flex items-center justify-center shrink-0">
                  {aiSpeech.isPlaying ? (
                    <Volume2 className="w-4 h-4 text-white animate-pulse" />
                  ) : (
                    <Pause className="w-4 h-4 text-zinc-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-xs text-white">
                      {aiSpeech.isPlaying ? 'AI Voice Speaking Aloud' : 'AI Voice Paused'}
                    </span>
                    <span className="text-[10px] text-zinc-400 font-mono">
                      Sentence {aiSpeech.currentIndex + 1} of {aiSpeech.sentences.length}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 truncate italic max-w-md sm:max-w-xl">
                    "{aiSpeech.sentences[aiSpeech.currentIndex]}"
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2 shrink-0 ml-2">
                {/* Playback Speed Cycle */}
                <button
                  type="button"
                  onClick={handleCycleAiSpeechSpeed}
                  className="px-2 py-1 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] text-white font-mono text-[11px] font-bold cursor-pointer transition-colors"
                  title="Cycle playback speed (0.8x, 1x, 1.25x, 1.5x, 2x)"
                >
                  {aiSpeech.playbackRate.toFixed(1)}x
                </button>
                {/* Close / Stop */}
                <button
                  type="button"
                  onClick={handleStopAiSpeech}
                  className="p-1.5 rounded-lg bg-[#27272A] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                  title="Stop voice playback"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrub Slider across sentences */}
            <div className="flex items-center space-x-2">
              <input
                type="range"
                min="0"
                max={Math.max(0, aiSpeech.sentences.length - 1)}
                value={aiSpeech.currentIndex}
                onChange={(e) => handleSeekAiSpeech(parseInt(e.target.value, 10))}
                className="w-full h-1.5 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-[#22C55E]"
                aria-label="Seek AI voice playback backwards and forwards"
              />
            </div>

            {/* AI Voice Playback Controls Row: Backward (-5s), Play/Pause, Forward (+5s), Stop */}
            <div className="flex items-center justify-between pt-0.5">
              <div className="flex items-center space-x-2">
                {/* Backward / Rewind -5s (Previous sentence) */}
                <button
                  type="button"
                  onClick={handleRewindAiSpeech}
                  disabled={aiSpeech.currentIndex === 0}
                  className="px-2.5 py-1.5 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-30 disabled:hover:bg-[#27272A] text-white flex items-center space-x-1 text-xs font-mono font-bold cursor-pointer transition-colors active:scale-95"
                  title="Rewind to previous sentence (-5s)"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-white" />
                  <span>-5s</span>
                </button>

                {/* Pause / Resume */}
                <button
                  type="button"
                  onClick={aiSpeech.isPlaying ? handlePauseAiSpeech : handleResumeAiSpeech}
                  className="px-3.5 py-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white flex items-center space-x-1.5 text-xs font-bold cursor-pointer transition-all shadow-md shadow-emerald-500/20 active:scale-95"
                  title={aiSpeech.isPlaying ? 'Pause speech' : 'Resume speech'}
                >
                  {aiSpeech.isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </>
                  )}
                </button>

                {/* Forward / Fast-Forward +5s (Next sentence) */}
                <button
                  type="button"
                  onClick={handleForwardAiSpeech}
                  disabled={aiSpeech.currentIndex >= aiSpeech.sentences.length - 1}
                  className="px-2.5 py-1.5 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-30 disabled:hover:bg-[#27272A] text-white flex items-center space-x-1 text-xs font-mono font-bold cursor-pointer transition-colors active:scale-95"
                  title="Fast forward to next sentence (+5s)"
                >
                  <RotateCw className="w-3.5 h-3.5 text-white" />
                  <span>+5s</span>
                </button>
              </div>

              {/* Stop button */}
              <button
                type="button"
                onClick={handleStopAiSpeech}
                className="px-3 py-1.5 rounded-xl bg-[#27272A] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-400 flex items-center space-x-1.5 text-xs font-bold cursor-pointer transition-colors active:scale-95"
                title="Stop voice playback"
              >
                <Square className="w-3 h-3 text-rose-400" />
                <span>Stop</span>
              </button>
            </div>
          </div>
        )}

        {/* 3. CHATGPT-STYLE SLEEK PILL INPUT DOCK */}
        <div className="px-2.5 py-2 sm:px-4 sm:py-3 bg-white dark:bg-[#0A0A0C] border-t border-slate-200 dark:border-[#27272A] space-y-2 shrink-0">
          {/* Previews Bar: Attached Photos & Audio */}
          {(attachments.length > 0 || pendingAudioPreview || isProcessingImages) && (
            <div className="flex flex-col gap-2 p-2.5 rounded-2xl bg-[#141418] border border-[#27272A]">
              {isProcessingImages && (
                <div className="flex items-center space-x-2 px-1 py-1 text-xs text-[#22C55E] font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Optimizing photos for fast upload...</span>
                </div>
              )}
              {attachments.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold text-zinc-400">
                      {attachments.length} / {MAX_CHAT_IMAGES} image{attachments.length === 1 ? '' : 's'} attached
                    </span>
                    <div className="flex items-center gap-2.5">
                      {attachments.length < MAX_CHAT_IMAGES && (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-[11px] font-bold text-[#22C55E] hover:text-emerald-400 transition-colors cursor-pointer"
                        >
                          + Add More ({MAX_CHAT_IMAGES - attachments.length} left)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAttachments([])}
                        className="text-[11px] font-semibold text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        Clear all
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((att, idx) => (
                      <div
                        key={`${att.name || 'img'}_${idx}`}
                        className="relative group w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-[#3F3F46] bg-black flex-shrink-0"
                      >
                        <img
                          src={att.data}
                          alt={att.name || `Preview ${idx + 1}`}
                          className="w-full h-full object-cover cursor-pointer"
                          onClick={() => setFullViewImage(att.data)}
                        />
                        <span className="absolute bottom-0.5 left-1 px-1 rounded bg-black/75 text-[9px] font-mono text-zinc-200">
                          {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 p-0.5 rounded-full bg-black/80 text-white hover:bg-rose-500 transition-colors cursor-pointer"
                          title="Remove Image"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Pending Audio Preview with Full Scrubbing, Playback & Live Transcription */}
              {pendingAudioPreview && (
                <div className="w-full flex flex-col gap-2 p-2 rounded-2xl bg-[#18181D] border border-[#22C55E]/40">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <VoiceNotePlayer
                        audioUrl={pendingAudioPreview.url}
                        title={pendingAudioPreview.name || 'Voice Note (Ready to Send)'}
                        duration={pendingAudioPreview.duration}
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isTranscribingAudio}
                        onClick={() =>
                          runPendingAudioTranscription(
                            pendingAudioPreview.blob,
                            pendingAudioPreview.mimeType
                          )
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-[#27272A] hover:bg-[#22C55E] text-zinc-200 hover:text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                        title="Transcribe audio recording into text"
                      >
                        {isTranscribingAudio ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <span>Transcribe</span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingAudioPreview(null)}
                        className="p-2 rounded-xl text-zinc-400 hover:text-rose-400 hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                        title="Remove audio recording"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {(isTranscribingAudio || pendingAudioPreview.transcript) && (
                    <div className="px-2.5 py-1.5 rounded-xl bg-black/30 border border-white/5 text-xs text-zinc-300 flex items-center gap-2">
                      {isTranscribingAudio ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22C55E] shrink-0" />
                          <span>Transcribing voice note with AI...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                          <span className="truncate">
                            <strong>Transcript:</strong> {pendingAudioPreview.transcript}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Hidden File Inputs */}
          <input
            type="file"
            accept="image/*"
            multiple
            ref={fileInputRef}
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleMultipleImageFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <input
            type="file"
            accept="image/*"
            capture="environment"
            ref={cameraInputRef}
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleMultipleImageFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <input
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.mp4,.webm,.ogg,.aac,.flac"
            ref={audioFileInputRef}
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleAudioFileUpload(e.target.files[0]);
              }
              e.target.value = '';
            }}
          />

          {/* Live Voice Recording Bar */}
          {isRecording ? (
            <div className="flex items-center space-x-3 px-3 py-2 rounded-full bg-rose-500/15 border border-rose-500/40">
              <button
                type="button"
                onClick={cancelVoiceRecording}
                className="w-9 h-9 rounded-full bg-[#1C1C22] hover:bg-rose-500/20 text-rose-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Cancel voice recording"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <div className="flex items-center space-x-2.5 flex-1 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                <span className="text-xs font-mono font-bold text-rose-400 tabular-nums shrink-0">
                  {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                </span>

                {/* Live Microphone Waveform */}
                <div className="flex items-center space-x-1 h-5 flex-1">
                  {audioLevels.map((h, i) => (
                    <div
                      key={i}
                      style={{ height: `${h}%` }}
                      className="w-1 bg-rose-400 rounded-full"
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={finishVoiceRecording}
                className="px-4 py-2 rounded-full bg-[#3B66F5] hover:bg-[#2F58E2] text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer shrink-0"
                title="Finish Voice Note"
              >
                <Check className="w-4 h-4" />
                <span>Done</span>
              </button>
            </div>
          ) : (
            /* Single-Row Rounded Pill Input Bar matching ChatGPT Screenshot */
            <div ref={attachMenuRef} className="relative">
              {/* Compact Attachment Popover triggered by + */}
              {isAttachMenuOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-56 rounded-2xl bg-white dark:bg-[#18181D] border border-slate-200 dark:border-[#2F2F36] shadow-xl p-1.5 z-50 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAttachMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#26262C] text-left text-xs font-semibold text-slate-800 dark:text-white flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <ImageIcon className="w-4 h-4 text-[#22C55E] shrink-0" />
                      <span>Upload Photos</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400">
                      {attachments.length}/{MAX_CHAT_IMAGES}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsAttachMenuOpen(false);
                      cameraInputRef.current?.click();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#26262C] text-left text-xs font-semibold text-slate-800 dark:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[#3B66F5] shrink-0" />
                    <span>Take Photo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsAttachMenuOpen(false);
                      audioFileInputRef.current?.click();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#26262C] text-left text-xs font-semibold text-slate-800 dark:text-white flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <FileAudio className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                    <span>Upload Audio File</span>
                  </button>
                </div>
              )}

              <div className="flex items-end gap-1.5 px-2 py-1.5 rounded-[28px] bg-slate-100 border border-slate-200 dark:bg-[#242427] dark:border-white/[0.06] transition-colors">
                {/* Left + Button */}
                <button
                  type="button"
                  onClick={() => setIsAttachMenuOpen((prev) => !prev)}
                  aria-label="Attach photos, camera, or audio"
                  title="Attach photos, camera, or audio"
                  className="relative w-10 h-10 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/80 dark:text-zinc-200 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <Plus
                    className={`w-5 h-5 transition-transform duration-150 ${
                      isAttachMenuOpen ? 'rotate-45' : ''
                    }`}
                    strokeWidth={2}
                  />
                  {attachments.length > 0 && (
                    <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#22C55E] text-white text-[9px] font-bold flex items-center justify-center">
                      {attachments.length}
                    </span>
                  )}
                </button>

                {/* Center Borderless Auto-Sizing Input */}
                <textarea
                  ref={textareaRef}
                  value={inputText}
                  onChange={(e) => {
                    setInputText(e.target.value);
                    const el = e.currentTarget;
                    el.style.height = 'auto';
                    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
                  }}
                  onPaste={handleImagePaste}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  rows={1}
                  placeholder={
                    attachments.length > 0 || pendingAudioPreview
                      ? t('type_message', 'Add a message...')
                      : t('ask_anything', 'Ask SciVerse')
                  }
                  className="input-bare flex-1 min-w-0 bg-transparent border-0 px-1.5 py-2 text-[15px] sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-[#9CA3AF] focus:outline-none resize-none max-h-28 leading-snug scrollbar-none"
                />

                {/* Right Mic Button */}
                <button
                  type="button"
                  onClick={startVoiceRecording}
                  aria-label="Record voice note"
                  title="Record Voice Note"
                  className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/80 dark:text-zinc-200 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <Mic className="w-5 h-5" strokeWidth={1.9} />
                </button>

                {/* Right Blue Circular Action Button (Stop / Send / Voice Waveform) */}
                {isGenerating ? (
                  <button
                    type="button"
                    onClick={handleStopGeneration}
                    aria-label="Stop generating"
                    title="Stop Generating"
                    className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-[#3B66F5] hover:bg-[#2F58E2] text-white flex items-center justify-center transition-transform active:scale-95 cursor-pointer shrink-0"
                  >
                    <Square className="w-4 h-4 fill-current" />
                  </button>
                ) : hasDraftToSend ? (
                  <button
                    type="button"
                    onClick={() => handleSendMessage()}
                    aria-label="Send message"
                    title="Send Message"
                    className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-[#3B66F5] hover:bg-[#2F58E2] text-white flex items-center justify-center transition-transform active:scale-95 cursor-pointer shrink-0"
                  >
                    <ArrowUp className="w-5 h-5" strokeWidth={2.4} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startVoiceRecording}
                    aria-label="Speak with Voice"
                    title="Speak with Voice"
                    className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-[#3B66F5] hover:bg-[#2F58E2] text-white flex items-center justify-center transition-transform active:scale-95 cursor-pointer shrink-0"
                  >
                    {/* Crisp 5-bar waveform matching ChatGPT voice button */}
                    <svg
                      viewBox="0 0 24 24"
                      width="20"
                      height="20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <line x1="5" y1="10" x2="5" y2="14" />
                      <line x1="9" y1="7" x2="9" y2="17" />
                      <line x1="13" y1="4.5" x2="13" y2="19.5" />
                      <line x1="17" y1="7.5" x2="17" y2="16.5" />
                      <line x1="20.5" y1="10.5" x2="20.5" y2="13.5" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* 4. FULL IMAGE MODAL VIEWER */}
      {fullViewImage && (
        <div
          onClick={() => setFullViewImage(null)}
          className="fixed inset-0 z-[1100] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img
              src={fullViewImage}
              alt="Full size view"
              className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl"
            />
            <button
              type="button"
              onClick={() => setFullViewImage(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-black/80 text-white hover:bg-rose-500 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* 5. VOICE & LANGUAGE CUSTOMIZATION MODAL */}
      {isVoiceModalOpen && (
        <div className="fixed inset-0 z-[1100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121216] border border-[#27272A] rounded-3xl p-5 sm:p-6 max-w-xl w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto scrollbar-thin animate-scaleUp">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#27272A] pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/40 flex items-center justify-center text-[#22C55E]">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white flex items-center space-x-2">
                    <span>ChatGPT Voice Mode</span>
                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/30">
                      PRO
                    </span>
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Lifelike conversational personas with expressive pacing, natural intonation & neural audio
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsVoiceModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#27272A] hover:bg-[#3F3F46] text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 1. Voice Persona Selection (ChatGPT Advanced Voice Mode Personas) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-white flex items-center space-x-1.5">
                  <Headphones className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Choose Voice Persona:</span>
                </label>
                <span className="text-[11px] text-zinc-400">
                  Active: <strong className="text-[#22C55E]">{currentPersona.name}</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {VOICE_PERSONAS.map((p) => {
                  const isSelected = voiceSettings.personaId === p.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        const updated: VoiceSettings = {
                          ...voiceSettings,
                          personaId: p.id,
                          gender: p.gender,
                          language: p.accentCode,
                          voiceURI: '',
                        };
                        handleSaveVoiceSettings(updated);
                      }}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between space-y-2 text-left relative ${
                        isSelected
                          ? 'bg-[#22C55E]/15 border-[#22C55E] shadow-md shadow-emerald-500/10'
                          : 'bg-[#0A0A0C] border-[#27272A] hover:border-[#3F3F46] hover:bg-[#18181D]'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="text-2xl">{p.emoji}</span>
                          <div>
                            <div className="flex items-center space-x-1.5">
                              <span className="font-bold text-sm text-white">{p.name}</span>
                              {isSelected && (
                                <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-pulse" />
                              )}
                            </div>
                            <span className="text-[10px] text-zinc-400 font-medium">{p.accent}</span>
                          </div>
                        </div>

                        {/* Test Sample Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const sample = p.sampleGreeting;
                            // Temporarily play with this persona
                            handleSpeakMessage(`sample-${p.id}`, sample);
                          }}
                          className="px-2 py-1 rounded-lg bg-[#27272A] hover:bg-[#22C55E] hover:text-white text-zinc-300 text-[10px] font-bold transition-all cursor-pointer flex items-center space-x-1 shrink-0"
                          title={`Listen to ${p.name}'s voice`}
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span>Sample</span>
                        </button>
                      </div>

                      <p className="text-[11px] text-zinc-300 leading-snug line-clamp-2">
                        {p.description}
                      </p>

                      <div className="flex items-center justify-between text-[10px] pt-0.5 border-t border-white/5">
                        <span className="text-zinc-500 capitalize">{p.gender} voice</span>
                        <span className="text-zinc-400 font-medium italic">{p.tagline}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Voice Language & Accent */}
            <div className="p-3.5 rounded-2xl bg-[#0A0A0C] border border-[#27272A] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-300 flex items-center space-x-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Voice Language & Accent:</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsLanguageModalOpen(true)}
                  className="text-[11px] text-[#22C55E] hover:underline font-bold cursor-pointer"
                >
                  Change Language
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsLanguageModalOpen(true)}
                className="w-full bg-[#18181D] hover:bg-[#22222A] border border-[#27272A] hover:border-[#22C55E]/50 rounded-xl px-3 py-2.5 text-xs text-white flex items-center justify-between cursor-pointer transition-colors"
              >
                <div className="flex items-center space-x-2.5">
                  <span className="text-xl leading-none">{currentLanguage.flag}</span>
                  <div className="text-left">
                    <div className="font-bold text-white">{currentLanguage.nativeName}</div>
                    <div className="text-[11px] text-zinc-400">{currentLanguage.name}</div>
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-[#22C55E]/15 text-[#22C55E] font-bold border border-[#22C55E]/30 uppercase font-mono">
                  {currentLanguage.voiceCode}
                </span>
              </button>
            </div>

            {/* 3. Detected Neural Engine & Hardware Voice */}
            <div className="p-3.5 rounded-2xl bg-[#0A0A0C] border border-[#27272A] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-300 flex items-center space-x-1.5">
                  <Bot className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Device Neural Engine:</span>
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#22C55E]/15 text-[#22C55E] font-bold border border-[#22C55E]/30">
                  Neural Active
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Using optimal neural synthesis with conversational math-to-speech pronunciation, natural pauses & pacing.
              </p>
              <select
                value={voiceSettings.voiceURI}
                onChange={(e) => {
                  const updated: VoiceSettings = { ...voiceSettings, voiceURI: e.target.value };
                  handleSaveVoiceSettings(updated);
                }}
                className="w-full bg-[#18181D] border border-[#27272A] focus:border-[#22C55E] rounded-xl px-3 py-2 text-xs text-white focus:outline-none cursor-pointer"
              >
                <option value="">
                  ✨ Auto-Select Best Neural Voice (Recommended for {currentPersona.name})
                </option>
                {availableVoices.map((v, i) => (
                  <option key={i} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Speaking Speed Controls */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-300">Speaking Pacing & Speed:</span>
                <span className="text-[#22C55E] font-mono font-bold text-sm">
                  {voiceSettings.rate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min="0.8"
                max="1.5"
                step="0.05"
                value={voiceSettings.rate}
                onChange={(e) => {
                  const updated: VoiceSettings = {
                    ...voiceSettings,
                    rate: parseFloat(e.target.value),
                  };
                  handleSaveVoiceSettings(updated);
                }}
                className="w-full accent-[#22C55E] cursor-pointer"
              />
              <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono">
                <span>0.8x (Relaxed)</span>
                <span>1.0x (Natural Human)</span>
                <span>1.25x (Fast)</span>
                <span>1.5x (Speed)</span>
              </div>
            </div>

            {/* 4. Auto Voice Responses Toggle */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#0A0A0C] border border-[#27272A]">
              <div>
                <div className="text-xs font-semibold text-white">Auto Voice Readout</div>
                <div className="text-[11px] text-zinc-400">
                  Automatically speak AI responses with {currentPersona.name}'s voice
                </div>
              </div>
              <input
                type="checkbox"
                checked={voiceSettings.autoSpeak}
                onChange={(e) => {
                  const updated: VoiceSettings = { ...voiceSettings, autoSpeak: e.target.checked };
                  handleSaveVoiceSettings(updated);
                }}
                className="w-4 h-4 accent-[#22C55E] rounded cursor-pointer"
              />
            </div>

            {/* 5. Footer Buttons */}
            <div className="flex items-center space-x-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  const sampleText = currentPersona.sampleGreeting;
                  handleSpeakMessage('test-voice', sampleText);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] text-white text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#22C55E]" />
                <span>Test {currentPersona.name}'s Voice</span>
              </button>
              <button
                type="button"
                onClick={() => setIsVoiceModalOpen(false)}
                className="px-6 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold cursor-pointer transition-colors shadow-md shadow-emerald-500/20"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
