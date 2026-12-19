export async function healthRoutes(app) {
  app.get('/health', async () => ({
    ok: true,
    service: 'capsa-api',
    uptimeSec: Math.floor(process.uptime()),
  }));
}
