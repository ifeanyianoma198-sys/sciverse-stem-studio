import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

export function formatRoomSyncError(err: any, fallback: string): string {
  const code = String(err?.code || '').toLowerCase();
  const rawMsg = String(err?.message || '');
  if (code === 'resource-exhausted' || /quota exceeded/i.test(rawMsg)) {
    return 'Daily free database limit reached — sync pauses until midnight Pacific reset.';
  }
  if (code === 'permission-denied') {
    return 'Permission denied for this room. Try leaving and re-joining with the room code.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Network is slow or temporarily offline — reconnecting automatically...';
  }
  if (code === 'unauthenticated') {
    return 'Your sign-in session expired. Please sign out and sign in with Google again.';
  }
  return rawMsg || fallback;
}

function withSendTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface RoomTimerState {
  mode: 'focus' | 'break';
  running: boolean;
  durationSec: number;
  endAtMs: number;
  remainingSec: number;
}

export interface StudyRoom {
  id: string;
  title: string;
  subject: string;
  description: string;
  visibility: 'public' | 'private';
  ownerId: string;
  ownerName: string;
  roomCode: string;
  whiteboardLocked: boolean;
  status: 'active' | 'closed';
  activeQuizId?: string;
  timer?: RoomTimerState;
  createdAt?: any;
  updatedAt?: any;
}

export interface RoomMember {
  uid: string;
  displayName: string;
  photoUrl?: string;
  role: 'owner' | 'moderator' | 'member';
  muted: boolean;
  handRaised: boolean;
  handRaisedAtMs: number;
  online: boolean;
  lastSeenMs: number;
  joinCode?: string;
}

export interface RoomMessage {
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
}

export interface DirectMessage {
  id: string;
  authorId: string;
  authorName: string;
  recipientId: string;
  participants: string[];
  content: string;
  imageDataUrl?: string;
  audioDataUrl?: string;
  audioDurationSec?: number;
  videoUrl?: string;
  videoMime?: string;
  videoName?: string;
  videoChunkCount?: number;
  replyToId?: string;
  replyToAuthor?: string;
  replyToSnippet?: string;
  reactions?: Record<string, string[]>;
  createdAtMs: number;
}

export interface RoomStatus {
  id: string;
  authorId: string;
  authorName: string;
  kind: 'text' | 'image' | 'video' | 'video_link';
  text: string;
  bgColor: string;
  imageDataUrl?: string;
  videoUrl?: string;
  videoMime?: string;
  videoName?: string;
  videoChunkCount?: number;
  reactions?: Record<string, string[]>;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface StatusView {
  viewerId: string;
  viewerName: string;
  viewedAtMs: number;
}

export type WhiteboardTool = 'pen' | 'eraser' | 'line' | 'rect' | 'circle' | 'text';

export interface WhiteboardStroke {
  id: string;
  authorId: string;
  authorName: string;
  tool: WhiteboardTool;
  color: string;
  width: number;
  points: number[];
  text?: string;
  createdAtMs: number;
}

export interface BoardBackgroundAsset {
  uploadedBy: string;
  uploadedByName: string;
  imageDataUrl: string;
}

export interface RoomQuizQuestion {
  id: string;
  question: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: string;
  explanation: string;
}

export type QuizDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface RoomQuiz {
  id: string;
  authorId: string;
  authorName: string;
  subject: string;
  topic: string;
  difficulty: QuizDifficulty;
  secondsPerQuestion: number;
  totalTimeLimitSec?: number;
  generatedByAi?: boolean;
  status: 'active' | 'finished';
  questions: RoomQuizQuestion[];
  createdAtMs: number;
}

export interface QuizSubmission {
  uid: string;
  displayName: string;
  score: number;
  totalQuestions: number;
  timeTakenSec: number;
  answers: string[];
}

export interface RoomUserIdentity {
  uid: string;
  displayName: string;
  photoURL?: string | null;
}

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_VIDEO_BYTES = 8 * 1024 * 1024; // 8 MB max uploaded clip (<= 28 chunks of 420k base64 chars)
const VIDEO_CHUNK_CHARS = 420_000;
const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|3gp|mkv|avi|ogg)$/i;
const videoBlobCache = new Map<string, string>();

export function isSupportedVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(file.name || '');
}

function inferVideoMime(file: File): string {
  if (file.type && file.type.startsWith('video/')) return file.type.slice(0, 60);
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.3gp')) return 'video/3gpp';
  if (name.endsWith('.ogg')) return 'video/ogg';
  return 'video/mp4';
}

const AUDIO_DATA_URL_RE =
  /^data:audio\/(webm|ogg|mp4|mpeg|wav|aac|x-m4a|3gpp)(;[a-zA-Z0-9=.\s-]+)*;base64,.+$/;

function isValidAudioDataUrl(raw?: string): boolean {
  if (!raw) return false;
  return raw.length <= 450_000 && AUDIO_DATA_URL_RE.test(raw);
}

export function getDmThreadId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

function safeDisplayName(raw?: string | null): string {
  const cleaned = String(raw || '').trim().slice(0, 90);
  return cleaned || 'Student';
}

function safeHttpsPhoto(raw?: string | null): string | undefined {
  const url = String(raw || '').trim();
  if (!url || url.length > 500 || !url.startsWith('https://')) return undefined;
  return url;
}

function randomId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function normalizeRoomCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
}

export function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return out;
}

export function buildRoomInviteLink(roomCode: string): string {
  const code = normalizeRoomCode(roomCode);
  if (typeof window === 'undefined') return `/?tab=study_rooms&roomCode=${code}`;
  return `${window.location.origin}/?tab=study_rooms&roomCode=${code}`;
}

export function buildWhatsAppShareUrl(room: Pick<StudyRoom, 'title' | 'subject' | 'roomCode'>): string {
  const link = buildRoomInviteLink(room.roomCode);
  const text = `Join my SciVerse ${room.subject} Study Room "${room.title}"!\nCode: ${room.roomCode}\nOpen directly: ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function compressImageToDataUrl(
  file: File,
  maxDimension: number,
  maxChars: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the selected image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        let width = Math.max(1, Math.round(img.width * scale));
        let height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image compression is not supported in this browser.'));
          return;
        }

        const qualities = [0.78, 0.65, 0.5, 0.36];
        for (let attempt = 0; attempt < 4; attempt++) {
          canvas.width = width;
          canvas.height = height;
          ctx.fillStyle = '#0B1117';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          for (const q of qualities) {
            const url = canvas.toDataURL('image/jpeg', q);
            if (url.length <= maxChars && url.startsWith('data:image/jpeg;base64,')) {
              resolve(url);
              return;
            }
          }
          width = Math.max(240, Math.round(width * 0.72));
          height = Math.max(180, Math.round(height * 0.72));
        }
        reject(new Error('Image is too detailed to attach. Please try a smaller photo or crop it.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read video file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      if (comma === -1) {
        reject(new Error('Invalid video encoding.'));
        return;
      }
      resolve(result.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

function sortByTimestampDesc(items: StudyRoom[]): StudyRoom[] {
  return [...items].sort((a, b) => {
    const ta = a.updatedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
    const tb = b.updatedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0;
    return tb - ta;
  });
}

export function subscribePublicRooms(
  onData: (rooms: StudyRoom[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(collection(db, 'study_rooms'), where('visibility', '==', 'public'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list: StudyRoom[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<StudyRoom, 'id'>) }))
        .filter((r) => r.status === 'active');
      onData(sortByTimestampDesc(list));
    },
    (err) => {
      onError?.('Unable to load public study rooms.');
      try {
        handleFirestoreError(err, OperationType.LIST, 'study_rooms');
      } catch {
        // surfaced via onError
      }
    }
  );
}

export function subscribeMyHostedRooms(
  ownerId: string,
  onData: (rooms: StudyRoom[]) => void
): Unsubscribe {
  const q = query(collection(db, 'study_rooms'), where('ownerId', '==', ownerId), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list: StudyRoom[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StudyRoom, 'id'>),
      }));
      onData(sortByTimestampDesc(list));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'study_rooms');
      } catch {
        // logged
      }
    }
  );
}

export async function createStudyRoom(
  user: RoomUserIdentity,
  input: {
    title: string;
    subject: string;
    description: string;
    visibility: 'public' | 'private';
  }
): Promise<StudyRoom> {
  const title = input.title.trim().slice(0, 120);
  const subject = (input.subject.trim() || 'General STEM').slice(0, 60);
  const description = input.description.trim().slice(0, 300);
  const ownerName = safeDisplayName(user.displayName);
  const photoUrl = safeHttpsPhoto(user.photoURL);

  if (!title) throw new Error('Please enter a room title.');

  let roomCode = generateRoomCode();
  for (let i = 0; i < 4; i++) {
    const inviteSnap = await getDoc(doc(db, 'study_room_invites', roomCode));
    if (!inviteSnap.exists()) break;
    roomCode = generateRoomCode();
  }

  const roomId = randomId('room');
  const nowMs = Date.now();
  const timer: RoomTimerState = {
    mode: 'focus',
    running: false,
    durationSec: 25 * 60,
    endAtMs: 0,
    remainingSec: 25 * 60,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'study_rooms', roomId), {
    ownerId: user.uid,
    ownerName,
    title,
    subject,
    description,
    visibility: input.visibility,
    roomCode,
    whiteboardLocked: false,
    status: 'active',
    timer,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'study_room_invites', roomCode), {
    roomId,
    ownerId: user.uid,
    title,
    subject,
    visibility: input.visibility,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'study_rooms', roomId, 'members', user.uid), {
    uid: user.uid,
    displayName: ownerName,
    ...(photoUrl ? { photoUrl } : {}),
    role: 'owner',
    muted: false,
    handRaised: false,
    handRaisedAtMs: 0,
    online: true,
    lastSeenMs: nowMs,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `study_rooms/${roomId}`);
  }

  return {
    id: roomId,
    ownerId: user.uid,
    ownerName,
    title,
    subject,
    description,
    visibility: input.visibility,
    roomCode,
    whiteboardLocked: false,
    status: 'active',
    timer,
  };
}

export async function ensureMemberJoined(
  roomId: string,
  user: RoomUserIdentity,
  options?: { joinCode?: string; isOwnerHint?: boolean }
): Promise<void> {
  const memberRef = doc(db, 'study_rooms', roomId, 'members', user.uid);
  // Check server first so stale phone IndexedDB cache never masks a deleted member doc
  let existing;
  try {
    existing = await getDocFromServer(memberRef);
  } catch (err: any) {
    const code = String(err?.code || '').toLowerCase();
    if (code === 'permission-denied' || code === 'unauthenticated') {
      throw err;
    }
    existing = await getDoc(memberRef);
  }

  const nowMs = Date.now();
  const displayName = safeDisplayName(user.displayName);
  const photoUrl = safeHttpsPhoto(user.photoURL);

  if (existing.exists()) {
    try {
      await updateDoc(memberRef, {
        displayName,
        ...(photoUrl ? { photoUrl } : {}),
        online: true,
        lastSeenMs: nowMs,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (err: any) {
      if (String(err?.code || '').toLowerCase() !== 'not-found') {
        throw err;
      }
      // Doc was removed between read and update; fall through to re-create
    }
  }

  const code = options?.joinCode ? normalizeRoomCode(options.joinCode) : '';
  const payload: Record<string, any> = {
    uid: user.uid,
    displayName,
    ...(photoUrl ? { photoUrl } : {}),
    role: 'member',
    muted: false,
    handRaised: false,
    handRaisedAtMs: 0,
    online: true,
    lastSeenMs: nowMs,
    ...(code ? { joinCode: code } : {}),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(memberRef, payload);
  } catch (err) {
    if (options?.isOwnerHint) {
      throw new Error('Could not restore host membership for this room.');
    }
    throw err;
  }
}

export async function joinPublicRoom(room: StudyRoom, user: RoomUserIdentity): Promise<string> {
  if (room.status === 'closed' && room.ownerId !== user.uid) {
    throw new Error('This study room has been closed by the host.');
  }
  await ensureMemberJoined(room.id, user, {
    joinCode: room.visibility === 'private' ? room.roomCode : undefined,
    isOwnerHint: room.ownerId === user.uid,
  });
  return room.id;
}

export async function joinRoomByCode(
  rawCode: string,
  user: RoomUserIdentity
): Promise<{ roomId: string; title: string }> {
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) {
    throw new Error('Please enter a valid 6-character room code.');
  }
  const inviteSnap = await getDoc(doc(db, 'study_room_invites', code));
  if (!inviteSnap.exists()) {
    throw new Error(`No study room found for code "${code}". Check the code and try again.`);
  }
  const invite = inviteSnap.data() as {
    roomId: string;
    title: string;
    ownerId: string;
    visibility: 'public' | 'private';
  };
  await ensureMemberJoined(invite.roomId, user, {
    joinCode: code,
    isOwnerHint: invite.ownerId === user.uid,
  });
  return { roomId: invite.roomId, title: invite.title };
}

export async function leaveRoomCleanly(
  roomId: string,
  uid: string,
  isOwner: boolean
): Promise<void> {
  if (isOwner) {
    await updateMemberPresence(roomId, uid, false);
    return;
  }
  try {
    await deleteDoc(doc(db, 'study_rooms', roomId, 'members', uid));
  } catch {
    await updateMemberPresence(roomId, uid, false);
  }
}

export function subscribeRoomBundle(
  roomId: string,
  callbacks: {
    onRoom: (room: StudyRoom | null) => void;
    onMembers: (members: RoomMember[]) => void;
    onMessages: (messages: RoomMessage[]) => void;
    onMessagesReady?: () => void;
    onMessagesError?: (msg: string, code?: string) => void;
    onStrokes: (strokes: WhiteboardStroke[]) => void;
    onBackground: (bg: BoardBackgroundAsset | null) => void;
    onQuizzes: (quizzes: RoomQuiz[]) => void;
    onError: (msg: string, code?: string) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];
  let cancelled = false;
  let fallbackMessagesUnsub: Unsubscribe | null = null;

  unsubs.push(
    onSnapshot(
      doc(db, 'study_rooms', roomId),
      (snap) => {
        if (!snap.exists()) {
          callbacks.onRoom(null);
          callbacks.onError('This study room no longer exists.', 'not-found');
          return;
        }
        callbacks.onRoom({ id: snap.id, ...(snap.data() as Omit<StudyRoom, 'id'>) });
      },
      (err: any) => {
        callbacks.onError(
          err?.code === 'permission-denied'
            ? 'You do not have permission to view this private room. Try joining with its invite code.'
            : formatRoomSyncError(err, 'Unable to connect to this study room right now.'),
          err?.code
        );
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'study_rooms', roomId, 'members'), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RoomMember);
        list.sort((a, b) => {
          if (a.handRaised !== b.handRaised) return a.handRaised ? -1 : 1;
          if (a.handRaised && b.handRaised) return a.handRaisedAtMs - b.handRaisedAtMs;
          const rank = (r: string) => (r === 'owner' ? 0 : r === 'moderator' ? 1 : 2);
          if (rank(a.role) !== rank(b.role)) return rank(a.role) - rank(b.role);
          return a.displayName.localeCompare(b.displayName);
        });
        callbacks.onMembers(list);
      },
      (err: any) => {
        callbacks.onError(formatRoomSyncError(err, 'Unable to sync participants list.'), err?.code);
      }
    )
  );

  const attachFallbackMessages = () => {
    if (cancelled || fallbackMessagesUnsub) return;
    fallbackMessagesUnsub = onSnapshot(
      query(collection(db, 'study_rooms', roomId, 'messages'), limit(120)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<RoomMessage, 'id'>) }))
          .sort((a, b) => Number(a.createdAtMs || 0) - Number(b.createdAtMs || 0));
        callbacks.onMessages(list);
        callbacks.onMessagesReady?.();
      },
      (err: any) => {
        const formatted = formatRoomSyncError(err, 'Unable to sync room chat.');
        callbacks.onMessagesReady?.();
        callbacks.onMessagesError?.(formatted, err?.code);
        callbacks.onError(formatted, err?.code);
      }
    );
  };

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'study_rooms', roomId, 'messages'),
        orderBy('createdAtMs', 'desc'),
        limit(120)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<RoomMessage, 'id'>) }))
          .sort((a, b) => Number(a.createdAtMs || 0) - Number(b.createdAtMs || 0));
        callbacks.onMessages(list);
        callbacks.onMessagesReady?.();
      },
      (err: any) => {
        const code = String(err?.code || '').toLowerCase();
        if (code === 'failed-precondition' || code === 'invalid-argument') {
          attachFallbackMessages();
          return;
        }
        const formatted = formatRoomSyncError(err, 'Unable to sync room chat.');
        callbacks.onMessagesReady?.();
        callbacks.onMessagesError?.(formatted, err?.code);
        callbacks.onError(formatted, err?.code);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'study_rooms', roomId, 'strokes'),
        orderBy('createdAtMs', 'asc'),
        limit(300)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WhiteboardStroke, 'id'>),
        }));
        callbacks.onStrokes(list);
      },
      (err: any) => {
        callbacks.onError(formatRoomSyncError(err, 'Unable to sync whiteboard.'), err?.code);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'study_rooms', roomId, 'board_assets', 'background'),
      (snap) => {
        if (!snap.exists()) {
          callbacks.onBackground(null);
          return;
        }
        callbacks.onBackground(snap.data() as BoardBackgroundAsset);
      },
      () => {
        callbacks.onBackground(null);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'study_rooms', roomId, 'quizzes'),
        orderBy('createdAtMs', 'desc'),
        limit(10)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RoomQuiz, 'id'>),
        }));
        callbacks.onQuizzes(list);
      },
      (err: any) => {
        callbacks.onError(formatRoomSyncError(err, 'Unable to sync Quiz Battle.'), err?.code);
      }
    )
  );

  return () => {
    cancelled = true;
    unsubs.forEach((fn) => fn());
    if (fallbackMessagesUnsub) {
      fallbackMessagesUnsub();
      fallbackMessagesUnsub = null;
    }
  };
}

export function subscribeQuizSubmissions(
  roomId: string,
  quizId: string,
  onData: (subs: QuizSubmission[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'study_rooms', roomId, 'quizzes', quizId, 'submissions'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as QuizSubmission);
      list.sort((a, b) => b.score - a.score || a.timeTakenSec - b.timeTakenSec);
      onData(list);
    },
    () => {
      onData([]);
    }
  );
}

export async function updateMemberPresence(
  roomId: string,
  uid: string,
  online: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'study_rooms', roomId, 'members', uid), {
      online,
      lastSeenMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore
  }
}

export async function toggleMemberHand(
  roomId: string,
  memberUid: string,
  raise: boolean
): Promise<void> {
  await updateDoc(doc(db, 'study_rooms', roomId, 'members', memberUid), {
    handRaised: raise,
    handRaisedAtMs: raise ? Date.now() : 0,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleMemberMute(
  roomId: string,
  memberUid: string,
  muted: boolean
): Promise<void> {
  await updateDoc(doc(db, 'study_rooms', roomId, 'members', memberUid), {
    muted,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleMemberRole(
  roomId: string,
  memberUid: string,
  role: 'moderator' | 'member'
): Promise<void> {
  await updateDoc(doc(db, 'study_rooms', roomId, 'members', memberUid), {
    role,
    updatedAt: serverTimestamp(),
  });
}

export async function removeRoomMember(roomId: string, memberUid: string): Promise<void> {
  await deleteDoc(doc(db, 'study_rooms', roomId, 'members', memberUid));
}

export async function updateRoomMeta(
  roomId: string,
  patch: Partial<Pick<StudyRoom, 'whiteboardLocked' | 'status' | 'activeQuizId' | 'timer'>>
): Promise<void> {
  await updateDoc(doc(db, 'study_rooms', roomId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function postRoomMessage(
  roomId: string,
  user: RoomUserIdentity,
  input: {
    type: 'chat' | 'question' | 'solution';
    content: string;
    latex?: string;
    imageDataUrl?: string;
    videoUrl?: string;
    videoFile?: File;
    audioDataUrl?: string;
    audioDurationSec?: number;
    replyTo?: { id: string; authorName: string; snippet: string };
    onVideoProgress?: (done: number, total: number) => void;
  }
): Promise<void> {
  const msgId = randomId('msg');
  const content = input.content.trim().slice(0, 1500);
  const latex = input.latex?.trim().slice(0, 600);
  const img = input.imageDataUrl?.trim();
  const audio = input.audioDataUrl?.trim();
  const audioDurationSec = Math.min(300, Math.max(0, Math.round(Number(input.audioDurationSec || 0))));
  const rawVideoUrl = input.videoUrl?.trim();
  const videoUrl =
    rawVideoUrl && rawVideoUrl.startsWith('https://') && rawVideoUrl.length <= 500
      ? rawVideoUrl
      : '';

  if (!content && !img && !latex && !videoUrl && !input.videoFile && !audio) return;
  if (img && (img.length > 280000 || !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(img))) {
    throw new Error('Attached image is invalid or too large.');
  }
  if (audio && !isValidAudioDataUrl(audio)) {
    throw new Error('Voice note is too long or uses an unsupported audio format. Keep voice notes under ~75 seconds.');
  }

  let videoChunkCount = 0;
  let videoMime = '';
  let videoName = '';
  const chunks: string[] = [];

  if (input.videoFile) {
    if (!isSupportedVideoFile(input.videoFile)) {
      throw new Error('Please choose a valid video file (MP4, WebM, MOV, 3GP).');
    }
    if (input.videoFile.size > MAX_VIDEO_BYTES) {
      throw new Error(
        'Video clip must be under 8 MB. Trim it shorter or paste a YouTube / Google Drive link instead.'
      );
    }
    const base64 = await readFileAsBase64(input.videoFile);
    for (let i = 0; i < base64.length; i += VIDEO_CHUNK_CHARS) {
      chunks.push(base64.slice(i, i + VIDEO_CHUNK_CHARS));
    }
    if (chunks.length > 28) {
      throw new Error('Video is too large to upload. Trim it shorter (under 8 MB).');
    }
    videoChunkCount = chunks.length;
    videoMime = inferVideoMime(input.videoFile);
    videoName = (input.videoFile.name || 'video.mp4').slice(0, 120);
  }

  const replySnippet = input.replyTo?.snippet
    ? input.replyTo.snippet.replace(/\s+/g, ' ').trim().slice(0, 180)
    : '';

  // Upload media chunks FIRST so the message only appears once the entire video is ready
  if (chunks.length > 0) {
    input.onVideoProgress?.(0, chunks.length);
    for (let idx = 0; idx < chunks.length; idx++) {
      await withSendTimeout(
        setDoc(
          doc(db, 'study_rooms', roomId, 'messages', msgId, 'media_chunks', `chunk_${idx}`),
          {
            authorId: user.uid,
            index: idx,
            data: chunks[idx],
            createdAt: serverTimestamp(),
          }
        ),
        45_000,
        'Video upload timed out. Check your connection and try a shorter clip.'
      );
      input.onVideoProgress?.(idx + 1, chunks.length);
    }
  }

  await withSendTimeout(
    setDoc(doc(db, 'study_rooms', roomId, 'messages', msgId), {
      authorId: user.uid,
      authorName: safeDisplayName(user.displayName),
      type: input.type,
      content,
      ...(latex ? { latex } : {}),
      ...(img ? { imageDataUrl: img } : {}),
      ...(videoUrl ? { videoUrl } : {}),
      ...(videoChunkCount > 0 ? { videoChunkCount, videoMime, videoName } : {}),
      ...(audio ? { audioDataUrl: audio, audioDurationSec } : {}),
      ...(input.replyTo
        ? {
            replyToId: input.replyTo.id.slice(0, 128),
            replyToAuthor: safeDisplayName(input.replyTo.authorName),
            replyToSnippet: replySnippet || 'Attachment',
          }
        : {}),
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    }),
    20_000,
    'Message took too long to send. Check your internet connection and tap Send again.'
  );
}

export async function loadMessageVideoBlobUrl(
  roomId: string,
  msg: Pick<RoomMessage, 'id' | 'videoChunkCount' | 'videoMime'>
): Promise<string> {
  const cacheKey = `${roomId}/${msg.id}`;
  const cached = videoBlobCache.get(cacheKey);
  if (cached) return cached;

  const snap = await getDocs(
    query(collection(db, 'study_rooms', roomId, 'messages', msg.id, 'media_chunks'), limit(30))
  );
  if (snap.empty) {
    throw new Error('Video clip could not be found or was removed.');
  }

  const ordered = snap.docs
    .map((d) => d.data() as { index: number; data: string })
    .sort((a, b) => a.index - b.index);

  // Decode each chunk individually to avoid huge base64 string allocations on mobile browsers
  const byteParts: BlobPart[] = ordered.map((c) => {
    const binary = atob(c.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  });

  const blob = new Blob(byteParts, { type: msg.videoMime || 'video/mp4' });
  const blobUrl = URL.createObjectURL(blob);
  videoBlobCache.set(cacheKey, blobUrl);
  return blobUrl;
}

export async function toggleMessageReaction(
  roomId: string,
  msg: RoomMessage,
  uid: string,
  emoji: string
): Promise<void> {
  const current = { ...(msg.reactions || {}) };
  const list = Array.isArray(current[emoji]) ? [...current[emoji]] : [];
  const idx = list.indexOf(uid);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else if (list.length < 30) {
    list.push(uid);
  }
  if (list.length === 0) {
    delete current[emoji];
  } else {
    current[emoji] = list;
  }
  await updateDoc(doc(db, 'study_rooms', roomId, 'messages', msg.id), {
    reactions: current,
  });
}

export async function deleteRoomMessage(roomId: string, msgId: string): Promise<void> {
  await deleteDoc(doc(db, 'study_rooms', roomId, 'messages', msgId));
}

export function subscribeDirectMessages(
  roomId: string,
  myUid: string,
  peerUid: string,
  onData: (msgs: DirectMessage[]) => void
): Unsubscribe {
  const threadId = getDmThreadId(myUid, peerUid);
  const q = query(
    collection(db, 'study_rooms', roomId, 'direct_messages', threadId, 'items'),
    where('participants', 'array-contains', myUid),
    limit(120)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DirectMessage, 'id'>) }))
        .sort((a, b) => a.createdAtMs - b.createdAtMs);
      onData(list);
    },
    () => {
      onData([]);
    }
  );
}

/**
 * Watches recent DM threads with other members in the room and fires `onNewDm`
 * ONLY for messages that arrive after initial load and were sent by someone else.
 * Capped to at most 12 peer threads to stay super light on Firestore reads.
 */
export function subscribeIncomingDmAlerts(
  roomId: string,
  myUid: string,
  peerUids: string[],
  onNewDm: (msg: DirectMessage) => void
): Unsubscribe {
  // Keep capped at 3 threads so mobile browsers never starve connections or burn daily quota
  const uniquePeers = Array.from(new Set(peerUids.filter((id) => id && id !== myUid))).slice(0, 3);
  const unsubs: Unsubscribe[] = uniquePeers.map((peerUid) => {
    const threadId = getDmThreadId(myUid, peerUid);
    const seenIds = new Set<string>();
    let initialized = false;
    const q = query(
      collection(db, 'study_rooms', roomId, 'direct_messages', threadId, 'items'),
      where('participants', 'array-contains', myUid),
      limit(25)
    );
    return onSnapshot(
      q,
      (snap) => {
        if (!initialized) {
          snap.docs.forEach((d) => seenIds.add(d.id));
          initialized = true;
          return;
        }
        snap.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          if (seenIds.has(change.doc.id)) return;
          seenIds.add(change.doc.id);
          const data = change.doc.data() as Omit<DirectMessage, 'id'>;
          if (data.authorId !== myUid && data.recipientId === myUid) {
            onNewDm({ id: change.doc.id, ...data });
          }
        });
      },
      () => {
        // ignore closed/permission race errors
      }
    );
  });

  return () => {
    unsubs.forEach((u) => {
      try {
        u();
      } catch {
        // ignore
      }
    });
  };
}

export async function postDirectMessage(
  roomId: string,
  user: RoomUserIdentity,
  recipientId: string,
  input: {
    content: string;
    imageDataUrl?: string;
    videoUrl?: string;
    videoFile?: File;
    audioDataUrl?: string;
    audioDurationSec?: number;
    replyTo?: { id: string; authorName: string; snippet: string };
    onVideoProgress?: (done: number, total: number) => void;
  }
): Promise<void> {
  if (!recipientId || recipientId === user.uid) {
    throw new Error('Choose another student in this room to DM.');
  }
  const threadId = getDmThreadId(user.uid, recipientId);
  const msgId = randomId('dm');
  const content = input.content.trim().slice(0, 1500);
  const img = input.imageDataUrl?.trim();
  const audio = input.audioDataUrl?.trim();
  const audioDurationSec = Math.min(300, Math.max(0, Math.round(Number(input.audioDurationSec || 0))));
  const rawVideoUrl = input.videoUrl?.trim();
  const videoUrl =
    rawVideoUrl && rawVideoUrl.startsWith('https://') && rawVideoUrl.length <= 500
      ? rawVideoUrl
      : '';

  if (!content && !img && !audio && !videoUrl && !input.videoFile) return;
  if (img && (img.length > 280000 || !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(img))) {
    throw new Error('Attached image is invalid or too large.');
  }
  if (audio && !isValidAudioDataUrl(audio)) {
    throw new Error('Voice note is too long or unsupported. Keep it under ~75 seconds.');
  }

  let videoChunkCount = 0;
  let videoMime = '';
  let videoName = '';
  const chunks: string[] = [];

  if (input.videoFile) {
    if (!isSupportedVideoFile(input.videoFile)) {
      throw new Error('Please choose a valid video file (MP4, WebM, MOV, 3GP).');
    }
    if (input.videoFile.size > MAX_VIDEO_BYTES) {
      throw new Error(
        'Video clip must be under 8 MB. Trim it shorter or paste a YouTube / Google Drive link instead.'
      );
    }
    const base64 = await readFileAsBase64(input.videoFile);
    for (let i = 0; i < base64.length; i += VIDEO_CHUNK_CHARS) {
      chunks.push(base64.slice(i, i + VIDEO_CHUNK_CHARS));
    }
    if (chunks.length > 28) {
      throw new Error('Video is too large to upload. Trim it shorter (under 8 MB).');
    }
    videoChunkCount = chunks.length;
    videoMime = inferVideoMime(input.videoFile);
    videoName = (input.videoFile.name || 'video.mp4').slice(0, 120);
  }

  const replySnippet = input.replyTo?.snippet
    ? input.replyTo.snippet.replace(/\s+/g, ' ').trim().slice(0, 180)
    : '';

  // Upload media chunks first so the DM appears only once the entire video clip is ready
  if (chunks.length > 0) {
    input.onVideoProgress?.(0, chunks.length);
    for (let idx = 0; idx < chunks.length; idx++) {
      await withSendTimeout(
        setDoc(
          doc(
            db,
            'study_rooms',
            roomId,
            'direct_messages',
            threadId,
            'items',
            msgId,
            'media_chunks',
            `chunk_${idx}`
          ),
          {
            authorId: user.uid,
            index: idx,
            data: chunks[idx],
            createdAt: serverTimestamp(),
          }
        ),
        45_000,
        'Video upload timed out. Check your connection and try a shorter clip.'
      );
      input.onVideoProgress?.(idx + 1, chunks.length);
    }
  }

  await withSendTimeout(
    setDoc(doc(db, 'study_rooms', roomId, 'direct_messages', threadId, 'items', msgId), {
      authorId: user.uid,
      authorName: safeDisplayName(user.displayName),
      recipientId,
      participants: [user.uid, recipientId].sort(),
      content,
      ...(img ? { imageDataUrl: img } : {}),
      ...(videoUrl ? { videoUrl } : {}),
      ...(videoChunkCount > 0 ? { videoChunkCount, videoMime, videoName } : {}),
      ...(audio ? { audioDataUrl: audio, audioDurationSec } : {}),
      ...(input.replyTo
        ? {
            replyToId: input.replyTo.id.slice(0, 128),
            replyToAuthor: safeDisplayName(input.replyTo.authorName),
            replyToSnippet: replySnippet || 'Attachment',
          }
        : {}),
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    }),
    20_000,
    'Private message took too long to send. Check your connection and tap Send again.'
  );
}

export async function loadDirectMessageVideoBlobUrl(
  roomId: string,
  myUid: string,
  peerUid: string,
  msg: Pick<DirectMessage, 'id' | 'videoChunkCount' | 'videoMime'>
): Promise<string> {
  const threadId = getDmThreadId(myUid, peerUid);
  const cacheKey = `${roomId}/dm/${threadId}/${msg.id}`;
  const cached = videoBlobCache.get(cacheKey);
  if (cached) return cached;

  const snap = await getDocs(
    query(
      collection(db, 'study_rooms', roomId, 'direct_messages', threadId, 'items', msg.id, 'media_chunks'),
      limit(30)
    )
  );
  if (snap.empty) {
    throw new Error('Video clip could not be found or was removed.');
  }

  const ordered = snap.docs
    .map((d) => d.data() as { index: number; data: string })
    .sort((a, b) => a.index - b.index);

  const byteParts: BlobPart[] = ordered.map((c) => {
    const binary = atob(c.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  });

  const blob = new Blob(byteParts, { type: msg.videoMime || 'video/mp4' });
  const blobUrl = URL.createObjectURL(blob);
  videoBlobCache.set(cacheKey, blobUrl);
  return blobUrl;
}

export async function toggleDirectMessageReaction(
  roomId: string,
  myUid: string,
  peerUid: string,
  msg: DirectMessage,
  emoji: string
): Promise<void> {
  const threadId = getDmThreadId(myUid, peerUid);
  const current = { ...(msg.reactions || {}) };
  const list = Array.isArray(current[emoji]) ? [...current[emoji]] : [];
  const idx = list.indexOf(myUid);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else if (list.length < 10) {
    list.push(myUid);
  }
  if (list.length === 0) {
    delete current[emoji];
  } else {
    current[emoji] = list;
  }
  await updateDoc(doc(db, 'study_rooms', roomId, 'direct_messages', threadId, 'items', msg.id), {
    reactions: current,
  });
}

export async function deleteDirectMessage(
  roomId: string,
  myUid: string,
  peerUid: string,
  msgId: string
): Promise<void> {
  const threadId = getDmThreadId(myUid, peerUid);
  await deleteDoc(doc(db, 'study_rooms', roomId, 'direct_messages', threadId, 'items', msgId));
}

// ---- 24-Hour Study Statuses (WhatsApp-style Stories) ----
const STATUS_TTL_MS = 24 * 60 * 60 * 1000;

export function subscribeRoomStatuses(
  roomId: string,
  onData: (statuses: RoomStatus[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(collection(db, 'study_rooms', roomId, 'statuses'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<RoomStatus, 'id'>) }))
        .filter((s) => Number(s.expiresAtMs || 0) > now)
        .sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
      onData(list);
    },
    (err: any) => {
      onError?.(formatRoomSyncError(err, 'Unable to load study statuses.'));
    }
  );
}

export async function postRoomStatus(
  roomId: string,
  user: RoomUserIdentity,
  input: {
    kind: 'text' | 'image' | 'video' | 'video_link';
    text: string;
    bgColor: string;
    imageDataUrl?: string;
    videoUrl?: string;
    videoFile?: File;
    onVideoProgress?: (uploadedChunks: number, totalChunks: number) => void;
  }
): Promise<void> {
  const statusId = randomId('sts');
  const text = input.text.trim().slice(0, 400);
  const bgColor = (input.bgColor || '#15803D').trim().slice(0, 20);
  const img = input.imageDataUrl?.trim();
  const rawVideoUrl = input.videoUrl?.trim();
  const videoUrl =
    rawVideoUrl && rawVideoUrl.startsWith('https://') && rawVideoUrl.length <= 500
      ? rawVideoUrl
      : '';

  if (input.kind === 'text' && !text) {
    throw new Error('Write something for your study status.');
  }
  if (input.kind === 'image') {
    if (!img || img.length > 280000 || !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(img)) {
      throw new Error('Please choose a valid photo for your status.');
    }
  }
  if (input.kind === 'video_link' && !videoUrl) {
    throw new Error('Please paste a valid https:// video link.');
  }

  let videoChunkCount = 0;
  let videoMime = '';
  let videoName = '';
  const chunks: string[] = [];

  if (input.kind === 'video') {
    if (!input.videoFile) {
      throw new Error('Please choose a video file to post.');
    }
    if (!isSupportedVideoFile(input.videoFile)) {
      throw new Error('Please choose a valid video file (MP4, WebM, MOV, 3GP).');
    }
    if (input.videoFile.size > MAX_VIDEO_BYTES) {
      throw new Error(
        'Status video must be under 8 MB. Trim it shorter or paste a video link instead.'
      );
    }
    const base64 = await readFileAsBase64(input.videoFile);
    for (let i = 0; i < base64.length; i += VIDEO_CHUNK_CHARS) {
      chunks.push(base64.slice(i, i + VIDEO_CHUNK_CHARS));
    }
    if (chunks.length > 28) {
      throw new Error('Video is too large to upload. Trim it shorter (under 8 MB).');
    }
    videoChunkCount = chunks.length;
    videoMime = inferVideoMime(input.videoFile);
    videoName = (input.videoFile.name || 'status-video.mp4').slice(0, 120);
  }

  // Upload media chunks FIRST so the status appears only once the full video clip is ready
  if (chunks.length > 0) {
    input.onVideoProgress?.(0, chunks.length);
    for (let idx = 0; idx < chunks.length; idx++) {
      await withSendTimeout(
        setDoc(
          doc(db, 'study_rooms', roomId, 'statuses', statusId, 'media_chunks', `chunk_${idx}`),
          {
            authorId: user.uid,
            index: idx,
            data: chunks[idx],
            createdAt: serverTimestamp(),
          }
        ),
        45_000,
        'Status video upload timed out. Check your connection and try a shorter clip.'
      );
      input.onVideoProgress?.(idx + 1, chunks.length);
    }
  }

  const nowMs = Date.now();
  await withSendTimeout(
    setDoc(doc(db, 'study_rooms', roomId, 'statuses', statusId), {
      authorId: user.uid,
      authorName: safeDisplayName(user.displayName),
      kind: input.kind,
      text,
      bgColor,
      ...(img && input.kind === 'image' ? { imageDataUrl: img } : {}),
      ...(videoUrl && input.kind === 'video_link' ? { videoUrl } : {}),
      ...(input.kind === 'video' && videoChunkCount > 0
        ? { videoChunkCount, videoMime, videoName }
        : {}),
      createdAtMs: nowMs,
      expiresAtMs: nowMs + STATUS_TTL_MS,
      createdAt: serverTimestamp(),
    }),
    20_000,
    'Status took too long to post. Check your internet connection and try again.'
  );
}

export async function loadStatusVideoBlobUrl(
  roomId: string,
  status: Pick<RoomStatus, 'id' | 'videoChunkCount' | 'videoMime'>
): Promise<string> {
  const cacheKey = `${roomId}/status/${status.id}`;
  const cached = videoBlobCache.get(cacheKey);
  if (cached) return cached;

  const snap = await getDocs(
    query(collection(db, 'study_rooms', roomId, 'statuses', status.id, 'media_chunks'), limit(30))
  );
  if (snap.empty) {
    throw new Error('Status video could not be found or was removed.');
  }

  const ordered = snap.docs
    .map((d) => d.data() as { index: number; data: string })
    .sort((a, b) => a.index - b.index);

  const byteParts: BlobPart[] = ordered.map((c) => {
    const binary = atob(c.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  });

  const blob = new Blob(byteParts, { type: status.videoMime || 'video/mp4' });
  const blobUrl = URL.createObjectURL(blob);
  videoBlobCache.set(cacheKey, blobUrl);
  return blobUrl;
}

export async function recordStatusView(
  roomId: string,
  statusId: string,
  user: RoomUserIdentity
): Promise<void> {
  await setDoc(doc(db, 'study_rooms', roomId, 'statuses', statusId, 'views', user.uid), {
    viewerId: user.uid,
    viewerName: safeDisplayName(user.displayName),
    viewedAtMs: Date.now(),
    viewedAt: serverTimestamp(),
  });
}

export function subscribeStatusViews(
  roomId: string,
  statusId: string,
  onData: (views: StatusView[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(collection(db, 'study_rooms', roomId, 'statuses', statusId, 'views'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as StatusView)
        .sort((a, b) => Number(b.viewedAtMs || 0) - Number(a.viewedAtMs || 0));
      onData(list);
    },
    (err: any) => {
      onError?.(formatRoomSyncError(err, 'Unable to load status viewers.'));
    }
  );
}

export async function toggleStatusReaction(
  roomId: string,
  status: RoomStatus,
  uid: string,
  emoji: string
): Promise<void> {
  const current = { ...(status.reactions || {}) };
  const list = Array.isArray(current[emoji]) ? [...current[emoji]] : [];
  const idx = list.indexOf(uid);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else if (list.length < 30) {
    list.push(uid);
  }
  if (list.length === 0) {
    delete current[emoji];
  } else {
    current[emoji] = list;
  }
  await updateDoc(doc(db, 'study_rooms', roomId, 'statuses', status.id), {
    reactions: current,
  });
}

export async function deleteRoomStatus(roomId: string, statusId: string): Promise<void> {
  await deleteDoc(doc(db, 'study_rooms', roomId, 'statuses', statusId));
}

export async function addWhiteboardStroke(
  roomId: string,
  user: RoomUserIdentity,
  stroke: {
    tool: WhiteboardTool;
    color: string;
    width: number;
    points: number[];
    text?: string;
  }
): Promise<void> {
  const strokeId = randomId('stk');
  const points = stroke.points.slice(0, 400).map((n) => Math.round(n));
  if (points.length < 2) return;
  const text = stroke.text?.trim().slice(0, 120);

  await setDoc(doc(db, 'study_rooms', roomId, 'strokes', strokeId), {
    authorId: user.uid,
    authorName: safeDisplayName(user.displayName),
    tool: stroke.tool,
    color: stroke.color.slice(0, 20),
    width: Math.min(32, Math.max(1, Math.round(stroke.width))),
    points,
    ...(text ? { text } : {}),
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  });
}

export async function deleteWhiteboardStroke(roomId: string, strokeId: string): Promise<void> {
  await deleteDoc(doc(db, 'study_rooms', roomId, 'strokes', strokeId));
}

export async function clearWhiteboardStrokes(roomId: string): Promise<void> {
  const snap = await getDocs(
    query(collection(db, 'study_rooms', roomId, 'strokes'), limit(300))
  );
  if (snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

export async function uploadBoardBackground(
  roomId: string,
  user: RoomUserIdentity,
  imageDataUrl: string
): Promise<void> {
  if (
    !imageDataUrl ||
    imageDataUrl.length > 500000 ||
    !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(imageDataUrl)
  ) {
    throw new Error('Background image is invalid or too large.');
  }
  await setDoc(doc(db, 'study_rooms', roomId, 'board_assets', 'background'), {
    uploadedBy: user.uid,
    uploadedByName: safeDisplayName(user.displayName),
    imageDataUrl,
    updatedAt: serverTimestamp(),
  });
}

export async function removeBoardBackground(roomId: string): Promise<void> {
  await deleteDoc(doc(db, 'study_rooms', roomId, 'board_assets', 'background'));
}

export async function launchRoomQuiz(
  roomId: string,
  user: RoomUserIdentity,
  input: {
    subject: string;
    topic: string;
    difficulty: QuizDifficulty;
    secondsPerQuestion: number;
    totalTimeLimitSec: number;
    generatedByAi: boolean;
    questions: RoomQuizQuestion[];
  }
): Promise<string> {
  const quizId = randomId('quiz');
  const cleanQuestions = input.questions.slice(0, 10).map((q, idx) => ({
    id: String(q.id || `q_${idx + 1}`).slice(0, 40),
    question: String(q.question || '').slice(0, 780),
    optionA: String(q.optionA || 'Option A').slice(0, 200),
    optionB: String(q.optionB || 'Option B').slice(0, 200),
    optionC: String(q.optionC || 'Option C').slice(0, 200),
    optionD: String(q.optionD || 'Option D').slice(0, 200),
    correctAnswer: ['A', 'B', 'C', 'D'].includes(String(q.correctAnswer).toUpperCase())
      ? String(q.correctAnswer).toUpperCase()
      : 'A',
    explanation: String(q.explanation || 'Review step-by-step substitution.').slice(0, 450),
  }));

  await setDoc(doc(db, 'study_rooms', roomId, 'quizzes', quizId), {
    authorId: user.uid,
    authorName: safeDisplayName(user.displayName),
    subject: input.subject.trim().slice(0, 60) || 'General STEM',
    topic: input.topic.trim().slice(0, 120) || input.subject.trim().slice(0, 120) || 'Practice',
    difficulty: input.difficulty,
    secondsPerQuestion: Math.min(180, Math.max(0, Math.round(input.secondsPerQuestion))),
    totalTimeLimitSec: Math.min(3600, Math.max(30, Math.round(input.totalTimeLimitSec))),
    generatedByAi: Boolean(input.generatedByAi),
    status: 'active',
    questions: cleanQuestions,
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  });

  await updateRoomMeta(roomId, { activeQuizId: quizId });
  return quizId;
}

export async function finishRoomQuiz(roomId: string, quizId: string): Promise<void> {
  await updateDoc(doc(db, 'study_rooms', roomId, 'quizzes', quizId), {
    status: 'finished',
  });
}

export async function submitRoomQuiz(
  roomId: string,
  quiz: RoomQuiz,
  user: RoomUserIdentity,
  answers: string[],
  timeTakenSec: number
): Promise<void> {
  const normalizedAnswers = quiz.questions.map((_, idx) =>
    String(answers[idx] || '-').slice(0, 2).toUpperCase()
  );
  const score = quiz.questions.reduce((acc, q, idx) => {
    return acc + (normalizedAnswers[idx] === q.correctAnswer ? 1 : 0);
  }, 0);

  await setDoc(
    doc(db, 'study_rooms', roomId, 'quizzes', quiz.id, 'submissions', user.uid),
    {
      uid: user.uid,
      displayName: safeDisplayName(user.displayName),
      score,
      totalQuestions: quiz.questions.length,
      timeTakenSec: Math.min(3600, Math.max(0, Math.round(timeTakenSec))),
      answers: normalizedAnswers,
      submittedAt: serverTimestamp(),
    }
  );
}
