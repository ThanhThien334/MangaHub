import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './screens/AuthScreen';
import { HomeDashboard } from './screens/HomeDashboard';
import { DiscoveryScreen } from './screens/DiscoveryScreen';
import { MangaDetailsScreen } from './screens/MangaDetailsScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { DiscussionScreen } from './screens/DiscussionScreen';
import { ConnectionStatusScreen } from './screens/ConnectionStatusScreen';
import { SettingsScreen } from './screens/SettingsScreen';

function ScreenRouter() {
  const { route } = useApp();

  switch (route) {
    case 'auth':
      return <AuthScreen />;
    case 'dashboard':
      return <HomeDashboard />;
    case 'discovery':
      return <DiscoveryScreen />;
    case 'manga-details':
      return <MangaDetailsScreen />;
    case 'library':
      return <LibraryScreen />;
    case 'progress':
      return <ProgressScreen />;
    case 'notifications':
      return <NotificationsScreen />;
    case 'discussions':
      return <DiscussionScreen />;
    case 'connection':
      return <ConnectionStatusScreen />;
    case 'settings':
      return <SettingsScreen />;
    default:
      return <HomeDashboard />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <AppShell>
        <ScreenRouter />
      </AppShell>
    </AppProvider>
  );
}
