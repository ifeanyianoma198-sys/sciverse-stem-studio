import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';

export interface AuthUser {
  id: string;
  uid: string;
  email: string | null;
  name: string | null;
  displayName: string | null;
  image: string | null;
  photoURL: string | null;
}

export interface UserProfile {
  ownerId: string;
  fullName: string;
  studyLevel: string;
  bio: string;
  photoUrl?: string;
}

export type SavedItemType = 'formula' | 'note' | 'calculation' | 'goal';

export interface UserSavedItem {
  id: string;
  ownerId: string;
  itemType: SavedItemType;
  title: string;
  content: string;
  subject: string;
  createdAtMs: number;
}

interface ActionResult {
  error: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  profile: UserProfile | null;
  loading: boolean;
  profileLoading: boolean;
  authModalOpen: boolean;
  pendingRedirectTab: string | null;
  openAuthModal: (redirectTab?: string | null) => void;
  closeAuthModal: () => void;
  clearPendingRedirectTab: () => void;
  signInWithGoogle: () => Promise<ActionResult>;
  signOut: () => Promise<ActionResult>;
  getIdToken: () => Promise<string | null>;
  refreshSession: () => Promise<AuthUser | null>;
  refreshProfile: () => Promise<void>;
  saveProfile: (
    updates: Partial<Pick<UserProfile, 'fullName' | 'studyLevel' | 'bio'>>
  ) => Promise<UserProfile>;
  listVaultItems: () => Promise<UserSavedItem[]>;
  createVaultItem: (item: {
    itemType: SavedItemType;
    title: string;
    content: string;
    subject: string;
  }) => Promise<UserSavedItem>;
  deleteVaultItem: (itemId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeFirebaseUser(fbUser: FirebaseUser | null): AuthUser | null {
  if (!fbUser) return null;
  const uid = String(fbUser.uid || '').trim();
  if (!uid) return null;
  const name = fbUser.displayName || null;
  const email = fbUser.email || null;
  const image = fbUser.photoURL || null;
  return {
    id: uid,
    uid,
    email,
    name,
    displayName: name,
    image,
    photoURL: image,
  };
}

function sanitizeHttpsUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim().slice(0, 500);
  if (trimmed.startsWith('https://')) return trimmed;
  return undefined;
}

function buildFallbackProfile(user: AuthUser): UserProfile {
  return {
    ownerId: user.uid,
    fullName: (user.displayName || '').slice(0, 100),
    studyLevel: 'JAMB / WAEC',
    bio: '',
    photoUrl: sanitizeHttpsUrl(user.photoURL),
  };
}

function mapFirebaseAuthError(err: unknown): string {
  const code = String((err as { code?: string })?.code || '');
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Firebase Authentication does not authorize ${hostname}. Add "${hostname}" under Firebase Console > Authentication > Settings > Authorized domains, then try again.`;
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google. Check your internet connection and try again.';
  }
  const msg = err instanceof Error ? err.message : String(err);
  return msg || 'Google Sign-In failed. Please try again.';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);

  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [pendingRedirectTab, setPendingRedirectTab] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      const normalized = normalizeFirebaseUser(fbUser);
      setUser(normalized);
      if (!normalized) {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const ensureProfileDoc = useCallback(async (targetUser: AuthUser): Promise<UserProfile> => {
    const path = `user_profiles/${targetUser.uid}`;
    const ref = doc(db, 'user_profiles', targetUser.uid);
    const fallback = buildFallbackProfile(targetUser);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        return {
          ownerId: targetUser.uid,
          fullName: typeof data.fullName === 'string' ? data.fullName : fallback.fullName,
          studyLevel: typeof data.studyLevel === 'string' ? data.studyLevel : 'JAMB / WAEC',
          bio: typeof data.bio === 'string' ? data.bio : '',
          photoUrl: sanitizeHttpsUrl(typeof data.photoUrl === 'string' ? data.photoUrl : fallback.photoUrl),
        };
      }
      const safePhoto = sanitizeHttpsUrl(targetUser.photoURL);
      await setDoc(ref, {
        ownerId: targetUser.uid,
        fullName: fallback.fullName,
        studyLevel: fallback.studyLevel,
        bio: fallback.bio,
        ...(safePhoto ? { photoUrl: safePhoto } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return fallback;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }, []);

  const loadProfileForUser = useCallback(async (targetUser: AuthUser | null) => {
    if (!targetUser) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }

    const fallback = buildFallbackProfile(targetUser);
    setProfile(fallback);
    setProfileLoading(true);
    const path = `user_profiles/${targetUser.uid}`;

    try {
      const snap = await getDoc(doc(db, 'user_profiles', targetUser.uid));
      if (snap.exists()) {
        const data = snap.data();
        setProfile({
          ownerId: targetUser.uid,
          fullName: typeof data.fullName === 'string' ? data.fullName : fallback.fullName,
          studyLevel: typeof data.studyLevel === 'string' ? data.studyLevel : 'JAMB / WAEC',
          bio: typeof data.bio === 'string' ? data.bio : '',
          photoUrl: sanitizeHttpsUrl(typeof data.photoUrl === 'string' ? data.photoUrl : fallback.photoUrl),
        });
      } else {
        setProfile(fallback);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setProfile(null);
      return;
    }
    loadProfileForUser(user).catch(() => {
      // Keep fallback profile in memory if transient fetch issue occurs
    });
  }, [loading, user?.uid, loadProfileForUser]);

  const openAuthModal = useCallback((redirectTab: string | null = null) => {
    if (redirectTab !== undefined) {
      setPendingRedirectTab(redirectTab);
    }
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const clearPendingRedirectTab = useCallback(() => {
    setPendingRedirectTab(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<ActionResult> => {
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      const normalized = normalizeFirebaseUser(credential.user);
      if (normalized) {
        setUser(normalized);
        void ensureProfileDoc(normalized).catch(() => {
          // Profile will be created on first explicit save if transient error occurs
        });
      }
      return { error: null };
    } catch (err) {
      return { error: mapFirebaseAuthError(err) };
    }
  }, [ensureProfileDoc]);

  const signOut = useCallback(async (): Promise<ActionResult> => {
    try {
      await firebaseSignOut(auth);
      setUser(null);
      setProfile(null);
      return { error: null };
    } catch (err: any) {
      return { error: err?.message || 'Unable to sign out right now.' };
    }
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    try {
      return await current.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    const normalized = normalizeFirebaseUser(auth.currentUser);
    setUser(normalized);
    return normalized;
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfileForUser(user);
  }, [loadProfileForUser, user]);

  const saveProfile = useCallback(
    async (
      updates: Partial<Pick<UserProfile, 'fullName' | 'studyLevel' | 'bio'>>
    ): Promise<UserProfile> => {
      if (!user) {
        throw new Error('You must be signed in with Google to update your profile.');
      }

      const fullName = String(updates.fullName ?? profile?.fullName ?? user.displayName ?? '')
        .trim()
        .slice(0, 100);
      const studyLevel =
        String(updates.studyLevel ?? profile?.studyLevel ?? 'JAMB / WAEC')
          .trim()
          .slice(0, 60) || 'JAMB / WAEC';
      const bio = String(updates.bio ?? profile?.bio ?? '').trim().slice(0, 500);
      const safePhoto = sanitizeHttpsUrl(user.photoURL || profile?.photoUrl);

      const path = `user_profiles/${user.uid}`;
      const ref = doc(db, 'user_profiles', user.uid);

      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            fullName,
            studyLevel,
            bio,
            ...(safePhoto ? { photoUrl: safePhoto } : {}),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ownerId: user.uid,
            fullName,
            studyLevel,
            bio,
            ...(safePhoto ? { photoUrl: safePhoto } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }

      const savedProfile: UserProfile = {
        ownerId: user.uid,
        fullName,
        studyLevel,
        bio,
        photoUrl: safePhoto,
      };
      setProfile(savedProfile);
      return savedProfile;
    },
    [user, profile]
  );

  const listVaultItems = useCallback(async (): Promise<UserSavedItem[]> => {
    if (!user) return [];
    const path = `user_profiles/${user.uid}/vault_items`;
    try {
      const q = query(
        collection(db, 'user_profiles', user.uid, 'vault_items'),
        where('ownerId', '==', user.uid),
        limit(100)
      );
      const snapshot = await getDocs(q);
      const items: UserSavedItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawType = String(data.itemType || 'note');
        const itemType: SavedItemType =
          rawType === 'formula' || rawType === 'note' || rawType === 'calculation' || rawType === 'goal'
            ? rawType
            : 'note';
        return {
          id: d.id,
          ownerId: String(data.ownerId || user.uid),
          itemType,
          title: String(data.title || ''),
          content: String(data.content || ''),
          subject: String(data.subject || 'General'),
          createdAtMs: Number(data.createdAtMs) || 0,
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      return items;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }, [user]);

  const createVaultItem = useCallback(
    async (item: {
      itemType: SavedItemType;
      title: string;
      content: string;
      subject: string;
    }): Promise<UserSavedItem> => {
      if (!user) {
        throw new Error('Sign in with Google to save study vault items.');
      }
      const title = item.title.trim().slice(0, 140);
      if (!title) {
        throw new Error('Item title is required.');
      }

      const content = item.content.trim().slice(0, 2000);
      const subject = (item.subject.trim() || 'General').slice(0, 60);
      const createdAtMs = Date.now();
      const randHex = Math.random().toString(16).slice(2, 10);
      const itemId = `vault_${createdAtMs}_${randHex}`;
      const path = `user_profiles/${user.uid}/vault_items/${itemId}`;

      await ensureProfileDoc(user);

      try {
        await setDoc(doc(db, 'user_profiles', user.uid, 'vault_items', itemId), {
          ownerId: user.uid,
          itemType: item.itemType,
          title,
          content,
          subject,
          createdAtMs,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }

      return {
        id: itemId,
        ownerId: user.uid,
        itemType: item.itemType,
        title,
        content,
        subject,
        createdAtMs,
      };
    },
    [user, ensureProfileDoc]
  );

  const deleteVaultItem = useCallback(
    async (itemId: string): Promise<void> => {
      if (!user) {
        throw new Error('Sign in with Google to manage study vault items.');
      }
      const safeId = itemId.trim();
      if (!safeId) return;
      const path = `user_profiles/${user.uid}/vault_items/${safeId}`;
      try {
        await deleteDoc(doc(db, 'user_profiles', user.uid, 'vault_items', safeId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        profileLoading,
        authModalOpen,
        pendingRedirectTab,
        openAuthModal,
        closeAuthModal,
        clearPendingRedirectTab,
        signInWithGoogle,
        signOut,
        getIdToken,
        refreshSession,
        refreshProfile,
        saveProfile,
        listVaultItems,
        createVaultItem,
        deleteVaultItem,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
