import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { BatchBalanceSyncDto } from './dto/batch-balance-sync.dto';
import { CreateTimeOffRequestDto } from './dto/create-time-off-request.dto';
import { TimeOffService } from './time-off.service';

@ApiTags('time-off')
@Controller('time-off')
export class TimeOffController {
  constructor(private readonly timeOff: TimeOffService) {}

  @Get('balances/:employeeId/:locationId')
  @ApiOperation({
    summary: 'Get cached balance',
    description:
      'Returns the local mirror. Set syncFromHcm=true to refresh from HCM before reading (requires HCM_BASE_URL).',
  })
  @ApiParam({ name: 'employeeId', example: '10384721' })
  @ApiParam({ name: 'locationId', example: 'US-NY-NYC-HQ' })
  @ApiQuery({
    name: 'syncFromHcm',
    required: false,
    description:
      'When true, fetches authoritative balance from HCM and updates the cache.',
    example: 'true',
  })
  getBalance(
    @Param('employeeId') employeeId: string,
    @Param('locationId') locationId: string,
    @Query('syncFromHcm') syncFromHcm?: string,
  ) {
    return this.timeOff.getBalance(
      employeeId,
      locationId,
      syncFromHcm === 'true',
    );
  }

  @Post('balances/sync-batch')
  @ApiOperation({
    summary: 'Batch sync balances from HCM',
    description:
      'Upserts the local balance mirror from an HCM corpus payload (no live HCM call).',
  })
  @ApiBody({ type: BatchBalanceSyncDto })
  batchSync(@Body() body: BatchBalanceSyncDto) {
    return this.timeOff.batchSync(body);
  }

  @Post('requests')
  @ApiOperation({
    summary: 'Create time-off request',
    description:
      'Validates against HCM (validate + balance refresh), then stores a pending_manager request.',
  })
  @ApiBody({ type: CreateTimeOffRequestDto })
  createRequest(@Body() body: CreateTimeOffRequestDto) {
    return this.timeOff.createRequest(body);
  }

  @Post('requests/:id/approve')
  @ApiOperation({ summary: 'Approve request (manager)' })
  @ApiParam({ name: 'id', description: 'Request UUID', format: 'uuid' })
  approve(@Param('id') id: string) {
    return this.timeOff.approveRequest(id);
  }

  @Post('requests/:id/reject')
  @ApiOperation({
    summary: 'Reject request (manager)',
    description:
      'Calls HCM refund in the reference integration, then refreshes the local mirror.',
  })
  @ApiParam({ name: 'id', description: 'Request UUID', format: 'uuid' })
  reject(@Param('id') id: string) {
    return this.timeOff.rejectRequest(id);
  }
}
