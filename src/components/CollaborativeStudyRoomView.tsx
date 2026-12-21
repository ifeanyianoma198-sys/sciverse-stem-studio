import React, { useCallback, useEffect, useRef, useState } from 'react';
import { buildApiUrl, getApiBaseUrl } from '../lib/apiClient';
import {
  Users,
  Lock,
  Unlock,
  Plus,
  LogIn,
  LogOut,
  Trash2,
  VolumeX,
  Volume2,
  Shield,
  PenTool,
  Copy,
  Check,
  KeyRound,
  AlertCircle,
  Loader2,
  Trophy,
  Swords,
  Clock,
  Link2,
  MessageCircle,
  Hand,
  Mic,
  MicOff,
  PhoneOff,
  Video,
  VideoOff,
  Monitor,
  MonitorOff,
  SwitchCamera,
  X,
  RotateCcw,
  ExternalLink,
  Sparkles,
  Bell,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { generateProceduralQuestion } from '../services/proceduralExamGenerator';
import { MathRenderer } from './MathRenderer';
import { StudyRoomWhiteboard } from './StudyRoomWhiteboard';
import { StudyRoomTimerBar } from './StudyRoomTimerBar';
import { StudyRoomVideoGrid } from './StudyRoomVideoGrid';
import { StudyRoomChat } from './StudyRoomChat';
import { StudyRoomNotificationsMenu } from './StudyRoomNotificationsMenu';
import { StudyRoomStatuses } from './StudyRoomStatuses';
import { StudyRoomWorkspace } from './StudyRoomWorkspace';
import { useRoomVoice } from '../hooks/useRoomVoice';
import {
  disableBackgroundWebPush,
  dispatchRoomBackgroundPush,
  dispatchSystemNotification,
  enableBackgroundWebPush,
  getExistingPushSubscription,
  getNotificationPermission,
  isBackgroundPushSupported,
  loadNotificationPrefs,
  requestBrowserNotificationPermission,
  saveNotificationPrefs,
  sendBackgroundPushTest,
  syncBackgroundPushRoom,
  type NotificationEventType,
  type NotificationPrefs,
} from '../services/studyRoomNotifications';
import {
  buildRoomInviteLink,
  buildWhatsAppShareUrl,
  createStudyRoom,
  ensureMemberJoined,
  finishRoomQuiz,
  joinPublicRoom,
  joinRoomByCode,
  launchRoomQuiz,
  leaveRoomCleanly,
  normalizeRoomCode,
  removeRoomMember,
  submitRoomQuiz,
  subscribeIncomingDmAlerts,
  subscribeMyHostedRooms,
  subscribePublicRooms,
  subscribeQuizSubmissions,
  subscribeRoomBundle,
  subscribeRoomStatuses,
  toggleMemberHand,
  toggleMemberMute,
  toggleMemberRole,
  updateMemberPresence,
  updateRoomMeta,
  type BoardBackgroundAsset,
  type QuizDifficulty,
  type QuizSubmission,
  type RoomMember,
  type RoomMessage,
  type RoomQuiz,
  type RoomQuizQuestion,
  type RoomStatus,
  type StudyRoom,
  type WhiteboardStroke,
} from '../services/studyRoomFirestoreService';

const PENDING_ROOM_CODE_KEY = 'sciverse_pending_room_code';
const ACTIVE_ROOM_ID_KEY = 'sciverse_active_study_room_id';
const ONLINE_WINDOW_MS = 240_000;

function readSavedActiveRoomId(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = (params.get('roomId') || '').trim();
    if (/^[a-zA-Z0-9_-]{4,128}$/.test(fromUrl)) return fromUrl;
  } catch {
    // ignore
  }
  try {
    const fromStorage = (localStorage.getItem(ACTIVE_ROOM_ID_KEY) || '').trim();
    if (/^[a-zA-Z0-9_-]{4,128}$/.test(fromStorage)) return fromStorage;
  } catch {
    // ignore
  }
  return null;
}

function persistActiveRoomId(roomId: string | null): void {
  try {
    if (roomId) {
      localStorage.setItem(ACTIVE_ROOM_ID_KEY, roomId);
    } else {
      localStorage.removeItem(ACTIVE_ROOM_ID_KEY);
    }
  } catch {
    // ignore
  }
  try {
    const url = new URL(window.location.href);
    if (roomId) {
      url.searchParams.set('tab', 'study_rooms');
      url.searchParams.set('roomId', roomId);
    } else {
      url.searchParams.delete('roomId');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

function formatTimerMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const CollaborativeStudyRoomView: React.FC = () => {
  const { user, loading: authLoading, signInWithGoogle, signOut, getIdToken } = useAuth();
  const [authError, setAuthError] = useState<string>('');

  // Lobby state
  const [publicRooms, setPublicRooms] = useState<StudyRoom[]>([]);
  const [myRooms, setMyRooms] = useState<StudyRoom[]>([]);
  const [roomTitle, setRoomTitle] = useState<string>('');
  const [roomSubject, setRoomSubject] = useState<string>('Mathematics');
  const [roomDesc, setRoomDesc] = useState<string>('');
  const [roomVisibility, setRoomVisibility] = useState<'public' | 'private'>('public');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [lobbyBusy, setLobbyBusy] = useState<boolean>(false);
  const [lobbyError, setLobbyError] = useState<string>('');

  // Active Room state (initialized from URL/localStorage so reloads never kick you out)
  const [activeRoomId, setActiveRoomId] = useState<string | null>(() => readSavedActiveRoomId());
  const [activeRoom, setActiveRoom] = useState<StudyRoom | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [statuses, setStatuses] = useState<RoomStatus[]>([]);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([]);
  const [boardBg, setBoardBg] = useState<BoardBackgroundAsset | null>(null);
  const [codeCopied, setCodeCopied] = useState<boolean>(false);
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const [roomStageTab, setRoomStageTab] = useState<'board' | 'chat' | 'quiz'>('board');
  const [roomError, setRoomError] = useState<string>('');
  const [chatError, setChatError] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [syncNonce, setSyncNonce] = useState<number>(0);
  const [leavingRoom, setLeavingRoom] = useState<boolean>(false);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [activeDmPeer, setActiveDmPeer] = useState<RoomMember | null>(null);

  // Free browser / in-app Notifications state
  const [notifyPrefs, setNotifyPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [notifyPermission, setNotifyPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [bgPushSupported] = useState<boolean>(() => isBackgroundPushSupported());
  const [bgPushEnabled, setBgPushEnabled] = useState<boolean>(false);
  const [bgPushBusy, setBgPushBusy] = useState<boolean>(false);
  const [bgPushStatusMsg, setBgPushStatusMsg] = useState<string>('');
  const [toastAlert, setToastAlert] = useState<{
    id: number;
    title: string;
    body: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const notifyPrefsRef = useRef(notifyPrefs);
  const roomStageTabRef = useRef(roomStageTab);
  const activeDmPeerRef = useRef<RoomMember | null>(activeDmPeer);
  const membersRef = useRef<RoomMember[]>(members);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const msgsInitializedRoomRef = useRef<string | null>(null);
  const seenQuizIdsRef = useRef<Set<string>>(new Set());
  const quizzesInitializedRoomRef = useRef<string | null>(null);
  const raisedHandsRef = useRef<Set<string>>(new Set());
  const handsInitializedRoomRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    notifyPrefsRef.current = notifyPrefs;
  }, [notifyPrefs]);
  useEffect(() => {
    roomStageTabRef.current = roomStageTab;
  }, [roomStageTab]);
  useEffect(() => {
    activeDmPeerRef.current = activeDmPeer;
  }, [activeDmPeer]);
  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  // Quiz Battle state
  const [quizzes, setQuizzes] = useState<RoomQuiz[]>([]);
  const [submissions, setSubmissions] = useState<QuizSubmission[]>([]);
  const [quizSubject, setQuizSubject] = useState<string>('Mathematics');
  const [quizTopic, setQuizTopic] = useState<string>('Quadratic Equations & Calculus');
  const [quizDifficulty, setQuizDifficulty] = useState<QuizDifficulty>('Medium');
  const [quizTotalLimitSec, setQuizTotalLimitSec] = useState<number>(300);
  const [quizCount, setQuizCount] = useState<number>(5);
  const [quizBusy, setQuizBusy] = useState<boolean>(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [quizStartedAt, setQuizStartedAt] = useState<number>(Date.now());
  const [quizElapsedSec, setQuizElapsedSec] = useState<number>(0);
  const [reviewWrongOnly, setReviewWrongOnly] = useState<boolean>(false);
  const autoSubmittedQuizIdRef = useRef<string | null>(null);
  const autoJoinHandledRef = useRef<boolean>(false);
  const autoRejoinAttemptedRef = useRef<string>('');

  const enterRoom = useCallback((roomId: string | null) => {
    persistActiveRoomId(roomId);
    setActiveDmPeer(null);
    setToastAlert(null);
    setRoomError('');
    setChatError('');
    setUnreadChatCount(0);
    setChatLoading(Boolean(roomId));
    autoRejoinAttemptedRef.current = '';
    seenMsgIdsRef.current.clear();
    msgsInitializedRoomRef.current = null;
    seenQuizIdsRef.current.clear();
    quizzesInitializedRoomRef.current = null;
    raisedHandsRef.current.clear();
    handsInitializedRoomRef.current = null;
    setActiveRoomId(roomId);
  }, []);

  const handleRetryRoomSync = useCallback(() => {
    setRoomError('');
    setChatError('');
    setChatLoading(true);
    autoRejoinAttemptedRef.current = '';
    setSyncNonce((n) => n + 1);
  }, []);

  const showToastAlert = useCallback(
    (payload: { title: string; body: string; actionLabel?: string; onAction?: () => void }) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToastAlert({ id: Date.now(), ...payload });
      toastTimerRef.current = window.setTimeout(() => {
        setToastAlert(null);
      }, 5500);
    },
    []
  );

  const pushRoomAlert = useCallback(
    (opts: {
      type: NotificationEventType;
      title: string;
      body: string;
      tag: string;
      actionLabel?: string;
      onAction?: () => void;
      force?: boolean;
    }) => {
      const prefs = notifyPrefsRef.current;
      if (!opts.force) {
        if (!prefs.enabled) return;
        if ((opts.type === 'group_chat' || opts.type === 'voice_note') && !prefs.groupChat) return;
        if (opts.type === 'dm' && !prefs.dms) return;
        if (opts.type === 'quiz' && !prefs.quizBattles) return;
        if (opts.type === 'hand_raise' && !prefs.handRaises) return;
      }

      const isVisible = typeof document !== 'undefined' && document.visibilityState === 'visible';
      if (isVisible) {
        showToastAlert({
          title: opts.title,
          body: opts.body,
          actionLabel: opts.actionLabel,
          onAction: opts.onAction,
        });
      }

      const targetUrl = activeRoomId
        ? `/?tab=study_rooms&roomId=${encodeURIComponent(activeRoomId)}`
        : '/?tab=study_rooms';

      void dispatchSystemNotification({
        title: opts.title,
        body: opts.body,
        tag: opts.tag,
        url: targetUrl,
        type: opts.type,
        playSound: prefs.sound,
        onFallbackClick: opts.onAction,
      });
    },
    [activeRoomId, showToastAlert]
  );

  const handleUpdateNotifyPrefs = useCallback((next: NotificationPrefs) => {
    setNotifyPrefs(next);
    saveNotificationPrefs(next);
  }, []);

  const handleRequestNotifyPermission = useCallback(async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifyPermission(res);
    if (res === 'granted') {
      const updated = { ...notifyPrefsRef.current, enabled: true };
      setNotifyPrefs(updated);
      saveNotificationPrefs(updated);
      void dispatchSystemNotification({
        title: 'SciVerse Alerts Enabled',
        body: 'You will get free alerts for DMs, voice notes, group chat, and Quiz Battles.',
        tag: 'sciverse-enabled',
        url: activeRoomId ? `/?tab=study_rooms&roomId=${encodeURIComponent(activeRoomId)}` : '/?tab=study_rooms',
        type: 'quiz',
        playSound: updated.sound,
      });
    }
  }, [activeRoomId]);

  const getFreshIdToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    try {
      return await getIdToken();
    } catch {
      return null;
    }
  }, [user, getIdToken]);

  // Check existing background push subscription and keep active room synced
  useEffect(() => {
    let cancelled = false;
    void getExistingPushSubscription().then(async (sub) => {
      if (cancelled) return;
      const active = Boolean(sub);
      setBgPushEnabled(active);
      if (active && activeRoomId && user) {
        const token = await getFreshIdToken();
        if (token && !cancelled) {
          void syncBackgroundPushRoom(getApiBaseUrl(), token, activeRoomId);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeRoomId, user, getFreshIdToken]);

  const handleEnableBgPush = useCallback(async () => {
    if (bgPushBusy) return;
    setBgPushBusy(true);
    setBgPushStatusMsg('');
    try {
      const token = await getFreshIdToken();
      if (!token) {
        setBgPushStatusMsg('Please sign in with Google first.');
        return;
      }
      const res = await enableBackgroundWebPush(getApiBaseUrl(), token, activeRoomId);
      setNotifyPermission(getNotificationPermission());
      if (res.ok) {
        setBgPushEnabled(true);
        const updated = { ...notifyPrefsRef.current, enabled: true };
        setNotifyPrefs(updated);
        saveNotificationPrefs(updated);
        setBgPushStatusMsg(
          res.persistentKeysConfigured
            ? 'Enabled! Works even when the app is completely closed.'
            : 'Enabled for this session! Save VAPID keys in Secrets to keep it permanent across server restarts.'
        );
      } else {
        setBgPushStatusMsg(res.error || 'Could not enable background push.');
      }
    } finally {
      setBgPushBusy(false);
    }
  }, [bgPushBusy, getFreshIdToken, activeRoomId]);

  const handleDisableBgPush = useCallback(async () => {
    if (bgPushBusy) return;
    setBgPushBusy(true);
    setBgPushStatusMsg('');
    try {
      const token = await getFreshIdToken();
      if (token) {
        await disableBackgroundWebPush(getApiBaseUrl(), token);
      }
      setBgPushEnabled(false);
      setBgPushStatusMsg('Background push turned off for this device.');
    } finally {
      setBgPushBusy(false);
    }
  }, [bgPushBusy, getFreshIdToken]);

  const handleSendBgPushTest = useCallback(async () => {
    if (bgPushBusy) return;
    setBgPushBusy(true);
    setBgPushStatusMsg('');
    try {
      const token = await getFreshIdToken();
      if (!token) {
        setBgPushStatusMsg('Please sign in first.');
        return;
      }
      const res = await sendBackgroundPushTest(getApiBaseUrl(), token, activeRoomId);
      setBgPushStatusMsg(
        res.ok
          ? 'Test push sent! Try switching apps or locking your screen.'
          : res.error || 'Could not send test push.'
      );
    } finally {
      setBgPushBusy(false);
    }
  }, [bgPushBusy, getFreshIdToken, activeRoomId]);

  const handleSendTestAlert = useCallback(async () => {
    pushRoomAlert({
      type: 'quiz',
      title: 'Test Alert from SciVerse',
      body: 'Notifications and alert chimes are working on this device.',
      tag: 'sciverse-test-alert',
      force: true,
    });
  }, [pushRoomAlert]);

  const userIdentity = user
    ? {
        uid: user.uid,
        displayName: user.displayName || user.email?.split('@')[0] || 'Student',
        photoURL: user.photoURL,
      }
    : null;

  // WebRTC Live Voice Room hook
  const voice = useRoomVoice(
    activeRoomId,
    userIdentity ? { uid: userIdentity.uid, displayName: userIdentity.displayName } : null
  );

  // Capture invite link ?roomCode=XXXXXX before auth finishes
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawCode = params.get('roomCode');
      if (rawCode) {
        const clean = normalizeRoomCode(rawCode);
        if (clean.length >= 4) {
          sessionStorage.setItem(PENDING_ROOM_CODE_KEY, clean);
          setJoinCodeInput(clean);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Auto-join pending invite room code as soon as user signs in
  useEffect(() => {
    if (authLoading || !userIdentity || autoJoinHandledRef.current) return;
    let code = '';
    try {
      code = normalizeRoomCode(sessionStorage.getItem(PENDING_ROOM_CODE_KEY) || '');
    } catch {
      code = '';
    }
    if (!code || code.length < 4) return;
    autoJoinHandledRef.current = true;
    try {
      sessionStorage.removeItem(PENDING_ROOM_CODE_KEY);
      const url = new URL(window.location.href);
      if (url.searchParams.has('roomCode')) {
        url.searchParams.delete('roomCode');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore
    }

    setLobbyBusy(true);
    setLobbyError('');
    void joinRoomByCode(code, userIdentity)
      .then(({ roomId }) => {
        enterRoom(roomId);
      })
      .catch((err: any) => {
        setLobbyError(err?.message || `Unable to join room code "${code}".`);
      })
      .finally(() => setLobbyBusy(false));
  }, [authLoading, user?.uid, enterRoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real-time lobby subscriptions (zero polling!)
  useEffect(() => {
    if (authLoading || !user) {
      setPublicRooms([]);
      setMyRooms([]);
      return;
    }
    const unsubPublic = subscribePublicRooms(
      (rooms) => setPublicRooms(rooms),
      (msg) => setLobbyError(msg)
    );
    const unsubMy = subscribeMyHostedRooms(user.uid, (rooms) => setMyRooms(rooms));
    return () => {
      unsubPublic();
      unsubMy();
    };
  }, [authLoading, user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real-time active room bundle subscription:
  // ALWAYS verify/create room membership BEFORE attaching member-gated listeners
  // (prevents permission-denied races on phones that permanently terminate the chat stream).
  useEffect(() => {
    if (authLoading || !user || !activeRoomId) {
      setActiveRoom(null);
      setMembers([]);
      setMessages([]);
      setStatuses([]);
      setStrokes([]);
      setBoardBg(null);
      setQuizzes([]);
      setSubmissions([]);
      setActiveDmPeer(null);
      setChatError('');
      setChatLoading(false);
      setUnreadChatCount(0);
      return;
    }

    let cancelled = false;
    let unsubBundle: (() => void) | null = null;
    let unsubStatuses: (() => void) | null = null;
    setChatLoading(true);
    setChatError('');
    persistActiveRoomId(activeRoomId);

    const identity = {
      uid: user.uid,
      displayName: user.displayName || user.email?.split('@')[0] || 'Student',
      photoURL: user.photoURL,
    };

    const startBundle = () => {
      if (cancelled) return;
      unsubStatuses = subscribeRoomStatuses(activeRoomId, setStatuses);
      unsubBundle = subscribeRoomBundle(activeRoomId, {
        onRoom: (room) => {
          setActiveRoom(room);
          if (room) setRoomError('');
        },
        onMembers: setMembers,
        onMessages: (list) => {
          setMessages(list);
          setChatError('');
          setChatLoading(false);
        },
        onMessagesReady: () => {
          setChatLoading(false);
        },
        onMessagesError: (msg, code) => {
          const normalizedCode = String(code || '').toLowerCase();
          const attemptKey = `${user.uid}:${activeRoomId}`;
          if (normalizedCode === 'permission-denied' && autoRejoinAttemptedRef.current !== attemptKey) {
            autoRejoinAttemptedRef.current = attemptKey;
            void ensureMemberJoined(activeRoomId, identity)
              .then(() => {
                if (!cancelled) setSyncNonce((n) => n + 1);
              })
              .catch(() => {
                if (!cancelled) setChatError(msg);
              });
            return;
          }
          setChatError(msg);
          setChatLoading(false);
        },
        onStrokes: setStrokes,
        onBackground: setBoardBg,
        onQuizzes: setQuizzes,
        onError: (msg, code) => {
          setRoomError(msg);
          if (code === 'not-found') {
            enterRoom(null);
          }
        },
      });
    };

    void ensureMemberJoined(activeRoomId, identity)
      .then(() => {
        startBundle();
      })
      .catch((err: any) => {
        if (cancelled) return;
        const code = String(err?.code || '').toLowerCase();
        if (code === 'permission-denied') {
          const msg =
            'You do not have access to this private room yet. Go back and join using its 6-character invite code.';
          setRoomError(msg);
          setChatError(msg);
          setChatLoading(false);
          return;
        }
        if (code === 'unauthenticated') {
          const msg = 'Your sign-in session expired. Please sign in with Google again.';
          setRoomError(msg);
          setChatError(msg);
          setChatLoading(false);
          return;
        }
        // Offline or slow mobile connection: still attach listeners so cached messages show up immediately
        startBundle();
      });

    return () => {
      cancelled = true;
      if (unsubBundle) unsubBundle();
      if (unsubStatuses) unsubStatuses();
    };
  }, [authLoading, user?.uid, activeRoomId, syncNonce, enterRoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // Presence heartbeat (every 2 min to save daily writes) + wake/reconnect recovery
  useEffect(() => {
    if (!user || !activeRoomId) return;
    let lastPingMs = Date.now();
    void updateMemberPresence(activeRoomId, user.uid, true);

    const pingIfDue = (force = false) => {
      const now = Date.now();
      if (!force && now - lastPingMs < 90_000) return;
      lastPingMs = now;
      void updateMemberPresence(activeRoomId, user.uid, true);
    };

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        pingIfDue(true);
      }
    }, 120_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        pingIfDue(false);
      }
    };

    const onOnline = () => {
      setRoomError('');
      pingIfDue(true);
      setSyncNonce((n) => n + 1);
    };

    const onUnload = () => {
      void updateMemberPresence(activeRoomId, user.uid, false);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onUnload);
      void updateMemberPresence(activeRoomId, user.uid, false);
    };
  }, [user?.uid, activeRoomId]);

  const latestQuiz = quizzes[0] || null;

  // Live submissions listener for latest quiz
  useEffect(() => {
    if (!activeRoomId || !latestQuiz?.id) {
      setSubmissions([]);
      return;
    }
    const unsub = subscribeQuizSubmissions(activeRoomId, latestQuiz.id, setSubmissions);
    return () => unsub();
  }, [activeRoomId, latestQuiz?.id]);

  // Reset quiz answer state when a new quiz starts
  useEffect(() => {
    if (!latestQuiz) return;
    setQuizAnswers({});
    setQuizStartedAt(Date.now());
    setQuizElapsedSec(0);
    setReviewWrongOnly(false);
    autoSubmittedQuizIdRef.current = null;
  }, [latestQuiz?.id]);

  const mySubmission = submissions.find((s) => s.uid === user?.uid) || null;
  const myMember = members.find((m) => m.uid === user?.uid);
  const isOwner = Boolean(user && activeRoom && activeRoom.ownerId === user.uid);
  const isMod = Boolean(isOwner || myMember?.role === 'moderator');
  const isMuted = Boolean(myMember?.muted && !isOwner);
  const myHandRaised = Boolean(myMember?.handRaised);
  const onlineCount = members.filter(
    (m) => m.online && Date.now() - m.lastSeenMs < ONLINE_WINDOW_MS
  ).length;

  // Cleanup toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Stable key of up to 3 online peers (excludes currently open DM to avoid duplicate streams)
  const dmPeerUidsKey = members
    .filter((m) => m.uid !== user?.uid && m.uid !== activeDmPeer?.uid)
    .sort((a, b) => Number(b.online) - Number(a.online))
    .slice(0, 3)
    .map((m) => m.uid)
    .sort()
    .join(',');

  // Live alerts for incoming private 1-to-1 DMs & DM voice notes
  useEffect(() => {
    if (!activeRoomId || !user?.uid || !dmPeerUidsKey) return;
    const peerUids = dmPeerUidsKey.split(',').filter(Boolean);
    const unsub = subscribeIncomingDmAlerts(activeRoomId, user.uid, peerUids, (dm) => {
      const isVisibleHere =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        roomStageTabRef.current === 'chat' &&
        activeDmPeerRef.current?.uid === dm.authorId;
      if (isVisibleHere) return;

      const body = dm.audioDataUrl
        ? 'Sent you a voice note'
        : dm.imageDataUrl
        ? 'Sent you a photo'
        : dm.videoUrl
        ? 'Sent you a video link'
        : dm.content || 'Sent you a private message';

      const openPeerDm = () => {
        const found = membersRef.current.find((m) => m.uid === dm.authorId);
        if (found) {
          setActiveDmPeer(found);
          setRoomStageTab('chat');
        }
      };

      pushRoomAlert({
        type: 'dm',
        title: `DM from ${dm.authorName}`,
        body,
        tag: `sciverse-dm-${dm.authorId}`,
        actionLabel: 'Open DM',
        onAction: openPeerDm,
      });
    });
    return () => unsub();
  }, [activeRoomId, user?.uid, dmPeerUidsKey, pushRoomAlert]);

  // Live alerts for new Group Chat messages & voice notes
  useEffect(() => {
    if (!activeRoomId || !user?.uid) return;
    if (msgsInitializedRoomRef.current !== activeRoomId) {
      if (messages.length > 0 || activeRoom) {
        messages.forEach((m) => seenMsgIdsRef.current.add(m.id));
        msgsInitializedRoomRef.current = activeRoomId;
      }
      return;
    }
    const newMsgs = messages.filter((m) => !seenMsgIdsRef.current.has(m.id));
    if (newMsgs.length === 0) return;
    newMsgs.forEach((m) => seenMsgIdsRef.current.add(m.id));

    const latestFromOther = [...newMsgs].reverse().find((m) => m.authorId !== user.uid);
    if (!latestFromOther) return;

    const viewingGroupChat =
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      roomStageTabRef.current === 'chat' &&
      !activeDmPeerRef.current;
    if (viewingGroupChat) return;

    const othersCount = newMsgs.filter((m) => m.authorId !== user.uid).length;
    if (othersCount > 0 && (roomStageTabRef.current !== 'chat' || activeDmPeerRef.current)) {
      setUnreadChatCount((c) => c + othersCount);
    }

    const isVoice = Boolean(latestFromOther.audioDataUrl);
    const body = isVoice
      ? 'Sent a voice note'
      : latestFromOther.imageDataUrl
      ? 'Shared a photo'
      : latestFromOther.videoChunkCount || latestFromOther.videoUrl
      ? 'Shared a video'
      : latestFromOther.content || 'New message in room chat';

    pushRoomAlert({
      type: isVoice ? 'voice_note' : 'group_chat',
      title: `${latestFromOther.authorName} · Study Room`,
      body,
      tag: `sciverse-chat-${activeRoomId}`,
      actionLabel: 'Open Chat',
      onAction: () => {
        setActiveDmPeer(null);
        setRoomStageTab('chat');
      },
    });
  }, [activeRoomId, activeRoom, messages, user?.uid, pushRoomAlert]);

  // Live alerts for newly launched AI Quiz Battles
  useEffect(() => {
    if (!activeRoomId || !user?.uid) return;
    if (quizzesInitializedRoomRef.current !== activeRoomId) {
      if (quizzes.length > 0 || activeRoom) {
        quizzes.forEach((q) => seenQuizIdsRef.current.add(q.id));
        quizzesInitializedRoomRef.current = activeRoomId;
      }
      return;
    }
    const newQuizzes = quizzes.filter((q) => !seenQuizIdsRef.current.has(q.id));
    if (newQuizzes.length === 0) return;
    newQuizzes.forEach((q) => seenQuizIdsRef.current.add(q.id));

    const latestActive = newQuizzes.find((q) => q.status === 'active' && q.authorId !== user.uid);
    if (!latestActive) return;

    const limitLabel = latestActive.totalTimeLimitSec
      ? ` (${formatTimerMmSs(latestActive.totalTimeLimitSec)} limit)`
      : '';

    pushRoomAlert({
      type: 'quiz',
      title: 'AI Quiz Battle Started!',
      body: `${latestActive.subject}: ${latestActive.topic}${limitLabel}`,
      tag: `sciverse-quiz-${latestActive.id}`,
      actionLabel: 'Join Quiz',
      onAction: () => setRoomStageTab('quiz'),
    });
  }, [activeRoomId, activeRoom, quizzes, user?.uid, pushRoomAlert]);

  // Live alerts for Raised Hands (Host & Moderators only)
  useEffect(() => {
    if (!activeRoomId || !user?.uid || !isMod) return;
    const currentRaised = new Set(
      members.filter((m) => m.handRaised && m.uid !== user.uid).map((m) => m.uid)
    );
    if (handsInitializedRoomRef.current !== activeRoomId) {
      if (members.length > 0) {
        raisedHandsRef.current = currentRaised;
        handsInitializedRoomRef.current = activeRoomId;
      }
      return;
    }
    const newlyRaised = members.filter(
      (m) => m.handRaised && m.uid !== user.uid && !raisedHandsRef.current.has(m.uid)
    );
    raisedHandsRef.current = currentRaised;
    if (newlyRaised.length === 0) return;

    const who = newlyRaised[0];
    pushRoomAlert({
      type: 'hand_raise',
      title: 'Hand Raised',
      body: `${who.displayName} has a question in the room.`,
      tag: `sciverse-hand-${who.uid}`,
    });
  }, [activeRoomId, user?.uid, isMod, members, pushRoomAlert]);

  const submitQuizAnswers = useCallback(
    async (answersMap: Record<number, string>) => {
      if (!userIdentity || !activeRoom || !latestQuiz || latestQuiz.status !== 'active' || isMuted || mySubmission) {
        return;
      }
      setRoomError('');
      const answers = latestQuiz.questions.map((_, idx) => (answersMap[idx] || '-').slice(0, 2));
      const timeTakenSec = Math.max(1, Math.round((Date.now() - quizStartedAt) / 1000));
      try {
        await submitRoomQuiz(activeRoom.id, latestQuiz, userIdentity, answers, timeTakenSec);
      } catch (err: any) {
        setRoomError(err?.message || 'Failed to submit quiz answers.');
      }
    },
    [userIdentity, activeRoom, latestQuiz, isMuted, mySubmission, quizStartedAt]
  );

  // Live Quiz Battle elapsed / countdown timer with auto-submit
  useEffect(() => {
    if (!latestQuiz || latestQuiz.status !== 'active' || mySubmission) return;
    const totalLimitSec =
      (latestQuiz.totalTimeLimitSec || 0) > 0
        ? latestQuiz.totalTimeLimitSec!
        : latestQuiz.secondsPerQuestion > 0
        ? latestQuiz.secondsPerQuestion * latestQuiz.questions.length
        : 0;

    const id = window.setInterval(() => {
      const elapsed = Math.max(0, Math.round((Date.now() - quizStartedAt) / 1000));
      setQuizElapsedSec(elapsed);
      if (
        totalLimitSec > 0 &&
        elapsed >= totalLimitSec &&
        autoSubmittedQuizIdRef.current !== latestQuiz.id
      ) {
        autoSubmittedQuizIdRef.current = latestQuiz.id;
        void submitQuizAnswers(quizAnswers);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [latestQuiz, mySubmission, quizStartedAt, quizAnswers, submitQuizAnswers]);

  const handleGoogleLogin = async () => {
    setAuthError('');
    const { error } = await signInWithGoogle();
    if (error) setAuthError(error);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userIdentity || !roomTitle.trim() || lobbyBusy) return;
    setLobbyBusy(true);
    setLobbyError('');
    try {
      const room = await createStudyRoom(userIdentity, {
        title: roomTitle,
        subject: roomSubject,
        description: roomDesc,
        visibility: roomVisibility,
      });
      setRoomTitle('');
      setRoomDesc('');
      setRoomError('');
      enterRoom(room.id);
    } catch (err: any) {
      setLobbyError(err?.message || 'Failed to create study room.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleJoinPublicRoom = async (room: StudyRoom) => {
    if (!userIdentity || lobbyBusy) return;
    setLobbyBusy(true);
    setLobbyError('');
    try {
      const id = await joinPublicRoom(room, userIdentity);
      setRoomError('');
      enterRoom(id);
    } catch (err: any) {
      setLobbyError(err?.message || 'Could not join room.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userIdentity || lobbyBusy) return;
    const code = normalizeRoomCode(joinCodeInput);
    if (code.length < 4) return;
    setLobbyBusy(true);
    setLobbyError('');
    try {
      const { roomId } = await joinRoomByCode(code, userIdentity);
      setJoinCodeInput('');
      setRoomError('');
      enterRoom(roomId);
    } catch (err: any) {
      setLobbyError(err?.message || 'Unable to join room with that code.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (leavingRoom) return;
    setLeavingRoom(true);
    try {
      if (voice.inVoice) {
        await voice.leaveVoice();
      }
      if (activeRoomId && user?.uid) {
        const ownerFlag = Boolean(activeRoom && activeRoom.ownerId === user.uid);
        await leaveRoomCleanly(activeRoomId, user.uid, ownerFlag);
      }
    } catch {
      // always allow leaving cleanly to the lobby
    } finally {
      setLeavingRoom(false);
      setRoomError('');
      enterRoom(null);
    }
  };

  const handleCopyCode = async () => {
    if (!activeRoom) return;
    try {
      await navigator.clipboard.writeText(activeRoom.roomCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopyInviteLink = async () => {
    if (!activeRoom) return;
    try {
      await navigator.clipboard.writeText(buildRoomInviteLink(activeRoom.roomCode));
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleLaunchQuiz = async (opts?: {
    subject?: string;
    topic?: string;
    difficulty?: QuizDifficulty;
    totalTimeLimitSec?: number;
    count?: number;
  }) => {
    if (!userIdentity || !activeRoom || !isMod || quizBusy || activeRoom.status === 'closed') return;
    setQuizBusy(true);
    setRoomError('');

    const subject = opts?.subject || quizSubject;
    const topic = (opts?.topic ?? quizTopic).trim() || subject;
    const difficulty = opts?.difficulty || quizDifficulty;
    const count = Math.min(Math.max(opts?.count ?? quizCount, 5), 10);
    const totalTimeLimitSec = Math.min(
      Math.max(opts?.totalTimeLimitSec ?? quizTotalLimitSec, 60),
      3600
    );
    const secPerQ = Math.min(180, Math.max(10, Math.round(totalTimeLimitSec / count)));

    let normalizedQuestions: RoomQuizQuestion[] = [];
    let generatedByAi = false;
    try {
      const resp = await fetch(buildApiUrl('/api/solve'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_questions',
          subject,
          topic,
          exam: 'JAMB/WAEC',
          difficulty,
          count,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const rawList = Array.isArray(data?.questions) ? data.questions : [];
        normalizedQuestions = rawList.slice(0, count).map((q: any, idx: number) => ({
          id: String(q.id || `q_${idx + 1}`).slice(0, 40),
          question: String(q.question || '').slice(0, 780),
          optionA: String(q.options?.A || 'Option A').slice(0, 200),
          optionB: String(q.options?.B || 'Option B').slice(0, 200),
          optionC: String(q.options?.C || 'Option C').slice(0, 200),
          optionD: String(q.options?.D || 'Option D').slice(0, 200),
          correctAnswer: ['A', 'B', 'C', 'D'].includes(String(q.correctAnswer).toUpperCase())
            ? String(q.correctAnswer).toUpperCase()
            : 'A',
          explanation: String(q.explanation || 'Review step-by-step substitution.').slice(0, 450),
        }));
        if (normalizedQuestions.length > 0) {
          generatedByAi = true;
        }
      }
    } catch {
      // deterministic fallback below
    }

    if (normalizedQuestions.length === 0) {
      normalizedQuestions = Array.from({ length: count }, (_, idx) => {
        const g = generateProceduralQuestion(
          subject,
          topic,
          'JAMB/UTME',
          'SS3',
          difficulty,
          idx + Math.floor(Math.random() * 100)
        );
        return {
          id: `pq_${idx + 1}`,
          question: String(g.question).slice(0, 780),
          optionA: String(g.options.A).slice(0, 200),
          optionB: String(g.options.B).slice(0, 200),
          optionC: String(g.options.C).slice(0, 200),
          optionD: String(g.options.D).slice(0, 200),
          correctAnswer: g.correctAnswer,
          explanation: String(g.explanation || 'Solved deterministically.').slice(0, 450),
        };
      });
    }

    try {
      await launchRoomQuiz(activeRoom.id, userIdentity, {
        subject,
        topic,
        difficulty,
        secondsPerQuestion: secPerQ,
        totalTimeLimitSec,
        generatedByAi,
        questions: normalizedQuestions,
      });
      dispatchRoomBackgroundPush(getApiBaseUrl(), getFreshIdToken, {
        roomId: activeRoom.id,
        title: 'AI Quiz Battle Started!',
        body: `${subject}: ${topic} (${formatTimerMmSs(totalTimeLimitSec)} limit)`,
        tag: `sciverse-quiz-${activeRoom.id}`,
      });
      setRoomStageTab('quiz');
    } catch (err: any) {
      setRoomError(err?.message || 'Unable to launch Quiz Battle.');
    } finally {
      setQuizBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-[#22C55E]" />
        <span>Initializing Collaborative Study Session...</span>
      </div>
    );
  }

  if (!user || !userIdentity) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-8 sm:p-10 max-w-xl mx-auto text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#22C55E]/15 border border-[#22C55E]/30 flex items-center justify-center mx-auto text-[#22C55E]">
          <Users className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Collaborative Study Rooms</h2>
          <p className="text-sm text-slate-500 dark:text-[#A1A1AA]">
            Sign in with Google for instant real-time whiteboards, live voice chat, photo homework sharing, Pomodoro sprints, and Quiz Battles.
          </p>
        </div>
        {joinCodeInput && (
          <div className="p-3 rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/10 text-[#16A34A] dark:text-[#4ADE80] text-xs font-medium">
            Invite code <span className="font-mono font-bold">{joinCodeInput}</span> is ready — sign in to join automatically!
          </div>
        )}
        {authError && (
          <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs">
            {authError}
          </div>
        )}
        <button
          type="button"
          onClick={handleGoogleLogin}
          className="px-6 py-3 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>Sign In with Google to Collaborate</span>
        </button>
      </div>
    );
  }

  // Active Room Workspace
  if (activeRoomId && activeRoom) {
    const totalLimitSec =
      latestQuiz && (latestQuiz.totalTimeLimitSec || 0) > 0
        ? latestQuiz.totalTimeLimitSec!
        : latestQuiz && latestQuiz.secondsPerQuestion > 0
        ? latestQuiz.secondsPerQuestion * latestQuiz.questions.length
        : 0;
    const quizRemainingSec = totalLimitSec > 0 ? Math.max(0, totalLimitSec - quizElapsedSec) : 0;

    return (
      <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4">
        {/* Room Header */}
        <section className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-3.5 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-[#A1A1AA] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{activeRoom.subject}</span>
                <span>·</span>
                <span>{activeRoom.visibility === 'private' ? 'Private Room' : 'Public Room'}</span>
                <span>·</span>
                <span>Host: {activeRoom.ownerName}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-[#22C55E] font-medium">
                  <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                  {onlineCount} online
                </span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white truncate">
                {activeRoom.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#27272A] text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer hover:border-[#22C55E]"
              >
                {codeCopied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5 text-[#22C55E]" />}
                <span>{activeRoom.roomCode}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyInviteLink()}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#27272A] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[#22C55E]"
              >
                {linkCopied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Link2 className="w-3.5 h-3.5 text-[#22C55E]" />}
                <span>{linkCopied ? 'Copied!' : 'Invite Link'}</span>
              </button>

              <a
                href={buildWhatsAppShareUrl(activeRoom)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 text-[#15803D] dark:text-[#4ADE80] text-xs font-bold flex items-center gap-1.5 hover:bg-[#25D366]/25"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>

              <StudyRoomNotificationsMenu
                prefs={notifyPrefs}
                permission={notifyPermission}
                bgPushEnabled={bgPushEnabled}
                bgPushSupported={bgPushSupported}
                bgPushBusy={bgPushBusy}
                bgPushStatusMsg={bgPushStatusMsg}
                isMod={isMod}
                onUpdatePrefs={handleUpdateNotifyPrefs}
                onRequestPermission={handleRequestNotifyPermission}
                onEnableBgPush={handleEnableBgPush}
                onDisableBgPush={handleDisableBgPush}
                onSendBgPushTest={handleSendBgPushTest}
                onSendTest={handleSendTestAlert}
              />

              {activeRoom.status === 'active' && (
                <button
                  type="button"
                  onClick={() => {
                    const nextRaised = !myHandRaised;
                    void toggleMemberHand(activeRoom.id, user.uid, nextRaised);
                    if (nextRaised) {
                      const modUids = members
                        .filter((m) => (m.role === 'owner' || m.role === 'moderator') && m.uid !== user.uid)
                        .map((m) => m.uid);
                      if (modUids.length > 0) {
                        dispatchRoomBackgroundPush(getApiBaseUrl(), getFreshIdToken, {
                          roomId: activeRoom.id,
                          recipientUids: modUids,
                          title: 'Hand Raised',
                          body: `${userIdentity.displayName} has a question in ${activeRoom.title}.`,
                          tag: `sciverse-hand-${user.uid}`,
                        });
                      }
                    }
                  }}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    myHandRaised
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-500'
                      : 'border-slate-200 dark:border-[#27272A] hover:border-amber-500/50'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>{myHandRaised ? 'Lower Hand' : 'Raise Hand'}</span>
                </button>
              )}

              {isMod && (
                <button
                  type="button"
                  onClick={() =>
                    void updateRoomMeta(activeRoom.id, {
                      whiteboardLocked: !activeRoom.whiteboardLocked,
                    }).catch((err: any) => setRoomError(err?.message || 'Failed to lock board.'))
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#27272A] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {activeRoom.whiteboardLocked ? (
                    <Lock className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-[#22C55E]" />
                  )}
                  <span>{activeRoom.whiteboardLocked ? 'Unlock' : 'Lock'}</span>
                </button>
              )}

              {isOwner && activeRoom.status === 'active' && (
                <button
                  type="button"
                  onClick={() =>
                    void updateRoomMeta(activeRoom.id, { status: 'closed' }).catch((err: any) =>
                      setRoomError(err?.message || 'Failed to close room.')
                    )
                  }
                  className="px-3 py-2 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-semibold cursor-pointer hover:bg-rose-500/10"
                >
                  Close
                </button>
              )}

              <button
                type="button"
                disabled={leavingRoom}
                onClick={() => void handleLeaveRoom()}
                className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {leavingRoom ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LogOut className="w-3.5 h-3.5" />
                )}
                <span>Leave Room</span>
              </button>
            </div>
          </div>

          {/* Synced Pomodoro Focus Timer */}
          <StudyRoomTimerBar
            roomId={activeRoom.id}
            timer={activeRoom.timer}
            isMod={isMod}
            roomClosed={activeRoom.status === 'closed'}
          />

          {/* Live Voice Room Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] px-3.5 py-2.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Mic className={`w-3.5 h-3.5 ${voice.inVoice ? 'text-[#22C55E]' : 'text-slate-400'}`} />
                  <span>Voice Room</span>
                </span>
                {voice.inVoice && (
                  <span
                    className={`text-[11px] font-medium ${
                      voice.voiceQuality === 'weak'
                        ? 'text-rose-500'
                        : voice.voiceQuality === 'good'
                        ? 'text-amber-500'
                        : 'text-[#22C55E]'
                    }`}
                  >
                    {voice.voiceQuality === 'ready'
                      ? 'Ready · Waiting for others'
                      : voice.voiceQuality === 'connecting'
                      ? 'Connecting...'
                      : voice.voiceQuality === 'weak'
                      ? 'Weak network'
                      : voice.voiceQuality === 'good'
                      ? 'Good audio'
                      : 'HD Voice · Echo Cancel'}
                  </span>
                )}
                {voice.voicePeers.length === 0 ? (
                  <span className="text-slate-500">Nobody talking yet</span>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {voice.voicePeers.map((p) => (
                      <span
                        key={p.uid}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#1A1A20] border border-slate-200 dark:border-[#27272A] text-[11px] font-medium"
                      >
                        {p.muted ? (
                          <MicOff className="w-3 h-3 text-rose-500" />
                        ) : (
                          <Mic className="w-3 h-3 text-[#22C55E]" />
                        )}
                        <span>{p.displayName}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!voice.inVoice ? (
                  <>
                    <button
                      type="button"
                      disabled={voice.joiningVoice || activeRoom.status === 'closed'}
                      onClick={() => void voice.joinVoice()}
                      className="px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-40 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      {voice.joiningVoice ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Mic className="w-3 h-3" />
                      )}
                      <span>Join Voice</span>
                    </button>
                    <button
                      type="button"
                      disabled={voice.joiningVoice || activeRoom.status === 'closed'}
                      onClick={() => void voice.toggleCamera()}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] hover:border-[#22C55E] disabled:opacity-40 text-slate-700 dark:text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Video className="w-3 h-3 text-[#22C55E]" />
                      <span>Video</span>
                    </button>
                    {voice.screenShareSupported ? (
                      <button
                        type="button"
                        disabled={voice.joiningVoice || activeRoom.status === 'closed'}
                        onClick={() => void voice.toggleScreenShare()}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] hover:border-[#22C55E] disabled:opacity-40 text-slate-700 dark:text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Monitor className="w-3 h-3 text-[#22C55E]" />
                        <span>Share Screen</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={voice.joiningVoice || activeRoom.status === 'closed'}
                        onClick={() => void voice.toggleCamera('environment')}
                        title="Phone browsers block screen sharing — this opens your back camera to share your notebook"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] hover:border-[#22C55E] disabled:opacity-40 text-slate-700 dark:text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <SwitchCamera className="w-3 h-3 text-[#22C55E]" />
                        <span>Show Notebook</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {voice.pushToTalkMode ? (
                      <button
                        type="button"
                        onPointerDown={() => void voice.setMicMutedState(false)}
                        onPointerUp={() => void voice.setMicMutedState(true)}
                        onPointerLeave={() => void voice.setMicMutedState(true)}
                        className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer select-none ${
                          !voice.micMuted
                            ? 'border-[#22C55E] bg-[#22C55E] text-white'
                            : 'border-amber-500/50 bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {voice.micMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                        <span>{voice.micMuted ? 'Hold to Talk' : 'Talking...'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void voice.toggleMicMute()}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                          voice.micMuted
                            ? 'border-amber-500/50 bg-amber-500/15 text-amber-500'
                            : 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]'
                        }`}
                      >
                        {voice.micMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                        <span>{voice.micMuted ? 'Unmute' : 'Mic Live'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void voice.toggleCamera()}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                        voice.cameraOn
                          ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]'
                          : 'border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-300'
                      }`}
                    >
                      {voice.cameraOn ? <VideoOff className="w-3 h-3" /> : <Video className="w-3 h-3" />}
                      <span>{voice.cameraOn ? 'Stop Video' : 'Video'}</span>
                    </button>
                    {voice.cameraOn && (
                      <button
                        type="button"
                        onClick={() => void voice.flipCamera()}
                        title="Switch front/back camera"
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <SwitchCamera className="w-3 h-3" />
                        <span className="hidden sm:inline">Flip</span>
                      </button>
                    )}
                    {voice.screenShareSupported ? (
                      <button
                        type="button"
                        onClick={() => void voice.toggleScreenShare()}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                          voice.screenSharing
                            ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]'
                            : 'border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-300'
                        }`}
                      >
                        {voice.screenSharing ? <MonitorOff className="w-3 h-3" /> : <Monitor className="w-3 h-3" />}
                        <span>{voice.screenSharing ? 'Stop Share' : 'Share Screen'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void voice.toggleCamera('environment')}
                        title="Phone browsers block screen sharing — use back camera to share your notebook"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <SwitchCamera className="w-3 h-3 text-[#22C55E]" />
                        <span>Show Notebook</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void voice.toggleEchoShield()}
                      title="Anti-Echo Shield: stops speaker echo & room noise automatically (turn off if wearing earphones)"
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                        voice.echoShield
                          ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]'
                          : 'border-slate-200 dark:border-[#27272A] text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      <Shield className="w-3 h-3" />
                      <span>{voice.echoShield ? 'Echo Shield' : 'Headphones'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void voice.togglePushToTalkMode()}
                      title="Toggle Push-to-Talk (zero echo guaranteed)"
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        voice.pushToTalkMode
                          ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]'
                          : 'border-slate-200 dark:border-[#27272A] text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {voice.pushToTalkMode ? 'PTT On' : 'PTT Off'}
                    </button>
                    <button
                      type="button"
                      onClick={voice.toggleSpeakerMute}
                      title={voice.speakerMuted ? 'Unmute room audio' : 'Mute room audio'}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                        voice.speakerMuted
                          ? 'border-rose-500/50 bg-rose-500/15 text-rose-500'
                          : 'border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-300'
                      }`}
                    >
                      {voice.speakerMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                      <span>{voice.speakerMuted ? 'Speaker Off' : 'Speaker On'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void voice.leaveVoice()}
                      className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <PhoneOff className="w-3 h-3" />
                      <span>Leave</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {voice.inVoice && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-[#27272A]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] text-slate-500 shrink-0">Mic level</span>
                  <div className="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-[#27272A] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${
                        voice.micMuted || voice.echoDucking
                          ? 'bg-slate-400'
                          : voice.micLevel > 75
                          ? 'bg-amber-500'
                          : 'bg-[#22C55E]'
                      }`}
                      style={{ width: `${voice.micMuted || voice.echoDucking ? 0 : voice.micLevel}%` }}
                    />
                  </div>
                  {voice.audioDevices.length > 1 && (
                    <select
                      value={voice.selectedDeviceId}
                      onChange={(e) => void voice.switchMicDevice(e.target.value)}
                      className="rounded-md border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#1A1A20] px-2 py-0.5 text-[11px] max-w-[200px] truncate"
                      title="Choose microphone"
                    >
                      {voice.audioDevices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <span className="text-[11px] text-slate-500">
                  {voice.pushToTalkMode
                    ? 'Hold Spacebar or "Hold to Talk" to speak.'
                    : voice.echoDucking
                    ? 'Echo Shield muted speaker feedback.'
                    : !voice.echoCancellationActive
                    ? 'Browser echo cancel off — use earphones or PTT.'
                    : voice.echoShield
                    ? 'Echo Shield active (auto-mutes feedback).'
                    : 'Headphones mode — full duplex audio.'}
                </span>
              </div>
            )}
          </div>

          <StudyRoomVideoGrid
            localStream={voice.localVideoStream}
            localDisplayName={userIdentity.displayName}
            localCameraOn={voice.cameraOn}
            localScreenSharing={voice.screenSharing}
            localFacingMode={voice.facingMode}
            remoteVideos={voice.remoteVideos}
          />

          {voice.audioBlocked && (
            <div className="p-2.5 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/15 text-slate-900 dark:text-white text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                <Volume2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                <span>Your browser paused incoming call audio. Tap to hear everyone clearly.</span>
              </span>
              <button
                type="button"
                onClick={voice.enableRemoteAudio}
                className="px-3 py-1 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white text-[11px] font-bold cursor-pointer"
              >
                Enable Sound
              </button>
            </div>
          )}

          {voice.voiceError && (
            <div className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{voice.voiceError}</span>
              </span>
              {voice.screenShareBlockedByFrame && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Full Tab</span>
                </a>
              )}
            </div>
          )}
        </section>

        {roomError && (
          <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{roomError}</span>
            </span>
            <button
              type="button"
              onClick={handleRetryRoomSync}
              className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              Retry Sync
            </button>
          </div>
        )}

        {/* 24-Hour Study Status Strip (WhatsApp-style Stories) */}
        <section className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Study Statuses (24h)
            </span>
            <span className="text-[10px] text-slate-400">
              {statuses.length > 0 ? `${statuses.length} active` : 'Share an update'}
            </span>
          </div>
          <StudyRoomStatuses
            roomId={activeRoom.id}
            user={userIdentity}
            statuses={statuses}
            members={members}
            isMod={isMod}
            isMuted={isMuted}
            roomClosed={activeRoom.status === 'closed'}
            onReplyInDm={(peer) => {
              setActiveDmPeer(peer);
              setRoomStageTab('chat');
            }}
          />
        </section>

        <StudyRoomWorkspace
          roomId={activeRoom.id}
          userId={user.uid}
          canModerate={isMod}
          roomClosed={activeRoom.status === 'closed'}
          onHostVideo={() => void voice.toggleCamera()}
          onHostScreenShare={() => void voice.toggleScreenShare()}
        />

        {/* Mobile/Tablet Stage Switcher (gives Chat its own roomy WhatsApp-style view) */}
        <div className="xl:hidden flex items-center justify-between gap-2">
          <div className="inline-flex w-full rounded-xl bg-white dark:bg-[#0A0A0A] p-1 border border-slate-200 dark:border-[#27272A]">
            <button
              type="button"
              onClick={() => setRoomStageTab('board')}
              className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                roomStageTab === 'board'
                  ? 'bg-[#22C55E] text-white'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Board</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRoomStageTab('chat');
                setUnreadChatCount(0);
              }}
              className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                roomStageTab === 'chat'
                  ? 'bg-[#22C55E] text-white'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="truncate">
                {activeDmPeer ? `DM: ${activeDmPeer.displayName.split(' ')[0]}` : `Chat (${messages.length})`}
              </span>
              {unreadChatCount > 0 && roomStageTab !== 'chat' && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-mono leading-none shrink-0">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setRoomStageTab('quiz')}
              className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                roomStageTab === 'quiz'
                  ? 'bg-[#22C55E] text-white'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Quiz{latestQuiz?.status === 'active' ? ' •' : ''}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start w-full max-w-full min-w-0">
          {/* Left Workspace: Upgraded Whiteboard OR Quiz Battle */}
          <div
            className={`xl:col-span-7 min-w-0 w-full max-w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-3.5 sm:p-4 space-y-4 ${
              roomStageTab === 'chat' ? 'hidden xl:block' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#27272A]">
              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#141418] p-1 border border-slate-200 dark:border-[#27272A]">
                <button
                  type="button"
                  onClick={() => setRoomStageTab('board')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    roomStageTab === 'board' || roomStageTab === 'chat'
                      ? 'bg-[#22C55E] text-white'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>Synced Whiteboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRoomStageTab('quiz')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    roomStageTab === 'quiz'
                      ? 'bg-[#22C55E] text-white'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>
                    Quiz Battle{latestQuiz?.status === 'active' ? ' (Live)' : ''}
                  </span>
                </button>
              </div>
              {roomStageTab === 'quiz' && latestQuiz && (
                <div
                  className={`flex items-center gap-1.5 text-xs font-mono font-bold tabular-nums px-2.5 py-1 rounded-lg border ${
                    totalLimitSec > 0 && !mySubmission && latestQuiz.status === 'active' && quizRemainingSec <= 30
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-500'
                      : 'border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] text-slate-700 dark:text-zinc-200'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>
                    {mySubmission
                      ? `Done in ${formatTimerMmSs(mySubmission.timeTakenSec)}`
                      : totalLimitSec > 0
                      ? `${formatTimerMmSs(quizRemainingSec)} left`
                      : formatTimerMmSs(quizElapsedSec)}
                  </span>
                </div>
              )}
            </div>

            {roomStageTab !== 'quiz' ? (
              <StudyRoomWhiteboard
                roomId={activeRoom.id}
                user={userIdentity}
                strokes={strokes}
                background={boardBg}
                isMod={isMod}
                isMuted={isMuted}
                whiteboardLocked={activeRoom.whiteboardLocked}
                roomClosed={activeRoom.status === 'closed'}
                onError={setRoomError}
              />
            ) : (
              <div className="space-y-4">
                {isMod && activeRoom.status === 'active' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleLaunchQuiz();
                    }}
                    className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-[#22C55E]" />
                        <span>Launch AI Quiz Battle</span>
                      </span>
                      {latestQuiz?.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void finishRoomQuiz(activeRoom.id, latestQuiz.id)}
                          className="text-[11px] font-bold text-amber-500 hover:underline cursor-pointer"
                        >
                          End Current Round
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      AI generates fresh questions. Set the total time limit — players can submit early, and the highest score wins.
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
                      <select
                        value={quizSubject}
                        onChange={(e) => setQuizSubject(e.target.value)}
                        className="col-span-1 sm:col-span-3 rounded-xl border border-slate-200 dark:border-[#27272A] px-2.5 py-2 text-xs font-semibold"
                      >
                        <option>Mathematics</option>
                        <option>Physics</option>
                        <option>Chemistry</option>
                        <option>Biology</option>
                        <option>Economics</option>
                      </select>
                      <input
                        type="text"
                        value={quizTopic}
                        onChange={(e) => setQuizTopic(e.target.value)}
                        placeholder="Quiz topic..."
                        className="col-span-1 sm:col-span-3 rounded-xl border border-slate-200 dark:border-[#27272A] px-2.5 py-2 text-xs"
                      />
                      <select
                        value={quizDifficulty}
                        onChange={(e) => setQuizDifficulty(e.target.value as QuizDifficulty)}
                        className="col-span-1 sm:col-span-2 rounded-xl border border-slate-200 dark:border-[#27272A] px-2 py-2 text-xs font-semibold"
                      >
                        <option value="Easy">Easy</option>
                        <option value="Medium">Medium</option>
                        <option value="Hard">Hard</option>
                      </select>
                      <select
                        value={quizTotalLimitSec}
                        onChange={(e) => setQuizTotalLimitSec(Number(e.target.value))}
                        className="col-span-1 sm:col-span-2 rounded-xl border border-slate-200 dark:border-[#27272A] px-2 py-2 text-xs font-semibold"
                        title="Total battle time limit"
                      >
                        <option value={60}>1 min</option>
                        <option value={120}>2 min</option>
                        <option value={180}>3 min</option>
                        <option value={300}>5 min</option>
                        <option value={480}>8 min</option>
                        <option value={600}>10 min</option>
                        <option value={900}>15 min</option>
                      </select>
                      <select
                        value={quizCount}
                        onChange={(e) => setQuizCount(Number(e.target.value))}
                        className="col-span-1 sm:col-span-2 rounded-xl border border-slate-200 dark:border-[#27272A] px-2 py-2 text-xs font-semibold"
                      >
                        <option value={5}>5 Qs</option>
                        <option value={8}>8 Qs</option>
                        <option value={10}>10 Qs</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={quizBusy}
                      className="w-full py-2.5 px-3 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {quizBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{quizBusy ? 'Generating AI Battle...' : 'Start AI Quiz Battle'}</span>
                    </button>
                  </form>
                )}

                {!latestQuiz ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-[#27272A] p-8 text-center text-xs text-slate-500">
                    No live quiz battle yet. {isMod ? 'Pick a topic, difficulty & time limit above and click Start AI Quiz Battle!' : 'Wait for the host to start an AI Quiz Battle.'}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#22C55E]">{latestQuiz.subject}</span>
                        <span>·</span>
                        <span className="font-semibold text-slate-900 dark:text-white">{latestQuiz.topic}</span>
                        <span className="text-slate-500">({latestQuiz.difficulty})</span>
                        {latestQuiz.generatedByAi ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#22C55E]/15 border border-[#22C55E]/30 text-[#16A34A] dark:text-[#4ADE80] text-[10px] font-bold">
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>AI Generated</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#1C1C22] border border-slate-200 dark:border-[#27272A] text-slate-600 dark:text-zinc-400 text-[10px] font-semibold">
                            <span>Practice Set</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {(mySubmission || latestQuiz.status === 'finished') && (
                          <button
                            type="button"
                            onClick={() => setReviewWrongOnly((v) => !v)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              reviewWrongOnly
                                ? 'border-rose-500/50 bg-rose-500/15 text-rose-500'
                                : 'border-slate-200 dark:border-[#27272A]'
                            }`}
                          >
                            {reviewWrongOnly ? 'Showing Mistakes' : 'Review Mistakes'}
                          </button>
                        )}
                        <span className="text-[11px] font-mono text-slate-500">
                          {latestQuiz.status === 'active' ? 'Open' : 'Finished'}
                          {totalLimitSec > 0 ? ` · Limit ${formatTimerMmSs(totalLimitSec)}` : ''} · {submissions.length} submitted
                        </span>
                      </div>
                    </div>

                    {isMuted && !mySubmission && latestQuiz.status === 'active' && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-500 px-3 py-2 text-xs">
                        You are currently muted by the host/moderator and cannot select answers.
                      </div>
                    )}

                    <div className="space-y-3 max-h-[65vh] sm:max-h-[440px] overflow-y-auto pr-1">
                      {latestQuiz.questions.map((q, idx) => {
                        const chosen = mySubmission ? mySubmission.answers[idx] : quizAnswers[idx];
                        const reveal = Boolean(mySubmission || latestQuiz.status === 'finished');
                        const wasWrong = reveal && chosen !== q.correctAnswer;
                        if (reviewWrongOnly && reveal && !wasWrong) return null;

                        return (
                          <div
                            key={q.id || idx}
                            className={`rounded-xl border p-3 space-y-2.5 text-xs ${
                              reveal && wasWrong
                                ? 'border-rose-500/40 bg-rose-500/5'
                                : 'border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216]'
                            }`}
                          >
                            <div className="font-semibold text-slate-900 dark:text-white flex gap-1.5">
                              <span className="font-mono text-[#22C55E]">Q{idx + 1}.</span>
                              <div className="min-w-0 flex-1">
                                <MathRenderer content={q.question} />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                                const text =
                                  letter === 'A'
                                    ? q.optionA
                                    : letter === 'B'
                                    ? q.optionB
                                    : letter === 'C'
                                    ? q.optionC
                                    : q.optionD;
                                const isPicked = chosen === letter;
                                const isCorrect = reveal && q.correctAnswer === letter;
                                const isWrongPick = reveal && isPicked && !isCorrect;
                                return (
                                  <button
                                    key={letter}
                                    type="button"
                                    disabled={Boolean(mySubmission) || latestQuiz.status !== 'active' || isMuted}
                                    onClick={() =>
                                      setQuizAnswers((prev) => ({
                                        ...prev,
                                        [idx]: letter,
                                      }))
                                    }
                                    className={`w-full text-left px-3 py-2.5 min-h-[46px] rounded-xl border transition-all cursor-pointer touch-manipulation select-none active:scale-[0.99] flex items-center gap-2.5 ${
                                      isCorrect
                                        ? 'border-[#22C55E] bg-[#22C55E]/15 text-slate-900 dark:text-white font-semibold'
                                        : isWrongPick
                                        ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                        : isPicked
                                        ? 'border-[#22C55E] bg-[#22C55E]/15 text-slate-900 dark:text-white font-semibold ring-1 ring-[#22C55E]/40'
                                        : 'border-slate-200 dark:border-[#27272A] hover:border-slate-400 active:bg-slate-200/50 dark:active:bg-[#1F1F26]'
                                    }`}
                                  >
                                    <span
                                      className={`w-6 h-6 rounded-md font-mono font-bold text-[11px] flex items-center justify-center shrink-0 pointer-events-none ${
                                        isCorrect || isPicked
                                          ? 'bg-[#22C55E] text-white'
                                          : isWrongPick
                                          ? 'bg-rose-500 text-white'
                                          : 'bg-slate-200 dark:bg-[#27272A] text-slate-700 dark:text-zinc-200'
                                      }`}
                                    >
                                      {letter}
                                    </span>
                                    {/* Disable pointer events so inner KaTeX scroll wrapper never swallows mobile taps */}
                                    <span className="min-w-0 flex-1 pointer-events-none overflow-hidden">
                                      <MathRenderer content={text} />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            {reveal && q.explanation && (
                              <div className="text-[11px] text-slate-600 dark:text-zinc-400 pt-1">
                                <span className="font-semibold text-[#22C55E] mr-1">
                                  Correct: {q.correctAnswer} —
                                </span>
                                <MathRenderer content={q.explanation} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {!mySubmission && latestQuiz.status === 'active' && !isMuted && (
                      <button
                        type="button"
                        onClick={() => void submitQuizAnswers(quizAnswers)}
                        className="w-full py-3 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs sm:text-sm font-bold cursor-pointer touch-manipulation"
                      >
                        {totalLimitSec > 0
                          ? `Submit Early & Lock Score (${formatTimerMmSs(quizRemainingSec)} left)`
                          : 'Submit Answers & Lock Score'}
                      </button>
                    )}

                    {(submissions.length > 0 || latestQuiz.status === 'finished') && (
                      <div className="rounded-xl border border-slate-200 dark:border-[#27272A] p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <Trophy className="w-4 h-4 text-amber-500" />
                              <span>Live Battle Leaderboard</span>
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Highest score wins · Ties broken by fastest time
                            </div>
                          </div>
                          {isMod && latestQuiz.status === 'finished' && activeRoom.status === 'active' && (
                            <button
                              type="button"
                              disabled={quizBusy}
                              onClick={() =>
                                void handleLaunchQuiz({
                                  subject: latestQuiz.subject,
                                  topic: latestQuiz.topic,
                                  difficulty: latestQuiz.difficulty,
                                  totalTimeLimitSec: latestQuiz.totalTimeLimitSec || totalLimitSec || 300,
                                  count: latestQuiz.questions.length,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Rematch</span>
                            </button>
                          )}
                        </div>
                        {submissions.length > 0 ? (
                          <div className="space-y-2">
                            {(() => {
                              const champion = submissions[0];
                              const isTiedScore =
                                submissions.length > 1 && submissions[1].score === champion.score;
                              return (
                                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
                                      <Trophy className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                                        {latestQuiz.status === 'finished' ? 'Battle Winner' : 'Current Leader'}
                                        {isTiedScore ? ' (Fastest Time)' : ''}
                                      </div>
                                      <div className="font-bold text-slate-900 dark:text-white truncate">
                                        {champion.displayName} {champion.uid === user.uid ? '(You)' : ''}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right font-mono tabular-nums shrink-0">
                                    <div className="font-bold text-amber-600 dark:text-amber-400">
                                      {champion.score}/{champion.totalQuestions}
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {formatTimerMmSs(champion.timeTakenSec)}
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                            <div className="space-y-1.5">
                              {submissions.map((sub, rank) => (
                                <div
                                  key={sub.uid}
                                  className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141418]"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white truncate pr-2">
                                    <span className="font-mono text-[#22C55E] mr-2">#{rank + 1}</span>
                                    {sub.displayName} {sub.uid === user.uid ? '(You)' : ''}
                                  </div>
                                  <div className="font-mono font-bold tabular-nums text-slate-700 dark:text-zinc-300 shrink-0">
                                    {sub.score}/{sub.totalQuestions} · {formatTimerMmSs(sub.timeTakenSec)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">No scores submitted in this round.</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: WhatsApp-style Room Chat & Participants */}
          <div className="xl:col-span-5 min-w-0 w-full max-w-full space-y-5">
            <div className={`w-full max-w-full min-w-0 ${roomStageTab === 'chat' ? 'block' : 'hidden xl:block'}`}>
              <StudyRoomChat
                roomId={activeRoom.id}
                user={userIdentity}
                messages={messages}
                members={members}
                activeDmPeer={activeDmPeer}
                onSelectDmPeer={setActiveDmPeer}
                isMod={isMod}
                isMuted={isMuted}
                roomClosed={activeRoom.status === 'closed'}
                onError={() => {}}
                onOpenImage={setLightboxImg}
                onAfterSend={(info) => {
                  dispatchRoomBackgroundPush(getApiBaseUrl(), getFreshIdToken, {
                    roomId: activeRoom.id,
                    recipientUids:
                      info.isDm && info.recipientUid ? [info.recipientUid] : undefined,
                    title: info.isDm
                      ? `DM from ${userIdentity.displayName}`
                      : `${userIdentity.displayName} · ${activeRoom.title}`,
                    body: info.preview,
                    tag: info.isDm
                      ? `sciverse-dm-${userIdentity.uid}`
                      : `sciverse-chat-${activeRoom.id}`,
                  });
                }}
                fullHeight={roomStageTab === 'chat'}
                syncError={chatError || roomError}
                messagesLoading={chatLoading}
                onRetrySync={handleRetryRoomSync}
              />
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                <span className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#22C55E]" />
                  <span>Participants ({members.length})</span>
                </span>
                <span className="text-[11px] font-medium text-[#22C55E]">
                  {onlineCount} active now
                </span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {members.map((mem) => {
                  const isOnline = mem.online && Date.now() - mem.lastSeenMs < ONLINE_WINDOW_MS;
                  return (
                    <div
                      key={mem.uid}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                        mem.handRaised
                          ? 'border-amber-500/50 bg-amber-500/10'
                          : 'border-slate-200 dark:border-[#27272A]'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isOnline ? 'bg-[#22C55E]' : 'bg-slate-400/50'
                          }`}
                          title={isOnline ? 'Online' : 'Away'}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1">
                            <span className="truncate">
                              {mem.displayName} {mem.uid === user.uid ? '(You)' : ''}
                            </span>
                            {mem.handRaised && (
                              <Hand className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 capitalize">
                            {mem.role} {mem.muted ? '· Muted' : ''}
                            {mem.handRaised ? ' · Hand Raised' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {mem.uid !== user.uid && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDmPeer(mem);
                              setRoomStageTab('chat');
                            }}
                            title={`Send private DM to ${mem.displayName}`}
                            className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                              activeDmPeer?.uid === mem.uid
                                ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                                : 'border-slate-200 dark:border-[#27272A] text-slate-600 dark:text-zinc-300 hover:border-[#22C55E] hover:text-[#22C55E]'
                            }`}
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>DM</span>
                          </button>
                        )}
                        {isMod && mem.role !== 'owner' && (
                          <>
                            {mem.handRaised && (
                              <button
                                type="button"
                                onClick={() => void toggleMemberHand(activeRoom.id, mem.uid, false)}
                                title="Lower hand"
                                className="p-1.5 rounded-lg border border-amber-500/30 text-amber-500 hover:bg-amber-500/15 cursor-pointer"
                              >
                                <Hand className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void toggleMemberMute(activeRoom.id, mem.uid, !mem.muted)}
                              title={mem.muted ? 'Unmute' : 'Mute'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] hover:bg-slate-100 dark:hover:bg-[#18181B] cursor-pointer"
                            >
                              {mem.muted ? (
                                <Volume2 className="w-3.5 h-3.5 text-[#22C55E]" />
                              ) : (
                                <VolumeX className="w-3.5 h-3.5 text-amber-500" />
                              )}
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() =>
                                  void toggleMemberRole(
                                    activeRoom.id,
                                    mem.uid,
                                    mem.role === 'moderator' ? 'member' : 'moderator'
                                  )
                                }
                                title={mem.role === 'moderator' ? 'Demote Moderator' : 'Make Moderator'}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] hover:bg-slate-100 dark:hover:bg-[#18181B] cursor-pointer"
                              >
                                <Shield
                                  className={`w-3.5 h-3.5 ${
                                    mem.role === 'moderator' ? 'text-[#22C55E]' : 'text-slate-400'
                                  }`}
                                />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void removeRoomMember(activeRoom.id, mem.uid)}
                              title="Remove from room"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Lightbox for shared chat photos */}
        {lightboxImg && (
          <div
            className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
            onClick={() => setLightboxImg(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImg}
              alt="Enlarged study note"
              className="max-w-full max-h-[90vh] rounded-xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}

        {/* In-app floating alert toast for messages, DMs, voice notes, quizzes & hands */}
        {toastAlert && (
          <div className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:right-5 sm:max-w-sm z-50 rounded-2xl border border-[#22C55E]/40 bg-white dark:bg-[#111115] shadow-2xl p-3.5 flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-[#22C55E]/15 text-[#22C55E] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {toastAlert.title}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-zinc-300 line-clamp-2">
                {toastAlert.body}
              </div>
              {toastAlert.actionLabel && toastAlert.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toastAlert.onAction?.();
                    setToastAlert(null);
                  }}
                  className="mt-1 px-2.5 py-1 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white text-[11px] font-bold cursor-pointer"
                >
                  {toastAlert.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToastAlert(null)}
              aria-label="Dismiss alert"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  // Loading state while opening selected room
  if (activeRoomId && !activeRoom) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-12 flex flex-col items-center justify-center gap-3 text-sm text-slate-500">
        {roomError ? (
          <>
            <AlertCircle className="w-6 h-6 text-rose-500" />
            <span className="text-rose-500 text-center max-w-md">{roomError}</span>
            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#18181B] text-slate-900 dark:text-white text-xs font-semibold cursor-pointer"
            >
              Back to Lobby
            </button>
          </>
        ) : (
          <>
            <Loader2 className="w-5 h-5 animate-spin text-[#22C55E]" />
            <span>Joining study room...</span>
          </>
        )}
      </div>
    );
  }

  // Lobby View
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Collaborative Study Rooms
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-[#A1A1AA] mt-0.5">
            Signed in as <strong>{userIdentity.displayName}</strong> · Real-time whiteboards, live voice chat, Pomodoro timer & Quiz Battles.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            persistActiveRoomId(null);
            setActiveRoomId(null);
            void signOut();
          }}
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#27272A] text-xs font-semibold flex items-center gap-1.5 cursor-pointer self-start"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </section>

      {lobbyError && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{lobbyError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-5">
          <form onSubmit={(e) => void handleCreateRoom(e)} className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#22C55E]" />
              <span>Create Study Room</span>
            </h3>
            <input
              type="text"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              placeholder="Room Title (e.g. JUPEB Physics Mechanics Drill)"
              className="w-full rounded-xl border border-slate-200 dark:border-[#27272A] px-3.5 py-2 text-xs sm:text-sm"
              required
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={roomSubject}
                onChange={(e) => setRoomSubject(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-[#27272A] px-3 py-2 text-xs font-semibold"
              >
                <option>Mathematics</option>
                <option>Physics</option>
                <option>Chemistry</option>
                <option>Biology</option>
                <option>General STEM</option>
              </select>
              <select
                value={roomVisibility}
                onChange={(e) => setRoomVisibility(e.target.value as 'public' | 'private')}
                className="rounded-xl border border-slate-200 dark:border-[#27272A] px-3 py-2 text-xs font-semibold"
              >
                <option value="public">Public Room</option>
                <option value="private">Private (Invite Code)</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={roomDesc}
              onChange={(e) => setRoomDesc(e.target.value)}
              placeholder="Optional study agenda..."
              className="w-full rounded-xl border border-slate-200 dark:border-[#27272A] px-3.5 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={lobbyBusy || !roomTitle.trim()}
              className="w-full py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              {lobbyBusy ? 'Creating Room...' : 'Launch Study Room'}
            </button>
          </form>

          <form onSubmit={(e) => void handleJoinByCode(e)} className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#22C55E]" />
              <span>Join Private / Coded Room</span>
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Enter 6-char code (e.g. A7K9P2)"
                className="flex-1 rounded-xl border border-slate-200 dark:border-[#27272A] px-3.5 py-2 text-xs sm:text-sm font-mono uppercase"
              />
              <button
                type="submit"
                disabled={lobbyBusy || joinCodeInput.trim().length < 4}
                className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                Join
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-5">
          {myRooms.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Your Hosted Rooms</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {myRooms.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void handleJoinPublicRoom(r)}
                    className="text-left rounded-xl border border-slate-200 dark:border-[#27272A] p-3.5 hover:border-[#22C55E] transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-[11px] font-mono text-[#22C55E]">
                      {r.subject} · {r.visibility} · {r.roomCode}
                      {r.status === 'closed' ? ' · closed' : ''}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{r.title}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Active Public Study Rooms</h3>
            {publicRooms.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No active public rooms yet. Create the first room on the left!
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {publicRooms.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void handleJoinPublicRoom(r)}
                    className="text-left rounded-xl border border-slate-200 dark:border-[#27272A] p-3.5 hover:border-[#22C55E] transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-[11px] text-slate-500">
                      {r.subject} · Host: {r.ownerName}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{r.title}</div>
                    {r.description && <p className="text-xs text-slate-500 line-clamp-1">{r.description}</p>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
