import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, User } from 'lucide-react';
import { AuthLayout } from '../components/auth/AuthLayout.jsx';
import { GoogleAuthButton } from '../components/auth/GoogleAuthButton.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getFirebaseAuthErrorMessage } from '../utils/firebaseAuthErrors.js';
import './RegisterPage.css';

export function RegisterPage() {
  const { signup, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const isBusy = submitting || googleSubmitting;

  const passwordHasMinLength = password.length >= 6;
  const passwordHasLetterAndNumber = /[A-Za-z]/.test(password) && /\d/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isBusy) return;

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!passwordHasMinLength) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await signup(trimmedName, trimmedEmail, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(getFirebaseAuthErrorMessage(err, 'Unable to create your account. Please try again.'));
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
      navigate('/', { replace: true });
    } catch (err) {
      setError(getFirebaseAuthErrorMessage(err, 'Google sign-in failed. Please try again.'));
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start planning smarter events with TRIO AI's three-agent core."
      shellClassName="trio-register-luxury"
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
            htmlFor="register-name"
            className="mb-1.5 block text-xs font-medium text-[#092D3B]"
          >
            Full name
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#367889]" />
            <input
              id="register-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={isBusy}
              placeholder="Alex Rivera"
              className="w-full rounded-xl border border-[#367889]/35 bg-white py-2.5 pl-10 pr-3.5 text-sm text-[#092D3B] placeholder:text-[#367889]/70 transition-colors focus:border-[#123F50] focus:ring-2 focus:ring-[#367889]/20 focus:outline-none disabled:opacity-60"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="register-email"
            className="mb-1.5 block text-xs font-medium text-[#092D3B]"
          >
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#367889]" />
            <input
              id="register-email"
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
          <label
            htmlFor="register-password"
            className="mb-1.5 block text-xs font-medium text-[#092D3B]"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#367889]" />
            <input
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isBusy}
              placeholder="Create a strong password"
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

        <div>
          <label
            htmlFor="register-confirm-password"
            className="mb-1.5 block text-xs font-medium text-[#092D3B]"
          >
            Confirm password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#367889]" />
            <input
              id="register-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isBusy}
              placeholder="Repeat your password"
              className="w-full rounded-xl border border-[#367889]/35 bg-white py-2.5 pl-10 pr-10 text-sm text-[#092D3B] placeholder:text-[#367889]/70 transition-colors focus:border-[#123F50] focus:ring-2 focus:ring-[#367889]/20 focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              disabled={isBusy}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#367889] transition-colors hover:text-[#092D3B]"
            >
              {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Password validation hints */}
        <div className="space-y-1 rounded-xl border border-[#367889]/25 bg-[#FFF1D6]/60 px-3 py-2.5 text-[11px]">
          <div className={`flex items-center gap-1.5 ${passwordHasMinLength ? 'font-medium text-[#092D3B]' : 'text-[#367889]'}`}>
            <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${passwordHasMinLength ? 'text-[#123F50]' : 'text-[#367889]/75'}`} />
            <span>At least 6 characters</span>
          </div>
          <div className={`flex items-center gap-1.5 ${passwordHasLetterAndNumber ? 'font-medium text-[#092D3B]' : 'text-[#367889]'}`}>
            <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${passwordHasLetterAndNumber ? 'text-[#123F50]' : 'text-[#367889]/75'}`} />
            <span>Recommended: mix of letters and numbers</span>
          </div>
          {confirmPassword.length > 0 && (
            <div className={`flex items-center gap-1.5 font-medium ${passwordsMatch ? 'text-[#092D3B]' : 'text-[#092D3B]'}`}>
              <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${passwordsMatch ? 'text-[#123F50]' : 'text-[#F18B72]'}`} />
              <span>{passwordsMatch ? 'Passwords match' : 'Passwords do not match'}</span>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#123F50] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#092D3B]/25 transition-all hover:bg-[#092D3B] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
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
        label="Sign up with Google"
      />

      <p className="mt-6 text-center text-xs text-[#123F50]">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-semibold text-[#123F50] underline decoration-[#367889]/50 underline-offset-2 transition-colors hover:text-[#092D3B]"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
