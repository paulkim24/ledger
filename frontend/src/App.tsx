import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { apiFetch } from './api';
import AuthView from './AuthView';

type User = {
  id: number;
  name: string;
  email: string;
  type: 'user' | 'merchant';
};

type Account = {
  id: number;
  name: string;
  type: 'user' | 'merchant';
};

type Payment = {
  id: number;
  from_account_id: number;
  to_account_id: number;
  amount_cents: number;
  currency: string;
  created_at: string;
  from_name: string;
  to_name: string;
};

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(false);

  // Check if the user has an active session on mount
  useEffect(() => {
    apiFetch('/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUser(data ?? null))
      .catch(() => setUser(null))
      .finally(() => setAuthLoading(false));
  }, []);

  // Load all accounts once authenticated
  useEffect(() => {
    if (!user) return;
    apiFetch('/accounts')
      .then((res) => res.json())
      .then(setAccounts)
      .catch(console.error);
  }, [user]);

  // Load balance + payment history when an account is selected
  useEffect(() => {
    if (!selectedId) return;
    setLoading(true);
    Promise.all([
      apiFetch(`/accounts/${selectedId}/balance`).then((r) => r.json()),
      apiFetch(`/accounts/${selectedId}/payments`).then((r) => r.json()),
    ])
      .then(([bal, pays]) => {
        setBalance(bal.balance_cents);
        setPayments(pays);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [selectedId]);

  const refreshSelected = async () => {
    if (!selectedId) return;
    const [balRes, payRes] = await Promise.all([
      apiFetch(`/accounts/${selectedId}/balance`).then((r) => r.json()),
      apiFetch(`/accounts/${selectedId}/payments`).then((r) => r.json()),
    ]);
    setBalance(balRes.balance_cents);
    setPayments(payRes);
  };

  const createDemoPayment = async () => {
    if (accounts.length < 2) {
      alert('You need at least two accounts to make a payment.');
      return;
    }
    const [from, to] = accounts;
    await apiFetch('/payments', {
      method: 'POST',
      body: JSON.stringify({
        fromAccountId: from.id,
        toAccountId: to.id,
        amountCents: 1234,
        idempotencyKey: `demo-${Date.now()}`,
      }),
    });
    await refreshSelected();
  };

  const handleLogout = async () => {
    await apiFetch('/auth/logout', { method: 'POST' });
    setUser(null);
    setAccounts([]);
    setSelectedId(null);
    setBalance(null);
    setPayments([]);
  };

  if (authLoading) {
    return (
      <div style={styles.centered}>
        <p style={{ color: '#718096' }}>Loading…</p>
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={setUser} />;
  }

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <h1 style={styles.logo}>Ledger</h1>
        <div style={styles.headerRight}>
          <span style={styles.userBadge}>
            {user.name} &middot; <em>{user.type}</em>
          </span>
          <button style={styles.logoutBtn} onClick={handleLogout}>
            Sign out
          </button>
        </div>
      </header>

      <main style={styles.main}>
        <section style={styles.section}>
          <h2 style={styles.sectionTitle}>Accounts</h2>
          {accounts.length === 0 ? (
            <p style={styles.muted}>No accounts yet. Create one via the API.</p>
          ) : (
            <ul style={styles.accountList}>
              {accounts.map((a) => (
                <li key={a.id}>
                  <button
                    style={{
                      ...styles.accountBtn,
                      ...(selectedId === a.id ? styles.accountBtnActive : {}),
                    }}
                    onClick={() => setSelectedId(a.id)}
                  >
                    <strong>{a.name}</strong>
                    <span style={styles.accountMeta}>#{a.id} · {a.type}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {selectedId && (
          <section style={styles.section}>
            <h2 style={styles.sectionTitle}>
              Account #{selectedId} &mdash; Balance:{' '}
              <span style={{ color: (balance ?? 0) >= 0 ? '#276749' : '#c53030' }}>
                {balance !== null ? `$${(balance / 100).toFixed(2)}` : '…'}
              </span>
            </h2>

            {loading && <p style={styles.muted}>Loading…</p>}

            <button style={styles.demoBtn} onClick={createDemoPayment}>
              Send $12.34 demo payment (account 1 → account 2)
            </button>

            <h3 style={{ marginTop: '1.5rem', marginBottom: '0.5rem' }}>Payment History</h3>

            {payments.length === 0 ? (
              <p style={styles.muted}>No payments yet.</p>
            ) : (
              <div style={styles.tableWrapper}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>ID</th>
                      <th style={styles.th}>From</th>
                      <th style={styles.th}>To</th>
                      <th style={styles.th}>Amount</th>
                      <th style={styles.th}>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id} style={styles.tr}>
                        <td style={styles.td}>{p.id}</td>
                        <td style={styles.td}>{p.from_name}</td>
                        <td style={styles.td}>{p.to_name}</td>
                        <td style={{ ...styles.td, fontVariantNumeric: 'tabular-nums' }}>
                          ${(p.amount_cents / 100).toFixed(2)} {p.currency}
                        </td>
                        <td style={{ ...styles.td, color: '#718096', fontSize: '0.85rem' }}>
                          {new Date(p.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  centered: {
    width: '100%',
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  page: {
    width: '100%',
    minHeight: '100vh',
    background: '#f7fafc',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
    color: '#1a202c',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.9rem 2rem',
    background: '#ffffff',
    borderBottom: '1px solid #e2e8f0',
    position: 'sticky' as const,
    top: 0,
    zIndex: 10,
  },
  logo: {
    margin: 0,
    fontSize: '1.4rem',
    fontWeight: 700,
    letterSpacing: '-0.5px',
    color: '#1a202c',
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
  },
  userBadge: {
    fontSize: '0.9rem',
    color: '#4a5568',
  },
  logoutBtn: {
    padding: '0.35rem 0.9rem',
    borderRadius: 6,
    border: '1px solid #cbd5e0',
    background: 'transparent',
    cursor: 'pointer',
    fontSize: '0.85rem',
    color: '#4a5568',
  },
  main: {
    maxWidth: 960,
    margin: '0 auto',
    padding: '2rem 1.5rem',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '1.5rem',
  },
  section: {
    background: '#ffffff',
    borderRadius: 10,
    padding: '1.5rem',
    boxShadow: '0 1px 6px rgba(0,0,0,0.07)',
  },
  sectionTitle: {
    marginTop: 0,
    marginBottom: '1rem',
    fontSize: '1.1rem',
    fontWeight: 600,
    color: '#2d3748',
  },
  muted: {
    color: '#a0aec0',
    margin: 0,
    fontSize: '0.9rem',
  },
  accountList: {
    listStyle: 'none',
    padding: 0,
    margin: 0,
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '0.5rem',
  },
  accountBtn: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'flex-start',
    padding: '0.5rem 1rem',
    borderRadius: 8,
    border: '1px solid #e2e8f0',
    background: '#f7fafc',
    cursor: 'pointer',
    fontSize: '0.9rem',
    color: '#2d3748',
    transition: 'border-color 0.15s, background 0.15s',
  },
  accountBtnActive: {
    border: '1px solid #3182ce',
    background: '#ebf8ff',
    color: '#2b6cb0',
  },
  accountMeta: {
    fontSize: '0.78rem',
    color: '#a0aec0',
    marginTop: 2,
  },
  demoBtn: {
    padding: '0.55rem 1.1rem',
    borderRadius: 6,
    border: 'none',
    background: '#3182ce',
    color: '#fff',
    cursor: 'pointer',
    fontSize: '0.9rem',
    fontWeight: 500,
  },
  tableWrapper: {
    overflowX: 'auto' as const,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: '0.9rem',
  },
  th: {
    textAlign: 'left' as const,
    padding: '0.6rem 0.75rem',
    borderBottom: '2px solid #e2e8f0',
    color: '#4a5568',
    fontWeight: 600,
    fontSize: '0.8rem',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
  },
  td: {
    padding: '0.6rem 0.75rem',
    borderBottom: '1px solid #f0f4f8',
    color: '#2d3748',
  },
  tr: {
    transition: 'background 0.1s',
  },
};

export default App;
