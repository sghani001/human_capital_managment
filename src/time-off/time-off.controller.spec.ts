import { Test, TestingModule } from '@nestjs/testing';
import { TimeOffController } from './time-off.controller';
import { TimeOffService } from './time-off.service';

describe('TimeOffController', () => {
  it('delegates to TimeOffService', async () => {
    const service = {
      getBalance: jest.fn().mockResolvedValue({
        employeeId: 'e',
        locationId: 'l',
        availableDays: 1,
      }),
      batchSync: jest.fn(),
      createRequest: jest.fn(),
      approveRequest: jest.fn(),
      rejectRequest: jest.fn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [TimeOffController],
      providers: [{ provide: TimeOffService, useValue: service }],
    }).compile();

    const controller = moduleRef.get(TimeOffController);

    await expect(controller.getBalance('e', 'l', 'true')).resolves.toEqual({
      employeeId: 'e',
      locationId: 'l',
      availableDays: 1,
    });
    expect(service.getBalance).toHaveBeenCalledWith('e', 'l', true);

    await controller.getBalance('e', 'l', undefined);
    expect(service.getBalance).toHaveBeenCalledWith('e', 'l', false);
  });
});
