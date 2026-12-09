import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AiConfigProvider } from './context/AiConfigContext.jsx';
import { EventThemeProvider } from './context/EventThemeContext.jsx';
import { ThemeModeProvider } from './context/ThemeModeContext.jsx';
import { ConnectGeminiModal } from './components/ai/ConnectGeminiModal.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { CreateEventPage } from './pages/CreateEventPage.jsx';
import { MyEventsPage } from './pages/MyEventsPage.jsx';
import { EventWorkspacePage } from './pages/EventWorkspacePage.jsx';
import { AgentActivityPage } from './pages/AgentActivityPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

export function App() {
  return (
    <ThemeModeProvider>
      <AiConfigProvider>
        <EventThemeProvider>
          <BrowserRouter>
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
          </BrowserRouter>
        </EventThemeProvider>
      </AiConfigProvider>
    </ThemeModeProvider>
  );
}

export default App;
