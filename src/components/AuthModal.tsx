import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import { formatFirebaseAuthError, useAuth } from '../contexts/AuthContext';
import { BrandLogoGold } from './BrandLogoGold';
import { getPasswordStrength } from '../pages/AuthPages';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'signin' | 'signup';
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthModal({ open, initialMode = 'signin', onClose, onSuccess }: AuthModalProps) {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, sendResetEmail } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  if (!open) return null;

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await signInWithGoogle();
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password, rememberMe);
        onSuccess?.();
        onClose();
      } else if (mode === 'signup') {
        await registerWithEmail(name, email, password);
        setNotice('Account created. A verification email has been sent if enabled in Firebase.');
        onSuccess?.();
        onClose();
      } else {
        await sendResetEmail(email);
        setNotice('Password reset instructions were sent to your email address.');
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#080A05]/80 p-0 sm:p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="auth-shell-card relative w-full max-w-md max-h-[92dvh] overflow-y-auto um-scroll rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-7 text-white">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute right-3.5 top-3.5 flex h-10 w-10 items-center justify-center rounded-xl text-[#A5A59A] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2.5">
          <BrandLogoGold className="h-8 w-8" />
          <span className="font-display text-lg font-bold text-white">UnderstandMe</span>
        </div>

        {mode !== 'forgot' && (
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#11140A] p-1">
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setMode('signin');
              }}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-[0.06em] cursor-pointer ${
                mode === 'signin' ? 'auth-gradient-btn' : 'text-[#A5A59A] hover:text-white'
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setMode('signup');
              }}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-[0.06em] cursor-pointer ${
                mode === 'signup' ? 'auth-gradient-btn' : 'text-[#A5A59A] hover:text-white'
              }`}
            >
              Sign Up
            </button>
          </div>
        )}

        <h2 id="auth-modal-title" className="mt-5 font-display text-2xl font-bold text-white">
          {mode === 'signin'
            ? 'Welcome Back'
            : mode === 'signup'
              ? 'Create Your Account'
              : 'Reset Your Password'}
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#A5A59A]">
          {mode === 'signin'
            ? 'Enter your email and password to access your account.'
            : mode === 'signup'
              ? 'Join UnderstandMe and start understanding anything with AI.'
              : 'Enter your email to receive a password reset link.'}
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F05E5E]/35 bg-[#F05E5E]/10 p-3 text-xs text-[#FCA5A5]">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-[#F05E5E]" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#8BC400]/35 bg-[#8BC400]/12 p-3 text-xs text-[#D6EC59]">
            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-[#8BC400]" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#D6D6CC]">Full Name</label>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="auth-input min-h-[44px] py-2.5 pl-9 pr-3 text-sm"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#D6D6CC]">Email Address</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="auth-input min-h-[44px] py-2.5 pl-9 pr-3 text-sm"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-[#D6D6CC]">Password</label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setMode('forgot');
                    }}
                    className="text-xs font-medium text-[#D8AD55] hover:text-[#FFD600] cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="auth-input min-h-[44px] py-2.5 pl-9 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#A5A59A] hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {mode === 'signup' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#D6D6CC]">Confirm Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="auth-input min-h-[44px] py-2.5 pl-9 pr-3 text-sm"
                  />
                </div>
              </div>
              {password && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#A5A59A]">Strength</span>
                    <span className={`font-semibold ${strength.textColor}`}>{strength.label}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((level) => (
                      <span
                        key={level}
                        className={`h-1 rounded-full ${
                          level <= strength.score ? strength.barColor : 'bg-white/10'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {mode === 'signin' && (
            <label className="inline-flex items-center gap-2 text-xs text-[#A5A59A] cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 accent-[#FFD600]"
              />
              Remember me
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            className="auth-gradient-btn mt-1 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm cursor-pointer disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'signin' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Email'}
          </button>
        </form>

        {mode !== 'forgot' && (
          <>
            <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-[0.08em] text-[#A5A59A]">
              <div className="h-px flex-1 bg-white/12" />
              <span>or</span>
              <div className="h-px flex-1 bg-white/12" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading}
              className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-[#11140A] px-4 py-2.5 text-sm font-semibold text-white hover:border-[#D8AD55]/50 transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Continue with Google
            </button>
          </>
        )}

        {mode === 'forgot' && (
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setMode('signin');
              }}
              className="text-xs font-semibold text-[#FFD600] hover:underline cursor-pointer"
            >
              Back to Login
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
