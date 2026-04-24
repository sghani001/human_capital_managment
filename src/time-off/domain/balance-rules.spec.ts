import {
  assertRemoteCoversDeduction,
  InsufficientBalanceError,
} from './balance-rules';

describe('balance-rules (pure, no DB)', () => {
  it('allows deduction when remote balance covers request', () => {
    expect(() => assertRemoteCoversDeduction(10, 3)).not.toThrow();
  });

  it('throws when remote balance is insufficient', () => {
    expect(() => assertRemoteCoversDeduction(2, 5)).toThrow(
      InsufficientBalanceError,
    );
  });

  it('throws when requested days not positive', () => {
    expect(() => assertRemoteCoversDeduction(10, 0)).toThrow(
      InsufficientBalanceError,
    );
  });
});
