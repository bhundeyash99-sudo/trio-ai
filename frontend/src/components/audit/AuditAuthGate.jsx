import React, { useState } from 'react';
import { Lock, LogOut, ShieldCheck, UserCheck } from 'lucide-react';
import { auditApi, saveAuditSession } from '../../services/auditApi.js';

export function AuditAuthBanner({ session, onSessionChange }) {
  if (!session?.user) return null;
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-[#101727]">
      <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
        <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span>
          Signed in as <strong className="text-slate-900 dark:text-slate-100">{session.user.email}</strong>
        </span>
        <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300">
          {session.user.role}
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          saveAuditSession(null);
          onSessionChange(null);
        }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Sign Out</span>
      </button>
    </div>
  );
}

export function AuditAuthGate({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res =
        mode === 'register'
          ? await auditApi.register({ email, password, name: name || undefined })
          : await auditApi.login({ email, password });
      const nextSession = { user: res.user, token: res.token };
      saveAuditSession(nextSession);
      onAuthenticated(nextSession);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-[#101727]">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-200 bg-violet-50 text-violet-600 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            TRIO Audit Security Workspace
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Sign in or register an auditor account to run isolated, RBAC-protected assessments.
          </p>
        </div>
      </div>

      <div className="mt-5 inline-flex w-full rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-[#0b111d]">
        <button
          type="button"
          aria-pressed={mode === 'login'}
          onClick={() => {
            setMode('login');
            setError('');
          }}
          className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
            mode === 'login'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#101727] dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          aria-pressed={mode === 'register'}
          onClick={() => {
            setMode('register');
            setError('');
          }}
          className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
            mode === 'register'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#101727] dark:text-slate-100'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        {mode === 'register' && (
          <div>
            <label htmlFor="audit-auth-name" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Full Name
            </label>
            <input
              id="audit-auth-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex Rivera"
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
            />
          </div>
        )}

        <div>
          <label htmlFor="audit-auth-email" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Email Address
          </label>
          <input
            id="audit-auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="auditor@company.com"
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
          />
        </div>

        <div>
          <label htmlFor="audit-auth-password" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Password (min 8 characters)
          </label>
          <input
            id="audit-auth-password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••••"
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
          />
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{loading ? 'Please wait...' : mode === 'register' ? 'Register & Continue' : 'Sign In'}</span>
        </button>
      </form>
    </div>
  );
}
