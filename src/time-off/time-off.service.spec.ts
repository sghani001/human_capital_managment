import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BatchBalanceSyncDto } from './dto/batch-balance-sync.dto';
import { Employee } from './entities/employee.entity';
import { TimeOffBalance } from './entities/time-off-balance.entity';
import { TimeOffRequest } from './entities/time-off-request.entity';
import { HcmClient } from './hcm.client';
import { TimeOffService } from './time-off.service';

describe('TimeOffService', () => {
  let service: TimeOffService;
  let balanceRepo: jest.Mocked<
    Pick<Repository<TimeOffBalance>, 'findOne' | 'save' | 'create' | 'manager'>
  >;

  beforeEach(async () => {
    balanceRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn((x: Partial<TimeOffBalance>) => x as TimeOffBalance),
      manager: {
        transaction: jest.fn(),
      } as unknown as Repository<TimeOffBalance>['manager'],
    };

    const requestRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn((x: Partial<TimeOffRequest>) => x as TimeOffRequest),
    };

    const employeeRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn((x: Employee) => Promise.resolve(x)),
      create: jest.fn((x: Partial<Employee>) => x as Employee),
    };

    const hcm: Pick<
      HcmClient,
      'getBalance' | 'validateDeduction' | 'refundDeduction'
    > = {
      getBalance: jest.fn(),
      validateDeduction: jest.fn(),
      refundDeduction: jest.fn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        TimeOffService,
        { provide: getRepositoryToken(Employee), useValue: employeeRepo },
        { provide: getRepositoryToken(TimeOffBalance), useValue: balanceRepo },
        { provide: getRepositoryToken(TimeOffRequest), useValue: requestRepo },
        { provide: HcmClient, useValue: hcm },
      ],
    }).compile();

    service = moduleRef.get(TimeOffService);
  });

  it('getBalance throws when no cache and syncFromHcm=false', async () => {
    balanceRepo.findOne.mockResolvedValue(null);

    await expect(service.getBalance('e', 'l', false)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('batchSync upserts balances from HCM corpus payload', async () => {
    balanceRepo.findOne.mockResolvedValue(null);
    balanceRepo.save.mockImplementation((x) =>
      Promise.resolve(x as TimeOffBalance),
    );

    const dto: BatchBalanceSyncDto = {
      items: [
        { employeeId: 'e1', locationId: 'l1', balanceDays: 3 },
        { employeeId: 'e2', locationId: 'l2', balanceDays: 7 },
      ],
    };

    const res = await service.batchSync(dto);
    expect(res.synced).toBe(2);
    expect(balanceRepo.save).toHaveBeenCalledTimes(2);
  });
});
