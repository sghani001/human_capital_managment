import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from './entities/employee.entity';
import { TimeOffBalance } from './entities/time-off-balance.entity';
import { TimeOffRequest } from './entities/time-off-request.entity';
import { HcmCircuitService } from './hcm-circuit.service';
import { HcmClient } from './hcm.client';
import { TimeOffController } from './time-off.controller';
import { TimeOffService } from './time-off.service';

@Module({
  imports: [
    HttpModule,
    TypeOrmModule.forFeature([Employee, TimeOffBalance, TimeOffRequest]),
  ],
  controllers: [TimeOffController],
  providers: [HcmCircuitService, HcmClient, TimeOffService],
  exports: [TimeOffService],
})
export class TimeOffModule {}
