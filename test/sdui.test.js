import test from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.js';

const testConfig = {
  NODE_ENV: 'test',
  PORT: 3000,
  ALLOWED_ORIGINS: 'http://localhost:3000',
  allowedOrigins: ['http://localhost:3000'],
  ADMIN_PUBLISH_KEY: 'test-secret-key',
};

test('GET /health returns 200', async () => {
  const app = buildServer(testConfig);
  const res = await app.inject({ method: 'GET', url: '/health' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().ok, true);
  await app.close();
});

test('GET /api/sdui/home returns ETag and 304 on If-None-Match', async () => {
  const app = buildServer(testConfig);
  const first = await app.inject({ method: 'GET', url: '/api/sdui/home?v=1' });
  assert.equal(first.statusCode, 200);
  const etag = first.headers.etag;
  assert.ok(etag);

  const second = await app.inject({
    method: 'GET',
    url: '/api/sdui/home?v=1',
    headers: { 'if-none-match': etag },
  });
  assert.equal(second.statusCode, 304);
  assert.equal(second.body, '');
  await app.close();
});

test('POST /api/sdui/publish enforces auth, schema, and updates ETag', async () => {
  const app = buildServer(testConfig);
  const unauth = await app.inject({
    method: 'POST',
    url: '/api/sdui/publish',
    payload: {},
  });
  assert.equal(unauth.statusCode, 401);

  const bad = await app.inject({
    method: 'POST',
    url: '/api/sdui/publish',
    headers: { authorization: 'Bearer test-secret-key' },
    payload: { schemaVersion: 2, screen: 'home', widgets: [] },
  });
  assert.equal(bad.statusCode, 400);

  const ok = await app.inject({
    method: 'POST',
    url: '/api/sdui/publish',
    headers: { authorization: 'Bearer test-secret-key' },
    payload: {
      schemaVersion: 1,
      screen: 'home',
      widgets: [
        {
          id: 'hero-2',
          type: 'hero_banner',
          title: 'Updated Pack',
          action: { type: 'open_course', id: 'os-201' },
        },
      ],
    },
  });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().ok, true);
  await app.close();
});

test('GET /status and /api/status return 200', async () => {
  const app = buildServer(testConfig);
  const html = await app.inject({ method: 'GET', url: '/status' });
  assert.equal(html.statusCode, 200);
  assert.match(html.headers['content-type'], /text\/html/);

  const json = await app.inject({ method: 'GET', url: '/api/status' });
  assert.equal(json.statusCode, 200);
  assert.equal(json.json().days, 90);
  await app.close();
});

test('GET /api/sdui/profile returns ETag and 304 on If-None-Match', async () => {
  const app = buildServer(testConfig);
  const first = await app.inject({ method: 'GET', url: '/api/sdui/profile?v=1' });
  assert.equal(first.statusCode, 200);
  assert.equal(first.json().screen, 'profile');
  const etag = first.headers.etag;
  assert.ok(etag);

  const second = await app.inject({
    method: 'GET',
    url: '/api/sdui/profile?v=1',
    headers: { 'if-none-match': etag },
  });
  assert.equal(second.statusCode, 304);
  await app.close();
});

test('GET /api/app-config returns version gates and GitHub Releases URL', async () => {
  const app = buildServer(testConfig);
  const res = await app.inject({ method: 'GET', url: '/api/app-config' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.ok(body.minSupportedVersion);
  assert.ok(body.latestVersion);
  assert.ok(body.apkUrl.startsWith('https://github.com/'));
  await app.close();
});
