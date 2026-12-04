import React, { useState, useEffect } from 'react';
import { X, Mail, Lock, UserCheck, ShieldCheck, KeyRound, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types/carenest';

export function AuthModal() {
  const {
    authModalOpen,
    authModalRole,
    closeAuthModal,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    sendPasswordReset,
  } = useAuth();

  const [roleTab, setRoleTab] = useState<UserRole | 'admin'>(authModalRole);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    setRoleTab(authModalRole);
    setErrorMsg('');
    setInfoMsg('');
  }, [authModalRole, authModalOpen]);

  if (!authModalOpen) return null;

  const passwordStrong =
    password.length >= 8 && /[A-Z]/.test(password) && /[0-9]/.test(password);

  const translateAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method). Please use Google Sign-In below, or enable Email/Password in your Firebase Console.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Google Sign-In popup was closed before completion.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Incorrect email or password. Please verify your credentials or reset your password.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists. Switch to Sign In to continue.';
    }
    return msg;
  };

  const handleGoogle = async () => {
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await signInWithGoogle(roleTab);
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (authMode === 'reset') {
      if (!email.trim()) {
        setErrorMsg('Enter your account email to receive a password reset link.');
        return;
      }
      setBusy(true);
      try {
        await sendPasswordReset(email.trim());
        setInfoMsg('Password reset instructions have been sent to your email address.');
      } catch (err) {
        setErrorMsg(translateAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (authMode === 'signup') {
      if (roleTab === 'admin') {
        setErrorMsg('Administrator access is provisioned by platform oversight only.');
        return;
      }
      if (!displayName.trim() || displayName.trim().length < 2) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (!passwordStrong) {
        setErrorMsg('Password must be at least 8 characters and include an uppercase letter and a number.');
        return;
      }
      setBusy(true);
      try {
        const res = await signUpWithEmail({
          email: email.trim(),
          password,
          displayName: displayName.trim(),
          role: roleTab,
        });
        if (res.needsVerification) {
          setInfoMsg('Account created. A verification email has been sent—please verify your email to unlock booking and care actions.');
        } else {
          closeAuthModal();
        }
      } catch (err) {
        setErrorMsg(translateAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await signInWithEmail({ email: email.trim(), password });
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5 shadow-lg">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-slate-900 tracking-tight">
              {roleTab === 'nurse'
                ? 'Nurse Portal Access'
                : roleTab === 'admin'
                ? 'Administrator Oversight'
                : 'Family Care Account'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {roleTab === 'nurse'
                ? 'Manage credentials, shift availability, attendance, and care logs.'
                : roleTab === 'admin'
                ? 'Sign in with a verified administrator account.'
                : 'Coordinate trusted in-home nursing care for your loved ones.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close authentication modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Role Entry Point Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setRoleTab('family');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              roleTab === 'family'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Family Member
          </button>
          <button
            type="button"
            onClick={() => {
              setRoleTab('nurse');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              roleTab === 'nurse'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Nurse
          </button>
          <button
            type="button"
            onClick={() => {
              setRoleTab('admin');
              setAuthMode('login');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              roleTab === 'admin'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Administrator
          </button>
        </div>

        {/* Google Sign-In Primary Option */}
        <button
          type="button"
          disabled={busy}
          onClick={handleGoogle}
          className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="w-4 h-4" />
          Continue with Google ({roleTab === 'nurse' ? 'Nurse' : roleTab === 'admin' ? 'Admin' : 'Family'})
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200" />
          <span className="px-3 text-xs text-slate-500">or use email credentials</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="flex items-start gap-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {authMode === 'signup' && roleTab !== 'admin' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={roleTab === 'nurse' ? 'e.g. Nadia Karim, RN' : 'e.g. Tariq Rahman'}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>
          </div>

          {authMode !== 'reset' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === 'signup' ? '8+ chars, 1 uppercase, 1 number' : 'Enter password'}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full px-4 py-2.5 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {busy
              ? 'Processing...'
              : authMode === 'signup'
              ? `Create ${roleTab === 'nurse' ? 'Nurse' : 'Family'} Account`
              : authMode === 'reset'
              ? 'Send Password Reset Email'
              : 'Sign In with Email'}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-100">
          {roleTab !== 'admin' ? (
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'signup' ? 'login' : 'signup');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className="hover:text-[#0F766E] font-medium"
            >
              {authMode === 'signup' ? 'Already registered? Sign In' : 'New to CareNest? Create Account'}
            </button>
          ) : (
            <span className="text-slate-500">Admin access verified on sign-in</span>
          )}

          <button
            type="button"
            onClick={() => {
              setAuthMode(authMode === 'reset' ? 'login' : 'reset');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className="inline-flex items-center gap-1 hover:text-[#0F766E]"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {authMode === 'reset' ? 'Back to Sign In' : 'Reset Password'}
          </button>
        </div>
      </div>
    </div>
  );
}
