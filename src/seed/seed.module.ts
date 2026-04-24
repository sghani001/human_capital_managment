import { Module } from '@nestjs/common';
import { TimeOffModule } from '../time-off/time-off.module';
import { SeedService } from './seed.service';

@Module({
  imports: [TimeOffModule],
  providers: [SeedService],
})
export class SeedModule {}
