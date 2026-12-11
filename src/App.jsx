import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider, useAuth } from './context/AuthContext'
import { RemindersProvider, useReminders } from './context/RemindersContext'

import LoginPage from './pages/LoginPage'
import HomePage from './pages/HomePage'
import SharedPage from './pages/SharedPage'
import GroupsPage from './pages/GroupsPage'
import ProfilePage from './pages/ProfilePage'
import BottomNav from './components/layout/BottomNav'
import ReloadPrompt from './components/shared/ReloadPrompt'
import InstallPrompt from './components/shared/InstallPrompt'
import OfflineBanner from './components/shared/OfflineBanner'
import ErrorBoundary from './components/shared/ErrorBoundary'
import ScrollToTop from './components/shared/ScrollToTop'

// Spinner for auth loading
const LoadingScreen = () => (
  <div className="loading-page">
    <div style={{
      width: 56, height: 56,
      background: 'linear-gradient(135deg, #0891B2, #164E63)',
      borderRadius: 16,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      boxShadow: '0 4px 24px rgba(8,145,178,0.35)',
      marginBottom: 16
    }}>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
        <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/>
        <rect x="9" y="3" width="6" height="4" rx="2"/>
        <line x1="9" y1="12" x2="15" y2="12"/>
        <line x1="9" y1="16" x2="13" y2="16"/>
      </svg>
    </div>
    <div className="loading-brand">SecuritySystem</div>
    <div className="loading-status">Preparando tu espacio seguro...</div>
    <div className="spinner" style={{ width: 28, height: 28 }} aria-label="Cargando" />
  </div>
)

// Protected app shell with nav
function AppShell() {
  const { user, loading } = useAuth()
  const { pendingCount } = useReminders()

  if (loading) return <LoadingScreen />
  if (!user) return <LoginPage />

  return (
    <div className="app-shell">
      <Routes>
        <Route path="/" element={<Navigate to="/profile" replace />} />
        <Route path="/messages" element={<HomePage />} />
        <Route path="/shared" element={<SharedPage />} />
        <Route path="/groups" element={<GroupsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="*" element={<Navigate to="/profile" replace />} />
      </Routes>
      <BottomNav pendingCount={pendingCount} />
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <RemindersProvider>
        <ErrorBoundary>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <ScrollToTop />
            <ReloadPrompt />
            <InstallPrompt />
            <OfflineBanner />
            <AppShell />
          <Toaster
            position="top-center"
            toastOptions={{
              duration: 3000,
              style: {
                background: '#0B1724',
                color: '#E6F7FF',
                border: '1px solid rgba(255,255,255,0.10)',
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: '0.875rem',
                borderRadius: '12px',
                boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                maxWidth: '360px'
              },
              success: {
                iconTheme: { primary: '#22D3EE', secondary: '#07111F' }
              },
              error: {
                iconTheme: { primary: '#EF4444', secondary: '#07111F' }
              }
            }}
          />
        </BrowserRouter>
        </ErrorBoundary>
      </RemindersProvider>
    </AuthProvider>
  )
}
