import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useAuth } from './AuthContext.jsx';

const AiConfigContext = createContext(null);

export const FALLBACK_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Default high-capability reasoning for strategy, scheduling, and critical audits'
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Fast, balanced reasoning and reliable structured execution'
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Ultra-fast, lightweight model for rapid passes and checks'
  }
];

const DEFAULT_STATUS = {
  configured: false,
  status: 'not_configured',
  maskedKey: null,
  source: 'none',
  model: 'gemini-4-hydrogen',
  agentModels: {
    mastermind: 'gemini-4-hydrogen',
    workhorse: 'gemini-4-hydrogen',
    devilsAdvocate: 'gemini-4-hydrogen'
  },
  availableModels: FALLBACK_MODELS,
  lastCheckedAt: null,
  lastError: null
};

export function AiConfigProvider({ children }) {
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [aiStatus, setAiStatus] = useState(DEFAULT_STATUS);
  const [loading, setLoading] = useState(true);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [demoModeSkipped, setDemoModeSkipped] = useState(false);

  const refreshStatus = useCallback(async ({ openOnUnconfigured = false } = {}) => {
    if (!isAuthenticated) {
      setAiStatus(DEFAULT_STATUS);
      setLoading(false);
      return null;
    }
    try {
      const res = await api.getAiStatus();
      setAiStatus(res);
      if (!res.configured && openOnUnconfigured) {
        setSetupModalOpen(true);
      }
      return res;
    } catch {
      setAiStatus((prev) => ({
        ...prev,
        status: 'connection_failed',
        lastError: 'Unable to reach backend AI configuration service.'
      }));
      return null;
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setAiStatus(DEFAULT_STATUS);
      setSetupModalOpen(false);
      setDemoModeSkipped(false);
      setLoading(false);
      return;
    }

    setAiStatus(DEFAULT_STATUS);
    setDemoModeSkipped(false);
    setSetupModalOpen(false);
    setLoading(true);
    refreshStatus({ openOnUnconfigured: true });
  }, [authLoading, isAuthenticated, user?.uid, refreshStatus]);

  const openSetupModal = useCallback(() => setSetupModalOpen(true), []);
  const closeSetupModal = useCallback(() => setSetupModalOpen(false), []);

  const skipToDemoMode = useCallback(() => {
    setDemoModeSkipped(true);
    setSetupModalOpen(false);
  }, []);

  const value = {
    aiStatus,
    loading,
    setupModalOpen,
    demoModeSkipped,
    isDemoMode: !loading && !aiStatus.configured,
    setAiStatus,
    refreshStatus,
    openSetupModal,
    closeSetupModal,
    skipToDemoMode
  };

  return <AiConfigContext.Provider value={value}>{children}</AiConfigContext.Provider>;
}

export function useAiConfig() {
  const ctx = useContext(AiConfigContext);
  if (!ctx) {
    throw new Error('useAiConfig must be used inside AiConfigProvider');
  }
  return ctx;
}
