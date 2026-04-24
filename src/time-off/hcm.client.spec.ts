import { HttpService } from '@nestjs/axios';
import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AxiosError } from 'axios';
import { of, throwError } from 'rxjs';
import {
  HcmClient,
  HcmInsufficientBalanceError,
  HcmValidationError,
} from './hcm.client';
import { HcmCircuitService } from './hcm-circuit.service';

describe('HcmClient', () => {
  const originalBaseUrl = process.env.HCM_BASE_URL;
  const originalCircuit = process.env.HCM_CIRCUIT_ENABLED;

  afterEach(() => {
    process.env.HCM_BASE_URL = originalBaseUrl;
    process.env.HCM_CIRCUIT_ENABLED = originalCircuit;
  });

  beforeEach(() => {
    process.env.HCM_CIRCUIT_ENABLED = 'false';
  });

  it('throws when HCM_BASE_URL is missing', async () => {
    delete process.env.HCM_BASE_URL;

    const http = { get: jest.fn(), post: jest.fn() } as unknown as HttpService;
    const moduleRef = await Test.createTestingModule({
      providers: [
        HcmClient,
        HcmCircuitService,
        { provide: HttpService, useValue: http },
      ],
    }).compile();

    const client = moduleRef.get(HcmClient);
    await expect(client.getBalance('e', 'l')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('getBalance maps invalid payload to HcmValidationError', async () => {
    process.env.HCM_BASE_URL = 'http://hcm.test';

    const http = {
      get: jest.fn().mockReturnValue(of({ data: { balanceDays: 'nope' } })),
      post: jest.fn(),
    } as unknown as HttpService;

    const moduleRef = await Test.createTestingModule({
      providers: [
        HcmClient,
        HcmCircuitService,
        { provide: HttpService, useValue: http },
      ],
    }).compile();

    const client = moduleRef.get(HcmClient);
    await expect(client.getBalance('e', 'l')).rejects.toBeInstanceOf(
      HcmValidationError,
    );
  });

  it('validateDeduction maps 409 to HcmInsufficientBalanceError', async () => {
    process.env.HCM_BASE_URL = 'http://hcm.test';

    const err = new AxiosError('conflict');
    err.isAxiosError = true;
    err.response = {
      status: 409,
      data: {},
      statusText: 'Conflict',
      headers: {},
      config: {} as AxiosError['config'],
    };

    const http = {
      get: jest.fn(),
      post: jest.fn().mockReturnValue(throwError(() => err)),
    } as unknown as HttpService;

    const moduleRef = await Test.createTestingModule({
      providers: [
        HcmClient,
        HcmCircuitService,
        { provide: HttpService, useValue: http },
      ],
    }).compile();

    const client = moduleRef.get(HcmClient);
    await expect(client.validateDeduction('e', 'l', 1)).rejects.toBeInstanceOf(
      HcmInsufficientBalanceError,
    );
  });
});
