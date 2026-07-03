import { useState } from 'react';
import type { FormEvent, CSSProperties } from 'react';
import { apiFetch } from './api';

type AuthMode = 'login' | 'register';

type User = {
  id: number;
  name: string;
  email: string;
  type: 'user' | 'merchant';
};

interface AuthViewProps {
  onAuthenticated: (user: User) => void;
}

export default function AuthView({ onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState<'user' | 'merchant'>('user');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const body =
        mode === 'login'
          ? { email, password }
          : { name, email, password, type: accountType };

      const res = await apiFetch(`/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? 'Something went wrong');
        return;
      }

      onAuthenticated(data as User);
    } catch {
      setError('Network error — is the backend running?');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.card}>
        <h1 style={styles.logo}>Ledger</h1>
        <p style={styles.tagline}>Secure double-entry payment ledger</p>

        <div style={styles.tabs}>
          <button
            style={{ ...styles.tab, ...(mode === 'login' ? styles.activeTab : {}) }}
            onClick={() => { setMode('login'); setError(null); }}
            type="button"
          >
            Sign In
          </button>
          <button
            style={{ ...styles.tab, ...(mode === 'register' ? styles.activeTab : {}) }}
            onClick={() => { setMode('register'); setError(null); }}
            type="button"
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          {mode === 'register' && (
            <>
              <label style={styles.label}>
                Full Name
                <input
                  style={styles.input}
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jane Smith"
                  required
                  autoComplete="name"
                />
              </label>
              <label style={styles.label}>
                Account Type
                <select
                  style={styles.input}
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as 'user' | 'merchant')}
                >
                  <option value="user">User</option>
                  <option value="merchant">Merchant</option>
                </select>
              </label>
            </>
          )}

          <label style={styles.label}>
            Email
            <input
              style={styles.input}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
          </label>

          <label style={styles.label}>
            Password
            <input
              style={styles.input}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 8 characters' : '••••••••'}
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'register' ? 8 : undefined}
            />
          </label>

          {error && <p style={styles.error}>{error}</p>}

          <button style={styles.submitBtn} type="submit" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    width: '100%',
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '1.5rem',
    background: '#f0f4f8',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  card: {
    background: '#ffffff',
    borderRadius: 12,
    padding: '2.5rem 2rem',
    width: '100%',
    maxWidth: 420,
    boxShadow: '0 4px 24px rgba(0,0,0,0.10)',
  },
  logo: {
    margin: 0,
    fontSize: '1.8rem',
    fontWeight: 700,
    color: '#1a202c',
    letterSpacing: '-0.5px',
  },
  tagline: {
    margin: '0.25rem 0 1.5rem',
    color: '#718096',
    fontSize: '0.9rem',
  },
  tabs: {
    display: 'flex',
    borderBottom: '2px solid #e2e8f0',
    marginBottom: '1.5rem',
    gap: 0,
  },
  tab: {
    flex: 1,
    padding: '0.6rem 0',
    border: 'none',
    background: 'none',
    cursor: 'pointer',
    fontSize: '0.95rem',
    color: '#718096',
    fontWeight: 500,
    borderBottom: '2px solid transparent',
    marginBottom: -2,
    transition: 'color 0.15s, border-color 0.15s',
  },
  activeTab: {
    color: '#3182ce',
    borderBottomColor: '#3182ce',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  label: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
    fontSize: '0.85rem',
    fontWeight: 600,
    color: '#4a5568',
  },
  input: {
    padding: '0.55rem 0.75rem',
    borderRadius: 6,
    border: '1px solid #cbd5e0',
    fontSize: '0.95rem',
    outline: 'none',
    color: '#1a202c',
    background: '#fafafa',
  },
  error: {
    margin: 0,
    padding: '0.6rem 0.75rem',
    borderRadius: 6,
    background: '#fff5f5',
    border: '1px solid #feb2b2',
    color: '#c53030',
    fontSize: '0.85rem',
  },
  submitBtn: {
    marginTop: '0.25rem',
    padding: '0.7rem',
    borderRadius: 6,
    border: 'none',
    background: '#3182ce',
    color: '#fff',
    fontSize: '1rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background 0.15s',
  },
};
