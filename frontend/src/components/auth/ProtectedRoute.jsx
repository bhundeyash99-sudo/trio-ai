import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#060913] px-4 text-slate-100">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-600/15 text-violet-400">
        <Sparkles className="h-5 w-5" />
      </div>
      <div className="mt-4 flex items-center gap-2 text-sm font-medium text-slate-300">
        <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
        <span>Restoring your TRIO AI session...</span>
      </div>
    </div>
  );
}

export function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <AuthLoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

export function GuestRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <AuthLoadingScreen />;
  }

  if (isAuthenticated) {
    const destination = location.state?.from?.pathname || '/';
    return <Navigate to={destination} replace />;
  }

  return children;
}
