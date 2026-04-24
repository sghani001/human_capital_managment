import type { Server } from 'http';
import request from 'supertest';
import { bootstrapApiTestApp } from './helpers/bootstrap-api-test-app';

type HcmMockHandle = Awaited<
  ReturnType<typeof import('../src/hcm-mock/hcm-mock-server').startHcmMock>
>;

type BatchSyncResponse = {
  synced: number;
  items: Array<{ employeeId: string; locationId: string; balanceDays: number }>;
};

type BalanceResponse = {
  employeeId: string;
  locationId: string;
  availableDays: number;
  lastHcmSyncAt: string | null;
};

type RequestResponse = {
  id: string;
  employeeId: string;
  locationId: string;
  days: number;
  status: string;
  idempotencyKey: string | null;
  hcmReference: string | null;
  createdAt: string;
  updatedAt: string;
};

describe('TimeOff (e2e)', () => {
  let server: Server;
  let mock: HcmMockHandle;
  let teardown: () => Promise<void>;

  beforeAll(async () => {
    const ctx = await bootstrapApiTestApp({ 'emp-1:loc-a': 10 });
    server = ctx.server;
    mock = ctx.mock;
    teardown = ctx.teardown;
  });

  afterAll(async () => {
    await teardown();
  });

  it('batch sync + cached balance read (no live HCM call)', async () => {
    await request(server)
      .post('/time-off/balances/sync-batch')
      .send({
        items: [{ employeeId: 'emp-x', locationId: 'loc-y', balanceDays: 5 }],
      })
      .expect(201)
      .expect((res) => {
        const body = res.body as BatchSyncResponse;
        expect(body.synced).toBe(1);
      });

    const res = await request(server)
      .get('/time-off/balances/emp-x/loc-y')
      .expect(200);
    expect((res.body as BalanceResponse).availableDays).toBe(5);
  });

  it('rejects invalid batch payload', async () => {
    await request(server)
      .post('/time-off/balances/sync-batch')
      .send({ items: [] })
      .expect(400);
  });

  it('creates a request after HCM validation and mirrors HCM balance', async () => {
    const created = await request(server)
      .post('/time-off/requests')
      .send({ employeeId: 'emp-1', locationId: 'loc-a', days: 2 })
      .expect(201);

    expect((created.body as RequestResponse).status).toBe('pending_manager');
    expect((created.body as RequestResponse).days).toBe(2);

    const bal = await request(server)
      .get('/time-off/balances/emp-1/loc-a?syncFromHcm=true')
      .expect(200);
    expect((bal.body as BalanceResponse).availableDays).toBe(8);
  });

  it('returns 409 when HCM rejects insufficient balance', async () => {
    await request(server)
      .post('/time-off/requests')
      .send({ employeeId: 'emp-1', locationId: 'loc-a', days: 999 })
      .expect(409);
  });

  it('idempotency returns the same request', async () => {
    const body = {
      employeeId: 'emp-2',
      locationId: 'loc-b',
      days: 1,
      idempotencyKey: 'idem-1',
    };
    mock.grant('emp-2', 'loc-b', 10);

    const a = await request(server)
      .post('/time-off/requests')
      .send(body)
      .expect(201);
    const b = await request(server)
      .post('/time-off/requests')
      .send(body)
      .expect(201);
    expect((a.body as RequestResponse).id).toBe((b.body as RequestResponse).id);
  });

  it('manager reject refunds in HCM and updates cached balance', async () => {
    mock.grant('emp-3', 'loc-c', 5);
    const created = await request(server)
      .post('/time-off/requests')
      .send({ employeeId: 'emp-3', locationId: 'loc-c', days: 2 })
      .expect(201);

    await request(server)
      .post(`/time-off/requests/${(created.body as RequestResponse).id}/reject`)
      .expect(201);

    const bal = await request(server)
      .get('/time-off/balances/emp-3/loc-c?syncFromHcm=true')
      .expect(200);
    expect((bal.body as BalanceResponse).availableDays).toBe(5);
  });

  it('GET /health', async () => {
    await request(server).get('/health').expect(200).expect({ status: 'ok' });
  });
});
