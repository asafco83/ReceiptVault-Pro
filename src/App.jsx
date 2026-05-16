import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext.jsx';
import { useT } from './contexts/LanguageContext.jsx';
import LoginScreen from './components/LoginScreen.jsx';
import BannedScreen from './components/BannedScreen.jsx';
import Home from './components/Home.jsx';
import Scanner from './components/Scanner.jsx';
import AdminPanel from './components/AdminPanel.jsx';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function AdminRoute({ children }) {
  const { user, isAdmin, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  if (!user || !isAdmin) return <Navigate to="/" replace />;
  return children;
}

function LoadingSpinner() {
  const t = useT();
  return (
    <div className="loading-screen">
      <div className="spinner" />
      <p>{t('app.loading')}</p>
    </div>
  );
}

export default function App() {
  const { banned } = useAuth();

  if (banned) return <BannedScreen />;

  return (
    <Routes>
      <Route path="/login" element={<LoginScreen />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Home />
          </ProtectedRoute>
        }
      />
      <Route
        path="/scan"
        element={
          <ProtectedRoute>
            <Scanner />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminPanel />
          </AdminRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
