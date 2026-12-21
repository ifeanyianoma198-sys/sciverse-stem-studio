import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Film,
  Loader2,
  MessageCircle,
  Plus,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import {
  compressImageToDataUrl,
  deleteRoomStatus,
  loadStatusVideoBlobUrl,
  postRoomStatus,
  recordStatusView,
  subscribeStatusViews,
  toggleStatusReaction,
  type RoomMember,
  type RoomStatus,
  type RoomUserIdentity,
  type StatusView,
} from '../services/studyRoomFirestoreService';

interface StudyRoomStatusesProps {
  roomId: string;
  user: RoomUserIdentity;
  statuses: RoomStatus[];
  members: RoomMember[];
  isMod: boolean;
  isMuted: boolean;
  roomClosed: boolean;
  onReplyInDm: (member: RoomMember) => void;
}

const STATUS_COLORS = [
  { id: 'emerald', hex: '#15803D', label: 'Emerald' },
  { id: 'slate', hex: '#1E293B', label: 'Slate' },
  { id: 'indigo', hex: '#3730A3', label: 'Indigo' },
  { id: 'teal', hex: '#0F766E', label: 'Teal' },
  { id: 'amber', hex: '#B45309', label: 'Amber' },
  { id: 'rose', hex: '#BE123C', label: 'Rose' },
] as const;

const STATUS_REACTIONS = ['🔥', '👍', '❤️', '💡'] as const;
const MAX_STATUS_VIDEO_BYTES = 8 * 1024 * 1024;

function getInitials(name: string): string {
  const parts = String(name || 'S').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

function formatAgo(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return '1d ago';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function normalizeHttpsUrl(raw: string): string {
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

function isDirectVideoFileUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return /\.(mp4|webm|mov|m4v|ogg|3gp)$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export const StudyRoomStatuses: React.FC<StudyRoomStatusesProps> = ({
  roomId,
  user,
  statuses,
  members,
  isMod,
  isMuted,
  roomClosed,
  onReplyInDm,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<'text' | 'image' | 'video'>('text');
  const [text, setText] = useState('');
  const [bgColor, setBgColor] = useState<string>(STATUS_COLORS[0].hex);
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [error, setError] = useState('');

  // Viewer state
  const [viewerAuthorId, setViewerAuthorId] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [activeVideoSrc, setActiveVideoSrc] = useState('');
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState('');

  // Who viewed state
  const [viewsList, setViewsList] = useState<StatusView[]>([]);
  const [viewsSheetOpen, setViewsSheetOpen] = useState(false);
  const recordedViewIdsRef = useRef<Set<string>>(new Set());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  const grouped = useMemo(() => {
    const map = new Map<string, { authorId: string; authorName: string; items: RoomStatus[] }>();
    statuses.forEach((s) => {
      const existing = map.get(s.authorId);
      if (existing) {
        existing.items.push(s);
      } else {
        map.set(s.authorId, {
          authorId: s.authorId,
          authorName: s.authorName,
          items: [s],
        });
      }
    });
    const list = Array.from(map.values()).map((g) => ({
      ...g,
      items: [...g.items].sort((a, b) => a.createdAtMs - b.createdAtMs),
    }));
    list.sort((a, b) => {
      if (a.authorId === user.uid) return -1;
      if (b.authorId === user.uid) return 1;
      const aLast = a.items[a.items.length - 1]?.createdAtMs || 0;
      const bLast = b.items[b.items.length - 1]?.createdAtMs || 0;
      return bLast - aLast;
    });
    return list;
  }, [statuses, user.uid]);

  const myGroup = grouped.find((g) => g.authorId === user.uid) || null;
  const otherGroups = grouped.filter((g) => g.authorId !== user.uid);

  const activeGroupIdx = viewerAuthorId
    ? grouped.findIndex((g) => g.authorId === viewerAuthorId)
    : -1;
  const activeGroup = activeGroupIdx >= 0 ? grouped[activeGroupIdx] : null;
  const activeStatus = activeGroup
    ? activeGroup.items[Math.min(viewerIndex, activeGroup.items.length - 1)] || null
    : null;

  const canSeeViewers = Boolean(activeStatus && activeStatus.authorId === user.uid);
  const canPost = !roomClosed && !isMuted;

  // Load uploaded chunked video when viewing a status of kind === 'video'
  useEffect(() => {
    let cancelled = false;
    setActiveVideoSrc('');
    setVideoError('');
    setVideoLoading(false);

    if (!activeStatus || activeStatus.kind !== 'video' || !activeStatus.videoChunkCount) {
      return;
    }

    setVideoLoading(true);
    loadStatusVideoBlobUrl(roomId, activeStatus)
      .then((blobUrl) => {
        if (!cancelled) setActiveVideoSrc(blobUrl);
      })
      .catch((err: any) => {
        if (!cancelled) setVideoError(err?.message || 'Could not load status video.');
      })
      .finally(() => {
        if (!cancelled) setVideoLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [roomId, activeStatus?.id, activeStatus?.kind, activeStatus?.videoChunkCount, activeStatus?.videoMime]);

  // Automatically record view when a member views another user's status
  useEffect(() => {
    if (!activeStatus || roomClosed) return;
    if (activeStatus.authorId === user.uid) return;
    const key = `${roomId}/${activeStatus.id}/${user.uid}`;
    if (recordedViewIdsRef.current.has(key)) return;
    recordedViewIdsRef.current.add(key);
    recordStatusView(roomId, activeStatus.id, user).catch(() => {
      recordedViewIdsRef.current.delete(key);
    });
  }, [roomId, activeStatus?.id, activeStatus?.authorId, roomClosed, user.uid, user.displayName]);

  // Live viewer list strictly for the person who posted the status
  useEffect(() => {
    setViewsList([]);
    setViewsSheetOpen(false);
    if (!activeStatus || !canSeeViewers) return;
    const unsub = subscribeStatusViews(
      roomId,
      activeStatus.id,
      (list) => setViewsList(list),
      () => setViewsList([])
    );
    return () => unsub();
  }, [roomId, activeStatus?.id, canSeeViewers]);

  const openComposer = () => {
    setError('');
    setComposerOpen(true);
  };

  const clearVideoSelection = () => {
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoPreviewUrl('');
    setVideoFile(null);
    setUploadProgress(null);
  };

  const resetComposer = () => {
    setText('');
    setImageDataUrl('');
    clearVideoSelection();
    setVideoUrlInput('');
    setError('');
    setKind('text');
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(true);
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 900, 260000);
      setImageDataUrl(compressed);
    } catch (err: any) {
      setError(err?.message || 'Could not load photo.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handlePickVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    if (file.size > MAX_STATUS_VIDEO_BYTES) {
      setError('Video clip must be under 8 MB. Trim it shorter or paste a link below.');
      return;
    }
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
    setVideoUrlInput('');
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPost || busy) return;
    setError('');

    const cleanVideo = normalizeHttpsUrl(videoUrlInput);
    if (kind === 'text' && !text.trim()) {
      setError('Write a short message for your status.');
      return;
    }
    if (kind === 'image' && !imageDataUrl) {
      setError('Choose a photo to post as your status.');
      return;
    }
    if (kind === 'video' && !videoFile && !cleanVideo) {
      setError('Pick a video file to upload (under 8 MB) or paste an https:// video link.');
      return;
    }
    if (kind === 'video' && !videoFile && !/^https:\/\/.+\..+/i.test(cleanVideo)) {
      setError('Paste a valid https:// video link (YouTube, Google Drive, or MP4).');
      return;
    }

    setBusy(true);
    setUploadProgress(null);
    try {
      if (kind === 'video' && videoFile) {
        await postRoomStatus(roomId, user, {
          kind: 'video',
          text,
          bgColor,
          videoFile,
          onVideoProgress: (done, total) => setUploadProgress({ done, total }),
        });
      } else if (kind === 'video') {
        await postRoomStatus(roomId, user, {
          kind: 'video_link',
          text,
          bgColor,
          videoUrl: cleanVideo,
        });
      } else {
        await postRoomStatus(roomId, user, {
          kind,
          text,
          bgColor,
          imageDataUrl: kind === 'image' ? imageDataUrl : undefined,
        });
      }
      resetComposer();
      setComposerOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Could not post status.');
    } finally {
      setBusy(false);
      setUploadProgress(null);
    }
  };

  const openViewer = (authorId: string) => {
    setViewerAuthorId(authorId);
    setViewerIndex(0);
    setViewsSheetOpen(false);
  };

  const closeViewer = () => {
    setViewerAuthorId(null);
    setViewerIndex(0);
    setViewsSheetOpen(false);
  };

  const goNext = () => {
    if (!activeGroup) return;
    setViewsSheetOpen(false);
    if (viewerIndex + 1 < activeGroup.items.length) {
      setViewerIndex((i) => i + 1);
    } else if (activeGroupIdx + 1 < grouped.length) {
      setViewerAuthorId(grouped[activeGroupIdx + 1].authorId);
      setViewerIndex(0);
    } else {
      closeViewer();
    }
  };

  const goPrev = () => {
    if (!activeGroup) return;
    setViewsSheetOpen(false);
    if (viewerIndex > 0) {
      setViewerIndex((i) => i - 1);
    } else if (activeGroupIdx > 0) {
      const prevGroup = grouped[activeGroupIdx - 1];
      setViewerAuthorId(prevGroup.authorId);
      setViewerIndex(Math.max(0, prevGroup.items.length - 1));
    }
  };

  const handleDeleteActive = async () => {
    if (!activeStatus) return;
    try {
      await deleteRoomStatus(roomId, activeStatus.id);
      if (activeGroup && activeGroup.items.length <= 1) {
        closeViewer();
      } else {
        setViewerIndex((i) => Math.max(0, i - 1));
      }
    } catch {
      // ignore
    }
  };

  const handleReact = async (emoji: string) => {
    if (!activeStatus) return;
    try {
      await toggleStatusReaction(roomId, activeStatus, user.uid, emoji);
    } catch {
      // ignore
    }
  };

  return (
    <>
      {/* Compact horizontal Study Status strip */}
      <div className="flex items-center gap-3 overflow-x-auto pb-1 pt-0.5 scrollbar-thin">
        {/* My Status Ring */}
        <div className="flex flex-col items-center gap-1 shrink-0 w-[62px]">
          <div className="relative">
            <button
              type="button"
              onClick={() => (myGroup ? openViewer(user.uid) : canPost ? openComposer() : undefined)}
              className={`w-12 h-12 rounded-full flex items-center justify-center text-xs font-bold cursor-pointer transition-transform active:scale-95 ${
                myGroup
                  ? 'p-[2px] bg-[#22C55E]'
                  : 'border-2 border-dashed border-[#22C55E]/70 bg-[#22C55E]/10 text-[#15803D] dark:text-[#4ADE80]'
              }`}
              title={myGroup ? 'View your status & viewers' : 'Post a 24h study status'}
            >
              <span
                className={`w-full h-full rounded-full flex items-center justify-center ${
                  myGroup
                    ? 'bg-slate-900 dark:bg-[#141418] text-white border-2 border-white dark:border-[#0A0A0A]'
                    : ''
                }`}
              >
                {myGroup ? getInitials(user.displayName) : <Plus className="w-5 h-5" />}
              </span>
            </button>
            {myGroup && canPost && (
              <button
                type="button"
                onClick={openComposer}
                title="Add another status"
                className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#22C55E] border-2 border-white dark:border-[#0A0A0A] text-white flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => (canPost ? openComposer() : myGroup ? openViewer(user.uid) : undefined)}
            className="text-[10px] font-semibold text-slate-700 dark:text-zinc-300 truncate max-w-full cursor-pointer"
          >
            {myGroup ? `You (${myGroup.items.length})` : 'My Status'}
          </button>
        </div>

        {/* Other students' active statuses */}
        {otherGroups.map((g) => (
          <button
            key={g.authorId}
            type="button"
            onClick={() => openViewer(g.authorId)}
            className="flex flex-col items-center gap-1 shrink-0 w-[62px] cursor-pointer group"
            title={`View ${g.authorName}'s status`}
          >
            <span className="w-12 h-12 rounded-full p-[2px] bg-[#22C55E] transition-transform group-active:scale-95 flex items-center justify-center">
              <span className="w-full h-full rounded-full bg-emerald-700 text-white text-xs font-bold border-2 border-white dark:border-[#0A0A0A] flex items-center justify-center">
                {getInitials(g.authorName)}
              </span>
            </span>
            <span className="text-[10px] font-medium text-slate-700 dark:text-zinc-300 truncate max-w-full">
              {g.authorName.split(' ')[0]}
            </span>
          </button>
        ))}

        {otherGroups.length === 0 && !myGroup && (
          <button
            type="button"
            disabled={!canPost}
            onClick={openComposer}
            className="text-[11px] text-slate-500 dark:text-zinc-400 hover:text-[#22C55E] transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default"
          >
            Post a 24h study update, photo, or video clip
          </button>
        )}
      </div>

      {/* Create Status Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setComposerOpen(false)}
        >
          <form
            onSubmit={(e) => void handlePost(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0D0D10] overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Post Study Status
                </h3>
                <p className="text-[11px] text-slate-500">
                  Visible to members of this room for 24 hours
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1C1C22] text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5">
              {/* Kind Switcher */}
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-[#18181D] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setKind('text');
                    setError('');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    kind === 'text'
                      ? 'bg-[#22C55E] text-white'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKind('image');
                    setError('');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    kind === 'image'
                      ? 'bg-[#22C55E] text-white'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKind('video');
                    setError('');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    kind === 'video'
                      ? 'bg-[#22C55E] text-white'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Video</span>
                </button>
              </div>

              {kind === 'text' && (
                <>
                  <div
                    className="rounded-2xl min-h-[160px] p-5 flex items-center justify-center text-center"
                    style={{ backgroundColor: bgColor }}
                  >
                    <textarea
                      rows={4}
                      maxLength={400}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Share your study progress, exam tip, or question..."
                      className="w-full bg-transparent text-white placeholder-white/70 text-center text-base font-semibold resize-none focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {STATUS_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setBgColor(c.hex)}
                          aria-label={c.label}
                          className={`w-6 h-6 rounded-full cursor-pointer border-2 ${
                            bgColor === c.hex
                              ? 'border-slate-900 dark:border-white scale-110'
                              : 'border-transparent'
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      {text.length}/400
                    </span>
                  </div>
                </>
              )}

              {kind === 'image' && (
                <div className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePickPhoto(e)}
                    className="hidden"
                  />
                  {imageDataUrl ? (
                    <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-[#27272A] bg-black">
                      <img
                        src={imageDataUrl}
                        alt="Status preview"
                        className="w-full max-h-60 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => setImageDataUrl('')}
                        className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingImg}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full h-36 rounded-2xl border-2 border-dashed border-[#22C55E]/50 bg-[#22C55E]/5 hover:bg-[#22C55E]/10 flex flex-col items-center justify-center gap-2 text-xs font-semibold text-[#15803D] dark:text-[#4ADE80] cursor-pointer"
                    >
                      {uploadingImg ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : (
                        <Camera className="w-6 h-6" />
                      )}
                      <span>{uploadingImg ? 'Preparing photo...' : 'Tap to choose or snap a photo'}</span>
                    </button>
                  )}
                  <input
                    type="text"
                    maxLength={400}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Add an optional caption..."
                    className="w-full rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#141418] px-3 py-2 text-base sm:text-xs"
                  />
                </div>
              )}

              {kind === 'video' && (
                <div className="space-y-3">
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*"
                    onChange={handlePickVideo}
                    className="hidden"
                  />

                  {videoFile && videoPreviewUrl ? (
                    <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-[#27272A] bg-black">
                      <video
                        src={videoPreviewUrl}
                        controls
                        playsInline
                        className="w-full max-h-56 object-contain"
                      />
                      <button
                        type="button"
                        onClick={clearVideoSelection}
                        className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white cursor-pointer"
                        title="Remove video"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <div className="px-3 py-1.5 bg-black/80 text-[11px] text-white/90 flex items-center justify-between gap-2">
                        <span className="truncate">{videoFile.name}</span>
                        <span className="shrink-0 font-mono text-[10px] text-emerald-400">
                          {formatFileSize(videoFile.size)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      className="w-full h-32 rounded-2xl border-2 border-dashed border-[#22C55E]/50 bg-[#22C55E]/5 hover:bg-[#22C55E]/10 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[#15803D] dark:text-[#4ADE80] cursor-pointer px-4 text-center"
                    >
                      <Upload className="w-6 h-6" />
                      <span>Upload a video clip (MP4, WebM, MOV • max 8 MB)</span>
                    </button>
                  )}

                  {uploadProgress && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-600 dark:text-zinc-300 font-medium">
                        <span>Uploading video clip...</span>
                        <span className="font-mono">
                          {uploadProgress.done}/{uploadProgress.total}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#27272A] overflow-hidden">
                        <div
                          className="h-full bg-[#22C55E] transition-all"
                          style={{
                            width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {!videoFile && (
                    <input
                      type="text"
                      inputMode="url"
                      value={videoUrlInput}
                      onChange={(e) => setVideoUrlInput(e.target.value)}
                      placeholder="Or paste a YouTube / Google Drive / .mp4 link"
                      className="w-full rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#141418] px-3 py-2 text-base sm:text-xs"
                    />
                  )}

                  <input
                    type="text"
                    maxLength={400}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Add an optional caption..."
                    className="w-full rounded-xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#141418] px-3 py-2 text-base sm:text-xs"
                  />
                </div>
              )}

              {error && (
                <div className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy || uploadingImg}
                className="w-full py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {busy
                    ? uploadProgress
                      ? `Uploading (${uploadProgress.done}/${uploadProgress.total})...`
                      : 'Posting...'
                    : 'Post Status'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      {activeStatus && activeGroup && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-2 sm:p-4"
          onClick={closeViewer}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md h-[86vh] supports-[height:100dvh]:h-[86dvh] max-h-[760px] rounded-2xl overflow-hidden flex flex-col border border-white/10 shadow-2xl"
            style={{
              backgroundColor: activeStatus.kind === 'text' ? activeStatus.bgColor : '#0B0F14',
            }}
          >
            {/* Top Segmented Progress Bars */}
            <div className="px-3 pt-3 pb-2 space-y-2 bg-gradient-to-b from-black/70 to-transparent z-10">
              <div className="flex gap-1">
                {activeGroup.items.map((item, idx) => (
                  <div key={item.id} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-white transition-all ${
                        idx <= viewerIndex ? 'w-full' : 'w-0'
                      }`}
                    />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 text-white">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#22C55E] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {getInitials(activeStatus.authorName)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">
                      {activeStatus.authorName}
                      {activeStatus.authorId === user.uid ? ' (You)' : ''}
                    </div>
                    <div className="text-[10px] text-white/75">
                      {formatAgo(activeStatus.createdAtMs)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {(activeStatus.authorId === user.uid || isMod) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteActive()}
                      title="Delete status"
                      className="p-2 rounded-lg bg-black/40 hover:bg-rose-500/70 text-white cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeViewer}
                    title="Close"
                    className="p-2 rounded-lg bg-black/40 hover:bg-black/60 text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="relative flex-1 min-h-0 flex flex-col items-center justify-center px-5 py-4">
              {(viewerIndex > 0 || activeGroupIdx > 0) && (
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous status"
                  className="absolute left-2 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/45 hover:bg-black/70 text-white cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <button
                type="button"
                onClick={goNext}
                aria-label="Next status"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/45 hover:bg-black/70 text-white cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              {activeStatus.kind === 'text' && (
                <p className="text-white text-xl sm:text-2xl font-bold text-center whitespace-pre-wrap break-words leading-snug max-w-sm">
                  {activeStatus.text}
                </p>
              )}

              {activeStatus.kind === 'image' && activeStatus.imageDataUrl && (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                  <img
                    src={activeStatus.imageDataUrl}
                    alt={activeStatus.text || 'Study status photo'}
                    className="max-w-full max-h-[65%] rounded-xl object-contain"
                  />
                  {activeStatus.text && (
                    <p className="text-white text-sm text-center whitespace-pre-wrap break-words px-3">
                      {activeStatus.text}
                    </p>
                  )}
                </div>
              )}

              {activeStatus.kind === 'video' && (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                  {videoLoading ? (
                    <div className="flex flex-col items-center gap-2 text-white/80 text-xs">
                      <Loader2 className="w-7 h-7 animate-spin text-[#22C55E]" />
                      <span>Loading status video...</span>
                    </div>
                  ) : videoError ? (
                    <div className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/40 rounded-xl px-3 py-2 text-center max-w-xs">
                      {videoError}
                    </div>
                  ) : activeVideoSrc ? (
                    <video
                      src={activeVideoSrc}
                      controls
                      autoPlay
                      playsInline
                      className="w-full max-h-[65vh] rounded-xl bg-black"
                    />
                  ) : null}
                  {activeStatus.text && (
                    <p className="text-white text-sm text-center whitespace-pre-wrap break-words px-3">
                      {activeStatus.text}
                    </p>
                  )}
                </div>
              )}

              {activeStatus.kind === 'video_link' && activeStatus.videoUrl && (
                <div className="w-full flex flex-col items-center justify-center gap-3">
                  {(() => {
                    const ytId = extractYouTubeId(activeStatus.videoUrl);
                    if (ytId) {
                      return (
                        <div className="w-full aspect-video rounded-xl overflow-hidden bg-black">
                          <iframe
                            src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0`}
                            title="Status video"
                            className="w-full h-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      );
                    }
                    const vimeoId = extractVimeoId(activeStatus.videoUrl);
                    if (vimeoId) {
                      return (
                        <div className="w-full aspect-video rounded-xl overflow-hidden bg-black">
                          <iframe
                            src={`https://player.vimeo.com/video/${vimeoId}?autoplay=1`}
                            title="Status video"
                            className="w-full h-full border-0"
                            allow="autoplay; fullscreen; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      );
                    }
                    const driveId = extractGoogleDriveFileId(activeStatus.videoUrl);
                    if (driveId) {
                      return (
                        <div className="w-full aspect-video rounded-xl overflow-hidden bg-black">
                          <iframe
                            src={`https://drive.google.com/file/d/${driveId}/preview`}
                            title="Status video"
                            className="w-full h-full border-0"
                            allow="autoplay; fullscreen"
                            allowFullScreen
                          />
                        </div>
                      );
                    }
                    if (isDirectVideoFileUrl(activeStatus.videoUrl)) {
                      return (
                        <video
                          src={activeStatus.videoUrl}
                          controls
                          autoPlay
                          playsInline
                          className="w-full max-h-[65vh] rounded-xl bg-black"
                        />
                      );
                    }
                    return (
                      <a
                        href={activeStatus.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full max-w-xs flex items-center gap-3 rounded-xl bg-white/10 hover:bg-white/20 px-4 py-3 text-white text-xs"
                      >
                        <Film className="w-5 h-5 text-white shrink-0" />
                        <span className="truncate flex-1">{activeStatus.videoUrl}</span>
                        <ExternalLink className="w-4 h-4 shrink-0" />
                      </a>
                    );
                  })()}
                  {activeStatus.text && (
                    <p className="text-white text-sm text-center whitespace-pre-wrap break-words px-3">
                      {activeStatus.text}
                    </p>
                  )}
                </div>
              )}

              {/* Viewed By Slide-Up Drawer (Status Author Only) */}
              {viewsSheetOpen && canSeeViewers && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-x-0 bottom-0 z-20 max-h-[60%] rounded-t-2xl bg-[#111318] border-t border-white/15 flex flex-col shadow-2xl"
                >
                  <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-white">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <Eye className="w-4 h-4 text-[#22C55E]" />
                      <span>
                        Viewed by {viewsList.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewsSheetOpen(false)}
                      className="p-1 rounded-lg hover:bg-white/10 text-white/75 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    {viewsList.length === 0 ? (
                      <p className="text-center text-xs text-white/60 py-6">
                        No one else has viewed this status yet.
                      </p>
                    ) : (
                      viewsList.map((v) => (
                        <div
                          key={v.viewerId}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-white/5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-7 h-7 rounded-full bg-emerald-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              {getInitials(v.viewerName)}
                            </span>
                            <span className="text-xs font-semibold text-white truncate">
                              {v.viewerName}
                            </span>
                          </div>
                          <span className="text-[10px] text-white/60 shrink-0">
                            {formatAgo(v.viewedAtMs)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer: Quick Reactions + Viewers Count (for Author only) or Reply DM */}
            <div className="px-3 pb-3 pt-2 bg-gradient-to-t from-black/80 to-transparent flex flex-wrap items-center justify-between gap-2 z-10">
              <div className="flex items-center gap-1.5">
                {STATUS_REACTIONS.map((emoji) => {
                  const users = activeStatus.reactions?.[emoji] || [];
                  const reacted = users.includes(user.uid);
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => void handleReact(emoji)}
                      className={`px-2 py-1 rounded-full text-xs inline-flex items-center gap-1 cursor-pointer border ${
                        reacted
                          ? 'bg-[#22C55E]/30 border-[#22C55E] text-white font-bold'
                          : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                      }`}
                    >
                      <span>{emoji}</span>
                      {users.length > 0 && <span className="font-mono text-[10px]">{users.length}</span>}
                    </button>
                  );
                })}
              </div>

              {canSeeViewers ? (
                <button
                  type="button"
                  onClick={() => setViewsSheetOpen((v) => !v)}
                  className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>
                    {viewsList.length} {viewsList.length === 1 ? 'view' : 'views'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const target = members.find((m) => m.uid === activeStatus.authorId);
                    closeViewer();
                    if (target) onReplyInDm(target);
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Reply DM</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
