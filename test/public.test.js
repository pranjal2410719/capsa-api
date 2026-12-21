import test from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.js';
import { httpError } from '../src/services/publicService.js';

const testConfig = {
  NODE_ENV: 'test',
  PORT: 3000,
  ALLOWED_ORIGINS: 'http://localhost:3000',
  allowedOrigins: ['http://localhost:3000'],
  ADMIN_PUBLISH_KEY: 'test-secret-key',
};

test('public routes answer 503 when the public space is not configured', async () => {
  const app = buildServer(testConfig);
  const res = await app.inject({ method: 'GET', url: '/api/public/feed' });
  assert.equal(res.statusCode, 503);
  assert.match(res.json().error, /not set up/i);
  await app.close();
});

test('public routes forward feed filters, votes and auth checks', async () => {
  const calls = [];
  const service = {
    async optionalUser(header) {
      calls.push(['optionalUser', header ?? null]);
      return header ? { id: 'u1' } : null;
    },
    async authenticate(header) {
      if (header !== 'Bearer good-token') throw httpError(401, 'Login required');
      return { id: 'u1', name: 'Tester' };
    },
    async feed(args) {
      calls.push(['feed', args]);
      return { items: [], total: 0, hasMore: false };
    },
    async vote(args) {
      calls.push(['vote', args]);
      return { score: 2, upVotes: 2, downVotes: 0, myVote: 1 };
    },
    async detail() {
      return { id: 'p1', kind: 'pdf', title: 'T' };
    },
  };
  const app = buildServer(testConfig, { publicService: service, r2: null });

  const feed = await app.inject({
    method: 'GET',
    url: '/api/public/feed?type=playlist&sort=top&category=Study&q=math&limit=10&offset=0',
    headers: { authorization: 'Bearer good-token' },
  });
  assert.equal(feed.statusCode, 200);
  assert.deepEqual(feed.json(), { items: [], total: 0, hasMore: false });
  const feedCall = calls.find((c) => c[0] === 'feed');
  assert.equal(feedCall[1].type, 'playlist');
  assert.equal(feedCall[1].sort, 'top');
  assert.equal(feedCall[1].category, 'Study');
  assert.equal(feedCall[1].query, 'math');
  assert.equal(feedCall[1].userId, 'u1');

  const unauth = await app.inject({
    method: 'POST',
    url: '/api/public/vote',
    payload: { kind: 'pdf', id: 'p1', value: 1 },
  });
  assert.equal(unauth.statusCode, 401);

  const vote = await app.inject({
    method: 'POST',
    url: '/api/public/vote',
    headers: { authorization: 'Bearer good-token' },
    payload: { kind: 'pdf', id: 'p1', value: 1 },
  });
  assert.equal(vote.statusCode, 200);
  assert.equal(vote.json().score, 2);

  const detail = await app.inject({ method: 'GET', url: '/api/public/items/pdf/p1' });
  assert.equal(detail.statusCode, 200);
  assert.equal(detail.json().title, 'T');

  const unknown = await app.inject({ method: 'POST', url: '/api/public/nothing' });
  assert.equal(unknown.statusCode, 404);

  await app.close();
});
