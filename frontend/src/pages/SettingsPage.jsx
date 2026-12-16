import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Moon,
  Server,
  ShieldCheck,
  Sun,
  Trash2
} from 'lucide-react';
import { api } from '../services/api.js';
import { FALLBACK_MODELS, useAiConfig } from '../context/AiConfigContext.jsx';
import { useThemeMode } from '../context/ThemeModeContext.jsx';
import { ErrorBanner } from '../components/common/ErrorBanner.jsx';

const STATUS_META = {
  connected: {
    label: 'Connected',
    badge:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
  },
  not_configured: {
    label: 'Not configured',
    badge:
      'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300'
  },
  connection_failed: {
    label: 'Connection failed',
    badge:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
  },
  invalid_key: {
    label: 'Invalid API key',
    badge:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
  }
};

export function SettingsPage() {
  const { aiStatus, refreshStatus } = useAiConfig();
  const { themeMode, setThemeMode } = useThemeMode();
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState('');

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [savingModels, setSavingModels] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const models = aiStatus.availableModels?.length ? aiStatus.availableModels : FALLBACK_MODELS;
  const [modelPrefs, setModelPrefs] = useState({
    defaultModel: aiStatus.model || 'gemini-4-hydrogen',
    mastermind: aiStatus.agentModels?.mastermind || 'gemini-4-hydrogen',
    workhorse: aiStatus.agentModels?.workhorse || 'gemini-4-hydrogen',
    devilsAdvocate: aiStatus.agentModels?.devilsAdvocate || 'gemini-4-hydrogen'
  });

  useEffect(() => {
    setModelPrefs({
      defaultModel: aiStatus.model || 'gemini-4-hydrogen',
      mastermind: aiStatus.agentModels?.mastermind || 'gemini-4-hydrogen',
      workhorse: aiStatus.agentModels?.workhorse || 'gemini-4-hydrogen',
      devilsAdvocate: aiStatus.agentModels?.devilsAdvocate || 'gemini-4-hydrogen'
    });
  }, [aiStatus.model, aiStatus.agentModels]);

  useEffect(() => {
    api
      .getHealth()
      .then((res) => setHealth(res))
      .catch((err) => setHealthError(err.message))
      .finally(() => setHealthLoading(false));
  }, [aiStatus.configured, aiStatus.status]);

  const statusMeta =
    STATUS_META[aiStatus.status] || STATUS_META.not_configured;

  const handleSaveModels = async (e) => {
    e.preventDefault();
    setSavingModels(true);
    setFeedback(null);
    try {
      await api.updateAiModels({
        defaultModel: modelPrefs.defaultModel,
        agentModels: {
          mastermind: modelPrefs.mastermind,
          workhorse: modelPrefs.workhorse,
          devilsAdvocate: modelPrefs.devilsAdvocate
        }
      });
      await refreshStatus({ openOnUnconfigured: false });
      setFeedback({ type: 'success', message: 'Gemini model assignments updated.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSavingModels(false);
    }
  };

  const handleSaveOrUpdate = async (e) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) {
      setFeedback({ type: 'error', message: 'Enter a Gemini API key to save.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.saveAiKey(apiKeyInput.trim());
      setApiKeyInput('');
      setShowKey(false);
      await refreshStatus({ openOnUnconfigured: false });
      setFeedback({
        type: 'success',
        message: res.message || 'API key validated, encrypted, and saved on server.'
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.data?.message || err.message || 'Could not validate API key.'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const candidate = apiKeyInput.trim() || undefined;
      const res = await api.testAiConnection(candidate, modelPrefs.defaultModel);
      await refreshStatus({ openOnUnconfigured: false });
      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: res.message || 'Connection test failed.'
        });
        return;
      }
      setFeedback({ type: 'success', message: res.message });
    } catch (err) {
      await refreshStatus({ openOnUnconfigured: false });
      setFeedback({
        type: 'error',
        message: err.data?.message || err.message || 'Connection test failed.'
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRemoveKey = async () => {
    if (
      !window.confirm(
        'Remove your personal Gemini API key from encrypted server storage? Mastermind, Workhorse, and Devil\'s Advocate will remain disabled until you add your own key.'
      )
    ) {
      return;
    }
    setRemoving(true);
    setFeedback(null);
    try {
      await api.removeAiKey();
      await refreshStatus({ openOnUnconfigured: false });
      setFeedback({
        type: 'success',
        message: 'Saved Gemini API key removed.'
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Settings & AI Configuration</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your own Google Gemini API credentials. Keys are encrypted at rest on the backend and never exposed to the browser.
        </p>
      </div>

      {healthError && (
        <ErrorBanner
          title="Backend Connection Error"
          message={healthError}
          onDismiss={() => setHealthError('')}
        />
      )}

      {/* Appearance Theme Switcher */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appearance Mode</h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Switch between Light mode (default) and Dark Navy across TRIO AI.
          </p>
        </div>
        <div
          role="group"
          aria-label="Appearance mode selection"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-[#0b111d]"
        >
          <button
            type="button"
            aria-pressed={themeMode === 'dark'}
            onClick={() => setThemeMode('dark')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              themeMode === 'dark'
                ? 'bg-violet-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dark</span>
          </button>
          <button
            type="button"
            aria-pressed={themeMode === 'light'}
            onClick={() => setThemeMode('light')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              themeMode === 'light'
                ? 'bg-violet-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Light</span>
          </button>
        </div>
      </section>

      {/* AI Configuration Section */}
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800/80 dark:bg-[#101727]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-violet-600 dark:text-violet-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">AI Configuration</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Powers Mastermind, Workhorse, and Devil's Advocate
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${statusMeta.badge}`}
          >
            {statusMeta.label}
          </span>
        </div>

        {/* Masked Key & Current Source Summary */}
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-[#0b111d] sm:grid-cols-3">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Saved API Key</div>
            <div className="mt-1 font-mono text-slate-900 dark:text-slate-100">
              {aiStatus.maskedKey || 'None'}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Credential Source</div>
            <div className="mt-1 font-medium text-slate-800 dark:text-slate-200">
              {aiStatus.source === 'user'
                ? 'Personal Encrypted Storage (BYOK)'
                : 'Not configured'}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Active Gemini Model</div>
            <div className="mt-1 font-mono font-medium text-cyan-700 dark:text-cyan-300">{aiStatus.model}</div>
          </div>
        </div>

        {!aiStatus.configured && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Please add your personal Gemini API key in AI Settings to use TRIO AI.</span>
          </div>
        )}

        {aiStatus.lastError && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{aiStatus.lastError}</span>
          </div>
        )}

        {/* Enter / Update / Replace Form */}
        <form onSubmit={handleSaveOrUpdate} className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="settings-gemini-api-key"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {aiStatus.configured ? 'Update or Replace Gemini API Key' : 'Enter Gemini API Key'}
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-700 hover:underline dark:text-cyan-300"
              >
                <span>Get API key</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>

            <div className="relative">
              <input
                id="settings-gemini-api-key"
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setFeedback(null);
                }}
                placeholder={
                  aiStatus.configured
                    ? 'Paste a new Gemini API key to replace the current one...'
                    : 'Paste your Google Gemini API key (AIza...)'
                }
                autoComplete="off"
                spellCheck="false"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-10 font-mono text-xs text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100 dark:placeholder-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="absolute right-2.5 top-2 rounded p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                aria-pressed={showKey}
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {feedback && (
            <div
              role={feedback.type === 'success' ? 'status' : 'alert'}
              aria-live="polite"
              className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={saving || testing || removing || !apiKeyInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-45"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{aiStatus.source === 'user' ? 'Replace & Connect Key' : 'Save & Connect Key'}</span>
            </button>

            <button
              type="button"
              disabled={saving || testing || removing || (!apiKeyInput.trim() && !aiStatus.configured)}
              onClick={handleTestConnection}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-4 py-2 text-xs font-medium text-slate-800 hover:border-cyan-500/50 disabled:opacity-45 dark:border-slate-700 dark:bg-[#151e30] dark:text-slate-200"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{apiKeyInput.trim() ? 'Test Entered Key' : 'Test Saved Connection'}</span>
            </button>

            {aiStatus.source === 'user' && (
              <button
                type="button"
                disabled={saving || testing || removing}
                onClick={handleRemoveKey}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-45 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
              >
                {removing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Remove Key</span>
              </button>
            )}
          </div>
        </form>

        {/* Per-Agent Model Assignment */}
        <form
          onSubmit={handleSaveModels}
          className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800"
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Gemini Model Assignment
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Assign Gemini 3.8 Flash, Gemini 3.5 Flash-Lite, or Gemini 4 Hydrogen to connection checks and each TRIO agent.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-default-model"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Default / Test Model
              </label>
              <select
                id="settings-default-model"
                value={modelPrefs.defaultModel}
                onChange={(e) =>
                  setModelPrefs((p) => ({ ...p, defaultModel: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-mastermind-model"
                className="mb-1 block text-xs font-medium text-violet-700 dark:text-violet-300"
              >
                Agent 1 — Mastermind
              </label>
              <select
                id="settings-mastermind-model"
                value={modelPrefs.mastermind}
                onChange={(e) =>
                  setModelPrefs((p) => ({ ...p, mastermind: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-workhorse-model"
                className="mb-1 block text-xs font-medium text-blue-700 dark:text-blue-300"
              >
                Agent 2 — Workhorse
              </label>
              <select
                id="settings-workhorse-model"
                value={modelPrefs.workhorse}
                onChange={(e) =>
                  setModelPrefs((p) => ({ ...p, workhorse: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-devils-advocate-model"
                className="mb-1 block text-xs font-medium text-cyan-700 dark:text-cyan-300"
              >
                Agent 3 — Devil's Advocate
              </label>
              <select
                id="settings-devils-advocate-model"
                value={modelPrefs.devilsAdvocate}
                onChange={(e) =>
                  setModelPrefs((p) => ({ ...p, devilsAdvocate: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingModels}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-4 py-2 text-xs font-medium text-slate-800 hover:border-violet-500/50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#151e30] dark:text-slate-200"
          >
            {savingModels && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Save Model Preferences</span>
          </button>
        </form>
      </section>

      {/* System Status & Security Guarantees */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Server className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>Backend REST API</span>
          </div>
          <div className="mt-3 text-xs">
            {healthLoading ? (
              <span className="text-slate-500 dark:text-slate-400">Checking backend...</span>
            ) : health ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> Connected ({health.service})
              </span>
            ) : (
              <span className="font-medium text-rose-600 dark:text-rose-400">Unreachable</span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Key Security Architecture</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Keys are encrypted with AES-256-GCM on the server using <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800 dark:bg-[#0b111d] dark:text-slate-300">KEY_ENCRYPTION_SECRET</code>, never stored in browser storage, and never returned unmasked.
          </p>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-700 dark:border-slate-800/80 dark:bg-[#101727] dark:text-slate-300">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Bring Your Own Key (BYOK) Isolation Policy
        </h3>
        <p className="text-slate-600 dark:text-slate-400">
          TRIO AI enforces strict per-user key isolation. Every Firebase user must save their own personal Gemini API key above; no global or shared environment key is used across user accounts. Backend configuration (<code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800 dark:bg-[#0b111d] dark:text-slate-200">backend/.env</code>) only controls server encryption & default models:
        </p>
        <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-[11px] text-cyan-300 dark:border-slate-800 dark:bg-[#0b111d]">
{`PORT=5000
FRONTEND_URL=http://localhost:5173
GEMINI_MODEL=gemini-4-hydrogen
MASTERMIND_MODEL=gemini-4-hydrogen
WORKHORSE_MODEL=gemini-4-hydrogen
DEVILS_ADVOCATE_MODEL=gemini-4-hydrogen
KEY_ENCRYPTION_SECRET=your_32_char_random_encryption_secret`}
        </pre>
      </div>
    </div>
  );
}
