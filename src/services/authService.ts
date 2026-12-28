import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  sendPasswordResetEmail as fbResetEmail,
  sendEmailVerification,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  verifyBeforeUpdateEmail,
  GoogleAuthProvider,
  signInWithCredential
} from 'firebase/auth';

// Translate Firebase auth error codes to friendly messages
const friendlyAuthError = (e: any): string => {
  const code = e?.code || '';
  const map: Record<string, string> = {
    'auth/wrong-password': 'The password you entered is incorrect.',
    'auth/invalid-credential': 'The email or password is incorrect.',
    'auth/user-not-found': 'No account found with this email address.',
    'auth/email-already-in-use': 'This email is already registered.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/too-many-requests': 'Too many failed attempts. Please wait a moment and try again.',
    'auth/requires-recent-login': 'For security, please sign out and sign back in before changing your password.',
    'auth/network-request-failed': 'Network error. Please check your internet connection.',
    'auth/user-disabled': 'This account has been disabled. Contact support.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled. Please contact support.',
  };
  return map[code] || e?.message || 'An unexpected error occurred.';
};
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  limit,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  Timestamp,
  runTransaction
} from 'firebase/firestore';
import * as Crypto from 'expo-crypto';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, db, storage } from './firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppUser, Team, TeamInvite, UserRole } from '../models/types';
import { notificationService, NOTIFICATION_TTL_MS } from './notificationService';

const appStorage = (AsyncStorage as any)?.default || AsyncStorage;

export const DEFAULT_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const MIN_INVITE_TOKEN_BYTES = 16; // 128 bits of entropy
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const encodeBase32 = (bytes: Uint8Array): string => {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
};

export const generateInviteToken = (byteLength: number = MIN_INVITE_TOKEN_BYTES): string => {
  if (!Number.isInteger(byteLength) || byteLength < MIN_INVITE_TOKEN_BYTES) {
    throw new Error(`Invite token must have at least ${MIN_INVITE_TOKEN_BYTES} bytes of entropy.`);
  }
  const randomBytes = Crypto.getRandomBytes(byteLength);
  return encodeBase32(randomBytes);
};

const parseFirestoreDate = (value: any): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === 'function') {
    const d = value.toDate();
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  }
  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? null : parsed;
};

const getCanonicalUserDocId = (authUid: string, teamId: string): string => {
  return teamId ? `${authUid}_${teamId}` : authUid;
};

const createTeamWithInitialInvite = async (params: {
  teamName: string;
  adminUid: string;
  ttlMs?: number;
}): Promise<{ teamId: string; inviteToken: string; expiresAt: Date }> => {
  const ttlMs = params.ttlMs ?? DEFAULT_INVITE_TTL_MS;
  if (ttlMs <= 0) {
    throw new Error('Invite expiration duration must be positive.');
  }

  const teamRef = doc(collection(db, 'teams'));
  const teamId = teamRef.id;
  const userDocId = getCanonicalUserDocId(params.adminUid, teamId);
  const inviteToken = generateInviteToken();
  const inviteRef = doc(db, 'teamInvites', inviteToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  const teamData: Team = {
    id: teamId,
    name: params.teamName,
    adminId: params.adminUid,
    memberIds: [userDocId],
    activeInviteToken: inviteToken,
    createdAt: now
  };

  const inviteData: TeamInvite = {
    token: inviteToken,
    teamId,
    createdBy: params.adminUid,
    createdAt: now,
    expiresAt,
    revoked: false
  };

  await runTransaction(db, async (transaction) => {
    const teamSnap = await transaction.get(teamRef);
    const inviteSnap = await transaction.get(inviteRef);

    if (teamSnap.exists()) {
      throw new Error('Team ID collision occurred. Please try again.');
    }
    if (inviteSnap.exists()) {
      throw new Error('Invite token collision occurred. Please try again.');
    }

    transaction.set(teamRef, teamData);
    transaction.set(inviteRef, inviteData);
  });

  return { teamId, inviteToken, expiresAt };
};

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export type ProfileUpdatePayload = Partial<
  Pick<AppUser, 'name' | 'phone' | 'bio' | 'avatarColor' | 'profileImageUrl'>
>;

export interface ReauthOptions {
  currentPassword?: string;
  googleIdToken?: string;
}

const PROFILE_UPDATE_ALLOWLIST = [
  'name',
  'phone',
  'bio',
  'avatarColor',
  'profileImageUrl',
] as const;

export const sanitizeProfileUpdate = (
  data: Partial<AppUser> | ProfileUpdatePayload | null | undefined
): ProfileUpdatePayload => {
  const sanitized: ProfileUpdatePayload = {};
  if (!data || typeof data !== 'object') {
    return sanitized;
  }
  for (const key of PROFILE_UPDATE_ALLOWLIST) {
    if (Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined) {
      sanitized[key] = data[key];
    }
  }
  return sanitized;
};

const verifyUserDocOwnership = async (
  userId: string,
  options?: { requireExistingDoc?: boolean }
): Promise<{ currentUser: any; docData?: Record<string, any> }> => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Unauthorized: No authenticated user.');
  }
  if (!userId || typeof userId !== 'string') {
    throw new Error('Unauthorized: Invalid target user document ID.');
  }

  const isDirectUidMatch = userId === currentUser.uid;
  if (isDirectUidMatch && !options?.requireExistingDoc) {
    return { currentUser };
  }

  const snap = await getDoc(doc(db, 'users', userId));
  if (!snap.exists()) {
    throw new Error('User record not found.');
  }

  const data = snap.data() as Record<string, any>;
  if (isDirectUidMatch) {
    return { currentUser, docData: data };
  }

  if (data?.authUid) {
    if (data.authUid !== currentUser.uid) {
      throw new Error('Unauthorized: You do not have permission to access or modify this user document.');
    }
    return { currentUser, docData: data };
  }

  const authEmail = typeof currentUser.email === 'string' ? currentUser.email.trim().toLowerCase() : '';
  const docEmail = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';

  if (!authEmail || !docEmail || docEmail !== authEmail) {
    throw new Error('Unauthorized: You do not have permission to access or modify this user document.');
  }

  return { currentUser, docData: data };
};

const reauthenticateCurrentUser = async (options?: ReauthOptions): Promise<void> => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Unauthorized: No authenticated user.');
  }

  if (options?.currentPassword) {
    if (!user.email) {
      throw new Error('No email associated with this account.');
    }
    const credential = EmailAuthProvider.credential(user.email, options.currentPassword);
    await reauthenticateWithCredential(user, credential);
    return;
  }

  if (options?.googleIdToken) {
    const credential = GoogleAuthProvider.credential(options.googleIdToken);
    await reauthenticateWithCredential(user, credential);
    return;
  }

  throw new Error('For security, please re-authenticate before performing this action.');
};

const resolveAppUserFromSnapshot = async (snap: any, uid: string): Promise<AppUser | null> => {
  if (!snap || snap.empty) {
    return await authService.getCachedAppUser(uid);
  }

  let savedDocId: string | null = null;
  try {
    savedDocId = await appStorage.getItem(`@last_active_user_doc_id_${uid}`);
  } catch (_) { }

  let d = snap.docs[0];
  if (savedDocId) {
    const match = snap.docs.find((docItem: any) => docItem.id === savedDocId);
    if (match) {
      d = match;
    } else {
      const withTeam = snap.docs.find((docItem: any) => {
        const data = docItem.data();
        return data && data.teamId;
      });
      d = withTeam || snap.docs[0];
    }
  } else {
    const withTeam = snap.docs.find((docItem: any) => {
      const data = docItem.data();
      return data && data.teamId;
    });
    d = withTeam || snap.docs[0];
  }

  const userDocRef = doc(db, 'users', d.id);
  const data = { ...d.data() };

  // Ensure profileImageUrl is shared across all groups the user is in
  if (!data.profileImageUrl) {
    const docWithImage = snap.docs.find((docItem: any) => docItem.data()?.authUid === uid && docItem.data()?.profileImageUrl);
    if (docWithImage) {
      data.profileImageUrl = docWithImage.data().profileImageUrl;
      updateDoc(userDocRef, { profileImageUrl: data.profileImageUrl }).catch(() => { });
    } else {
      const cached = await authService.getCachedAppUser(uid);
      if (cached?.profileImageUrl) {
        data.profileImageUrl = cached.profileImageUrl;
        updateDoc(userDocRef, { profileImageUrl: cached.profileImageUrl }).catch(() => { });
      }
    }
  } else {
    // Backfill any group docs for this user that are missing profileImageUrl
    snap.docs.forEach((docItem: any) => {
      if (docItem.id !== d.id && docItem.data()?.authUid === uid && !docItem.data()?.profileImageUrl) {
        updateDoc(doc(db, 'users', docItem.id), { profileImageUrl: data.profileImageUrl }).catch(() => { });
      }
    });
  }

  // Auto-reactivate user if deactivated or pending deletion
  if (data.deactivated || data.deleted) {
    const wasDeleted = data.deleted;
    const updatedFields: any = {
      deactivated: false,
      deleted: false,
      deleteAt: null
    };
    await updateDoc(userDocRef, updatedFields);

    // If they were pending deletion, notify the group that they have returned/restored their account
    if (wasDeleted && data.teamId) {
      const notifRef = doc(collection(db, 'notifications'));
      const nowMs = Date.now();
      await setDoc(notifRef, {
        teamId: data.teamId,
        title: 'Account Restored',
        desc: `${data.name || 'A member'} has logged back in and restored their account.`,
        isTargeted: false,
        ...(auth.currentUser?.uid ? { senderUid: auth.currentUser.uid } : {}),
        createdAt: Timestamp.fromMillis(nowMs),
        expiresAt: Timestamp.fromMillis(nowMs + NOTIFICATION_TTL_MS)
      });
    }

    const restoredUser = { id: d.id, ...data, ...updatedFields } as unknown as AppUser;
    try {
      await appStorage.setItem(`@cached_app_user_${uid}`, JSON.stringify(restoredUser));
      await appStorage.setItem('@last_active_user_cache', JSON.stringify(restoredUser));
    } catch (_) { }
    return restoredUser;
  }

  const appUser = { id: d.id, ...data } as unknown as AppUser;
  try {
    await appStorage.setItem(`@cached_app_user_${uid}`, JSON.stringify(appUser));
    await appStorage.setItem('@last_active_user_cache', JSON.stringify(appUser));
  } catch (_) { }
  return appUser;
};

const resolveTeamsFromSnapshot = async (snap: any, uid: string): Promise<any[]> => {
  const teamPromises = snap.docs.map(async (uDoc: any) => {
    const u = uDoc.data() as AppUser;
    if (!u.teamId) return null;
    const tSnap = await getDoc(doc(db, 'teams', u.teamId));
    const tData = tSnap.exists() ? tSnap.data() : null;
    let inviteToken: string | null = null;
    let inviteExpiresAt: string | null = null;
    if (tData?.activeInviteToken && typeof tData.activeInviteToken === 'string') {
      try {
        const invSnap = await getDoc(doc(db, 'teamInvites', tData.activeInviteToken));
        if (invSnap.exists()) {
          const invData = invSnap.data() as any;
          const exp = parseFirestoreDate(invData?.expiresAt);
          if (!invData?.revoked && exp && exp.getTime() > Date.now()) {
            inviteToken = tData.activeInviteToken;
            inviteExpiresAt = exp.toISOString();
          }
        }
      } catch (_) { }
    }
    return {
      teamId: u.teamId,
      teamName: tData?.name || 'Unknown',
      groupImageUrl: tData?.groupImageUrl || '',
      inviteToken,
      inviteExpiresAt,
      role: u.role === 'admin' ? 'Admin' : 'Member',
      userDocId: uDoc.id
    };
  });
  const results = await Promise.all(teamPromises);
  const teams = results.filter(Boolean) as any[];
  try {
    await appStorage.setItem(`@cached_user_teams_${uid}`, JSON.stringify(teams));
  } catch (_) { }
  return teams;
};

export const authService = {
  // Get Auth State Changes Callback
  onAuthStateChanged: (callback: (user: any) => void) => {
    return auth.onAuthStateChanged(callback);
  },

  getCurrentUser: () => auth.currentUser,

  hasPasswordProvider: (): boolean => {
    const user = auth.currentUser;
    if (!user || !Array.isArray(user.providerData)) return false;
    return user.providerData.some((provider: any) => provider?.providerId === 'password');
  },

  signInWithGoogle: async (email: string, displayName: string, idToken: string): Promise<{ user: AppUser | null; isNew: boolean }> => {
    if (!idToken || !idToken.trim()) {
      throw new Error('Google Sign-In requires a valid Google ID token.');
    }

    const credential = GoogleAuthProvider.credential(idToken);
    const cred = await signInWithCredential(auth, credential);

    const uid = cred.user.uid;
    const verifiedEmail = cred.user.email;
    if (!verifiedEmail) {
      throw new Error('Google account did not provide a verified email address.');
    }

    const resolvedName = cred.user.displayName || displayName || verifiedEmail.split('@')[0];
    if (cred.user.emailVerified === true) {
      await authService.claimPendingInvites().catch(() => []);
    }

    const q = query(collection(db, 'users'), where('authUid', '==', uid), limit(1));
    const snap = await getDocs(q);

    if (snap.empty) {
      const newUser: AppUser = {
        id: uid,
        authUid: uid,
        name: resolvedName,
        email: verifiedEmail,
        phone: '',
        role: 'user',
        teamId: '',
        walletBalance: 0.0,
        currency: 'PKR',
        createdAt: new Date()
      };
      await setDoc(doc(db, 'users', uid), newUser);
      try {
        await appStorage.setItem(`@last_active_user_doc_id_${uid}`, uid);
      } catch (_) { }
      return { user: newUser, isNew: true };
    } else {
      const appUser = await authService.getAppUser(uid, verifiedEmail);
      return { user: appUser, isNew: false };
    }
  },

  extractInviteCode: (text: string): string => {
    if (!text) return '';
    const trimmed = text.trim();
    // 1. If prefixed with a label like "Invite Code:", "Invite Token:", "Team ID:", or "Code:"
    const labeledMatch = trimmed.match(/(?:Team ID|Invite Code|Invite Token|Token|Code)[:\s]+([A-Za-z0-9_-]{8,64})/i);
    if (labeledMatch && labeledMatch[1]) {
      return labeledMatch[1].toUpperCase();
    }
    // 2. If the text contains an isolated high-entropy invite token (20-64 chars) among other words
    const words = trimmed.split(/[\s\n\r,.:;!?"'()[\]{}]+/).filter(Boolean);
    const tokenWord = words.find(w => /^[A-Za-z0-9_-]{20,64}$/.test(w));
    if (tokenWord) {
      return tokenWord.toUpperCase();
    }
    // 3. Fallback: strip whitespace and non-token punctuation without truncating length
    return trimmed.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
  },

  validateInviteToken: async (rawToken: string): Promise<{ token: string; teamId: string; invite: TeamInvite }> => {
    const token = authService.extractInviteCode(rawToken);
    if (!token) throw new Error('Invalid invite code.');

    const inviteSnap = await getDoc(doc(db, 'teamInvites', token));
    if (!inviteSnap.exists()) {
      throw new Error('Invalid or expired invite code.');
    }

    const inviteData = inviteSnap.data() as any;
    if (inviteData?.revoked) {
      throw new Error('This invite code has been revoked.');
    }

    const expiresAt = parseFirestoreDate(inviteData?.expiresAt);
    if (!expiresAt || expiresAt.getTime() <= Date.now()) {
      throw new Error('This invite code has expired.');
    }

    const teamId = typeof inviteData?.teamId === 'string' ? inviteData.teamId.trim() : '';
    if (!teamId) {
      throw new Error('Invalid invite code.');
    }

    const teamSnap = await getDoc(doc(db, 'teams', teamId));
    if (!teamSnap.exists()) {
      throw new Error('Team not found.');
    }

    const createdAt = parseFirestoreDate(inviteData?.createdAt) || new Date(0);
    return {
      token,
      teamId,
      invite: {
        token,
        teamId,
        createdBy: inviteData?.createdBy || '',
        createdAt,
        expiresAt,
        revoked: false
      }
    };
  },

  getActiveTeamInvite: async (teamId: string): Promise<TeamInvite | null> => {
    if (!teamId) return null;
    const teamSnap = await getDoc(doc(db, 'teams', teamId));
    if (!teamSnap.exists()) return null;

    const activeToken = teamSnap.data()?.activeInviteToken;
    if (!activeToken || typeof activeToken !== 'string') return null;

    const inviteSnap = await getDoc(doc(db, 'teamInvites', activeToken));
    if (!inviteSnap.exists()) return null;

    const data = inviteSnap.data() as any;
    if (data?.revoked) return null;

    const expiresAt = parseFirestoreDate(data?.expiresAt);
    if (!expiresAt || expiresAt.getTime() <= Date.now()) return null;

    return {
      token: activeToken,
      teamId: data.teamId || teamId,
      createdBy: data.createdBy || '',
      createdAt: parseFirestoreDate(data?.createdAt) || new Date(0),
      expiresAt,
      revoked: false
    };
  },

  rotateTeamInvite: async (teamId: string, ttlMs: number = DEFAULT_INVITE_TTL_MS): Promise<TeamInvite & { token: string; expiresAt: Date; revoked: boolean }> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Not logged in');
    if (!teamId) throw new Error('Team ID is required.');
    if (ttlMs <= 0) throw new Error('Invite expiration duration must be positive.');

    const uid = user.uid;
    const teamRef = doc(db, 'teams', teamId);
    const memberRef = doc(db, 'users', `${uid}_${teamId}`);
    const newToken = generateInviteToken();
    const newInviteRef = doc(db, 'teamInvites', newToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs);

    const newInvite: TeamInvite & { token: string; expiresAt: Date; revoked: boolean } = {
      token: newToken,
      teamId,
      createdBy: uid,
      createdAt: now,
      expiresAt,
      revoked: false
    };

    await runTransaction(db, async (transaction) => {
      const teamSnap = await transaction.get(teamRef);
      const memberSnap = await transaction.get(memberRef);

      if (!teamSnap.exists()) {
        throw new Error('Team not found.');
      }

      const teamData = teamSnap.data() as any;
      const isTeamAdmin =
        teamData?.adminId === uid ||
        (memberSnap.exists() && memberSnap.data()?.role === 'admin');

      if (!isTeamAdmin) {
        throw new Error('Only team admins can rotate invite codes.');
      }

      const previousToken = typeof teamData?.activeInviteToken === 'string' ? teamData.activeInviteToken : null;
      const previousInviteRef = previousToken ? doc(db, 'teamInvites', previousToken) : null;
      const previousInviteSnap = previousInviteRef ? await transaction.get(previousInviteRef) : null;
      const newInviteSnap = await transaction.get(newInviteRef);

      if (newInviteSnap.exists()) {
        throw new Error('Invite token collision occurred. Please try again.');
      }

      if (previousInviteRef && previousInviteSnap?.exists()) {
        transaction.update(previousInviteRef, {
          revoked: true,
          revokedAt: now
        });
      }

      transaction.set(newInviteRef, newInvite);
      transaction.update(teamRef, {
        activeInviteToken: newToken
      });
    });

    return newInvite;
  },

  revokeTeamInvite: async (teamId: string, token?: string): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Not logged in');
    if (!teamId) throw new Error('Team ID is required.');

    const uid = user.uid;
    const teamRef = doc(db, 'teams', teamId);
    const memberRef = doc(db, 'users', `${uid}_${teamId}`);
    const now = new Date();

    await runTransaction(db, async (transaction) => {
      const teamSnap = await transaction.get(teamRef);
      const memberSnap = await transaction.get(memberRef);

      if (!teamSnap.exists()) {
        throw new Error('Team not found.');
      }

      const teamData = teamSnap.data() as any;
      const isTeamAdmin =
        teamData?.adminId === uid ||
        (memberSnap.exists() && memberSnap.data()?.role === 'admin');

      if (!isTeamAdmin) {
        throw new Error('Only team admins can revoke invite codes.');
      }

      const targetToken = token ? authService.extractInviteCode(token) : teamData?.activeInviteToken;
      if (!targetToken) return;

      const inviteRef = doc(db, 'teamInvites', targetToken);
      const inviteSnap = await transaction.get(inviteRef);

      if (inviteSnap.exists()) {
        transaction.update(inviteRef, {
          revoked: true,
          revokedAt: now
        });
      }

      if (teamData?.activeInviteToken === targetToken) {
        transaction.update(teamRef, {
          activeInviteToken: null
        });
      }
    });
  },

  joinTeam: async (rawInviteToken: string): Promise<AppUser> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Not logged in');
    const uid = user.uid;
    const email = user.email!;

    const { teamId } = await authService.validateInviteToken(rawInviteToken);

    const userDocId = getCanonicalUserDocId(uid, teamId);
    const userDocSnap = await getDoc(doc(db, 'users', userDocId));
    if (userDocSnap.exists()) {
      return { id: userDocId, ...userDocSnap.data() } as unknown as AppUser;
    }

    const q = query(collection(db, 'users'), where('authUid', '==', uid));
    const existingSnap = await getDocs(q);
    const docWithImage = existingSnap.docs.find(d => d.data()?.profileImageUrl);
    const existingData = docWithImage ? docWithImage.data() : (!existingSnap.empty ? existingSnap.docs[0].data() : null);
    const name = existingData?.name || email.split('@')[0];
    const profileImageUrl = existingData?.profileImageUrl || undefined;
    const avatarColor = existingData?.avatarColor || undefined;
    const bio = existingData?.bio || '';
    const phone = existingData?.phone || '';

    const newUser: AppUser = {
      id: userDocId,
      authUid: uid,
      name,
      email,
      phone,
      role: 'user',
      teamId,
      walletBalance: 0.0,
      currency: 'Rs.',
      ...(profileImageUrl ? { profileImageUrl } : {}),
      ...(avatarColor ? { avatarColor } : {}),
      ...(bio ? { bio } : {}),
      createdAt: new Date()
    };

    try {
      await setDoc(doc(db, 'users', userDocId), newUser);
    } catch (e: any) {
      if (e?.code === 'permission-denied') {
        throw new Error('Team not found or access denied.');
      }
      throw e;
    }
    await updateDoc(doc(db, 'teams', teamId), {
      memberIds: arrayUnion(userDocId)
    });
    try {
      await appStorage.setItem(`@last_active_user_doc_id_${uid}`, userDocId);
    } catch (_) { }

    void notificationService.notify(
      teamId,
      'New Member Added',
      `${name} (${email}) joined the group.`
    ).catch(err => console.error('Failed to notify group join:', err));

    return newUser;
  },

  signUpAdmin: async (params: { name: string; email: string; phone: string; password: string; teamName: string }): Promise<AppUser> => {
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, params.email, params.password);
    } catch (e: any) {
      if (e.code === 'auth/email-already-in-use') {
        cred = await signInWithEmailAndPassword(auth, params.email, params.password);
      } else {
        throw e;
      }
    }
    const uid = cred.user.uid;
    const { teamId } = await createTeamWithInitialInvite({
      teamName: params.teamName,
      adminUid: uid
    });
    const userDocId = getCanonicalUserDocId(uid, teamId);

    const q = query(collection(db, 'users'), where('authUid', '==', uid));
    const existingSnap = await getDocs(q);
    const docWithImage = existingSnap.docs.find(d => d.data()?.profileImageUrl);
    const existingData = docWithImage ? docWithImage.data() : (!existingSnap.empty ? existingSnap.docs[0].data() : null);
    const profileImageUrl = existingData?.profileImageUrl || undefined;
    const avatarColor = existingData?.avatarColor || undefined;
    const bio = existingData?.bio || '';

    const user: AppUser = {
      id: userDocId,
      authUid: uid,
      name: params.name,
      email: params.email,
      phone: params.phone,
      role: 'admin',
      teamId: teamId,
      walletBalance: 0.0,
      currency: 'Rs.',
      hasPasswordSet: true,
      ...(profileImageUrl ? { profileImageUrl } : {}),
      ...(avatarColor ? { avatarColor } : {}),
      ...(bio ? { bio } : {}),
      createdAt: new Date()
    };

    await setDoc(doc(db, 'users', userDocId), user);
    try {
      await appStorage.setItem(`@last_active_user_doc_id_${uid}`, userDocId);
    } catch (_) { }
    return user;
  },

  signUpMember: async (params: { name: string; email: string; phone: string; password: string; inviteToken?: string; teamId?: string }): Promise<AppUser> => {
    const rawInviteToken = params.inviteToken ?? params.teamId ?? '';
    const { teamId } = await authService.validateInviteToken(rawInviteToken);
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, params.email, params.password);
    } catch (e: any) {
      if (e.code === 'auth/email-already-in-use') {
        cred = await signInWithEmailAndPassword(auth, params.email, params.password);
      } else {
        throw e;
      }
    }
    const uid = cred.user.uid;
    const userDocId = getCanonicalUserDocId(uid, teamId);

    const q = query(collection(db, 'users'), where('authUid', '==', uid));
    const existingSnap = await getDocs(q);
    const docWithImage = existingSnap.docs.find(d => d.data()?.profileImageUrl);
    const existingData = docWithImage ? docWithImage.data() : (!existingSnap.empty ? existingSnap.docs[0].data() : null);
    const profileImageUrl = existingData?.profileImageUrl || undefined;
    const avatarColor = existingData?.avatarColor || undefined;
    const bio = existingData?.bio || '';

    const user: AppUser = {
      id: userDocId,
      authUid: uid,
      name: params.name,
      email: params.email,
      phone: params.phone,
      role: 'user',
      teamId,
      walletBalance: 0.0,
      currency: 'PKR',
      hasPasswordSet: true,
      ...(profileImageUrl ? { profileImageUrl } : {}),
      ...(avatarColor ? { avatarColor } : {}),
      ...(bio ? { bio } : {}),
      createdAt: new Date()
    };

    try {
      await setDoc(doc(db, 'users', userDocId), user);
    } catch (e: any) {
      if (e?.code === 'permission-denied') {
        throw new Error('Team not found or access denied.');
      }
      throw e;
    }
    await updateDoc(doc(db, 'teams', teamId), {
      memberIds: arrayUnion(userDocId)
    });
    try {
      await appStorage.setItem(`@last_active_user_doc_id_${uid}`, userDocId);
    } catch (_) { }

    void notificationService.notify(
      teamId,
      'New Member Joined',
      `${params.name} joined the group.`
    ).catch(err => console.error('Failed to notify member signup:', err));

    return user;
  },

  sendPasswordResetEmail: (email: string) => fbResetEmail(auth, email),

  changePassword: async (current: string, newPass: string) => {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error('Not signed in');
    try {
      const credential = EmailAuthProvider.credential(user.email, current);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPass);
    } catch (e: any) {
      throw new Error(friendlyAuthError(e));
    }
  },

  verifyAndChangeEmail: async (newEmail: string, password: string) => {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error('Not signed in');
    try {
      const credential = EmailAuthProvider.credential(user.email, password);
      await reauthenticateWithCredential(user, credential);
      await verifyBeforeUpdateEmail(user, newEmail);
    } catch (e: any) {
      throw new Error(friendlyAuthError(e));
    }
  },

  signInWithEmail: async (email: string, password: string): Promise<AppUser | null> => {
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (cred.user.emailVerified === true) {
        await authService.claimPendingInvites().catch(() => []);
      }
      return await authService.getAppUser(cred.user.uid);
    } catch (e: any) {
      throw new Error(friendlyAuthError(e));
    }
  },

  getCachedAppUser: async (uid?: string): Promise<AppUser | null> => {
    try {
      const activeUid = uid || auth.currentUser?.uid;
      if (!activeUid) return null;
      const cached = await appStorage.getItem(`@cached_app_user_${activeUid}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (!parsed.authUid || parsed.authUid === activeUid) {
          return parsed;
        }
      }
      const genericCached = await appStorage.getItem('@last_active_user_cache');
      if (genericCached) {
        const parsed = JSON.parse(genericCached);
        if (parsed.authUid === activeUid) {
          return parsed;
        }
      }
    } catch (_) { }
    return null;
  },

  getCachedUserTeams: async (uid?: string): Promise<any[] | null> => {
    try {
      const activeUid = uid || auth.currentUser?.uid;
      if (activeUid) {
        const cached = await appStorage.getItem(`@cached_user_teams_${activeUid}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch (_) { }
    return null;
  },

  bootstrapUserSession: async (
    uid: string,
    fallbackEmail?: string
  ): Promise<{ appUser: AppUser | null; teams: any[] | null }> => {
    const activeUid = auth.currentUser?.uid;
    if (!uid || (activeUid && activeUid !== uid)) return { appUser: null, teams: null };
    try {
      const email = fallbackEmail || auth.currentUser?.email || undefined;
      if (email) {
        await authService.migrateLegacyUserDocuments(uid, email);
      }
      if (auth.currentUser?.emailVerified === true) {
        await authService.claimPendingInvites().catch(() => []);
      }

      const q = query(collection(db, 'users'), where('authUid', '==', uid));
      const snap = await getDocs(q);
      if (snap.empty) {
        const [cachedUser, cachedTeams] = await Promise.all([
          authService.getCachedAppUser(uid),
          authService.getCachedUserTeams(uid),
        ]);
        return { appUser: cachedUser, teams: cachedTeams ?? [] };
      }

      const [appUser, teams] = await Promise.all([
        resolveAppUserFromSnapshot(snap, uid),
        resolveTeamsFromSnapshot(snap, uid).catch(async () => {
          return await authService.getCachedUserTeams(uid);
        }),
      ]);

      return { appUser, teams };
    } catch (err) {
      return { appUser: null, teams: null };
    }
  },

  /**
   * Backward-compatible migration helper for legacy `users` docs keyed by `uid`
   * (without `authUid`) or legacy `${charSum}_${teamId}` docs before strict rules cutover.
   */
  migrateLegacyUserDocuments: async (uid: string, email?: string): Promise<void> => {
    if (!uid) return;
    try {
      const personalRef = doc(db, 'users', uid);
      const personalSnap = await getDoc(personalRef);
      if (personalSnap.exists()) {
        const pData = personalSnap.data();
        if (!pData?.authUid) {
          await setDoc(personalRef, { ...pData, authUid: uid }, { merge: true }).catch(() => { });
        }
      }
    } catch (_) {
      // Safe no-op if legacy doc doesn't exist or rules already enforce strict schema
    }
  },

  getAppUser: async (uid: string, fallbackEmail?: string): Promise<AppUser | null> => {
    const activeUid = auth.currentUser?.uid;
    if (!uid || (activeUid && activeUid !== uid)) return null;
    try {
      const email = fallbackEmail || auth.currentUser?.email || undefined;
      if (email) {
        await authService.migrateLegacyUserDocuments(uid, email);
      }
      if (auth.currentUser?.emailVerified === true) {
        await authService.claimPendingInvites().catch(() => []);
      }
      const q = query(collection(db, 'users'), where('authUid', '==', uid));
      const snap = await getDocs(q);
      if (snap.empty) {
        return await authService.getCachedAppUser(uid);
      }
      return await resolveAppUserFromSnapshot(snap, uid);
    } catch (err) {
      // Offline fallback: load from persistent local cache
      return await authService.getCachedAppUser(uid);
    }
  },

  getUserTeams: async (uid: string): Promise<any[]> => {
    const activeUid = auth.currentUser?.uid;
    if (!uid || (activeUid && activeUid !== uid)) return [];
    try {
      const q = query(collection(db, 'users'), where('authUid', '==', uid));
      const snap = await getDocs(q);
      return await resolveTeamsFromSnapshot(snap, uid);
    } catch (err) {
      return (await authService.getCachedUserTeams(uid)) ?? [];
    }
  },

  createTeam: async (teamName: string): Promise<string> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Not logged in');
    const uid = user.uid;
    const email = user.email!;
    const { teamId } = await createTeamWithInitialInvite({
      teamName,
      adminUid: uid
    });
    const userDocId = getCanonicalUserDocId(uid, teamId);

    const q = query(collection(db, 'users'), where('authUid', '==', uid));
    const existingSnap = await getDocs(q);
    const docWithImage = existingSnap.docs.find(d => d.data()?.profileImageUrl);
    const existingData = docWithImage ? docWithImage.data() : (!existingSnap.empty ? existingSnap.docs[0].data() : null);
    const name = existingData?.name || 'Admin';
    const profileImageUrl = existingData?.profileImageUrl || undefined;
    const avatarColor = existingData?.avatarColor || undefined;
    const bio = existingData?.bio || '';
    const phone = existingData?.phone || '';

    await setDoc(doc(db, 'users', userDocId), {
      id: userDocId,
      authUid: uid,
      name,
      email,
      phone,
      role: 'admin',
      teamId,
      walletBalance: 0,
      currency: 'Rs.',
      ...(profileImageUrl ? { profileImageUrl } : {}),
      ...(avatarColor ? { avatarColor } : {}),
      ...(bio ? { bio } : {}),
      createdAt: new Date()
    });
    try {
      await appStorage.setItem(`@last_active_user_doc_id_${uid}`, userDocId);
    } catch (_) { }

    return teamId;
  },

  addMemberByEmail: async (params: { email: string; name: string; teamId: string }): Promise<TeamInvite> => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Not logged in');

    const normalizedEmail = normalizeEmail(params.email);
    const trimmedName = params.name.trim();
    if (!normalizedEmail) {
      throw new Error('Please enter a valid email address.');
    }

    const teamMembersQuery = query(
      collection(db, 'users'),
      where('teamId', '==', params.teamId)
    );
    const existingMembersSnap = await getDocs(teamMembersQuery);
    const duplicateMember = existingMembersSnap.docs.find((memberDoc) => {
      const existingEmail = memberDoc.data()?.email;
      return typeof existingEmail === 'string' && existingEmail.trim().toLowerCase() === normalizedEmail;
    });

    if (duplicateMember) {
      throw new Error('A member with this email already exists in this team.');
    }

    const pendingInvitesQuery = query(
      collection(db, 'teamInvites'),
      where('teamId', '==', params.teamId),
      where('status', '==', 'pending')
    );
    const pendingInvitesSnap = await getDocs(pendingInvitesQuery);
    const duplicateInvite = pendingInvitesSnap.docs.find((inviteDoc) => {
      const existingEmail = inviteDoc.data()?.email;
      return typeof existingEmail === 'string' && existingEmail.trim().toLowerCase() === normalizedEmail;
    });

    if (duplicateInvite) {
      throw new Error('An invitation for this email already exists in this team.');
    }

    const inviteRef = doc(collection(db, 'teamInvites'));
    const inviteId = inviteRef.id;
    const invite: TeamInvite = {
      id: inviteId,
      email: normalizedEmail,
      name: trimmedName,
      teamId: params.teamId,
      invitedBy: currentUser.uid,
      role: 'user',
      status: 'pending',
      createdAt: new Date()
    };
    await setDoc(inviteRef, invite);
    return invite;
  },

  claimPendingInvites: async (): Promise<AppUser[]> => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email || currentUser.emailVerified !== true) {
      return [];
    }

    const uid = currentUser.uid;
    const verifiedEmail = normalizeEmail(currentUser.email);
    const invitesQuery = query(
      collection(db, 'teamInvites'),
      where('email', '==', verifiedEmail),
      where('status', '==', 'pending')
    );
    const invitesSnap = await getDocs(invitesQuery);
    if (invitesSnap.empty) return [];

    const existingQuery = query(collection(db, 'users'), where('authUid', '==', uid));
    const existingSnap = await getDocs(existingQuery);
    const docWithImage = existingSnap.docs.find(d => d.data()?.profileImageUrl);
    const existingData = docWithImage ? docWithImage.data() : (!existingSnap.empty ? existingSnap.docs[0].data() : null);

    const claimedUsers: AppUser[] = [];

    for (const inviteDoc of invitesSnap.docs) {
      const inviteData = inviteDoc.data() as TeamInvite;
      if (
        !inviteData.teamId ||
        inviteData.status !== 'pending' ||
        inviteData.email?.trim().toLowerCase() !== verifiedEmail
      ) {
        continue;
      }

      const userDocId = getCanonicalUserDocId(uid, inviteData.teamId);
      const userDocRef = doc(db, 'users', userDocId);
      const existingMemberSnap = await getDoc(userDocRef);

      let memberUser: AppUser;
      if (existingMemberSnap.exists() && existingMemberSnap.data()?.authUid === uid) {
        memberUser = { id: userDocId, ...existingMemberSnap.data() } as unknown as AppUser;
      } else {
        memberUser = {
          id: userDocId,
          authUid: uid,
          name: existingData?.name || inviteData.name || currentUser.displayName || verifiedEmail.split('@')[0],
          email: verifiedEmail,
          phone: existingData?.phone || '',
          role: inviteData.role || 'user',
          teamId: inviteData.teamId,
          walletBalance: 0.0,
          currency: 'Rs.',
          ...(existingData?.profileImageUrl ? { profileImageUrl: existingData.profileImageUrl } : {}),
          ...(existingData?.avatarColor ? { avatarColor: existingData.avatarColor } : {}),
          ...(existingData?.bio ? { bio: existingData.bio } : {}),
          createdAt: new Date()
        };
        await setDoc(userDocRef, memberUser);
        await updateDoc(doc(db, 'teams', inviteData.teamId), {
          memberIds: arrayUnion(userDocId)
        });
      }

      await updateDoc(doc(db, 'teamInvites', inviteDoc.id), {
        status: 'claimed',
        claimedBy: uid,
        claimedAt: new Date()
      });

      claimedUsers.push(memberUser);
    }

    return claimedUsers;
  },

  removeMember: async (userDocId: string, teamId: string) => {
    await updateDoc(doc(db, 'teams', teamId), {
      memberIds: arrayRemove(userDocId)
    });
    await deleteDoc(doc(db, 'users', userDocId));
  },

  updateMemberRole: async (userDocId: string, newRole: UserRole) => {
    await updateDoc(doc(db, 'users', userDocId), {
      role: newRole
    });
  },

  getTeamMembers: (teamId: string, callback: (users: AppUser[]) => void) => {
    const q = query(collection(db, 'users'), where('teamId', '==', teamId));
    return onSnapshot(q, (snap) => {
      const now = new Date();
      const users = snap.docs
        .map(d => {
          const data = d.data();
          let deleteAtDate = null;
          if (data.deleteAt) {
            deleteAtDate = data.deleteAt.toDate ? data.deleteAt.toDate() : new Date(data.deleteAt);
          }
          return { id: d.id, ...data, deleteAt: deleteAtDate } as unknown as AppUser;
        })
        .filter(u => {
          if (!u.deactivated) return true;
          // Show deactivated user only if they are pending deletion and it hasn't expired yet
          if (u.deleted && u.deleteAt && u.deleteAt > now) return true;
          return false;
        });
      callback(users);
    });
  },

  syncProfileAcrossGroups: async (userId: string, data: ProfileUpdatePayload) => {
    try {
      const baseUid = auth.currentUser?.uid;
      if (!baseUid) return;

      const fieldsToSync = sanitizeProfileUpdate(data);

      if (Object.keys(fieldsToSync).length === 0) return;

      const q = query(collection(db, 'users'), where('authUid', '==', baseUid));
      const snap = await getDocs(q);

      const updatePromises: Promise<any>[] = [];
      const docIds = new Set<string>();

      snap.docs.forEach(d => {
        if (d.data()?.authUid !== baseUid) return;
        docIds.add(d.id);
        updatePromises.push(updateDoc(doc(db, 'users', d.id), fieldsToSync).catch(() => { }));
      });

      if (!docIds.has(baseUid)) {
        updatePromises.push(
          getDoc(doc(db, 'users', baseUid)).then(bSnap => {
            if (bSnap.exists() && bSnap.data()?.authUid === baseUid) {
              return updateDoc(doc(db, 'users', baseUid), fieldsToSync);
            }
          }).catch(() => { })
        );
      }

      await Promise.all(updatePromises);

      // Keep AsyncStorage user caches updated
      try {
        const cached = await appStorage.getItem(`@cached_app_user_${baseUid}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (!parsed.authUid || parsed.authUid === baseUid) {
            const updated = { ...parsed, ...fieldsToSync };
            await appStorage.setItem(`@cached_app_user_${baseUid}`, JSON.stringify(updated));
          }
        }
        const genericCached = await appStorage.getItem('@last_active_user_cache');
        if (genericCached) {
          const parsed = JSON.parse(genericCached);
          if (parsed.authUid === baseUid) {
            const updated = { ...parsed, ...fieldsToSync };
            await appStorage.setItem('@last_active_user_cache', JSON.stringify(updated));
          }
        }
      } catch (_) { }
    } catch (err) {
      console.log('Error syncing profile across groups:', err);
    }
  },

  uploadProfileImage: async (userId: string, imageUri: string): Promise<string> => {
    try {
      const isGroup = userId.startsWith('group_');
      const cleanId = isGroup ? userId.replace('group_', '') : userId;
      const ownerUid = auth.currentUser?.uid || (cleanId.includes('_') ? cleanId.split('_')[0] : cleanId);
      const path = isGroup
        ? `groups/${cleanId}/${Date.now()}.jpg`
        : `profiles/${ownerUid}/${Date.now()}.jpg`;
      const storageRef = ref(storage, path);

      let blob: Blob;
      try {
        const response = await fetch(imageUri);
        blob = await response.blob();
      } catch {
        blob = await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.onload = function () { resolve(xhr.response); };
          xhr.onerror = function (e) { reject(e); };
          xhr.responseType = "blob";
          xhr.open("GET", imageUri, true);
          xhr.send(null);
        });
      }

      if (blob) {
        await uploadBytes(storageRef, blob, {
          contentType: blob.type || 'image/jpeg',
        });
        const url = await getDownloadURL(storageRef);
        if (isGroup) {
          await updateDoc(doc(db, 'teams', cleanId), { groupImageUrl: url });
        } else {
          await updateDoc(doc(db, 'users', userId), { profileImageUrl: url });
          await authService.syncProfileAcrossGroups(userId, { profileImageUrl: url });
        }
        return url;
      }
      throw new Error('Blob creation failed');
    } catch (err: any) {
      console.log('Firebase Storage upload fallback:', err?.message || err);
      // Fallback: Save local image URI directly so profile & group image updates seamlessly
      const cleanId = userId.startsWith('group_') ? userId.replace('group_', '') : userId;
      if (userId.startsWith('group_')) {
        await updateDoc(doc(db, 'teams', cleanId), { groupImageUrl: imageUri });
      } else {
        await updateDoc(doc(db, 'users', userId), { profileImageUrl: imageUri });
        await authService.syncProfileAcrossGroups(userId, { profileImageUrl: imageUri });
      }
      return imageUri;
    }
  },

  uploadReceiptImage: async (imageUri: string, teamId?: string): Promise<string> => {
    try {
      const ownerUid = auth.currentUser?.uid || 'anonymous';
      const resolvedTeamId = teamId || `personal_${ownerUid}`;
      const filename = `receipts/${resolvedTeamId}/${ownerUid}/${Date.now()}_${Math.random().toString(36).substring(2, 8)}.jpg`;
      const storageRef = ref(storage, filename);

      const uploadPromise = (async () => {
        let blob: Blob;
        try {
          const response = await fetch(imageUri);
          blob = await response.blob();
        } catch {
          blob = await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.onload = function () { resolve(xhr.response); };
            xhr.onerror = function (e) { reject(e); };
            xhr.responseType = 'blob';
            xhr.open('GET', imageUri, true);
            xhr.send(null);
          });
        }

        if (blob!) {
          await uploadBytes(storageRef, blob!, {
            contentType: blob!.type || 'image/jpeg',
          });
          return await getDownloadURL(storageRef);
        }
        return imageUri;
      })();

      const timeoutPromise = new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Upload timeout')), 2500)
      );

      return await Promise.race([uploadPromise, timeoutPromise]);
    } catch (err) {
      console.log('Receipt upload fallback to local URI:', err);
      return imageUri;
    }
  },

  updateProfile: async (userId: string, data: ProfileUpdatePayload) => {
    await verifyUserDocOwnership(userId);
    const sanitizedData = sanitizeProfileUpdate(data);
    if (Object.keys(sanitizedData).length === 0) {
      return;
    }
    await updateDoc(doc(db, 'users', userId), sanitizedData);
    await authService.syncProfileAcrossGroups(userId, sanitizedData);
  },

  switchActiveTeam: async (userDocId: string): Promise<AppUser> => {
    const { currentUser, docData } = await verifyUserDocOwnership(userDocId, { requireExistingDoc: true });
    const currentUid = currentUser.uid;
    const data = docData!;

    try {
      await appStorage.setItem(`@last_active_user_doc_id_${currentUid}`, userDocId);
    } catch (_) { }

    // If this group document is missing profileImageUrl, inherit from other docs or cache
    if (!data.profileImageUrl) {
      try {
        let profileImg = '';
        const q = query(collection(db, 'users'), where('authUid', '==', currentUid));
        const allDocs = await getDocs(q);
        const docWithImg = allDocs.docs.find(d => d.data()?.authUid === currentUid && d.data()?.profileImageUrl);
        if (docWithImg) {
          profileImg = docWithImg.data().profileImageUrl;
        } else {
          const cached = await authService.getCachedAppUser(currentUid);
          if (cached?.profileImageUrl) profileImg = cached.profileImageUrl;
        }
        if (profileImg) {
          await updateDoc(doc(db, 'users', userDocId), { profileImageUrl: profileImg });
          data.profileImageUrl = profileImg;
        }
      } catch (_) { }
    }
    return { id: userDocId, ...data } as unknown as AppUser;
  },

  switchToPersonalWorkspace: async (uid: string, email: string, name: string): Promise<AppUser> => {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) throw new Error('Not logged in');
    if (uid && uid !== currentUid) {
      throw new Error('Unauthorized: Cannot switch workspace for another account.');
    }

    // Try to find a personal user doc (where teamId is empty or id matches currentUid)
    const q = query(collection(db, 'users'), where('authUid', '==', currentUid));
    const snap = await getDocs(q);
    const personalDoc = snap.docs.find(d => d.data()?.authUid === currentUid && !d.data()?.teamId);
    const docWithImage = snap.docs.find(d => d.data()?.authUid === currentUid && d.data()?.profileImageUrl);
    const inheritedProfileImage = docWithImage?.data()?.profileImageUrl;
    const inheritedAvatarColor = docWithImage?.data()?.avatarColor;

    let userObj: AppUser;

    if (personalDoc) {
      userObj = { id: personalDoc.id, ...personalDoc.data() } as unknown as AppUser;
      if (!userObj.profileImageUrl && inheritedProfileImage) {
        await updateDoc(doc(db, 'users', userObj.id), { profileImageUrl: inheritedProfileImage });
        userObj.profileImageUrl = inheritedProfileImage;
      }
    } else {
      const personalDocRef = doc(db, 'users', currentUid);
      const personalSnap = await getDoc(personalDocRef);
      if (personalSnap.exists() && personalSnap.data()?.authUid === currentUid) {
        userObj = { id: personalSnap.id, ...personalSnap.data() } as unknown as AppUser;
        if (!userObj.profileImageUrl && inheritedProfileImage) {
          await updateDoc(personalDocRef, { profileImageUrl: inheritedProfileImage });
          userObj.profileImageUrl = inheritedProfileImage;
        }
      } else {
        userObj = {
          id: currentUid,
          authUid: currentUid,
          name: name || email.split('@')[0],
          email: email,
          phone: '',
          role: 'user',
          teamId: '',
          walletBalance: 0.0,
          currency: 'PKR',
          ...(inheritedProfileImage ? { profileImageUrl: inheritedProfileImage } : {}),
          ...(inheritedAvatarColor ? { avatarColor: inheritedAvatarColor } : {}),
          createdAt: new Date()
        };
        await setDoc(personalDocRef, userObj);
      }
    }

    try {
      await appStorage.setItem(`@last_active_user_doc_id_${currentUid}`, userObj.id);
    } catch (_) { }

    return userObj;
  },

  deactivateAccount: async (userId: string, reauthOptions?: ReauthOptions) => {
    await verifyUserDocOwnership(userId);
    try {
      await reauthenticateCurrentUser(reauthOptions);
    } catch (e: any) {
      throw new Error(friendlyAuthError(e));
    }
    await updateDoc(doc(db, 'users', userId), { deactivated: true });
    await fbSignOut(auth);
  },

  deleteAccount: async (userId: string, reauthOptions?: ReauthOptions) => {
    const { docData: userData } = await verifyUserDocOwnership(userId, { requireExistingDoc: true });
    try {
      await reauthenticateCurrentUser(reauthOptions);
    } catch (e: any) {
      throw new Error(friendlyAuthError(e));
    }
    const deleteAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    await updateDoc(doc(db, 'users', userId), {
      deactivated: true,
      deleted: true,
      deleteAt: deleteAt
    });

    // Send deletion notifications to groups sharing with this user
    if (userData?.teamId) {
      const notifRef = doc(collection(db, 'notifications'));
      const nowMs = Date.now();
      await setDoc(notifRef, {
        teamId: userData.teamId,
        title: 'Account Deletion',
        desc: `${userData.name || 'A member'} has scheduled their account for permanent deletion. Their data will remain visible for 30 days.`,
        isTargeted: false,
        ...(auth.currentUser?.uid ? { senderUid: auth.currentUser.uid } : {}),
        createdAt: Timestamp.fromMillis(nowMs),
        expiresAt: Timestamp.fromMillis(nowMs + NOTIFICATION_TTL_MS)
      });
    }
    await fbSignOut(auth);
  },

  signOut: async () => {
    try {
      const uid = auth.currentUser?.uid;
      if (uid) {
        await appStorage.removeItem(`@cached_app_user_${uid}`);
        await appStorage.removeItem(`@cached_user_teams_${uid}`);
        await appStorage.removeItem(`@last_active_user_doc_id_${uid}`);
      }
      await appStorage.removeItem('@last_active_user_cache');
    } catch (_) { }
    try {
      const gsignin = require('@react-native-google-signin/google-signin');
      if (gsignin && gsignin.GoogleSignin) {
        await gsignin.GoogleSignin.signOut();
      }
    } catch (_) { }
    return fbSignOut(auth);
  },

  sendPasswordReset: async (email: string) => {
    try {
      await fbResetEmail(auth, email);
    } catch (e: any) {
      throw new Error(friendlyAuthError(e));
    }
  },

  changeUserPassword: async (currentPass: string, newPass: string, userId: string) => {
    const { currentUser: user } = await verifyUserDocOwnership(userId);
    if (!user.email) throw new Error('No active user logged in.');
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPass);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPass);
      // Send verification email so user confirms the change
      try { await sendEmailVerification(user); } catch (_) { }
    } catch (e: any) {
      throw new Error(friendlyAuthError(e));
    }
  },

  setUserPassword: async (newPass: string, userId: string, reauthOptions?: ReauthOptions) => {
    const { currentUser: user } = await verifyUserDocOwnership(userId);
    if (!user.email) throw new Error('No active user logged in.');
    try {
      await reauthenticateCurrentUser(reauthOptions);
      await updatePassword(user, newPass);
      // Send verification email to confirm password was set
      try { await sendEmailVerification(user); } catch (_) { }
    } catch (e: any) {
      throw new Error(friendlyAuthError(e));
    }
  }
};
