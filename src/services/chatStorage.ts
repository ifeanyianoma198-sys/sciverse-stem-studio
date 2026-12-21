import { ChatSession, ChatMessage } from '../types';

const STORAGE_KEY = 'smartsolve_chat_sessions_v2';
const ACTIVE_SESSION_KEY = 'smartsolve_active_session_id_v2';

const DEFAULT_WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome-msg',
  role: 'assistant',
  content: `Hey! What can I help with today?

Ask me anything—writing, coding, explaining tough concepts, brainstorming, analyzing photos or screenshots, or solving step-by-step math and science problems. You can type, attach images, or send a voice note anytime.`,
  timestamp: Date.now(),
};

export function createNewSession(customTitle?: string): ChatSession {
  const now = Date.now();
  const session: ChatSession = {
    id: `session_${now}_${Math.random().toString(36).substring(2, 7)}`,
    title: customTitle || 'New Conversation',
    createdAt: now,
    updatedAt: now,
    messages: [DEFAULT_WELCOME_MESSAGE],
  };
  return session;
}

export function loadChatSessions(): ChatSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createNewSession();
      saveChatSessions([initial]);
      setActiveSessionId(initial.id);
      return [initial];
    }
    const sessions = JSON.parse(raw);
    if (!Array.isArray(sessions) || sessions.length === 0) {
      const initial = createNewSession();
      saveChatSessions([initial]);
      setActiveSessionId(initial.id);
      return [initial];
    }
    return sessions;
  } catch (err) {
    console.error('Failed to load chat sessions:', err);
    const initial = createNewSession();
    return [initial];
  }
}

export function saveChatSessions(sessions: ChatSession[]): void {
  if (typeof window === 'undefined') return;
  try {
    const compact = sessions.slice(0, 25).map((session, sIdx) => ({
      ...session,
      messages: session.messages.map((msg, mIdx, arr) => {
        const keepFullMedia = sIdx === 0 && mIdx >= arr.length - 8;
        if (keepFullMedia || !msg.attachments || msg.attachments.length === 0) {
          return msg;
        }
        let changed = false;
        const trimmedAtts = msg.attachments.map((att) => {
          if (att.data && att.data.length > 65536) {
            changed = true;
            return { ...att, data: '' };
          }
          return att;
        });
        return changed ? { ...msg, attachments: trimmedAtts } : msg;
      }),
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch (err) {
    // Handle QuotaExceededError cleanly by stripping heavy base64 data URLs from older messages
    // while keeping recent messages and all text/titles intact.
    try {
      const pruned: ChatSession[] = sessions.map((session, sIdx) => ({
        ...session,
        messages: session.messages.map((msg, mIdx, arr) => {
          const isRecentInActive = sIdx === 0 && mIdx >= arr.length - 4;
          if (isRecentInActive || !msg.attachments || msg.attachments.length === 0) {
            return msg;
          }
          return {
            ...msg,
            attachments: msg.attachments.map((att) =>
              att.data && att.data.length > 2048
                ? { ...att, data: '' }
                : att
            ),
          };
        }),
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pruned));
    } catch (err2) {
      // Last-ditch fallback: keep only the newest 10 sessions without inline attachment binaries
      try {
        const minimal = sessions.slice(0, 10).map((s) => ({
          ...s,
          messages: s.messages.map((m) => ({
            ...m,
            attachments: m.attachments?.map((a) => ({ ...a, data: '' })),
          })),
        }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(minimal));
      } catch {
        console.error('Failed to save chat sessions to localStorage:', err2 || err);
      }
    }
  }
}

export function getActiveSessionId(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(ACTIVE_SESSION_KEY) || '';
}

export function setActiveSessionId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_SESSION_KEY, id);
  } catch {}
}

export function saveSingleSession(updated: ChatSession): ChatSession[] {
  const sessions = loadChatSessions();
  const index = sessions.findIndex((s) => s.id === updated.id);
  if (index >= 0) {
    sessions[index] = { ...updated, updatedAt: Date.now() };
  } else {
    sessions.unshift({ ...updated, updatedAt: Date.now() });
  }
  saveChatSessions(sessions);
  return sessions;
}

export function deleteChatSession(sessionId: string): ChatSession[] {
  const sessions = loadChatSessions().filter((s) => s.id !== sessionId);
  if (sessions.length === 0) {
    const fresh = createNewSession();
    sessions.push(fresh);
    setActiveSessionId(fresh.id);
  } else {
    const currentActive = getActiveSessionId();
    if (currentActive === sessionId) {
      setActiveSessionId(sessions[0].id);
    }
  }
  saveChatSessions(sessions);
  return sessions;
}

export function renameChatSession(sessionId: string, newTitle: string): ChatSession[] {
  const sessions = loadChatSessions();
  const session = sessions.find((s) => s.id === sessionId);
  if (session) {
    session.title = newTitle.trim() || 'Untitled Chat';
    session.updatedAt = Date.now();
    saveChatSessions(sessions);
  }
  return sessions;
}
