import { HttpService } from '@nestjs/axios';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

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
  constructor(private readonly http: HttpService) {}

  private baseUrl(): string {
    const raw = process.env.HCM_BASE_URL;
    if (!raw?.trim()) {
      throw new ServiceUnavailableException(
        'HCM_BASE_URL is not configured; cannot validate balances against HCM',
      );
    }
    return raw.replace(/\/$/, '');
  }

  async getBalance(employeeId: string, locationId: string): Promise<number> {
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
      return data.balanceDays;
    } catch (e) {
      throw this.mapAxios(e);
    }
  }

  async validateDeduction(
    employeeId: string,
    locationId: string,
    days: number,
  ): Promise<{ reference?: string }> {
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
      return data ?? {};
    } catch (e) {
      throw this.mapAxios(e);
    }
  }

  async refundDeduction(
    employeeId: string,
    locationId: string,
    days: number,
  ): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post(`${this.baseUrl()}/time-off/refund`, {
          employeeId,
          locationId,
          days,
        }),
      );
    } catch (e) {
      throw this.mapAxios(e);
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
