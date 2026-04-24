/**
 * Realistic demo rows for local/Swagger testing (HCM-style worker + location dimensions).
 * Mirrors what a nightly batch or Workday/SAP integration might push as “corpus” rows.
 */
export const DEMO_BALANCE_SEED_ITEMS = [
  {
    employeeId: '10384721',
    locationId: 'US-NY-NYC-HQ',
    balanceDays: 18.5,
    note: 'US HQ — annual PTO balance after Q1 accrual',
  },
  {
    employeeId: '10384721',
    locationId: 'GB-LON-CANARY',
    balanceDays: 6.0,
    note: 'UK secondment — smaller location-specific pot',
  },
  {
    employeeId: '20881904',
    locationId: 'US-NY-NYC-HQ',
    balanceDays: 12.25,
    note: 'New hire mid-year proration',
  },
  {
    employeeId: '55190233',
    locationId: 'SG-SIN-APAC',
    balanceDays: 22.0,
    note: 'APAC policy — higher annual entitlement',
  },
  {
    employeeId: '44120087',
    locationId: 'DE-BERLIN-HUB',
    balanceDays: 25.0,
    note: 'EU hub — includes carryover cap applied in HCM',
  },
] as const;

/** Payload shape for `POST /time-off/balances/sync-batch` (without `note`). */
export function demoBalanceSyncPayload() {
  return {
    items: DEMO_BALANCE_SEED_ITEMS.map(
      ({ employeeId, locationId, balanceDays }) => ({
        employeeId,
        locationId,
        balanceDays,
      }),
    ),
  };
}

/** Initial state for the local HCM mock (`npm run hcm:mock`) — same keys as HcmClient uses. */
export function demoBalancesToHcmMockState(): Record<string, number> {
  return Object.fromEntries(
    DEMO_BALANCE_SEED_ITEMS.map((r) => [
      `${r.employeeId}:${r.locationId}`,
      r.balanceDays,
    ]),
  );
}
