#!/usr/bin/env node
/**
 * Standalone fake HCM (no build step). Same routes as src/hcm-mock/hcm-mock-server.ts.
 * Usage: node hcm-mock-server.cjs
 * Env: HCM_MOCK_PORT (default 3333)
 *
 * Then: export HCM_BASE_URL=http://127.0.0.1:3333
 */
const http = require('http');
const { URL } = require('url');

const key = (employeeId, locationId) => `${employeeId}:${locationId}`;

/** Same demo keys as src/seed/demo-balances.ts (subset + extras ok). */
const state = Object.fromEntries(
  [
    ['10384721:US-NY-NYC-HQ', 18.5],
    ['10384721:GB-LON-CANARY', 6],
    ['20881904:US-NY-NYC-HQ', 12.25],
    ['55190233:SG-SIN-APAC', 22],
    ['44120087:DE-BERLIN-HUB', 25],
  ].map(([k, v]) => [k, v]),
);

const port = Number(process.env.HCM_MOCK_PORT || 3333);

const server = http.createServer((req, res) => {
  const u = new URL(req.url || '/', 'http://127.0.0.1');

  if (req.method === 'GET' && u.pathname === '/balances') {
    const employeeId = u.searchParams.get('employeeId') || '';
    const locationId = u.searchParams.get('locationId') || '';
    const bal = state[key(employeeId, locationId)] ?? 0;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ balanceDays: bal }));
    return;
  }

  if (req.method === 'POST' && u.pathname === '/time-off/validate') {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}');
        const employeeId = body.employeeId || '';
        const locationId = body.locationId || '';
        const days = typeof body.days === 'number' ? body.days : NaN;
        if (!employeeId || !locationId || Number.isNaN(days) || days <= 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Invalid payload' }));
          return;
        }
        const k = key(employeeId, locationId);
        const bal = state[k] ?? 0;
        if (days > bal) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Insufficient balance' }));
          return;
        }
        state[k] = bal - days;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ reference: `hcm-${k}-${Date.now()}` }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Invalid JSON' }));
      }
    });
    return;
  }

  if (req.method === 'POST' && u.pathname === '/time-off/refund') {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}');
        const employeeId = body.employeeId || '';
        const locationId = body.locationId || '';
        const days = typeof body.days === 'number' ? body.days : NaN;
        if (!employeeId || !locationId || Number.isNaN(days) || days <= 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Invalid payload' }));
          return;
        }
        const k = key(employeeId, locationId);
        state[k] = (state[k] ?? 0) + days;
        res.writeHead(204);
        res.end();
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Invalid JSON' }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ message: 'Not found' }));
});

server.listen(port, '127.0.0.1', () => {
  // eslint-disable-next-line no-console
  console.log(`HCM mock at http://127.0.0.1:${port}`);
  // eslint-disable-next-line no-console
  console.log(`export HCM_BASE_URL=http://127.0.0.1:${port}`);
});
