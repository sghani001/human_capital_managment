import * as http from 'http';
import { URL } from 'url';

export type HcmMockBalances = Record<string, number>;

function key(employeeId: string, locationId: string) {
  return `${employeeId}:${locationId}`;
}

export type StartHcmMockOptions = {
  /** If omitted or `0`, the OS assigns a free port (useful for tests). */
  port?: number;
  host?: string;
};

/**
 * Minimal HCM simulator: realtime balance read + validate (deduct) + refund.
 * Used by e2e tests and optional local dev (`npm run hcm:mock`).
 */
export async function startHcmMock(
  initial: HcmMockBalances,
  options?: StartHcmMockOptions,
): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
  grant: (employeeId: string, locationId: string, days: number) => void;
}> {
  const state: Record<string, number> = { ...initial };
  const host = options?.host ?? '127.0.0.1';
  const port = options?.port ?? 0;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');

    if (req.method === 'GET' && u.pathname === '/balances') {
      const employeeId = u.searchParams.get('employeeId') ?? '';
      const locationId = u.searchParams.get('locationId') ?? '';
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
          const body = JSON.parse(raw || '{}') as {
            employeeId?: string;
            locationId?: string;
            days?: number;
          };
          const employeeId = body.employeeId ?? '';
          const locationId = body.locationId ?? '';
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
          const body = JSON.parse(raw || '{}') as {
            employeeId?: string;
            locationId?: string;
            days?: number;
          };
          const employeeId = body.employeeId ?? '';
          const locationId = body.locationId ?? '';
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

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });

  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://${host}:${boundPort}`;

  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
    grant: (employeeId: string, locationId: string, days: number) => {
      const k = key(employeeId, locationId);
      state[k] = (state[k] ?? 0) + days;
    },
  };
}
