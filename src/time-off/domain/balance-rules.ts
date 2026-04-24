/**
 * Pure balance / deduction rules (no DB, no HTTP) — unit-tested for assessment rigor.
 */

export class InsufficientBalanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientBalanceError';
  }
}

/** Defensive pre-check: remote HCM snapshot must cover the requested deduction. */
export function assertRemoteCoversDeduction(
  remoteBalanceDays: number,
  requestedDays: number,
): void {
  if (requestedDays <= 0 || Number.isNaN(requestedDays)) {
    throw new InsufficientBalanceError('requestedDays must be positive');
  }
  if (remoteBalanceDays < requestedDays) {
    throw new InsufficientBalanceError(
      `Insufficient balance: remote=${remoteBalanceDays}, requested=${requestedDays}`,
    );
  }
}
