import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { GarageStaffInvite, UserAccount } from '../lib/types';
import {
  checkStaffInviteForEmail,
  claimStaffInvite,
  ensureUserDocument,
} from '../services/firestoreService';

interface AuthContextValue {
  firebaseUser: User | null;
  account: UserAccount | null;
  authReady: boolean;
  pendingStaffInvite: GarageStaffInvite | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  acceptStaffInvite: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pendingStaffInvite, setPendingStaffInvite] = useState<GarageStaffInvite | null>(null);

  const syncAccount = useCallback(async (user: User | null) => {
    if (!user) {
      setAccount(null);
      setPendingStaffInvite(null);
      return;
    }
    try {
      const acc = await ensureUserDocument({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        emailVerified: user.emailVerified,
      });
      setAccount(acc);
      if (acc.role === 'customer' && user.email && user.emailVerified) {
        const invite = await checkStaffInviteForEmail(user.email);
        if (invite && invite.isActive) {
          setPendingStaffInvite(invite);
        } else {
          setPendingStaffInvite(null);
        }
      } else {
        setPendingStaffInvite(null);
      }
    } catch (err) {
      console.error('Failed to sync user account:', err);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      await syncAccount(user);
      setAuthReady(true);
    });
    return unsub;
  }, [syncAccount]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim() });
    }
    await sendEmailVerification(cred.user);
    await syncAccount(cred.user);
  }, [syncAccount]);

  const sendVerificationEmail = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const sendResetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const refreshAccount = useCallback(async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setFirebaseUser(auth.currentUser);
      await syncAccount(auth.currentUser);
    }
  }, [syncAccount]);

  const acceptStaffInvite = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.email || !pendingStaffInvite) return;
    await claimStaffInvite(firebaseUser.uid, firebaseUser.email, pendingStaffInvite);
    await syncAccount(firebaseUser);
  }, [firebaseUser, pendingStaffInvite, syncAccount]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        account,
        authReady,
        pendingStaffInvite,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendVerificationEmail,
        sendResetPassword,
        logout,
        refreshAccount,
        acceptStaffInvite,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
