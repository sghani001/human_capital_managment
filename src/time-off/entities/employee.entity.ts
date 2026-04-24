import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/**
 * Lightweight catalog row for each distinct HCM worker id seen via batch sync or requests.
 * Balances remain keyed by `(employeeId, locationId)` strings for API compatibility; this entity
 * satisfies the assessment’s explicit “Employee + Balance + Request” model and supports joins later.
 */
@Entity({ name: 'employees' })
@Unique(['externalId'])
export class Employee {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Same identifier as `TimeOffBalance.employeeId` / HCM worker id. */
  @Column({ type: 'text' })
  externalId: string;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;
}
