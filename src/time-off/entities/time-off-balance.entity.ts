import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';

@Entity({ name: 'time_off_balances' })
@Unique(['employeeId', 'locationId'])
@Index(['employeeId', 'locationId'])
export class TimeOffBalance {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  employeeId: string;

  @Column({ type: 'text' })
  locationId: string;

  /** Days remaining per HCM + local adjustments after validated deductions. */
  @Column({ type: 'real', default: 0 })
  availableDays: number;

  @Column({ type: 'datetime', nullable: true })
  lastHcmSyncAt: Date | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt: Date;

  @VersionColumn()
  version: number;
}
