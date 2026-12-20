import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { loadConfig } from './config.js';
import { createMemorySduiStore } from './store/sduiStore.js';
import { healthRoutes } from './routes/health.js';
import { sduiRoutes } from './routes/sdui.js';
import { statusRoutes } from './routes/status.js';
import { appConfigRoutes } from './routes/appConfig.js';

export function buildServer(customConfig) {
  const config = customConfig ?? loadConfig();
  const app = Fastify({ logger: config.NODE_ENV !== 'test' });
  const store = createMemorySduiStore();

  app.register(helmet, { contentSecurityPolicy: false });
  app.register(cors, {
    origin: config.allowedOrigins,
    methods: ['GET', 'HEAD', 'POST', 'OPTIONS'],
  });
  app.register(rateLimit, { max: 100, timeWindow: '1 minute' });

  app.register(healthRoutes);
  app.register(sduiRoutes, { store, config });
  app.register(statusRoutes);
  app.register(appConfigRoutes);

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const config = loadConfig();
  const app = buildServer(config);

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ host: '0.0.0.0', port: config.PORT });
}
