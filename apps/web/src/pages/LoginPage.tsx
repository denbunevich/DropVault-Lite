import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { RequestError } from '../api/client';
import { useAuth } from '../auth/AuthProvider';

export function LoginPage() {
  const { player, loading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && player) {
    return <Navigate to="/offers" replace />;
  }

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login(username, password);
      navigate('/offers', { replace: true });
    } catch (caught) {
      setError(
        caught instanceof RequestError
          ? caught.message
          : 'Sign in failed. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1>Sign in</h1>
        <p className="auth-hint">
          Demo accounts: <strong>player1</strong> and{' '}
          <strong>player2</strong> — password <strong>dropvault123</strong>
        </p>
        <form onSubmit={onSubmit}>
          <label htmlFor="username">Username</label>
          <input
            id="username"
            name="username"
            autoComplete="username"
            required
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error ? (
            <p className="form-alert" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={submitting}>
            Sign in
          </button>
        </form>
      </section>
    </main>
  );
}
