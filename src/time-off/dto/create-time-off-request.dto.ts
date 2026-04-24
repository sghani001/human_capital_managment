import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateTimeOffRequestDto {
  @ApiProperty({ example: '10384721' })
  @IsString()
  employeeId: string;

  @ApiProperty({ example: 'US-NY-NYC-HQ' })
  @IsString()
  locationId: string;

  @ApiProperty({ example: 2, minimum: 0.0001 })
  @IsNumber()
  @Min(0.0001)
  days: number;

  @ApiPropertyOptional({
    example: 'readyon-web-10384721-2026-04-24-submit',
    description:
      'Optional client key; duplicate submits return the same request.',
  })
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}
