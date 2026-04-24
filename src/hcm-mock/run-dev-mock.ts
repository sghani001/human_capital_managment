import { Logger } from '@nestjs/common';
import { demoBalancesToHcmMockState } from '../seed/demo-balances';
import { startHcmMock } from './hcm-mock-server';

const logger = new Logger('HcmMockDev');

async function main() {
  const port = Number(process.env.HCM_MOCK_PORT ?? '3333');
  const initial = demoBalancesToHcmMockState();

  const { baseUrl, close } = await startHcmMock(initial, { port });

  logger.log(`Fake HCM API listening at ${baseUrl}`);
  logger.log(`Point the app here:  export HCM_BASE_URL=${baseUrl}`);
  logger.log(
    'Balances match demo seed workers/locations (see src/seed/demo-balances.ts).',
  );
  logger.log('Press Ctrl+C to stop.');

  const shutdown = async () => {
    await close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();
