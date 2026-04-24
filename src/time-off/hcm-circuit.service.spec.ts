import { ServiceUnavailableException } from '@nestjs/common';
import { HcmCircuitService } from './hcm-circuit.service';

describe('HcmCircuitService', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env.HCM_CIRCUIT_ENABLED = original.HCM_CIRCUIT_ENABLED;
    process.env.HCM_CIRCUIT_FAILURE_THRESHOLD =
      original.HCM_CIRCUIT_FAILURE_THRESHOLD;
    process.env.HCM_CIRCUIT_OPEN_MS = original.HCM_CIRCUIT_OPEN_MS;
  });

  it('opens the circuit after repeated transport failures', () => {
    process.env.HCM_CIRCUIT_ENABLED = 'true';
    process.env.HCM_CIRCUIT_FAILURE_THRESHOLD = '3';
    process.env.HCM_CIRCUIT_OPEN_MS = '60000';

    const c = new HcmCircuitService();
    c.onTransportFailure();
    c.onTransportFailure();
    c.assertClosed();
    c.onTransportFailure();
    expect(() => c.assertClosed()).toThrow(ServiceUnavailableException);
  });

  it('when disabled, failures never open the circuit', () => {
    process.env.HCM_CIRCUIT_ENABLED = 'false';
    const c = new HcmCircuitService();
    for (let i = 0; i < 20; i++) {
      c.onTransportFailure();
    }
    expect(() => c.assertClosed()).not.toThrow();
  });
});
