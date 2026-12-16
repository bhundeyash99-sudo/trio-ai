import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
  AlertTriangle
} from 'lucide-react';
import { api } from '../../services/api.js';
import { FALLBACK_MODELS, useAiConfig } from '../../context/AiConfigContext.jsx';

export function ConnectGeminiModal() {
  const {
    setupModalOpen,
    closeSetupModal,
    skipToDemoMode,
    refreshStatus,
    aiStatus
  } = useAiConfig();

  const models = aiStatus.availableModels?.length ? aiStatus.availableModels : FALLBACK_MODELS;
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [selectedModel, setSelectedModel] = useState(aiStatus.model || 'gemini-4-hydrogen');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (aiStatus?.model) {
      setSelectedModel(aiStatus.model);
    }
  }, [setupModalOpen, aiStatus?.model]);

  useEffect(() => {
    if (!setupModalOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') skipToDemoMode();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setupModalOpen, skipToDemoMode]);

  if (!setupModalOpen) return null;

  const handleTest = async () => {
    if (!apiKeyInput.trim()) {
      setFeedback({ type: 'error', message: 'Please paste a Gemini API key to test.' });
      return;
    }
    setTesting(true);
    setFeedback(null);
    try {
      const res = await api.testAiConnection(apiKeyInput.trim(), selectedModel);
      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: res.message || 'Connection test failed.'
        });
        return;
      }
      setFeedback({ type: 'success', message: res.message });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.data?.message || err.message || 'Connection test failed.'
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveAndConnect = async (e) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) {
      setFeedback({ type: 'error', message: 'Please enter your Gemini API key.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await api.saveAiKey(apiKeyInput.trim(), selectedModel);
      setApiKeyInput('');
      setShowKey(false);
      await refreshStatus({ openOnUnconfigured: false });
      closeSetupModal();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.data?.message || err.message || 'Could not validate and save API key.'
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-gemini-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs dark:bg-black/75"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#101727]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-200 bg-violet-50 text-violet-600 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-400">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="connect-gemini-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Connect Your Gemini API
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Connect your own Google Gemini API key to activate TRIO's three AI agents.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={skipToDemoMode}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Close setup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Beginner Instructions */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#0b111d] dark:text-slate-300">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              How to get a free Gemini API key:
            </span>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-cyan-700 hover:underline dark:text-cyan-300"
            >
              <span>Open Google AI Studio</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-slate-600 dark:text-slate-400">
            <li>Sign in to Google AI Studio using your Google account.</li>
            <li>Click <strong className="text-slate-900 dark:text-slate-200">Create API key</strong> and copy it.</li>
            <li>Paste it below — TRIO encrypts and stores it strictly on the server.</li>
          </ol>
        </div>

        {/* Form */}
        <form onSubmit={handleSaveAndConnect} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="modal-gemini-api-key"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Gemini API Key
            </label>
            <div className="relative">
              <KeyRound
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-slate-500"
              />
              <input
                id="modal-gemini-api-key"
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setFeedback(null);
                }}
                placeholder="AIza..."
                autoComplete="off"
                spellCheck="false"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-10 font-mono text-xs text-slate-900 placeholder-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25 focus:outline-none dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100 dark:placeholder-slate-500"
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

          <div>
            <label
              htmlFor="modal-gemini-model"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Default Connection Model
            </label>
            <select
              id="modal-gemini-model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/25 focus:outline-none dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.id})
                </option>
              ))}
            </select>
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
              type="button"
              disabled={testing || saving}
              onClick={handleTest}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-4 text-xs font-medium text-slate-800 hover:border-cyan-500/50 dark:border-slate-700 dark:bg-[#151e30] dark:text-slate-200 disabled:opacity-50"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Test API Connection</span>
            </button>

            <button
              type="submit"
              disabled={testing || saving}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save and Connect</span>
            </button>
          </div>
        </form>

        {/* Security Note & Skip */}
        <div className="mt-5 flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Encrypted at rest on server · Never stored in browser storage</span>
          </div>

          {!aiStatus.configured && (
            <button
              type="button"
              onClick={skipToDemoMode}
              className="text-left text-xs font-medium text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-200 sm:text-right"
            >
              Skip & Explore in Demo Mode
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
