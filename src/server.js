import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { createClient } from '@supabase/supabase-js';
import { loadConfig } from './config.js';
import { createMemorySduiStore } from './store/sduiStore.js';
import { healthRoutes } from './routes/health.js';
import { sduiRoutes } from './routes/sdui.js';
import { appConfigRoutes } from './routes/appConfig.js';
import { publicRoutes } from './routes/public.js';
import { createR2 } from './r2.js';
import { createPublicService } from './services/publicService.js';

export function buildServer(customConfig, options = {}) {
  const config = customConfig ?? loadConfig();
  const app = Fastify({ logger: config.NODE_ENV !== 'test' });
  const store = createMemorySduiStore();

  let publicService = options.publicService;
  if (publicService === undefined && config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY) {
    const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    publicService = createPublicService({
      config,
      supabase,
      r2: options.r2 ?? createR2(config),
    });
  }

  app.register(helmet, { contentSecurityPolicy: false });
  app.register(cors, {
    origin: config.allowedOrigins,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  app.register(rateLimit, { max: 240, timeWindow: '1 minute' });

  app.register(healthRoutes);
  app.register(sduiRoutes, { store, config });
  app.register(appConfigRoutes);
  app.register(publicRoutes, { service: publicService ?? null });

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
