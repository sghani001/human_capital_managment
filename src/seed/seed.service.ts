import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { TimeOffService } from '../time-off/time-off.service';
import { demoBalanceSyncPayload } from './demo-balances';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(private readonly timeOff: TimeOffService) {}

  async onApplicationBootstrap() {
    if (process.env.SEED_ON_START !== 'true') {
      return;
    }
    await this.run();
  }

  /** Idempotent upsert of demo balances (same keys get refreshed to canonical demo values). */
  async run() {
    const payload = demoBalanceSyncPayload();
    const result = await this.timeOff.batchSync(payload);
    this.logger.log(
      `Seeded/updated ${result.synced} balance row(s) for demo workers/locations.`,
    );
  }
}
