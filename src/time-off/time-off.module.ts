import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TimeOffBalance } from './entities/time-off-balance.entity';
import { TimeOffRequest } from './entities/time-off-request.entity';
import { HcmClient } from './hcm.client';
import { TimeOffController } from './time-off.controller';
import { TimeOffService } from './time-off.service';

@Module({
  imports: [
    HttpModule,
    TypeOrmModule.forFeature([TimeOffBalance, TimeOffRequest]),
  ],
  controllers: [TimeOffController],
  providers: [TimeOffService, HcmClient],
  exports: [TimeOffService],
})
export class TimeOffModule {}
