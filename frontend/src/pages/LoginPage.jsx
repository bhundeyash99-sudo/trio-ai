import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { AuthLayout } from '../components/auth/AuthLayout.jsx';
import { GoogleAuthButton } from '../components/auth/GoogleAuthButton.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getFirebaseAuthErrorMessage } from '../utils/firebaseAuthErrors.js';
import './LoginPage.css';

export function LoginPage() {
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const isBusy = submitting || googleSubmitting;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isBusy) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await login(trimmedEmail, password, rememberMe);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(getFirebaseAuthErrorMessage(err, 'Unable to sign in. Please check your credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isBusy) return;
    setError('');
    setGoogleSubmitting(true);
    try {
      await loginWithGoogle();
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(getFirebaseAuthErrorMessage(err, 'Google sign-in failed. Please try again.'));
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your TRIO AI event planning workspace."
      shellClassName="trio-login-luxury"
    >
      {error && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#F18B72]/70 bg-[#F18B72]/15 px-3.5 py-3 text-xs text-[#092D3B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#092D3B]" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="login-email"
            className="mb-1.5 block text-xs font-medium text-[#092D3B]"
          >
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#367889]" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isBusy}
              placeholder="you@company.com"
              className="w-full rounded-xl border border-[#367889]/35 bg-white py-2.5 pl-10 pr-3.5 text-sm text-[#092D3B] placeholder:text-[#367889]/70 transition-colors focus:border-[#123F50] focus:ring-2 focus:ring-[#367889]/20 focus:outline-none disabled:opacity-60"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-[#092D3B]"
            >
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-[#367889] transition-colors hover:text-[#092D3B] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#367889]" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isBusy}
              placeholder="Enter your password"
              className="w-full rounded-xl border border-[#367889]/35 bg-white py-2.5 pl-10 pr-10 text-sm text-[#092D3B] placeholder:text-[#367889]/70 transition-colors focus:border-[#123F50] focus:ring-2 focus:ring-[#367889]/20 focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              disabled={isBusy}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#367889] transition-colors hover:text-[#092D3B]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-0.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#123F50] select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              disabled={isBusy}
              className="h-3.5 w-3.5 rounded border-[#367889]/50 bg-white accent-[#123F50]"
            />
            <span>Remember me on this device</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#123F50] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#092D3B]/25 transition-all hover:bg-[#092D3B] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
        </button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-[#367889]/25" />
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#367889]">
          or
        </span>
        <div className="h-px flex-1 bg-[#367889]/25" />
      </div>

      <GoogleAuthButton
        onClick={handleGoogleSignIn}
        disabled={isBusy}
        loading={googleSubmitting}
      />

      <p className="mt-6 text-center text-xs text-[#123F50]">
        Don&apos;t have an account?{' '}
        <Link
          to="/register"
          className="font-semibold text-[#123F50] underline decoration-[#367889]/50 underline-offset-2 transition-colors hover:text-[#092D3B]"
        >
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
