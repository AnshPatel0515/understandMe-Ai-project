import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { checkIsAdminRecord, getOrCreateUserProfile } from '../lib/db';
import { fetchSubscriptionStatus, QUOTA_UPDATED_EVENT } from '../lib/api';
import { fetchPublicPricingConfig } from '../lib/adminApi';
import { DEFAULT_PRICING_CONFIG, type PlatformPricingConfig } from '../../shared/plans';
import type { SubscriptionStatusResponse, UserProfile } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  subscription: SubscriptionStatusResponse | null;
  subscriptionLoading: boolean;
  pricingConfig: PlatformPricingConfig;
  authReady: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadUser: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSubscription: () => Promise<void>;
  refreshPricingConfig: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function formatFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing. Please try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled yet in Firebase Console. Please use Google Sign-In, or enable Email/Password under Authentication > Sign-in method.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please double-check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a short while and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionStatusResponse | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [pricingConfig, setPricingConfig] = useState<PlatformPricingConfig>(DEFAULT_PRICING_CONFIG);
  const [authReady, setAuthReady] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const refreshPricingConfig = useCallback(async () => {
    const cfg = await fetchPublicPricingConfig();
    setPricingConfig(cfg.pricing);
  }, []);

  const refreshSubscription = useCallback(async () => {
    const activeUser = auth.currentUser;
    if (!activeUser) {
      setSubscription(null);
      setIsOwner(false);
      setIsAdmin(false);
      return null;
    }
    setSubscriptionLoading(true);
    try {
      const sub = await fetchSubscriptionStatus();
      // Ignore stale responses if the signed-in account changed mid-request
      if (auth.currentUser?.uid !== activeUser.uid) {
        return null;
      }
      setSubscription(sub);
      const serverOwner = Boolean(sub?.isOwner === true);
      setIsOwner(serverOwner);
      if (serverOwner) {
        setIsAdmin(true);
      } else {
        setIsAdmin(false);
      }
      return sub;
    } catch (err) {
      console.error('Could not load subscription status:', err);
      if (auth.currentUser?.uid === activeUser.uid) {
        setSubscription(null);
        setIsOwner(false);
        setIsAdmin(false);
      }
      return null;
    } finally {
      if (auth.currentUser?.uid === activeUser.uid || !auth.currentUser) {
        setSubscriptionLoading(false);
      }
    }
  }, []);

  const loadProfileAndRole = useCallback(async (u: User) => {
    // Fail closed immediately before any async verification finishes
    setIsOwner(false);
    setIsAdmin(false);
    setSubscription(null);
    setSubscriptionLoading(true);

    try {
      const p = await getOrCreateUserProfile(
        u.uid,
        u.email ?? '',
        u.displayName ?? u.email?.split('@')[0] ?? 'Reader',
      );
      if (auth.currentUser?.uid === u.uid) {
        setProfile(p);
      }
    } catch (err) {
      console.error('Could not load user profile:', err);
      if (auth.currentUser?.uid === u.uid) {
        setProfile(null);
      }
    }

    const sub = await refreshSubscription();
    if (auth.currentUser?.uid !== u.uid) return;

    if (sub?.isOwner === true) {
      setIsOwner(true);
      setIsAdmin(true);
      return;
    }
    setIsOwner(false);
    const hasAdminDoc = await checkIsAdminRecord(u.uid);
    if (auth.currentUser?.uid === u.uid) {
      setIsAdmin(hasAdminDoc && Boolean(u.emailVerified));
    }
  }, [refreshSubscription]);

  useEffect(() => {
    void refreshPricingConfig();
  }, [refreshPricingConfig]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      // Clear previous account privileges immediately on any auth change
      setIsOwner(false);
      setIsAdmin(false);
      setSubscription(null);
      setUser(u);
      if (u) {
        await loadProfileAndRole(u);
      } else {
        setProfile(null);
        setSubscriptionLoading(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadProfileAndRole]);

  useEffect(() => {
    const handleQuotaEvent = () => {
      void refreshSubscription();
    };
    window.addEventListener(QUOTA_UPDATED_EVENT, handleQuotaEvent);
    return () => window.removeEventListener(QUOTA_UPDATED_EVENT, handleQuotaEvent);
  }, [refreshSubscription]);

  const signInWithGoogle = useCallback(async () => {
    await setPersistence(auth, browserLocalPersistence);
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string, rememberMe = true) => {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence,
      );
      await signInWithEmailAndPassword(auth, email.trim(), password);
    },
    [],
  );

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    await setPersistence(auth, browserLocalPersistence);
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim() });
    }
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Verification email dispatch may be restricted depending on console setup
    }
    await loadProfileAndRole(cred.user);
  }, [loadProfileAndRole]);

  const sendResetEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('Please sign in first to resend the verification email.');
    }
    await sendEmailVerification(auth.currentUser);
  }, []);

  const reloadUser = useCallback(async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setUser(refreshed);
    if (refreshed.emailVerified) {
      await loadProfileAndRole(refreshed);
    }
    return Boolean(refreshed.emailVerified);
  }, [loadProfileAndRole]);

  const signOut = useCallback(async () => {
    setIsOwner(false);
    setIsAdmin(false);
    setSubscription(null);
    setProfile(null);
    await firebaseSignOut(auth);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await loadProfileAndRole(auth.currentUser);
    }
  }, [loadProfileAndRole]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        subscription,
        subscriptionLoading,
        pricingConfig,
        authReady,
        isOwner,
        isAdmin,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendResetEmail,
        resendVerificationEmail,
        reloadUser,
        signOut,
        refreshProfile,
        refreshSubscription: async () => {
          await refreshSubscription();
        },
        refreshPricingConfig,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
