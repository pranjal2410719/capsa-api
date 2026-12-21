function fail(reply, err) {
  const code = err?.statusCode >= 400 && err?.statusCode < 600 ? err.statusCode : 500;
  if (code >= 500) reply.log.error(err);
  return reply.code(code).send({
    error: code === 500 && !err?.statusCode ? 'Server error' : err?.message || 'Server error',
  });
}

export async function publicRoutes(app, { service }) {
  if (!service) {
    app.route({
      method: ['GET', 'POST', 'PATCH', 'DELETE'],
      url: '/api/public/*',
      handler: async (_req, reply) =>
        reply.code(503).send({ error: 'Public space is not set up on the server yet.' }),
    });
    return;
  }

  app.get('/api/public/feed', async (req, reply) => {
    try {
      const q = req.query ?? {};
      const userId = (await service.optionalUser(req.headers.authorization))?.id ?? null;
      const page = await service.feed({
        type: q.type,
        sort: q.sort,
        category: q.category,
        query: q.q,
        limit: q.limit,
        offset: q.offset,
        userId,
      });
      return reply.send(page);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get('/api/public/items/:kind/:id', async (req, reply) => {
    try {
      const user = await service.optionalUser(req.headers.authorization);
      const item = await service.detail({
        kind: req.params.kind,
        id: req.params.id,
        userId: user?.id ?? null,
      });
      return reply.send(item);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post('/api/public/uploads', async (req, reply) => {
    try {
      const user = await service.authenticate(req.headers.authorization);
      const result = await service.createUploadUrl({ user, body: req.body });
      return reply.send(result);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post('/api/public/publish', async (req, reply) => {
    try {
      const user = await service.authenticate(req.headers.authorization);
      const result = await service.publish({ user, body: req.body });
      return reply.code(201).send(result);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post('/api/public/vote', async (req, reply) => {
    try {
      const user = await service.authenticate(req.headers.authorization);
      const { kind, id, value } = req.body ?? {};
      const result = await service.vote({ user, kind, id, value });
      return reply.send(result);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post('/api/public/category-vote', async (req, reply) => {
    try {
      const user = await service.authenticate(req.headers.authorization);
      const { kind, id, category } = req.body ?? {};
      const result = await service.categoryVote({ user, kind, id, category });
      return reply.send(result);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post('/api/public/report', async (req, reply) => {
    try {
      const user = await service.authenticate(req.headers.authorization);
      const { kind, id, reason } = req.body ?? {};
      const result = await service.report({ user, kind, id, reason });
      return reply.send(result);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get('/api/public/mine', async (req, reply) => {
    try {
      const user = await service.authenticate(req.headers.authorization);
      const result = await service.myItems({ user });
      return reply.send(result);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.patch('/api/public/items/:kind/:id', async (req, reply) => {
    try {
      const user = await service.authenticate(req.headers.authorization);
      const result = await service.updateItem({
        user,
        kind: req.params.kind,
        id: req.params.id,
        body: req.body,
      });
      return reply.send(result);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.delete('/api/public/items/:kind/:id', async (req, reply) => {
    try {
      const user = await service.authenticate(req.headers.authorization);
      const result = await service.deleteItem({
        user,
        kind: req.params.kind,
        id: req.params.id,
      });
      return reply.send(result);
    } catch (err) {
      return fail(reply, err);
    }
  });
}
