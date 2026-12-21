import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  ExternalLink,
  Film,
  Link2,
  Loader2,
  Lock,
  Mic,
  Play,
  Reply,
  Send,
  Sigma,
  SmilePlus,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { MathRenderer } from './MathRenderer';
import {
  MAX_VIDEO_BYTES,
  compressImageToDataUrl,
  deleteDirectMessage,
  deleteRoomMessage,
  isSupportedVideoFile,
  loadDirectMessageVideoBlobUrl,
  loadMessageVideoBlobUrl,
  postDirectMessage,
  postRoomMessage,
  subscribeDirectMessages,
  toggleDirectMessageReaction,
  toggleMessageReaction,
  type DirectMessage,
  type RoomMember,
  type RoomMessage,
  type RoomUserIdentity,
} from '../services/studyRoomFirestoreService';

interface StudyRoomChatProps {
  roomId: string;
  user: RoomUserIdentity;
  messages: RoomMessage[];
  members: RoomMember[];
  activeDmPeer: RoomMember | null;
  onSelectDmPeer: (peer: RoomMember | null) => void;
  isMod: boolean;
  isMuted: boolean;
  roomClosed: boolean;
  onError: (msg: string) => void;
  onOpenImage: (dataUrl: string) => void;
  onAfterSend?: (info: {
    isDm: boolean;
    recipientUid?: string;
    preview: string;
    isVoice: boolean;
  }) => void;
  fullHeight?: boolean;
  syncError?: string;
  messagesLoading?: boolean;
  onRetrySync?: () => void;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '💡'] as const;
const MAX_VOICE_NOTE_SEC = 75;
const MAX_AUDIO_DATA_URL_CHARS = 450_000;

type UnifiedChatItem = {
  id: string;
  authorId: string;
  authorName: string;
  type: 'chat' | 'question' | 'solution';
  content: string;
  latex?: string;
  imageDataUrl?: string;
  videoUrl?: string;
  videoMime?: string;
  videoName?: string;
  videoChunkCount?: number;
  audioDataUrl?: string;
  audioDurationSec?: number;
  replyToId?: string;
  replyToAuthor?: string;
  replyToSnippet?: string;
  reactions?: Record<string, string[]>;
  createdAtMs: number;
  rawRoom?: RoomMessage;
  rawDm?: DirectMessage;
};

function getInitials(name: string): string {
  const parts = String(name || 'S').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

function getAvatarTone(uid: string): string {
  const palette = [
    'bg-emerald-600 text-white',
    'bg-sky-600 text-white',
    'bg-amber-600 text-white',
    'bg-violet-600 text-white',
    'bg-rose-600 text-white',
    'bg-teal-600 text-white',
  ];
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

function formatClock(ms: number): string {
  if (!ms || Number.isNaN(ms)) return '';
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatDayLabel(ms: number): string {
  if (!ms) return '';
  const target = new Date(ms);
  const today = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(target, today)) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (sameDay(target, yesterday)) return 'Yesterday';
  return target.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function normalizeVideoLink(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (/^http:\/\//i.test(trimmed)) return trimmed.replace(/^http:\/\//i, 'https://');
  if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function extractYouTubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,15}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,15}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{6,15}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function extractVimeoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
      return match ? match[1] : null;
    }
  } catch {
    return null;
  }
  return null;
}

function extractGoogleDriveFileId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'drive.google.com') {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
      if (fileMatch) return fileMatch[1];
      const idParam = parsed.searchParams.get('id');
      if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) return idParam;
    }
  } catch {
    return null;
  }
  return null;
}

function isDirectVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return /\.(mp4|webm|mov|m4v|ogg|3gp)$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function buildSnippet(msg: UnifiedChatItem): string {
  if (msg.content?.trim()) return msg.content.trim().slice(0, 140);
  if (msg.audioDataUrl) return `Voice note (${formatDuration(msg.audioDurationSec || 0)})`;
  if (msg.latex?.trim()) return `Formula: ${msg.latex.trim().slice(0, 90)}`;
  if (msg.videoChunkCount) return `Video clip: ${msg.videoName || 'video.mp4'}`;
  if (msg.videoUrl) return 'Video link';
  if (msg.imageDataUrl) return 'Photo';
  return 'Message';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not encode voice note.'));
    reader.onload = () => {
      const raw = String(reader.result || '');
      // Clean optional whitespace in MIME header to satisfy strict audio rules regex
      const fixed = raw.replace(/;\s+/g, ';');
      resolve(fixed);
    };
    reader.readAsDataURL(blob);
  });
}

export const StudyRoomChat: React.FC<StudyRoomChatProps> = ({
  roomId,
  user,
  messages,
  members,
  activeDmPeer,
  onSelectDmPeer,
  isMod,
  isMuted,
  roomClosed,
  onError,
  onOpenImage,
  onAfterSend,
  fullHeight = false,
  syncError = '',
  messagesLoading = false,
  onRetrySync,
}) => {
  const isDmMode = Boolean(activeDmPeer);
  const otherMembers = useMemo(
    () => members.filter((m) => m.uid !== user.uid),
    [members, user.uid]
  );

  // Private DM live subscription
  const [dmMessages, setDmMessages] = useState<DirectMessage[]>([]);
  useEffect(() => {
    if (!activeDmPeer) {
      setDmMessages([]);
      return;
    }
    const unsub = subscribeDirectMessages(roomId, user.uid, activeDmPeer.uid, setDmMessages);
    return () => unsub();
  }, [roomId, user.uid, activeDmPeer?.uid]);

  const [msgType, setMsgType] = useState<'chat' | 'question' | 'solution'>('chat');
  const [text, setText] = useState('');
  const [latex, setLatex] = useState('');
  const [showLatex, setShowLatex] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoLinkInput, setVideoLinkInput] = useState('');
  const [showVideoLink, setShowVideoLink] = useState(false);
  const [replyTo, setReplyTo] = useState<{
    id: string;
    authorName: string;
    snippet: string;
  } | null>(null);
  const [activeReactionMsgId, setActiveReactionMsgId] = useState<string | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [sending, setSending] = useState(false);
  const [videoProgress, setVideoProgress] = useState<{ done: number; total: number } | null>(null);
  const [localError, setLocalError] = useState('');

  // Voice Note Recording State
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [pendingVoice, setPendingVoice] = useState<{
    dataUrl: string;
    durationSec: number;
  } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartMsRef = useRef<number>(0);
  const cancelRecordRef = useRef<boolean>(false);

  // Auto-loaded video clips keyed by message ID
  const [loadedVideoUrls, setLoadedVideoUrls] = useState<Record<string, string>>({});
  const [loadingVideoIds, setLoadingVideoIds] = useState<Record<string, boolean>>({});
  const [videoErrors, setVideoErrors] = useState<Record<string, string>>({});
  const autoRequestedVideoKeysRef = useRef<Set<string>>(new Set());

  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const streamRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef<boolean>(true);
  const prevThreadKeyRef = useRef<string>('');

  const stopRecordingResources = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      recordStreamRef.current = null;
    }
    recorderRef.current = null;
    setRecording(false);
  };

  useEffect(() => {
    return () => {
      cancelRecordRef.current = true;
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      stopRecordingResources();
    };
  }, []);

  // Reset reply banner when switching between Group Chat and DM
  useEffect(() => {
    setReplyTo(null);
    setLocalError('');
    setActiveReactionMsgId(null);
    setVideoFile(null);
    setShowLatex(false);
    setLatex('');
  }, [activeDmPeer?.uid]);

  const reportError = (msg: string) => {
    setLocalError(msg);
    onError(msg);
  };

  const displayItems: UnifiedChatItem[] = useMemo(() => {
    if (isDmMode) {
      return dmMessages.map((dm) => ({
        id: dm.id,
        authorId: dm.authorId,
        authorName: dm.authorName,
        type: 'chat',
        content: dm.content,
        imageDataUrl: dm.imageDataUrl,
        videoUrl: dm.videoUrl,
        videoMime: dm.videoMime,
        videoName: dm.videoName,
        videoChunkCount: dm.videoChunkCount,
        audioDataUrl: dm.audioDataUrl,
        audioDurationSec: dm.audioDurationSec,
        replyToId: dm.replyToId,
        replyToAuthor: dm.replyToAuthor,
        replyToSnippet: dm.replyToSnippet,
        reactions: dm.reactions,
        createdAtMs: dm.createdAtMs,
        rawDm: dm,
      }));
    }
    return messages.map((m) => ({
      ...m,
      rawRoom: m,
    }));
  }, [isDmMode, dmMessages, messages]);

  useEffect(() => {
    const el = streamRef.current;
    if (!el) return;
    const threadKey = `${roomId}:${activeDmPeer?.uid || 'group'}`;
    const switchedThread = prevThreadKeyRef.current !== threadKey;
    prevThreadKeyRef.current = threadKey;
    if (switchedThread || stickToBottomRef.current) {
      stickToBottomRef.current = true;
      el.scrollTop = el.scrollHeight;
    }
  }, [displayItems.length, activeDmPeer?.uid, roomId]);

  const rowsWithDay = useMemo(() => {
    let lastDay = '';
    return displayItems.map((m) => {
      const day = formatDayLabel(m.createdAtMs);
      const showDay = Boolean(day && day !== lastDay);
      if (showDay) lastDay = day;
      return { msg: m, day, showDay };
    });
  }, [displayItems]);

  const composerBlocked = roomClosed || (!isDmMode && isMuted);
  const canSend =
    !sending &&
    !recording &&
    !composerBlocked &&
    Boolean(
      text.trim() ||
        (!isDmMode && latex.trim()) ||
        imageDataUrl ||
        videoFile ||
        videoLinkInput.trim() ||
        pendingVoice
    );

  const handleStartVoiceNote = async () => {
    if (composerBlocked || recording || sending) return;
    setLocalError('');
    setPendingVoice(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      reportError('Voice note recording is not supported in this browser.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      reportError('Audio recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      recordStreamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const options: MediaRecorderOptions = {
        audioBitsPerSecond: 24000,
        ...(mimeType ? { mimeType } : {}),
      };
      const recorder = new MediaRecorder(stream, options);
      recorderRef.current = recorder;
      recordChunksRef.current = [];
      cancelRecordRef.current = false;
      recordStartMsRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelRecordRef.current;
        const durationSec = Math.max(
          1,
          Math.round((Date.now() - recordStartMsRef.current) / 1000)
        );
        const rawMime = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(recordChunksRef.current, { type: rawMime });
        stopRecordingResources();

        if (wasCancelled || blob.size < 200) return;

        void blobToDataUrl(blob)
          .then((dataUrl) => {
            if (dataUrl.length > MAX_AUDIO_DATA_URL_CHARS) {
              reportError('Voice note is too long. Please keep it under 60–70 seconds.');
              return;
            }
            setPendingVoice({ dataUrl, durationSec });
          })
          .catch((err: any) => {
            reportError(err?.message || 'Could not save voice note.');
          });
      };

      recorder.start(250);
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordStartMsRef.current) / 1000);
        setRecordSec(elapsed);
        if (elapsed >= MAX_VOICE_NOTE_SEC && recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 250);
    } catch (err: any) {
      stopRecordingResources();
      reportError(
        err?.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow mic access to send voice notes.'
          : err?.message || 'Could not start voice note recording.'
      );
    }
  };

  const handleStopVoiceNote = (cancel: boolean) => {
    cancelRecordRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      stopRecordingResources();
    }
  };

  const handleAttachImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(true);
    setLocalError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 900, 260000);
      setImageDataUrl(dataUrl);
    } catch (err: any) {
      reportError(err?.message || 'Could not attach photo.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleAttachVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalError('');
    if (!isSupportedVideoFile(file)) {
      reportError('Please choose a valid video file (MP4, WebM, MOV, 3GP).');
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      reportError(
        `This video is ${formatFileSize(file.size)}. Uploads support clips up to 8 MB — trim it shorter or paste a YouTube / Google Drive link using the link icon.`
      );
      return;
    }
    setVideoFile(file);
  };

  const handleLoadClip = async (msg: UnifiedChatItem, dmPeerUid?: string) => {
    if (loadingVideoIds[msg.id] || loadedVideoUrls[msg.id]) return;
    setLoadingVideoIds((prev) => ({ ...prev, [msg.id]: true }));
    setVideoErrors((prev) => {
      const next = { ...prev };
      delete next[msg.id];
      return next;
    });
    try {
      const blobUrl = dmPeerUid
        ? await loadDirectMessageVideoBlobUrl(roomId, user.uid, dmPeerUid, msg)
        : await loadMessageVideoBlobUrl(roomId, msg);
      setLoadedVideoUrls((prev) => ({ ...prev, [msg.id]: blobUrl }));
    } catch (err: any) {
      setVideoErrors((prev) => ({
        ...prev,
        [msg.id]: err?.message || 'Could not load video clip.',
      }));
    } finally {
      setLoadingVideoIds((prev) => ({ ...prev, [msg.id]: false }));
    }
  };

  // Automatically open/load every sent uploaded video clip inline (no manual link click)
  useEffect(() => {
    const dmPeerUid = isDmMode ? activeDmPeer?.uid : undefined;
    const threadKey = `${roomId}:${dmPeerUid || 'group'}`;
    for (const msg of displayItems) {
      if (!msg.videoChunkCount || msg.videoChunkCount <= 0) continue;
      if (loadedVideoUrls[msg.id]) continue;
      const key = `${threadKey}:${msg.id}`;
      if (autoRequestedVideoKeysRef.current.has(key)) continue;
      autoRequestedVideoKeysRef.current.add(key);
      void handleLoadClip(msg, dmPeerUid);
    }
  }, [displayItems, roomId, isDmMode, activeDmPeer?.uid, loadedVideoUrls]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canSend) return;

    const cleanVideoUrl = normalizeVideoLink(videoLinkInput);
    if (cleanVideoUrl && !/^https:\/\/.+\..+/i.test(cleanVideoUrl)) {
      reportError('Please paste a valid https:// video link (YouTube, Google Drive, or MP4).');
      return;
    }

    setSending(true);
    setLocalError('');
    setVideoProgress(null);
    try {
      if (isDmMode && activeDmPeer) {
        await postDirectMessage(roomId, user, activeDmPeer.uid, {
          content: text,
          imageDataUrl: imageDataUrl || undefined,
          videoUrl: cleanVideoUrl || undefined,
          videoFile: videoFile || undefined,
          audioDataUrl: pendingVoice?.dataUrl,
          audioDurationSec: pendingVoice?.durationSec,
          replyTo: replyTo || undefined,
          onVideoProgress: (done, total) => setVideoProgress({ done, total }),
        });
        onAfterSend?.({
          isDm: true,
          recipientUid: activeDmPeer.uid,
          preview: pendingVoice
            ? 'Sent you a voice note'
            : imageDataUrl
            ? 'Sent you a photo'
            : videoFile || cleanVideoUrl
            ? 'Sent you a video'
            : text.trim().slice(0, 120) || 'Sent you a private message',
          isVoice: Boolean(pendingVoice),
        });
      } else {
        await postRoomMessage(roomId, user, {
          type: msgType,
          content: text,
          latex: latex.trim() || undefined,
          imageDataUrl: imageDataUrl || undefined,
          videoUrl: cleanVideoUrl || undefined,
          videoFile: videoFile || undefined,
          audioDataUrl: pendingVoice?.dataUrl,
          audioDurationSec: pendingVoice?.durationSec,
          replyTo: replyTo || undefined,
          onVideoProgress: (done, total) => setVideoProgress({ done, total }),
        });
        onAfterSend?.({
          isDm: false,
          preview: pendingVoice
            ? 'Sent a voice note'
            : imageDataUrl
            ? 'Shared a photo'
            : videoFile || cleanVideoUrl
            ? 'Shared a video'
            : text.trim().slice(0, 120) || 'New message in room chat',
          isVoice: Boolean(pendingVoice),
        });
      }
      setText('');
      setLatex('');
      setShowLatex(false);
      setImageDataUrl('');
      setVideoFile(null);
      setVideoLinkInput('');
      setShowVideoLink(false);
      setPendingVoice(null);
      setReplyTo(null);
      if (msgType !== 'chat') setMsgType('chat');
    } catch (err: any) {
      reportError(
        err?.message || 'Unable to send message. Please check your connection and try again.'
      );
    } finally {
      setSending(false);
      setVideoProgress(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleStartReply = (msg: UnifiedChatItem) => {
    setReplyTo({
      id: msg.id,
      authorName: msg.authorName,
      snippet: buildSnippet(msg),
    });
    setActiveReactionMsgId(null);
    textInputRef.current?.focus();
  };

  const handleReaction = async (msg: UnifiedChatItem, emoji: string) => {
    setActiveReactionMsgId(null);
    try {
      if (isDmMode && activeDmPeer && msg.rawDm) {
        await toggleDirectMessageReaction(roomId, user.uid, activeDmPeer.uid, msg.rawDm, emoji);
      } else if (msg.rawRoom) {
        await toggleMessageReaction(roomId, msg.rawRoom, user.uid, emoji);
      }
    } catch (err: any) {
      reportError(err?.message || 'Could not update reaction.');
    }
  };

  const handleDelete = async (msg: UnifiedChatItem) => {
    try {
      if (isDmMode && activeDmPeer) {
        await deleteDirectMessage(roomId, user.uid, activeDmPeer.uid, msg.id);
      } else {
        await deleteRoomMessage(roomId, msg.id);
      }
    } catch (err: any) {
      reportError(err?.message || 'Could not delete message.');
    }
  };

  const renderVideoUrlMedia = (url: string, flush = false) => {
    const ytId = extractYouTubeId(url);
    if (ytId) {
      return (
        <div className={`${flush ? '' : 'mt-1.5 rounded-xl'} overflow-hidden bg-black aspect-video w-full max-w-full sm:w-[320px]`}>
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0`}
            title="Shared YouTube video"
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            loading="lazy"
          />
        </div>
      );
    }
    const vimeoId = extractVimeoId(url);
    if (vimeoId) {
      return (
        <div className={`${flush ? '' : 'mt-1.5 rounded-xl'} overflow-hidden bg-black aspect-video w-full max-w-full sm:w-[320px]`}>
          <iframe
            src={`https://player.vimeo.com/video/${vimeoId}`}
            title="Shared Vimeo video"
            className="w-full h-full border-0"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            loading="lazy"
          />
        </div>
      );
    }
    const driveId = extractGoogleDriveFileId(url);
    if (driveId) {
      return (
        <div className={`${flush ? '' : 'mt-1.5 rounded-xl'} overflow-hidden bg-black aspect-video w-full max-w-full sm:w-[320px]`}>
          <iframe
            src={`https://drive.google.com/file/d/${driveId}/preview`}
            title="Shared Google Drive video"
            className="w-full h-full border-0"
            allow="autoplay; fullscreen"
            allowFullScreen
            loading="lazy"
          />
        </div>
      );
    }
    if (isDirectVideoUrl(url)) {
      return (
        <div className={`${flush ? '' : 'mt-1.5 rounded-xl'} overflow-hidden bg-black w-full max-w-full sm:w-[320px]`}>
          <video
            src={url}
            controls
            playsInline
            preload="metadata"
            className="w-full max-h-72 object-contain block"
          />
        </div>
      );
    }
    return (
      <div className={`${flush ? 'px-3 py-2.5' : 'mt-1.5 rounded-xl px-2.5 py-2'} w-full max-w-full min-w-0 flex items-center gap-2 bg-black/5 dark:bg-white/5 text-xs overflow-hidden`}>
        <div className="w-8 h-8 rounded-lg bg-black/10 dark:bg-white/10 text-slate-700 dark:text-zinc-200 flex items-center justify-center shrink-0">
          <Film className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="font-semibold text-slate-900 dark:text-white truncate">
            Video
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
            {url}
          </div>
        </div>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title="Open video source"
          className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-slate-700 dark:text-zinc-200 shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  };

  return (
    <div
      className={`w-full max-w-full min-w-0 rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] overflow-hidden flex flex-col ${
        fullHeight
          ? 'h-[68vh] supports-[height:100dvh]:h-[68dvh] sm:h-[72vh] min-h-[420px] max-h-[720px]'
          : 'h-[560px]'
      }`}
    >
      {/* Header with Group Chat / Private DM switcher */}
      <div className="w-full min-w-0 px-3 py-2.5 border-b border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#111418] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {isDmMode && (
              <button
                type="button"
                onClick={() => onSelectDmPeer(null)}
                className="p-1.5 rounded-lg bg-slate-200/70 dark:bg-[#202C33] text-slate-700 dark:text-white cursor-pointer shrink-0"
                title="Back to Group Chat"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
                {isDmMode ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                    <span className="truncate">DM: {activeDmPeer?.displayName}</span>
                  </>
                ) : (
                  <>
                    <Users className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                    <span className="truncate">Room Chat</span>
                    <span className="text-[11px] font-mono font-semibold text-[#22C55E] shrink-0">
                      {messages.length}
                    </span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {isDmMode
                  ? 'Private 1-to-1 chat — only you and them can see this'
                  : 'Group chat · Voice notes, videos, photos & DMs'}
              </p>
            </div>
          </div>

          {isDmMode ? (
            <button
              type="button"
              onClick={() => onSelectDmPeer(null)}
              className="rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white px-2.5 py-1.5 text-[11px] font-bold shrink-0 cursor-pointer inline-flex items-center gap-1"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Group ({messages.length})</span>
            </button>
          ) : (
            otherMembers.length > 0 && (
              <select
                value={activeDmPeer?.uid || ''}
                onChange={(e) => {
                  const picked = otherMembers.find((m) => m.uid === e.target.value) || null;
                  onSelectDmPeer(picked);
                }}
                aria-label="Switch chat or DM someone"
                className="rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#202C33] px-2 py-1 text-[11px] font-semibold max-w-[140px] truncate shrink-0 cursor-pointer"
              >
                <option value="">Group Chat</option>
                {otherMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    DM: {m.displayName}
                  </option>
                ))}
              </select>
            )
          )}
        </div>
      </div>

      {/* Scrollable Chat Stream */}
      <div
        ref={streamRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 96;
        }}
        className="flex-1 min-h-[220px] w-full min-w-0 overflow-y-auto overflow-x-hidden px-2.5 sm:px-3 py-3 space-y-2 bg-[#ECE5DD]/45 dark:bg-[#0B141A]"
      >
        {!isDmMode && syncError && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{syncError}</span>
            </span>
            {onRetrySync && (
              <button
                type="button"
                onClick={onRetrySync}
                className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[10px] font-bold shrink-0 cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}
        {displayItems.length === 0 ? (
          <div className="h-full min-h-[180px] flex items-center justify-center p-4 text-center">
            {!isDmMode && messagesLoading && !syncError ? (
              <div className="rounded-xl bg-white/85 dark:bg-[#182229] border border-slate-200/70 dark:border-white/5 px-4 py-3 text-xs text-slate-600 dark:text-zinc-300 inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22C55E]" />
                <span>Syncing group chat messages...</span>
              </div>
            ) : (
              <div className="rounded-xl bg-white/85 dark:bg-[#182229] border border-slate-200/70 dark:border-white/5 px-4 py-3 text-xs text-slate-600 dark:text-zinc-300 max-w-xs space-y-2">
                <p>
                  {isDmMode
                    ? `Private conversation with ${activeDmPeer?.displayName}. Send a message, photo, or voice note!`
                    : syncError
                    ? 'Group chat could not load yet. Tap Retry above or below to reconnect.'
                    : 'Start the conversation! Send a message, voice note, homework photo, short video, or tap the menu above to DM someone privately.'}
                </p>
                {!isDmMode && syncError && onRetrySync && (
                  <button
                    type="button"
                    onClick={onRetrySync}
                    className="px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white text-[11px] font-bold cursor-pointer"
                  >
                    Retry Group Chat
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          rowsWithDay.map(({ msg, day, showDay }) => {
            const isMine = msg.authorId === user.uid;
            const reactionEntries = Object.entries(msg.reactions || {}).filter(
              ([, users]) => Array.isArray(users) && users.length > 0
            );
            const clipBlobUrl = loadedVideoUrls[msg.id];
            const isClipLoading = Boolean(loadingVideoIds[msg.id]);
            const clipError = videoErrors[msg.id];
            const canDelete = isDmMode ? isMine : isMod || isMine;

            const hasUploadedVideo = Boolean(msg.videoChunkCount && msg.videoChunkCount > 0);
            const hasVideoMedia = hasUploadedVideo || Boolean(msg.videoUrl);
            const isVideoOnly =
              hasVideoMedia &&
              !msg.content &&
              !msg.latex &&
              !msg.audioDataUrl &&
              !msg.imageDataUrl &&
              !msg.replyToId;

            return (
              <React.Fragment key={msg.id}>
                {showDay && (
                  <div className="flex justify-center py-1">
                    <span className="px-2.5 py-0.5 rounded-lg bg-white/90 dark:bg-[#182229] text-[10px] font-semibold text-slate-600 dark:text-zinc-300 border border-slate-200/60 dark:border-white/5">
                      {day}
                    </span>
                  </div>
                )}

                <div className={`w-full min-w-0 flex items-end gap-1.5 ${isMine ? 'justify-end' : 'justify-start'}`}>
                  {!isMine && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!isDmMode) {
                          const target = otherMembers.find((m) => m.uid === msg.authorId);
                          if (target) onSelectDmPeer(target);
                        }
                      }}
                      title={isDmMode ? msg.authorName : `DM ${msg.authorName}`}
                      className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 mb-0.5 cursor-pointer ${getAvatarTone(
                        msg.authorId
                      )}`}
                    >
                      {getInitials(msg.authorName)}
                    </button>
                  )}

                  <div className={`group min-w-0 max-w-[84%] sm:max-w-[78%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`relative max-w-full min-w-0 overflow-hidden rounded-2xl text-xs shadow-sm ${
                        hasVideoMedia
                          ? isVideoOnly
                            ? 'p-0 border-0 bg-black text-white'
                            : 'p-0 border-0 bg-white dark:bg-[#1C2329] text-slate-900 dark:text-zinc-100'
                          : isMine
                            ? 'px-3 py-2 border bg-[#D9FDD3] dark:bg-[#005C4B] border-[#22C55E]/25 text-slate-900 dark:text-zinc-50 rounded-br-sm'
                            : 'px-3 py-2 border bg-white dark:bg-[#202C33] border-slate-200/80 dark:border-white/5 text-slate-900 dark:text-zinc-100 rounded-bl-sm'
                      }`}
                    >
                      {/* Video-only frameless overlay header */}
                      {isVideoOnly ? (
                        <div className="absolute top-2 inset-x-2 z-10 flex items-center justify-between gap-2 pointer-events-none">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {!isMine && (
                              <span className="inline-block px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm font-bold text-[11px] text-white truncate max-w-[140px]">
                                {msg.authorName}
                              </span>
                            )}
                            <span className="inline-block px-1.5 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-[10px] font-mono tabular-nums text-white/90 shrink-0">
                              {formatClock(msg.createdAtMs)}
                            </span>
                          </div>
                          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/55 backdrop-blur-sm px-1.5 py-0.5 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartReply(msg)}
                              title="Reply"
                              className="p-1 rounded-full hover:bg-white/20 cursor-pointer"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setActiveReactionMsgId((cur) => (cur === msg.id ? null : msg.id))
                              }
                              title="React"
                              className="p-1 rounded-full hover:bg-white/20 cursor-pointer"
                            >
                              <SmilePlus className="w-3 h-3" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void handleDelete(msg)}
                                title="Delete message"
                                className="p-1 rounded-full hover:bg-rose-500/70 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ) : hasVideoMedia ? (
                        /* Clean non-green header inside video+caption card */
                        <div className="flex items-center justify-between gap-2 px-3 pt-2 pb-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                            {!isMine && (
                              <span className="font-bold text-[11px] text-slate-700 dark:text-zinc-200 truncate">
                                {msg.authorName}
                              </span>
                            )}
                            {!isDmMode && msg.type !== 'chat' && (
                              <span
                                className={`text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                                  msg.type === 'question'
                                    ? 'text-amber-600 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {msg.type}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartReply(msg)}
                              title="Reply"
                              className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setActiveReactionMsgId((cur) => (cur === msg.id ? null : msg.id))
                              }
                              title="React"
                              className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <SmilePlus className="w-3 h-3" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void handleDelete(msg)}
                                title="Delete message"
                                className="p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        /* Sender Name & Action Bar for regular text/photo bubbles */
                        <div className="flex items-center justify-between gap-2 mb-0.5 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                            {!isMine && (
                              <span className="font-bold text-[11px] text-[#15803D] dark:text-[#4ADE80] truncate">
                                {msg.authorName}
                              </span>
                            )}
                            {!isDmMode && msg.type !== 'chat' && (
                              <span
                                className={`text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                                  msg.type === 'question'
                                    ? 'text-amber-600 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {msg.type}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartReply(msg)}
                              title="Reply"
                              className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setActiveReactionMsgId((cur) => (cur === msg.id ? null : msg.id))
                              }
                              title="React"
                              className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <SmilePlus className="w-3 h-3" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void handleDelete(msg)}
                                title="Delete message"
                                className="p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Quoted Reply Preview */}
                      {msg.replyToId && (
                        <div className={`${hasVideoMedia ? 'mx-3' : ''} mb-1.5 max-w-full min-w-0 rounded-lg bg-black/5 dark:bg-black/25 border-l-2 border-[#22C55E] px-2 py-1 text-[11px] overflow-hidden`}>
                          <div className="font-bold text-[#15803D] dark:text-[#4ADE80] truncate">
                            {msg.replyToAuthor || 'Student'}
                          </div>
                          <div className="text-slate-600 dark:text-zinc-300 truncate">
                            {msg.replyToSnippet || 'Message'}
                          </div>
                        </div>
                      )}

                      {/* Voice Note Player */}
                      {msg.audioDataUrl && (
                        <div className={`${hasVideoMedia ? 'mx-3' : ''} mb-1.5 w-full max-w-[260px] min-w-[200px] rounded-xl bg-black/5 dark:bg-black/25 px-2.5 py-2 space-y-1`}>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                            <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#4ADE80]">
                              <Mic className="w-3.5 h-3.5" />
                              <span>Voice Note</span>
                            </span>
                            {typeof msg.audioDurationSec === 'number' && msg.audioDurationSec > 0 && (
                              <span className="font-mono opacity-75">
                                {formatDuration(msg.audioDurationSec)}
                              </span>
                            )}
                          </div>
                          <audio
                            src={msg.audioDataUrl}
                            controls
                            preload="metadata"
                            className="w-full h-8 max-w-full"
                          />
                        </div>
                      )}

                      {/* Photo Attachment */}
                      {msg.imageDataUrl && (
                        <button
                          type="button"
                          onClick={() => onOpenImage(msg.imageDataUrl!)}
                          className="block w-full max-w-full rounded-xl overflow-hidden border border-black/10 dark:border-white/10 cursor-pointer mb-1.5"
                        >
                          <img
                            src={msg.imageDataUrl}
                            alt="Shared study note"
                            className="w-full max-h-56 object-cover"
                          />
                        </button>
                      )}

                      {/* Uploaded Video Clip — opens automatically inline with no green border */}
                      {hasUploadedVideo && (
                        <div className="w-full max-w-full sm:w-[320px] min-w-[220px] bg-black overflow-hidden">
                          {clipBlobUrl ? (
                            <video
                              src={clipBlobUrl}
                              controls
                              playsInline
                              preload="metadata"
                              className="w-full max-h-72 bg-black block"
                            />
                          ) : clipError ? (
                            <button
                              type="button"
                              onClick={() =>
                                void handleLoadClip(msg, isDmMode ? activeDmPeer?.uid : undefined)
                              }
                              className="w-full h-36 flex flex-col items-center justify-center gap-2 bg-neutral-900 text-white/90 text-xs px-4 text-center cursor-pointer hover:bg-neutral-800 transition-colors"
                            >
                              <Play className="w-6 h-6 text-white" />
                              <span className="text-[11px] text-rose-300">{clipError}</span>
                              <span className="text-[10px] text-white/70 underline">Tap to retry</span>
                            </button>
                          ) : (
                            <div className="w-full h-40 flex flex-col items-center justify-center gap-2 bg-neutral-900 text-white/80 text-xs">
                              <Loader2 className="w-6 h-6 animate-spin text-white" />
                              <span className="text-[11px] truncate max-w-[85%]">
                                {isClipLoading ? 'Opening video...' : msg.videoName || 'Loading video...'}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Shared Video URL — embedded inline automatically with no green border */}
                      {msg.videoUrl && renderVideoUrlMedia(msg.videoUrl, true)}

                      {/* Message Text */}
                      {msg.content && (
                        <p className={`${hasVideoMedia ? 'px-3 pt-2' : ''} whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed`}>
                          {msg.content}
                        </p>
                      )}

                      {/* LaTeX Formula */}
                      {msg.latex && (
                        <div className={`${hasVideoMedia ? 'mx-3' : ''} mt-1 pt-1 w-full max-w-full overflow-x-auto border-t border-black/10 dark:border-white/10`}>
                          <MathRenderer content={`$$${msg.latex.replace(/^\$\$|\$\$$/g, '')}$$`} />
                        </div>
                      )}

                      {/* Timestamp */}
                      {!isVideoOnly && (
                        <div className={`${hasVideoMedia ? 'px-3 pb-2' : ''} mt-1 flex justify-end`}>
                          <span className="text-[10px] font-mono tabular-nums opacity-65">
                            {formatClock(msg.createdAtMs)}
                          </span>
                        </div>
                      )}

                      {/* Quick Emoji Picker Popover */}
                      {activeReactionMsgId === msg.id && (
                        <div
                          className={`${isVideoOnly ? 'm-2' : hasVideoMedia ? 'mx-3 mb-2' : 'mt-1.5'} flex items-center gap-1 rounded-full bg-white dark:bg-[#111B21] border border-slate-200 dark:border-white/15 px-2 py-1 shadow-md ${
                            isMine ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {QUICK_REACTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleReaction(msg, emoji)}
                              className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-sm flex items-center justify-center cursor-pointer"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Reaction Chips */}
                    {reactionEntries.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1 px-1 max-w-full">
                        {reactionEntries.map(([emoji, uids]) => {
                          const reactedByMe = uids.includes(user.uid);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleReaction(msg, emoji)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] border cursor-pointer ${
                                reactedByMe
                                  ? 'bg-[#22C55E]/20 border-[#22C55E]/50 text-slate-900 dark:text-white font-semibold'
                                  : 'bg-white dark:bg-[#202C33] border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-200'
                              }`}
                            >
                              <span>{emoji}</span>
                              <span className="font-mono text-[10px]">{uids.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Composer */}
      {roomClosed ? (
        <div className="px-4 py-3 text-center text-xs text-slate-500 border-t border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#111418]">
          This study room has been closed.
        </div>
      ) : !isDmMode && isMuted ? (
        <div className="px-4 py-3 text-center text-xs text-amber-500 border-t border-slate-200 dark:border-[#27272A] bg-amber-500/10">
          You are muted in group chat by the host/moderator.
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleSend(e)}
          noValidate
          className="w-full min-w-0 px-2.5 sm:px-3 py-2.5 border-t border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#111418] space-y-2 shrink-0"
        >
          {/* Inline Error Feedback */}
          {localError && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-600 dark:text-rose-400">
              <div className="flex items-start gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span className="break-words">{localError}</span>
              </div>
              <button
                type="button"
                onClick={() => setLocalError('')}
                className="p-0.5 shrink-0 hover:text-rose-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Video Upload Progress */}
          {videoProgress && (
            <div className="rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/10 px-2.5 py-1.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
                <span>Uploading video...</span>
                <span className="font-mono">
                  {Math.round((videoProgress.done / Math.max(1, videoProgress.total)) * 100)}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#22C55E] transition-all duration-150"
                  style={{
                    width: `${Math.round(
                      (videoProgress.done / Math.max(1, videoProgress.total)) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Quoted Reply Banner */}
          {replyTo && (
            <div className="w-full min-w-0 flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#202C33] border-l-4 border-[#22C55E] px-2.5 py-1.5 text-xs overflow-hidden">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-[#15803D] dark:text-[#4ADE80] truncate">
                  Replying to {replyTo.authorName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-300 truncate">
                  {replyTo.snippet}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                title="Cancel reply"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Pending Voice Note Preview */}
          {pendingVoice && !recording && (
            <div className="w-full min-w-0 flex items-center gap-2 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-2.5 py-2">
              <Mic className="w-4 h-4 text-[#22C55E] shrink-0" />
              <audio src={pendingVoice.dataUrl} controls className="flex-1 min-w-0 h-8" />
              <span className="text-[11px] font-mono text-slate-600 dark:text-zinc-300 shrink-0">
                {formatDuration(pendingVoice.durationSec)}
              </span>
              <button
                type="button"
                onClick={() => setPendingVoice(null)}
                title="Discard voice note"
                className="p-1 text-slate-500 hover:text-rose-500 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Pending Media Previews */}
          {(imageDataUrl || videoFile) && (
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {imageDataUrl && (
                <div className="relative rounded-lg overflow-hidden border border-[#22C55E]/40">
                  <img src={imageDataUrl} alt="Pending photo" className="h-14 w-auto object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageDataUrl('')}
                    className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/75 text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              {videoFile && (
                <div className="max-w-full min-w-0 flex items-center gap-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-2.5 py-1.5 text-[11px]">
                  <Film className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800 dark:text-white">
                    {videoFile.name}
                  </span>
                  <span className="text-slate-500 font-mono shrink-0">{formatFileSize(videoFile.size)}</span>
                  <button
                    type="button"
                    onClick={() => setVideoFile(null)}
                    className="text-slate-500 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Optional Video Link Drawer */}
          {showVideoLink && (
            <div className="flex items-center gap-2 min-w-0">
              <input
                type="text"
                inputMode="url"
                value={videoLinkInput}
                onChange={(e) => setVideoLinkInput(e.target.value)}
                placeholder="YouTube, Drive, or .mp4 link"
                className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#202C33] px-3 py-1.5 text-base sm:text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  setVideoLinkInput('');
                  setShowVideoLink(false);
                }}
                className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Optional LaTeX Drawer (Group Chat only) */}
          {showLatex && !isDmMode && (
            <div className="flex items-center gap-2 min-w-0">
              <input
                type="text"
                value={latex}
                onChange={(e) => setLatex(e.target.value)}
                placeholder="LaTeX equation (e.g. x^2 + 2x + 1)"
                className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#202C33] px-3 py-1.5 text-base sm:text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  setLatex('');
                  setShowLatex(false);
                }}
                className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Live Voice Recording Bar */}
          {recording ? (
            <div className="w-full flex items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  Recording...
                </span>
                <span className="text-xs font-mono font-bold tabular-nums text-slate-800 dark:text-white">
                  {formatDuration(recordSec)} / {formatDuration(MAX_VOICE_NOTE_SEC)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleStopVoiceNote(true)}
                  className="p-2 rounded-full bg-slate-200 dark:bg-[#27272A] text-rose-500 cursor-pointer"
                  title="Cancel recording"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStopVoiceNote(false)}
                  className="px-3 py-1.5 rounded-full bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  title="Stop and preview voice note"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Done</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Compact Toolbar */}
              <div className="w-full min-w-0 flex flex-wrap items-center justify-between gap-1.5">
                {!isDmMode ? (
                  <div className="flex items-center gap-1">
                    {(['chat', 'question', 'solution'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setMsgType(t)}
                        className={`px-2 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer ${
                          msgType === t
                            ? 'bg-[#22C55E] text-white'
                            : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-[#202C33]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80] inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    <span>Private DM</span>
                  </span>
                )}

                <div className="flex items-center gap-1">
                  <input
                    ref={imgInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAttachImage}
                    className="hidden"
                  />
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*,.mp4,.mov,.webm,.m4v,.3gp"
                    onChange={handleAttachVideo}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingImg}
                    onClick={() => imgInputRef.current?.click()}
                    title="Attach photo"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#202C33] hover:border-[#22C55E] cursor-pointer text-slate-700 dark:text-zinc-200"
                  >
                    {uploadingImg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22C55E]" />
                    ) : (
                      <Camera className="w-3.5 h-3.5 text-[#22C55E]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    title="Upload video clip (up to 8 MB)"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#202C33] hover:border-[#22C55E] cursor-pointer text-slate-700 dark:text-zinc-200"
                  >
                    <Film className="w-3.5 h-3.5 text-[#22C55E]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVideoLink((v) => !v)}
                    title="Share YouTube / Drive / MP4 video link"
                    className={`p-1.5 rounded-lg border cursor-pointer ${
                      showVideoLink
                        ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                        : 'border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#202C33] text-slate-700 dark:text-zinc-200 hover:border-[#22C55E]'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                  {!isDmMode && (
                    <button
                      type="button"
                      onClick={() => setShowLatex((v) => !v)}
                      title="Add LaTeX formula"
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        showLatex
                          ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                          : 'border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#202C33] text-slate-700 dark:text-zinc-200 hover:border-[#22C55E]'
                      }`}
                    >
                      <Sigma className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Text Input + Mic Voice Note + Send Button */}
              <div className="w-full min-w-0 flex items-end gap-1.5">
                <textarea
                  ref={textInputRef}
                  rows={1}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={isDmMode ? `Message ${activeDmPeer?.displayName}...` : 'Message...'}
                  className="flex-1 min-w-0 w-full resize-none max-h-24 rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#202C33] px-3.5 py-2 text-base sm:text-sm leading-snug focus:outline-none focus:border-[#22C55E]"
                />
                <button
                  type="button"
                  onClick={() => void handleStartVoiceNote()}
                  disabled={sending}
                  title="Record voice note (up to 75s)"
                  className="w-10 h-10 rounded-full border border-[#22C55E]/40 bg-white dark:bg-[#202C33] hover:bg-[#22C55E]/15 text-[#22C55E] flex items-center justify-center shrink-0 cursor-pointer touch-manipulation disabled:opacity-40"
                >
                  <Mic className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  disabled={!canSend}
                  className="w-10 h-10 rounded-full bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer touch-manipulation"
                  title={sending ? 'Sending...' : 'Send message'}
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
};
