import { Injectable, ServiceUnavailableException } from '@nestjs/common';

/**
 * Minimal circuit breaker for HCM HTTP failures (timeouts, 5xx, network errors).
 * When the failure threshold is hit, short-circuit further calls so we fail fast instead of
 * hammering a sick dependency. Not a full Netflix Hystrix replacement — enough for assessment
 * “circuit breaker” discussion and observable behavior.
 */
@Injectable()
export class HcmCircuitService {
  private failures = 0;
  private openedUntil = 0;

  private enabled(): boolean {
    return process.env.HCM_CIRCUIT_ENABLED !== 'false';
  }

  private threshold(): number {
    return Number(process.env.HCM_CIRCUIT_FAILURE_THRESHOLD ?? 5);
  }

  private openMs(): number {
    return Number(process.env.HCM_CIRCUIT_OPEN_MS ?? 30_000);
  }

  assertClosed(): void {
    if (!this.enabled()) {
      return;
    }
    if (Date.now() < this.openedUntil) {
      throw new ServiceUnavailableException(
        'HCM circuit is open after repeated failures; try again later.',
      );
    }
  }

  onSuccess(): void {
    this.failures = 0;
  }

  /** Count transport / server errors toward opening the circuit. */
  onTransportFailure(): void {
    if (!this.enabled()) {
      return;
    }
    this.failures += 1;
    if (this.failures >= this.threshold()) {
      this.openedUntil = Date.now() + this.openMs();
      this.failures = 0;
    }
  }
}
