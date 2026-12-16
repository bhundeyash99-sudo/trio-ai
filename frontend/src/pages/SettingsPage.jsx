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
      'border-[#367889]/45 bg-[#367889]/15 text-[#092D3B] dark:border-[#367889]/60 dark:bg-[#092D3B] dark:text-[#FFF1D6]'
  },
  not_configured: {
    label: 'Not configured',
    badge:
      'border-[#F5D45E]/80 bg-[#FFF1D6] text-[#092D3B] dark:border-[#F5D45E]/40 dark:bg-[#092D3B] dark:text-[#F5D45E]'
  },
  connection_failed: {
    label: 'Connection failed',
    badge:
      'border-[#F18B72]/70 bg-[#F18B72]/15 text-[#092D3B] dark:border-[#F18B72]/50 dark:bg-[#092D3B] dark:text-[#F18B72]'
  },
  invalid_key: {
    label: 'Invalid API key',
    badge:
      'border-[#F18B72]/70 bg-[#F18B72]/15 text-[#092D3B] dark:border-[#F18B72]/50 dark:bg-[#092D3B] dark:text-[#F18B72]'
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
    <div className="trio-teal-page mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="trio-page-title text-xl font-semibold text-[#092D3B] dark:text-[#FFF1D6]">Settings & AI Configuration</h1>
        <p className="trio-page-subtitle mt-1 text-sm text-[#123F50] dark:text-[#FFF1D6]/75">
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
      <section className="trio-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#367889]/30 bg-white p-5 dark:border-[#367889]/45 dark:bg-[#123F50]">
        <div>
          <h2 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">Appearance Mode</h2>
          <p className="mt-0.5 text-xs text-[#123F50] dark:text-[#FFF1D6]/75">
            Switch between Light mode (Warm Cream) and Dark Navy Teal across TRIO AI.
          </p>
        </div>
        <div
          role="group"
          aria-label="Appearance mode selection"
          className="inline-flex rounded-xl border border-[#367889]/30 bg-[#FFFBF2] p-1 dark:border-[#367889]/45 dark:bg-[#092D3B]"
        >
          <button
            type="button"
            aria-pressed={themeMode === 'dark'}
            onClick={() => setThemeMode('dark')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              themeMode === 'dark'
                ? 'bg-[#F5D45E] text-[#092D3B] shadow-2xs'
                : 'text-[#123F50] hover:text-[#092D3B] dark:text-[#FFF1D6]/75 dark:hover:text-[#FFF1D6]'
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
                ? 'bg-[#F5D45E] text-[#092D3B] shadow-2xs'
                : 'text-[#123F50] hover:text-[#092D3B] dark:text-[#FFF1D6]/75 dark:hover:text-[#FFF1D6]'
            }`}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Light</span>
          </button>
        </div>
      </section>

      {/* AI Configuration Section */}
      <section className="trio-card space-y-5 rounded-2xl border border-[#367889]/30 bg-white p-6 dark:border-[#367889]/45 dark:bg-[#123F50]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#367889]/20 pb-4 dark:border-[#367889]/35">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-[#367889] dark:text-[#F5D45E]" />
            <div>
              <h2 className="text-base font-semibold text-[#092D3B] dark:text-[#FFF1D6]">AI Configuration</h2>
              <p className="text-xs text-[#123F50] dark:text-[#FFF1D6]/75">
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
        <div className="trio-subcard grid gap-3 rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 text-xs dark:border-[#367889]/40 dark:bg-[#092D3B] sm:grid-cols-3">
          <div>
            <div className="text-[#367889] dark:text-[#FFF1D6]/65">Saved API Key</div>
            <div className="mt-1 font-mono text-[#092D3B] dark:text-[#FFF1D6]">
              {aiStatus.maskedKey || 'None'}
            </div>
          </div>
          <div>
            <div className="text-[#367889] dark:text-[#FFF1D6]/65">Credential Source</div>
            <div className="mt-1 font-medium text-[#092D3B] dark:text-[#FFF1D6]">
              {aiStatus.source === 'user'
                ? 'Personal Encrypted Storage (BYOK)'
                : 'Not configured'}
            </div>
          </div>
          <div>
            <div className="text-[#367889] dark:text-[#FFF1D6]/65">Active Gemini Model</div>
            <div className="mt-1 font-mono font-medium text-[#123F50] dark:text-[#F5D45E]">{aiStatus.model}</div>
          </div>
        </div>

        {!aiStatus.configured && (
          <div className="flex items-start gap-2 rounded-lg border border-[#F5D45E]/70 bg-[#FFF1D6] px-3 py-2.5 text-xs text-[#092D3B] dark:border-[#F5D45E]/40 dark:bg-[#092D3B] dark:text-[#F5D45E]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#123F50] dark:text-[#F5D45E]" />
            <span>Please add your personal Gemini API key in AI Settings to use TRIO AI.</span>
          </div>
        )}

        {aiStatus.lastError && (
          <div className="flex items-start gap-2 rounded-lg border border-[#F18B72]/70 bg-[#F18B72]/15 px-3 py-2.5 text-xs text-[#092D3B] dark:border-[#F18B72]/50 dark:bg-[#092D3B] dark:text-[#F18B72]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#092D3B] dark:text-[#F18B72]" />
            <span>{aiStatus.lastError}</span>
          </div>
        )}

        {/* Enter / Update / Replace Form */}
        <form onSubmit={handleSaveOrUpdate} className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="settings-gemini-api-key"
                className="text-xs font-medium text-[#092D3B] dark:text-[#FFF1D6]"
              >
                {aiStatus.configured ? 'Update or Replace Gemini API Key' : 'Enter Gemini API Key'}
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#367889] hover:underline dark:text-[#F5D45E]"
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
                className="w-full rounded-lg border border-[#367889]/35 bg-white py-2.5 pl-3.5 pr-10 font-mono text-xs text-[#092D3B] placeholder-[#367889]/65 focus:border-[#092D3B] focus:outline-none dark:border-[#367889]/50 dark:bg-[#092D3B] dark:text-[#FFF1D6] dark:placeholder-[#FFF1D6]/45"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="absolute right-2.5 top-2 rounded p-1 text-[#367889] hover:text-[#092D3B] dark:text-[#FFF1D6]/70 dark:hover:text-[#F5D45E]"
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
                  ? 'border-[#367889]/45 bg-[#367889]/12 text-[#092D3B] dark:border-[#367889]/60 dark:bg-[#092D3B] dark:text-[#FFF1D6]'
                  : 'border-[#F18B72]/70 bg-[#F18B72]/15 text-[#092D3B] dark:border-[#F18B72]/55 dark:bg-[#092D3B] dark:text-[#F18B72]'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#367889] dark:text-[#F5D45E]" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#092D3B] dark:text-[#F18B72]" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={saving || testing || removing || !apiKeyInput.trim()}
              className="trio-btn-primary inline-flex items-center gap-1.5 rounded-lg bg-[#123F50] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092D3B] disabled:opacity-45"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{aiStatus.source === 'user' ? 'Replace & Connect Key' : 'Save & Connect Key'}</span>
            </button>

            <button
              type="button"
              disabled={saving || testing || removing || (!apiKeyInput.trim() && !aiStatus.configured)}
              onClick={handleTestConnection}
              className="trio-btn-secondary inline-flex items-center gap-1.5 rounded-lg border border-[#367889]/35 bg-white px-4 py-2 text-xs font-medium text-[#092D3B] hover:border-[#367889] hover:bg-[#FFF1D6] disabled:opacity-45 dark:border-[#367889]/50 dark:bg-[#092D3B] dark:text-[#FFF1D6]"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{apiKeyInput.trim() ? 'Test Entered Key' : 'Test Saved Connection'}</span>
            </button>

            {aiStatus.source === 'user' && (
              <button
                type="button"
                disabled={saving || testing || removing}
                onClick={handleRemoveKey}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#F18B72]/60 bg-[#F18B72]/15 px-3.5 py-2 text-xs font-medium text-[#092D3B] hover:bg-[#F18B72]/25 disabled:opacity-45 dark:border-[#F18B72]/45 dark:bg-[#092D3B] dark:text-[#F18B72] dark:hover:bg-[#F18B72]/15"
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
          className="space-y-4 border-t border-[#367889]/20 pt-5 dark:border-[#367889]/35"
        >
          <div>
            <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
              Gemini Model Assignment
            </h3>
            <p className="mt-0.5 text-xs text-[#123F50] dark:text-[#FFF1D6]/75">
              Assign Gemini 3.8 Flash, Gemini 3.5 Flash-Lite, or Gemini 4 Hydrogen to connection checks and each TRIO agent.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-default-model"
                className="mb-1 block text-xs font-medium text-[#092D3B] dark:text-[#FFF1D6]"
              >
                Default / Test Model
              </label>
              <select
                id="settings-default-model"
                value={modelPrefs.defaultModel}
                onChange={(e) =>
                  setModelPrefs((p) => ({ ...p, defaultModel: e.target.value }))
                }
                className="w-full rounded-lg border border-[#367889]/35 bg-white px-3 py-2 text-xs text-[#092D3B] dark:border-[#367889]/45 dark:bg-[#092D3B] dark:text-[#FFF1D6]"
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
                className="mb-1 block text-xs font-medium text-[#123F50] dark:text-[#F5D45E]"
              >
                Agent 1 — Mastermind
              </label>
              <select
                id="settings-mastermind-model"
                value={modelPrefs.mastermind}
                onChange={(e) =>
                  setModelPrefs((p) => ({ ...p, mastermind: e.target.value }))
                }
                className="w-full rounded-lg border border-[#367889]/35 bg-white px-3 py-2 text-xs text-[#092D3B] dark:border-[#367889]/45 dark:bg-[#092D3B] dark:text-[#FFF1D6]"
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
                className="mb-1 block text-xs font-medium text-[#367889] dark:text-[#FFF1D6]"
              >
                Agent 2 — Workhorse
              </label>
              <select
                id="settings-workhorse-model"
                value={modelPrefs.workhorse}
                onChange={(e) =>
                  setModelPrefs((p) => ({ ...p, workhorse: e.target.value }))
                }
                className="w-full rounded-lg border border-[#367889]/35 bg-white px-3 py-2 text-xs text-[#092D3B] dark:border-[#367889]/45 dark:bg-[#092D3B] dark:text-[#FFF1D6]"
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
                className="mb-1 block text-xs font-medium text-[#092D3B] dark:text-[#F18B72]"
              >
                Agent 3 — Devil's Advocate
              </label>
              <select
                id="settings-devils-advocate-model"
                value={modelPrefs.devilsAdvocate}
                onChange={(e) =>
                  setModelPrefs((p) => ({ ...p, devilsAdvocate: e.target.value }))
                }
                className="w-full rounded-lg border border-[#367889]/35 bg-white px-3 py-2 text-xs text-[#092D3B] dark:border-[#367889]/45 dark:bg-[#092D3B] dark:text-[#FFF1D6]"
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
            className="trio-btn-secondary inline-flex items-center gap-1.5 rounded-lg border border-[#367889]/35 bg-white px-4 py-2 text-xs font-medium text-[#092D3B] hover:border-[#367889] hover:bg-[#FFF1D6] disabled:opacity-50 dark:border-[#367889]/50 dark:bg-[#092D3B] dark:text-[#FFF1D6]"
          >
            {savingModels && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Save Model Preferences</span>
          </button>
        </form>
      </section>

      {/* System Status & Security Guarantees */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="trio-card rounded-xl border border-[#367889]/30 bg-white p-5 dark:border-[#367889]/45 dark:bg-[#123F50]">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
            <Server className="h-4 w-4 text-[#367889] dark:text-[#F5D45E]" />
            <span>Backend REST API</span>
          </div>
          <div className="mt-3 text-xs">
            {healthLoading ? (
              <span className="text-[#367889] dark:text-[#FFF1D6]/70">Checking backend...</span>
            ) : health ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#123F50] dark:text-[#FFF1D6]">
                <CheckCircle2 className="h-4 w-4 text-[#367889] dark:text-[#F5D45E]" /> Connected ({health.service})
              </span>
            ) : (
              <span className="font-medium text-[#092D3B] dark:text-[#F18B72]">Unreachable</span>
            )}
          </div>
        </div>

        <div className="trio-card rounded-xl border border-[#367889]/30 bg-white p-5 dark:border-[#367889]/45 dark:bg-[#123F50]">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
            <ShieldCheck className="h-4 w-4 text-[#367889] dark:text-[#F5D45E]" />
            <span>Key Security Architecture</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#123F50] dark:text-[#FFF1D6]/75">
            Keys are encrypted with AES-256-GCM on the server using <code className="rounded bg-[#FFF1D6] px-1 py-0.5 text-[#092D3B] dark:bg-[#092D3B] dark:text-[#F5D45E]">KEY_ENCRYPTION_SECRET</code>, never stored in browser storage, and never returned unmasked.
          </p>
        </div>
      </div>

      <div className="trio-card space-y-2 rounded-xl border border-[#367889]/30 bg-white p-5 text-xs text-[#123F50] dark:border-[#367889]/45 dark:bg-[#123F50] dark:text-[#FFF1D6]/85">
        <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
          Bring Your Own Key (BYOK) Isolation Policy
        </h3>
        <p className="text-[#123F50] dark:text-[#FFF1D6]/75">
          TRIO AI enforces strict per-user key isolation. Every Firebase user must save their own personal Gemini API key above; no global or shared environment key is used across user accounts. Backend configuration (<code className="rounded bg-[#FFF1D6] px-1 py-0.5 text-[#092D3B] dark:bg-[#092D3B] dark:text-[#F5D45E]">backend/.env</code>) only controls server encryption & default models:
        </p>
        <pre className="overflow-x-auto rounded-lg border border-[#367889]/35 bg-[#092D3B] p-3 font-mono text-[11px] text-[#FFF1D6] dark:border-[#367889]/45 dark:bg-[#092D3B]">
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
