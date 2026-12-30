import { useCallback, useState } from 'react';
import { Cloud } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { ToastContainer } from './components/Toast.jsx';

function AppShell() {
  const { user, loading } = useAuth();
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message, type = 'info') => {
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => dismiss(id), 5000);
    },
    [dismiss]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 text-slate-600 gap-3">
        <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center animate-pulse">
          <Cloud className="w-6 h-6" />
        </div>
        <p className="text-sm font-medium">Loading CampusDrive...</p>
      </div>
    );
  }

  return (
    <>
      {user ? <DashboardPage notify={notify} /> : <AuthPage />}
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
