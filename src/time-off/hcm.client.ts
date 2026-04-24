import { HttpService } from '@nestjs/axios';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import { HcmCircuitService } from './hcm-circuit.service';

export class HcmInsufficientBalanceError extends Error {
  constructor(message = 'HCM reported insufficient balance') {
    super(message);
    this.name = 'HcmInsufficientBalanceError';
  }
}

export class HcmValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HcmValidationError';
  }
}

@Injectable()
export class HcmClient {
  constructor(
    private readonly http: HttpService,
    private readonly circuit: HcmCircuitService,
  ) {}

  private baseUrl(): string {
    const raw = process.env.HCM_BASE_URL;
    if (!raw?.trim()) {
      throw new ServiceUnavailableException(
        'HCM_BASE_URL is not set. Export it to your HCM or local mock base URL, e.g. ' +
          'HCM_BASE_URL=http://127.0.0.1:3333. Start a mock: `node hcm-mock-server.cjs` (repo root) or `npm run hcm:mock`. ' +
          'Cached-only GET /time-off/balances (no syncFromHcm) after batch/seed does not need HCM.',
      );
    }
    return raw.replace(/\/$/, '');
  }

  async getBalance(employeeId: string, locationId: string): Promise<number> {
    this.circuit.assertClosed();
    try {
      const { data } = await firstValueFrom(
        this.http.get<{ balanceDays: number }>(`${this.baseUrl()}/balances`, {
          params: { employeeId, locationId },
        }),
      );
      if (
        typeof data?.balanceDays !== 'number' ||
        Number.isNaN(data.balanceDays)
      ) {
        throw new HcmValidationError('HCM returned an invalid balance payload');
      }
      this.circuit.onSuccess();
      return data.balanceDays;
    } catch (e) {
      this.recordCircuitFailureIfNeeded(e);
      throw this.mapAxios(e);
    }
  }

  async validateDeduction(
    employeeId: string,
    locationId: string,
    days: number,
  ): Promise<{ reference?: string }> {
    this.circuit.assertClosed();
    try {
      const { data } = await firstValueFrom(
        this.http.post<{ reference?: string }>(
          `${this.baseUrl()}/time-off/validate`,
          {
            employeeId,
            locationId,
            days,
          },
        ),
      );
      this.circuit.onSuccess();
      return data ?? {};
    } catch (e) {
      this.recordCircuitFailureIfNeeded(e);
      throw this.mapAxios(e);
    }
  }

  async refundDeduction(
    employeeId: string,
    locationId: string,
    days: number,
  ): Promise<void> {
    this.circuit.assertClosed();
    try {
      await firstValueFrom(
        this.http.post(`${this.baseUrl()}/time-off/refund`, {
          employeeId,
          locationId,
          days,
        }),
      );
      this.circuit.onSuccess();
    } catch (e) {
      this.recordCircuitFailureIfNeeded(e);
      throw this.mapAxios(e);
    }
  }

  /** Count network errors and 5xx toward opening the circuit (business 4xx do not). */
  private recordCircuitFailureIfNeeded(e: unknown): void {
    const err = e as AxiosError;
    if (!err.isAxiosError) {
      return;
    }
    const status = err.response?.status;
    if (status === undefined || status >= 500) {
      this.circuit.onTransportFailure();
    }
  }

  private mapAxios(e: unknown): Error {
    if (
      e instanceof HcmInsufficientBalanceError ||
      e instanceof HcmValidationError
    ) {
      return e;
    }
    const err = e as AxiosError<{ message?: string }>;
    if (err.isAxiosError) {
      const status = err.response?.status;
      if (status === 409) {
        return new HcmInsufficientBalanceError();
      }
      if (status === 400) {
        return new HcmValidationError(
          err.response?.data?.message ?? 'HCM rejected the request',
        );
      }
      return new ServiceUnavailableException(
        'HCM is unavailable or returned an unexpected error',
      );
    }
    return e instanceof Error ? e : new Error(String(e));
  }
}
