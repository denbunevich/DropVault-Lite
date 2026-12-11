import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';

export function RequireAuth() {
  const { player, loading } = useAuth();

  if (loading) {
    return (
      <main className="placeholder">
        <p>Loading…</p>
      </main>
    );
  }

  if (!player) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
