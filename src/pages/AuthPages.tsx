import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  User as UserIcon,
} from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { formatFirebaseAuthError, useAuth } from '../contexts/AuthContext';

interface LocationState {
  from?: { pathname?: string; search?: string } | string;
}

const AUTH_PATHS = new Set(['/welcome', '/login', '/signup', '/forgot-password', '/verify-email']);

function resolveSafeRedirect(state: unknown): string {
  const s = state as LocationState | null;
  if (!s?.from) return '/';
  const raw =
    typeof s.from === 'string'
      ? s.from
      : `${s.from.pathname || '/'}${s.from.search || ''}`;
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/';
  const pathOnly = raw.split('?')[0].split('#')[0];
  if (AUTH_PATHS.has(pathOnly)) return '/';
  return raw;
}

export function getPasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barColor: string;
  textColor: string;
} {
  if (!password) {
    return { score: 0, label: '', barColor: 'bg-white/10', textColor: 'text-[#A5A59A]' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  const clamped = Math.max(1, Math.min(4, score)) as 1 | 2 | 3 | 4;
  if (password.length < 6 || clamped === 1) {
    return { score: 1, label: 'Weak', barColor: 'bg-[#F05E5E]', textColor: 'text-[#FCA5A5]' };
  }
  if (clamped === 2) {
    return { score: 2, label: 'Fair', barColor: 'bg-[#FFD600]', textColor: 'text-[#FFE666]' };
  }
  if (clamped === 3) {
    return { score: 3, label: 'Good', barColor: 'bg-[#B8D400]', textColor: 'text-[#D6EC59]' };
  }
  return { score: 4, label: 'Strong', barColor: 'bg-[#8BC400]', textColor: 'text-[#B9EC44]' };
}

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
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
  );
}

function AuthModeTabs({ active }: { active: 'login' | 'signup' }) {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div
      role="tablist"
      aria-label="Authentication mode"
      className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#11140A] p-1"
    >
      <button
        type="button"
        role="tab"
        aria-selected={active === 'login'}
        onClick={() => navigate('/login', { replace: true, state: location.state })}
        className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-bold tracking-[0.06em] uppercase transition-all cursor-pointer whitespace-nowrap ${
          active === 'login'
            ? 'auth-gradient-btn'
            : 'bg-transparent text-[#A5A59A] hover:text-white'
        }`}
      >
        Log In
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={active === 'signup'}
        onClick={() => navigate('/signup', { replace: true, state: location.state })}
        className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-bold tracking-[0.06em] uppercase transition-all cursor-pointer whitespace-nowrap ${
          active === 'signup'
            ? 'auth-gradient-btn'
            : 'bg-transparent text-[#A5A59A] hover:text-white'
        }`}
      >
        Sign Up
      </button>
    </div>
  );
}

function AuthAlert({ type, message }: { type: 'error' | 'success'; message: string }) {
  if (!message) return null;
  if (type === 'error') {
    return (
      <div
        role="alert"
        className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#F05E5E]/35 bg-[#F05E5E]/10 px-3.5 py-3 text-xs sm:text-[13px] leading-snug text-[#FCA5A5]"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F05E5E]" />
        <span>{message}</span>
      </div>
    );
  }
  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#8BC400]/35 bg-[#8BC400]/12 px-3.5 py-3 text-xs sm:text-[13px] leading-snug text-[#D6EC59]"
    >
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8BC400]" />
      <span>{message}</span>
    </div>
  );
}

function AuthDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[0.08em] text-[#A5A59A]">
      <div className="h-px flex-1 bg-white/12" />
      <span>or continue with</span>
      <div className="h-px flex-1 bg-white/12" />
    </div>
  );
}

function LoginFormView() {
  const { user, authReady, signInWithEmail, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const targetPath = useMemo(() => resolveSafeRedirect(location.state), [location.state]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authReady && user) {
      navigate(targetPath, { replace: true });
    }
  }, [authReady, user, targetPath, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmail(cleanEmail, password, rememberMe);
      navigate(targetPath, { replace: true });
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      navigate(targetPath, { replace: true });
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div>
      <AuthModeTabs active="login" />

      <div className="mb-6">
        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-white">
          Welcome Back
        </h1>
        <p className="mt-1.5 text-sm text-[#A5A59A]">
          Enter your email and password to access your account.
        </p>
      </div>

      <AuthAlert type="error" message={error} />

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-[#D6D6CC]">
            Email Address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="auth-input min-h-[48px] py-3 pl-10 pr-3.5 text-base sm:text-sm"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="login-password" className="text-xs font-medium text-[#D6D6CC]">
              Password
            </label>
            <Link
              to="/forgot-password"
              state={location.state}
              className="text-xs font-medium text-[#D8AD55] hover:text-[#FFD600] transition-colors"
            >
              Forgot Password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="auth-input min-h-[48px] py-3 pl-10 pr-11 text-base sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#A5A59A] hover:text-white transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-[#A5A59A] select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="h-4 w-4 rounded border-white/25 bg-[#080908] accent-[#FFD600] cursor-pointer"
          />
          <span>Remember me on this device</span>
        </label>

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="auth-gradient-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Sign In</span>
        </button>
      </form>

      <AuthDivider />

      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading || googleLoading}
        className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-[#11140A] px-4 py-3 text-sm font-semibold text-white hover:border-[#D8AD55]/50 hover:bg-[#171B0E] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleGlyph />}
        <span>Continue with Google</span>
      </button>

      <p className="mt-6 text-center text-xs text-[#A5A59A]">
        New to UnderstandMe?{' '}
        <Link
          to="/signup"
          state={location.state}
          className="font-semibold text-[#FFD600] hover:underline"
        >
          Create Account
        </Link>
      </p>
    </div>
  );
}

function SignupFormView() {
  const { user, authReady, registerWithEmail, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const targetPath = useMemo(() => resolveSafeRedirect(location.state), [location.state]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const justRegisteredRef = useMemo(() => ({ current: false }), []);

  useEffect(() => {
    if (authReady && user && !justRegisteredRef.current) {
      navigate(targetPath, { replace: true });
    }
  }, [authReady, user, targetPath, navigate, justRegisteredRef]);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim();

    if (cleanName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter them.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setLoading(true);
    justRegisteredRef.current = true;
    try {
      await registerWithEmail(cleanName, cleanEmail, password);
      navigate('/verify-email', { replace: true, state: { from: targetPath } });
    } catch (err) {
      justRegisteredRef.current = false;
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      navigate(targetPath, { replace: true });
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div>
      <AuthModeTabs active="signup" />

      <div className="mb-5">
        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-white">
          Create Your Account
        </h1>
        <p className="mt-1.5 text-sm text-[#A5A59A]">
          Join UnderstandMe and start understanding anything with AI.
        </p>
      </div>

      <AuthAlert type="error" message={error} />

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div>
          <label htmlFor="signup-name" className="mb-1.5 block text-xs font-medium text-[#D6D6CC]">
            Full Name
          </label>
          <div className="relative">
            <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              required
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="auth-input min-h-[46px] py-2.5 pl-10 pr-3.5 text-base sm:text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="signup-email" className="mb-1.5 block text-xs font-medium text-[#D6D6CC]">
            Email Address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="auth-input min-h-[46px] py-2.5 pl-10 pr-3.5 text-base sm:text-sm"
            />
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="signup-password" className="mb-1.5 block text-xs font-medium text-[#D6D6CC]">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 chars"
                className="auth-input min-h-[46px] py-2.5 pl-10 pr-10 text-base sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#A5A59A] hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="signup-confirm" className="mb-1.5 block text-xs font-medium text-[#D6D6CC]">
              Confirm Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
              <input
                id="signup-confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter"
                className="auth-input min-h-[46px] py-2.5 pl-10 pr-10 text-base sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#A5A59A] hover:text-white cursor-pointer"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        {password && (
          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#A5A59A]">Password strength</span>
              <span className={`font-semibold ${strength.textColor}`}>{strength.label}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((level) => (
                <span
                  key={level}
                  className={`h-1.5 rounded-full transition-colors ${
                    level <= strength.score ? strength.barColor : 'bg-white/10'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs leading-relaxed text-[#A5A59A] select-none">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/25 bg-[#080908] accent-[#FFD600] cursor-pointer"
          />
          <span>
            I agree to the{' '}
            <Link to="/terms" className="text-[#D8AD55] hover:text-[#FFD600] underline">
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link to="/privacy" className="text-[#D8AD55] hover:text-[#FFD600] underline">
              Privacy Policy
            </Link>
            .
          </span>
        </label>

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="auth-gradient-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Create Account</span>
        </button>
      </form>

      <AuthDivider />

      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading || googleLoading}
        className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-[#11140A] px-4 py-2.5 text-sm font-semibold text-white hover:border-[#D8AD55]/50 hover:bg-[#171B0E] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleGlyph />}
        <span>Continue with Google</span>
      </button>

      <p className="mt-5 text-center text-xs text-[#A5A59A]">
        Already have an account?{' '}
        <Link
          to="/login"
          state={location.state}
          className="font-semibold text-[#FFD600] hover:underline"
        >
          Log In
        </Link>
      </p>
    </div>
  );
}

export function WelcomePage() {
  return (
    <AuthShell>
      <LoginFormView />
    </AuthShell>
  );
}

export function LoginPage() {
  return (
    <AuthShell>
      <LoginFormView />
    </AuthShell>
  );
}

export function SignupPage() {
  return (
    <AuthShell>
      <SignupFormView />
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { sendResetEmail } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSent(false);

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      await sendResetEmail(cleanEmail);
      setSent(true);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="space-y-5">
        <Link
          to="/login"
          state={location.state}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A5A59A] hover:text-[#FFD600] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Login
        </Link>

        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-white">
            Reset Your Password
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#A5A59A]">
            Enter the email linked to your UnderstandMe account and we will send you a secure reset link.
          </p>
        </div>

        <AuthAlert type="error" message={error} />
        {sent && (
          <AuthAlert
            type="success"
            message="Password reset email sent. Check your inbox and spam folder, then sign back in with your new password."
          />
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="reset-email" className="mb-1.5 block text-xs font-medium text-[#D6D6CC]">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A5A59A]" />
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="auth-input min-h-[48px] py-3 pl-10 pr-3.5 text-base sm:text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="auth-gradient-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Send Reset Email</span>
          </button>
        </form>

        <p className="pt-2 text-center text-xs text-[#A5A59A]">
          Remembered your password?{' '}
          <Link to="/login" state={location.state} className="font-semibold text-[#FFD600] hover:underline">
            Back to Login
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const { user, authReady, resendVerificationEmail, reloadUser, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const targetPath = useMemo(() => resolveSafeRedirect(location.state), [location.state]);

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    if (user.emailVerified) {
      navigate(targetPath, { replace: true });
    }
  }, [authReady, user, targetPath, navigate]);

  const handleCheck = async () => {
    setError('');
    setNotice('');
    setChecking(true);
    try {
      const verified = await reloadUser();
      if (verified) {
        navigate(targetPath, { replace: true });
      } else {
        setNotice('Email is not verified yet. Open the link from your inbox and try again.');
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setNotice('');
    setResending(true);
    try {
      await resendVerificationEmail();
      setNotice('Verification email sent again. Please check your inbox and spam folder.');
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell>
      <div className="space-y-5">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#D8AD55]/35 bg-[#11140A]">
          <Mail className="h-6 w-6 text-[#FFD600]" />
        </div>

        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-white">
            Verify Your Email
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#A5A59A]">
            We sent a verification link to{' '}
            <span className="font-semibold text-white">{user?.email || 'your email address'}</span>.
            Verifying confirms your account ownership and unlocks verified account privileges.
          </p>
        </div>

        <AuthAlert type="error" message={error} />
        <AuthAlert type="success" message={notice} />

        <div className="space-y-3">
          <button
            type="button"
            disabled={checking || resending}
            onClick={handleCheck}
            className="auth-gradient-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm cursor-pointer disabled:opacity-60"
          >
            {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>I&apos;ve Verified My Email</span>
          </button>

          <button
            type="button"
            disabled={checking || resending}
            onClick={handleResend}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#11140A] px-4 py-2.5 text-sm font-semibold text-white hover:border-[#D8AD55]/50 transition-colors cursor-pointer disabled:opacity-60"
          >
            {resending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span>Resend Verification Email</span>
          </button>

          <button
            type="button"
            onClick={() => navigate(targetPath, { replace: true })}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-transparent text-xs font-semibold text-[#D8AD55] hover:text-[#FFD600] transition-colors cursor-pointer"
          >
            Continue to Homepage
          </button>
        </div>

        <div className="border-t border-white/10 pt-4 flex items-center justify-between text-xs text-[#A5A59A]">
          <span>Wrong account?</span>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/login', { replace: true });
            }}
            className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-[#FFD600] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </AuthShell>
  );
}
