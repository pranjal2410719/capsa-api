import { timingSafeEqual } from 'node:crypto';
import { sduiHomeSchema } from '../schemas/sdui.js';

function constantTimeMatch(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function sduiRoutes(app, { store, config }) {
  app.get('/api/sdui/home', async (req, reply) => {
    const { payload, etag } = store.getHome();
    reply.header('ETag', etag);
    reply.header('Cache-Control', 'public, max-age=60, s-maxage=300');
    if (req.headers['if-none-match'] === etag) {
      return reply.code(304).send();
    }
    return reply.code(200).send(payload);
  });

  app.get('/api/sdui/profile', async (req, reply) => {
    const { payload, etag } = store.getProfile();
    reply.header('ETag', etag);
    reply.header('Cache-Control', 'public, max-age=60, s-maxage=300');
    if (req.headers['if-none-match'] === etag) {
      return reply.code(304).send();
    }
    return reply.code(200).send(payload);
  });

  app.post(
    '/api/sdui/publish',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      // TODO(supabase): verify Supabase JWT role instructor|admin
      if (!config.ADMIN_PUBLISH_KEY) {
        return reply.code(503).send({ error: 'Publish key not configured' });
      }
      const auth = req.headers.authorization || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      if (!token || !constantTimeMatch(token, config.ADMIN_PUBLISH_KEY)) {
        return reply.code(401).send({ error: 'Unauthorized' });
      }

      const parsed = sduiHomeSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid SDUI payload',
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
          })),
        });
      }

      const { payload, etag } = store.setHome(parsed.data);
      return reply.code(200).send({
        ok: true,
        etag,
        updatedAt: payload.updatedAt,
      });
    }
  );
}
