import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  OptimisticLockVersionMismatchError,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { assertRemoteCoversDeduction } from './domain/balance-rules';
import { BatchBalanceSyncDto } from './dto/batch-balance-sync.dto';
import { CreateTimeOffRequestDto } from './dto/create-time-off-request.dto';
import { Employee } from './entities/employee.entity';
import { TimeOffBalance } from './entities/time-off-balance.entity';
import { TimeOffRequest } from './entities/time-off-request.entity';
import {
  HcmClient,
  HcmInsufficientBalanceError,
  HcmValidationError,
} from './hcm.client';

@Injectable()
export class TimeOffService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeeRepo: Repository<Employee>,
    @InjectRepository(TimeOffBalance)
    private readonly balanceRepo: Repository<TimeOffBalance>,
    @InjectRepository(TimeOffRequest)
    private readonly requestRepo: Repository<TimeOffRequest>,
    private readonly hcm: HcmClient,
  ) {}

  async getBalance(
    employeeId: string,
    locationId: string,
    syncFromHcm: boolean,
  ) {
    const row = await this.balanceRepo.findOne({
      where: { employeeId, locationId },
    });
    if (!row && !syncFromHcm) {
      throw new NotFoundException(
        'No cached balance for this employee/location. Run a batch sync or call with syncFromHcm=true.',
      );
    }
    if (syncFromHcm) {
      const remote = await this.hcm.getBalance(employeeId, locationId);
      return this.toBalanceResponse(
        await this.upsertBalanceFromHcm(employeeId, locationId, remote),
      );
    }
    return this.toBalanceResponse(row!);
  }

  async batchSync(dto: BatchBalanceSyncDto) {
    const items: Array<{
      employeeId: string;
      locationId: string;
      balanceDays: number;
    }> = [];
    for (const item of dto.items) {
      await this.upsertBalanceFromHcm(
        item.employeeId,
        item.locationId,
        item.balanceDays,
      );
      items.push({
        employeeId: item.employeeId,
        locationId: item.locationId,
        balanceDays: item.balanceDays,
      });
    }
    return { synced: items.length, items };
  }

  async createRequest(dto: CreateTimeOffRequestDto) {
    if (dto.idempotencyKey) {
      const existing = await this.requestRepo.findOne({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        return this.toRequestResponse(existing);
      }
    }

    const remoteBefore = await this.hcm.getBalance(
      dto.employeeId,
      dto.locationId,
    );
    try {
      assertRemoteCoversDeduction(remoteBefore, dto.days);
    } catch {
      throw new ConflictException(
        'Insufficient balance according to HCM snapshot (defensive pre-check).',
      );
    }

    let reference: string | undefined;
    try {
      const res = await this.hcm.validateDeduction(
        dto.employeeId,
        dto.locationId,
        dto.days,
      );
      reference = res.reference;
    } catch (e) {
      if (e instanceof HcmInsufficientBalanceError) {
        throw new ConflictException(e.message);
      }
      if (e instanceof HcmValidationError) {
        throw new UnprocessableEntityException(e.message);
      }
      throw e;
    }

    const authoritative = await this.hcm.getBalance(
      dto.employeeId,
      dto.locationId,
    );

    await this.ensureEmployee(dto.employeeId);

    try {
      const saved = await this.balanceRepo.manager.transaction(async (em) => {
        const bRepo = em.getRepository(TimeOffBalance);
        const rRepo = em.getRepository(TimeOffRequest);

        let balance = await bRepo.findOne({
          where: { employeeId: dto.employeeId, locationId: dto.locationId },
        });
        const now = new Date();
        if (!balance) {
          balance = bRepo.create({
            employeeId: dto.employeeId,
            locationId: dto.locationId,
            availableDays: authoritative,
            lastHcmSyncAt: now,
          });
        } else {
          balance.availableDays = authoritative;
          balance.lastHcmSyncAt = now;
        }
        await bRepo.save(balance);

        const req = rRepo.create({
          employeeId: dto.employeeId,
          locationId: dto.locationId,
          days: dto.days,
          status: 'pending_manager',
          idempotencyKey: dto.idempotencyKey ?? null,
          hcmReference: reference ?? null,
        });
        return rRepo.save(req);
      });
      return this.toRequestResponse(saved);
    } catch (e) {
      if (e instanceof QueryFailedError && dto.idempotencyKey) {
        const existing = await this.requestRepo.findOne({
          where: { idempotencyKey: dto.idempotencyKey },
        });
        if (existing) {
          return this.toRequestResponse(existing);
        }
      }
      throw e;
    }
  }

  async approveRequest(id: string) {
    const req = await this.requestRepo.findOne({ where: { id } });
    if (!req) {
      throw new NotFoundException('Request not found');
    }
    if (req.status !== 'pending_manager') {
      throw new ConflictException(
        `Request is not pending manager approval (status=${req.status})`,
      );
    }
    req.status = 'approved';
    await this.requestRepo.save(req);
    return this.toRequestResponse(req);
  }

  async rejectRequest(id: string) {
    const req = await this.requestRepo.findOne({ where: { id } });
    if (!req) {
      throw new NotFoundException('Request not found');
    }
    if (req.status !== 'pending_manager') {
      throw new ConflictException(
        `Request is not pending manager approval (status=${req.status})`,
      );
    }

    await this.hcm.refundDeduction(req.employeeId, req.locationId, req.days);
    const authoritative = await this.hcm.getBalance(
      req.employeeId,
      req.locationId,
    );

    await this.balanceRepo.manager.transaction(async (em) => {
      const bRepo = em.getRepository(TimeOffBalance);
      const rRepo = em.getRepository(TimeOffRequest);

      let balance = await bRepo.findOne({
        where: { employeeId: req.employeeId, locationId: req.locationId },
      });
      const now = new Date();
      if (!balance) {
        balance = bRepo.create({
          employeeId: req.employeeId,
          locationId: req.locationId,
          availableDays: authoritative,
          lastHcmSyncAt: now,
        });
      } else {
        balance.availableDays = authoritative;
        balance.lastHcmSyncAt = now;
      }
      await bRepo.save(balance);

      req.status = 'rejected';
      await rRepo.save(req);
    });

    return this.toRequestResponse(req);
  }

  private async ensureEmployee(externalId: string): Promise<void> {
    const found = await this.employeeRepo.findOne({ where: { externalId } });
    if (found) {
      return;
    }
    await this.employeeRepo.save(this.employeeRepo.create({ externalId }));
  }

  private async upsertBalanceFromHcm(
    employeeId: string,
    locationId: string,
    balanceDays: number,
  ) {
    await this.ensureEmployee(employeeId);
    const now = new Date();
    const maxAttempts = 5;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const existing = await this.balanceRepo.findOne({
        where: { employeeId, locationId },
      });
      if (existing) {
        existing.availableDays = balanceDays;
        existing.lastHcmSyncAt = now;
        try {
          return await this.balanceRepo.save(existing);
        } catch (e) {
          if (
            e instanceof OptimisticLockVersionMismatchError &&
            attempt < maxAttempts - 1
          ) {
            continue;
          }
          throw e;
        }
      }
      const created = this.balanceRepo.create({
        employeeId,
        locationId,
        availableDays: balanceDays,
        lastHcmSyncAt: now,
      });
      try {
        return await this.balanceRepo.save(created);
      } catch (e) {
        if (
          e instanceof OptimisticLockVersionMismatchError &&
          attempt < maxAttempts - 1
        ) {
          continue;
        }
        throw e;
      }
    }
    throw new Error('upsertBalanceFromHcm: exceeded retry attempts');
  }

  private toBalanceResponse(row: TimeOffBalance) {
    return {
      employeeId: row.employeeId,
      locationId: row.locationId,
      availableDays: row.availableDays,
      lastHcmSyncAt: row.lastHcmSyncAt,
    };
  }

  private toRequestResponse(row: TimeOffRequest) {
    return {
      id: row.id,
      employeeId: row.employeeId,
      locationId: row.locationId,
      days: row.days,
      status: row.status,
      idempotencyKey: row.idempotencyKey,
      hcmReference: row.hcmReference,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
