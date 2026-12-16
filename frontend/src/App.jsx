import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AiConfigProvider } from './context/AiConfigContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { EventThemeProvider } from './context/EventThemeContext.jsx';
import { ThemeModeProvider } from './context/ThemeModeContext.jsx';
import { GuestRoute, ProtectedRoute } from './components/auth/ProtectedRoute.jsx';
import { ConnectGeminiModal } from './components/ai/ConnectGeminiModal.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { CreateEventPage } from './pages/CreateEventPage.jsx';
import { MyEventsPage } from './pages/MyEventsPage.jsx';
import { EventWorkspacePage } from './pages/EventWorkspacePage.jsx';
import { AgentActivityPage } from './pages/AgentActivityPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

export function App() {
  return (
    <ThemeModeProvider>
      <AuthProvider>
        <AiConfigProvider>
          <EventThemeProvider>
            <BrowserRouter>
              <Routes>
                <Route
                  path="/login"
                  element={
                    <GuestRoute>
                      <LoginPage />
                    </GuestRoute>
                  }
                />
                <Route
                  path="/register"
                  element={
                    <GuestRoute>
                      <RegisterPage />
                    </GuestRoute>
                  }
                />
                <Route
                  path="/forgot-password"
                  element={
                    <GuestRoute>
                      <ForgotPasswordPage />
                    </GuestRoute>
                  }
                />
                <Route
                  path="/*"
                  element={
                    <ProtectedRoute>
                      <ConnectGeminiModal />
                      <AppShell>
                        <Routes>
                          <Route path="/" element={<OverviewPage />} />
                          <Route path="/create" element={<CreateEventPage />} />
                          <Route path="/events" element={<MyEventsPage />} />
                          <Route path="/events/:id" element={<EventWorkspacePage />} />
                          <Route path="/logs" element={<AgentActivityPage />} />
                          <Route path="/agents" element={<Navigate to="/logs" replace />} />
                          <Route path="/settings" element={<SettingsPage />} />
                          <Route path="*" element={<Navigate to="/" replace />} />
                        </Routes>
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
              </Routes>
            </BrowserRouter>
          </EventThemeProvider>
        </AiConfigProvider>
      </AuthProvider>
    </ThemeModeProvider>
  );
}

export default App;
