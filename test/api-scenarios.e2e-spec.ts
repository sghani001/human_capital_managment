import type { Server } from 'http';
import request from 'supertest';
import { demoBalancesToHcmMockState } from '../src/seed/demo-balances';
import { bootstrapApiTestApp } from './helpers/bootstrap-api-test-app';

type BatchSyncResponse = { synced: number };
type BalanceResponse = { availableDays: number; employeeId: string };
type RequestResponse = {
  id: string;
  status: string;
  days: number;
  employeeId: string;
  locationId: string;
};

/**
 * Scripted API scenario checks (success, validation errors, business failures).
 * Run: npm run test:scenarios
 */
describe('API scenarios (success / failure / errors)', () => {
  let server: Server;
  let teardown: () => Promise<void>;

  const hcmInitial = {
    ...demoBalancesToHcmMockState(),
    'SC-SUCCESS-01:US-LOC': 30,
    'SC-409-PRE:US-LOC': 0.5,
    'SC-IDEM-01:US-LOC': 15,
    'SC-APPR-01:US-LOC': 10,
    'SC-REJ-01:US-LOC': 8,
    'SC-REJ-409:US-LOC': 5,
    'SC-BATCH:XX-ONLY': 4,
  };

  beforeAll(async () => {
    const ctx = await bootstrapApiTestApp(hcmInitial);
    server = ctx.server;
    teardown = ctx.teardown;
  });

  afterAll(async () => {
    await teardown();
  });

  it('health: returns 200', async () => {
    await request(server).get('/health').expect(200).expect({ status: 'ok' });
  });

  it('batch sync: success 201 and cached GET', async () => {
    await request(server)
      .post('/time-off/balances/sync-batch')
      .send({
        items: [
          { employeeId: 'SC-BATCH', locationId: 'XX-ONLY', balanceDays: 4 },
        ],
      })
      .expect(201)
      .expect((res) => {
        expect((res.body as BatchSyncResponse).synced).toBe(1);
      });

    const res = await request(server)
      .get('/time-off/balances/SC-BATCH/XX-ONLY')
      .expect(200);
    expect((res.body as BalanceResponse).availableDays).toBe(4);
  });

  it('batch sync: empty items → 400', async () => {
    await request(server)
      .post('/time-off/balances/sync-batch')
      .send({ items: [] })
      .expect(400);
  });

  it('batch sync: unknown property → 400 (whitelist)', async () => {
    await request(server)
      .post('/time-off/balances/sync-batch')
      .send({
        items: [{ employeeId: 'a', locationId: 'b', balanceDays: 1 }],
        extraField: true,
      })
      .expect(400);
  });

  it('balance GET: no cache and no HCM sync → 404', async () => {
    await request(server)
      .get('/time-off/balances/NOT-SEEDED-EMP/NOT-SEEDED-LOC')
      .expect(404);
  });

  it('balance GET: syncFromHcm=true → 200 with HCM value', async () => {
    const res = await request(server)
      .get('/time-off/balances/SC-SUCCESS-01/US-LOC?syncFromHcm=true')
      .expect(200);
    expect((res.body as BalanceResponse).availableDays).toBe(30);
  });

  it('create request: success 201 pending_manager', async () => {
    const res = await request(server)
      .post('/time-off/requests')
      .send({
        employeeId: 'SC-SUCCESS-01',
        locationId: 'US-LOC',
        days: 2,
      })
      .expect(201);

    const body = res.body as RequestResponse;
    expect(body.status).toBe('pending_manager');
    expect(body.days).toBe(2);

    const bal = await request(server)
      .get('/time-off/balances/SC-SUCCESS-01/US-LOC?syncFromHcm=true')
      .expect(200);
    expect((bal.body as BalanceResponse).availableDays).toBe(28);
  });

  it('create request: insufficient balance → 409', async () => {
    await request(server)
      .post('/time-off/requests')
      .send({
        employeeId: 'SC-409-PRE',
        locationId: 'US-LOC',
        days: 2,
      })
      .expect(409);
  });

  it('create request: missing employeeId → 400', async () => {
    await request(server)
      .post('/time-off/requests')
      .set('Content-Type', 'application/json')
      .send({ locationId: 'US-LOC', days: 1 })
      .expect(400);
  });

  it('create request: invalid days (zero) → 400', async () => {
    await request(server)
      .post('/time-off/requests')
      .send({
        employeeId: 'SC-IDEM-01',
        locationId: 'US-LOC',
        days: 0,
      })
      .expect(400);
  });

  it('create request: idempotency returns same id', async () => {
    const payload = {
      employeeId: 'SC-IDEM-01',
      locationId: 'US-LOC',
      days: 1,
      idempotencyKey: 'scenario-idem-key-1',
    };
    const a = await request(server)
      .post('/time-off/requests')
      .send(payload)
      .expect(201);
    const b = await request(server)
      .post('/time-off/requests')
      .send(payload)
      .expect(201);
    expect((a.body as RequestResponse).id).toBe((b.body as RequestResponse).id);
  });

  it('approve: success 201', async () => {
    const created = await request(server)
      .post('/time-off/requests')
      .send({
        employeeId: 'SC-APPR-01',
        locationId: 'US-LOC',
        days: 1,
      })
      .expect(201);

    const id = (created.body as RequestResponse).id;
    const approved = await request(server)
      .post(`/time-off/requests/${id}/approve`)
      .expect(201);
    expect((approved.body as RequestResponse).status).toBe('approved');
  });

  it('approve: unknown id → 404', async () => {
    await request(server)
      .post('/time-off/requests/00000000-0000-4000-8000-000000000099/approve')
      .expect(404);
  });

  it('approve: already approved → 409', async () => {
    const created = await request(server)
      .post('/time-off/requests')
      .send({
        employeeId: 'SC-REJ-409',
        locationId: 'US-LOC',
        days: 1,
      })
      .expect(201);

    const id = (created.body as RequestResponse).id;
    await request(server).post(`/time-off/requests/${id}/approve`).expect(201);
    await request(server).post(`/time-off/requests/${id}/approve`).expect(409);
  });

  it('reject: success 201 and HCM balance restored', async () => {
    const created = await request(server)
      .post('/time-off/requests')
      .send({
        employeeId: 'SC-REJ-01',
        locationId: 'US-LOC',
        days: 2,
      })
      .expect(201);

    const id = (created.body as RequestResponse).id;
    await request(server).post(`/time-off/requests/${id}/reject`).expect(201);

    const bal = await request(server)
      .get('/time-off/balances/SC-REJ-01/US-LOC?syncFromHcm=true')
      .expect(200);
    expect((bal.body as BalanceResponse).availableDays).toBe(8);
  });

  it('reject: unknown id → 404', async () => {
    await request(server)
      .post('/time-off/requests/00000000-0000-4000-8000-000000000088/reject')
      .expect(404);
  });

  it('reject: non-pending request → 409', async () => {
    const created = await request(server)
      .post('/time-off/requests')
      .send({
        employeeId: '10384721',
        locationId: 'GB-LON-CANARY',
        days: 0.5,
      })
      .expect(201);

    const id = (created.body as RequestResponse).id;
    await request(server).post(`/time-off/requests/${id}/approve`).expect(201);
    await request(server).post(`/time-off/requests/${id}/reject`).expect(409);
  });
});
