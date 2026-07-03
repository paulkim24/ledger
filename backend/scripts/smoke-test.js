const BASE = 'http://localhost:4000/api';

async function api(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, headers: res.headers, setCookie: res.headers.get('set-cookie') };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  console.log('=== Ledger smoke test ===');

  const unauth = await api('/accounts');
  assert(unauth.status === 401, `Expected 401 without auth, got ${unauth.status}`);
  console.log('✓ Protected routes require auth');

  const register = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Alice User',
      email: 'alice@example.com',
      password: 'password123',
      type: 'user',
    }),
  });
  assert(register.status === 201, `Register failed: ${register.status} ${JSON.stringify(register.body)}`);
  assert(register.setCookie?.includes('token='), 'Register did not set auth cookie');
  const tokenCookie = register.setCookie.split(';')[0];
  console.log('✓ Registered user and received auth cookie');

  const authHeaders = { Cookie: tokenCookie };

  const merchant = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Bob Merchant',
      email: 'bob@example.com',
      password: 'password123',
      type: 'merchant',
    }),
  });
  assert(merchant.status === 201, `Merchant register failed: ${merchant.status}`);

  const acctA = await api('/accounts', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ name: 'Alice Wallet', type: 'user' }),
  });
  assert(acctA.status === 201, `Create account A failed: ${acctA.status}`);
  const acctB = await api('/accounts', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ name: 'Bob Store', type: 'merchant' }),
  });
  assert(acctB.status === 201, `Create account B failed: ${acctB.status}`);
  console.log(`✓ Created accounts #${acctA.body.id} and #${acctB.body.id}`);

  const idempotencyKey = `smoke-${Date.now()}`;
  const payment = await api('/payments', {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      fromAccountId: acctA.body.id,
      toAccountId: acctB.body.id,
      amountCents: 2500,
      idempotencyKey,
    }),
  });
  assert(payment.status === 201, `Payment failed: ${payment.status} ${JSON.stringify(payment.body)}`);
  console.log(`✓ Created payment #${payment.body.id} for $25.00`);

  const duplicate = await api('/payments', {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      fromAccountId: acctA.body.id,
      toAccountId: acctB.body.id,
      amountCents: 2500,
      idempotencyKey,
    }),
  });
  assert(duplicate.status === 200 || duplicate.status === 201, `Duplicate payment unexpected status: ${duplicate.status}`);
  assert(duplicate.body.id === payment.body.id, 'Idempotency did not return same payment');
  console.log('✓ Idempotency key returned cached payment');

  const balA = await api(`/accounts/${acctA.body.id}/balance`, { headers: authHeaders });
  const balB = await api(`/accounts/${acctB.body.id}/balance`, { headers: authHeaders });
  assert(balA.body.balance_cents === -2500, `Alice balance expected -2500, got ${balA.body.balance_cents}`);
  assert(balB.body.balance_cents === 2500, `Bob balance expected 2500, got ${balB.body.balance_cents}`);
  console.log('✓ Balances correct after double-entry payment');

  const me = await api('/auth/me', { headers: authHeaders });
  assert(me.status === 200 && me.body.email === 'alice@example.com', 'Session /me failed');
  console.log('✓ Session cookie valid for /auth/me');

  console.log('\nAll smoke tests passed.');
  console.log('Frontend: http://localhost:5173');
  console.log('Backend:  http://localhost:4000/api');
}

main().catch((err) => {
  console.error('\nSmoke test failed:', err.message);
  process.exit(1);
});
