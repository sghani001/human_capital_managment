import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { unlinkSync } from 'fs';
import type { Server } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';
import { AppModule } from '../../src/app.module';
import {
  type HcmMockBalances,
  startHcmMock,
} from '../../src/hcm-mock/hcm-mock-server';

export type ApiTestContext = {
  app: INestApplication;
  server: Server;
  mock: Awaited<ReturnType<typeof startHcmMock>>;
  dbPath: string;
  teardown: () => Promise<void>;
};

/**
 * Boots Nest + SQLite (temp file) + in-memory HCM mock (random port).
 * Sets `process.env.HCM_BASE_URL` and `process.env.DB_PATH` for this process.
 */
export async function bootstrapApiTestApp(
  hcmInitial: HcmMockBalances,
): Promise<ApiTestContext> {
  const mock = await startHcmMock(hcmInitial);
  const dbPath = join(
    tmpdir(),
    `wizdaa-api-${Date.now()}-${Math.random().toString(36).slice(2, 10)}.sqlite`,
  );
  process.env.HCM_BASE_URL = mock.baseUrl;
  process.env.DB_PATH = dbPath;

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();
  const server = app.getHttpServer() as Server;

  const teardown = async () => {
    await app.close();
    await mock.close();
    try {
      unlinkSync(dbPath);
    } catch {
      // ignore
    }
  };

  return { app, server, mock, dbPath, teardown };
}
