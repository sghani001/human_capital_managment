import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type TimeOffRequestStatus = 'pending_manager' | 'approved' | 'rejected';

@Entity({ name: 'time_off_requests' })
@Index(['employeeId', 'locationId'])
export class TimeOffRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  employeeId: string;

  @Column({ type: 'text' })
  locationId: string;

  @Column({ type: 'real' })
  days: number;

  @Column({ type: 'text' })
  status: TimeOffRequestStatus;

  @Column({ type: 'text', nullable: true, unique: true })
  idempotencyKey: string | null;

  @Column({ type: 'text', nullable: true })
  hcmReference: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;
}
