import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp, onSnapshot } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  BOOTSTRAP_ADMIN_EMAIL,
  handleFirestoreError,
  OperationType,
  clampStr,
  recordAuditLog,
} from '../lib/firebase';
import { seedStarterDirectoryIfAdmin } from '../lib/seedData';
import { UserAccount, UserRole, WorkspaceMode, BLUEPRINT_LIMITS } from '../types/carenest';

interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  isAdmin: boolean;
  authReady: boolean;
  activeWorkspace: WorkspaceMode;
  setActiveWorkspace: (mode: WorkspaceMode) => void;
  authModalOpen: boolean;
  authModalRole: UserRole | 'admin';
  openAuthModal: (role?: UserRole | 'admin') => void;
  closeAuthModal: () => void;
  signInWithGoogle: (intendedRole: UserRole | 'admin') => Promise<void>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    role: UserRole;
  }) => Promise<{ needsVerification: boolean }>;
  signInWithEmail: (params: { email: string; password: string }) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceMode>('discover');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalRole, setAuthModalRole] = useState<UserRole | 'admin'>('family');
  const [pendingRoleSelection, setPendingRoleSelection] = useState<UserRole>('family');

  const openAuthModal = useCallback((role: UserRole | 'admin' = 'family') => {
    setAuthModalRole(role);
    if (role !== 'admin') setPendingRoleSelection(role);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const ensureUserAccountDoc = useCallback(
    async (user: User, preferredRole: UserRole) => {
      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const accountPayload = {
            uid: user.uid,
            displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'CareNest Member', BLUEPRINT_LIMITS.displayNameMax),
            email: clampStr(user.email || '', BLUEPRINT_LIMITS.emailMax),
            phone: '',
            address: '',
            role: preferredRole,
            accountStatus: 'Active',
            photoUrl: clampStr(user.photoURL || '', 500),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, accountPayload);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    []
  );

  useEffect(() => {
    let unsubUserDoc: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }

      setFirebaseUser(user);
      if (!user) {
        setUserAccount(null);
        setIsAdmin(false);
        setActiveWorkspace('discover');
        setAuthReady(true);
        return;
      }

      // Check admin eligibility
      let adminStatus =
        Boolean(user.emailVerified) && user.email === BOOTSTRAP_ADMIN_EMAIL;
      if (!adminStatus && user.emailVerified) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          adminStatus = adminSnap.exists();
        } catch {
          adminStatus = false;
        }
      }
      setIsAdmin(adminStatus);

      if (adminStatus) {
        try {
          await seedStarterDirectoryIfAdmin(user.uid);
        } catch {
          // Non-blocking seed attempt
        }
      }

      // Listen to own user account doc
      const userDocRef = doc(db, 'users', user.uid);
      unsubUserDoc = onSnapshot(
        userDocRef,
        async (snap) => {
          if (snap.exists()) {
            const data = { id: snap.id, ...(snap.data() as UserAccount) };
            setUserAccount(data);
            setActiveWorkspace((prev) => {
              if (prev !== 'discover') return prev;
              if (adminStatus) return 'admin';
              return data.role === 'nurse' ? 'nurse' : 'family';
            });
          } else {
            await ensureUserAccountDoc(user, pendingRoleSelection);
          }
          setAuthReady(true);
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, [ensureUserAccountDoc, pendingRoleSelection]);

  const signInWithGoogle = async (intendedRole: UserRole | 'admin') => {
    const chosenRole: UserRole = intendedRole === 'nurse' ? 'nurse' : 'family';
    setPendingRoleSelection(chosenRole);
    const result = await signInWithPopup(auth, googleProvider);
    await ensureUserAccountDoc(result.user, chosenRole);

    const isAdm =
      Boolean(result.user.emailVerified) &&
      result.user.email === BOOTSTRAP_ADMIN_EMAIL;
    if (intendedRole === 'admin' && isAdm) {
      setActiveWorkspace('admin');
    } else if (chosenRole === 'nurse') {
      setActiveWorkspace('nurse');
    } else {
      setActiveWorkspace('family');
    }
    await recordAuditLog({
      actorRole: isAdm ? 'admin' : chosenRole,
      action: 'USER_GOOGLE_SIGNIN',
      targetType: 'users',
      targetId: result.user.uid,
      details: `Signed in via Google as ${intendedRole}.`,
    });
    setAuthModalOpen(false);
  };

  const signUpWithEmail = async (params: {
    email: string;
    password: string;
    displayName: string;
    role: UserRole;
  }): Promise<{ needsVerification: boolean }> => {
    setPendingRoleSelection(params.role);
    const cred = await createUserWithEmailAndPassword(auth, params.email, params.password);
    await updateProfile(cred.user, {
      displayName: clampStr(params.displayName, BLUEPRINT_LIMITS.displayNameMax),
    });
    await ensureUserAccountDoc(cred.user, params.role);
    await sendEmailVerification(cred.user);
    return { needsVerification: !cred.user.emailVerified };
  };

  const signInWithEmail = async (params: { email: string; password: string }) => {
    const cred = await signInWithEmailAndPassword(auth, params.email, params.password);
    const snap = await getDoc(doc(db, 'users', cred.user.uid));
    const role = snap.exists() ? (snap.data() as UserAccount).role : 'family';
    const isAdm =
      Boolean(cred.user.emailVerified) && cred.user.email === BOOTSTRAP_ADMIN_EMAIL;
    setActiveWorkspace(isAdm ? 'admin' : role === 'nurse' ? 'nurse' : 'family');
    setAuthModalOpen(false);
  };

  const sendPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshAuthUser = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setFirebaseUser({ ...auth.currentUser });
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setActiveWorkspace('discover');
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userAccount,
        isAdmin,
        authReady,
        activeWorkspace,
        setActiveWorkspace,
        authModalOpen,
        authModalRole,
        openAuthModal,
        closeAuthModal,
        signInWithGoogle,
        signUpWithEmail,
        signInWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshAuthUser,
        signOut,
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
