import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class BalanceSyncItemDto {
  @ApiProperty({
    example: '10384721',
    description: 'HCM worker / personnel id',
  })
  @IsString()
  employeeId: string;

  @ApiProperty({
    example: 'US-NY-NYC-HQ',
    description: 'Work location / cost center key',
  })
  @IsString()
  locationId: string;

  @ApiProperty({
    example: 18.5,
    minimum: 0,
    description: 'Remaining PTO days (or converted units)',
  })
  @IsNumber()
  @Min(0)
  balanceDays: number;
}

export class BatchBalanceSyncDto {
  @ApiProperty({ type: [BalanceSyncItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BalanceSyncItemDto)
  items: BalanceSyncItemDto[];
}
