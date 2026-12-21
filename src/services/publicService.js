import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export const CATEGORIES = ['Study', 'Research', 'Guides', 'Fiction', 'Other'];

export function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const newPdfSchema = z.object({
  key: z.string().min(1).max(400),
  fileName: z.string().trim().max(200).optional().default(''),
  title: z.string().trim().max(200).optional(),
  sizeBytes: z.number().int().nonnegative().max(500 * 1024 * 1024).optional().default(0),
  pageCount: z.number().int().positive().max(20000).optional(),
});

const metaSchema = {
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).default(''),
  category: z.enum(CATEGORIES),
  tags: z.array(z.string().trim().min(1).max(24)).max(10).default([]),
};

const publishSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('pdf'),
    ...metaSchema,
    pdf: newPdfSchema,
  }),
  z.object({
    kind: z.literal('playlist'),
    ...metaSchema,
    pdfs: z.array(newPdfSchema).max(50).default([]),
    existingPdfIds: z.array(z.string().uuid()).max(50).default([]),
  }),
]);

const uploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().default('application/pdf'),
  sizeBytes: z.number().int().positive(),
});

const updateSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    category: z.enum(CATEGORIES).optional(),
    tags: z.array(z.string().trim().min(1).max(24)).max(10).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

function cleanTags(tags) {
  return [...new Set(tags.map((t) => t.trim()).filter(Boolean))].slice(0, 10);
}

function firstNamePart(text, length = 60) {
  return (text || 'User').toString().trim().slice(0, length) || 'User';
}

export function createPublicService({ config, supabase, r2 = null, now = () => new Date() }) {
  const reportsToHide = config.REPORTS_TO_HIDE ?? 3;
  const maxPdfBytes = config.MAX_PDF_BYTES ?? 50 * 1024 * 1024;

  function table(kind) {
    return kind === 'pdf' ? 'capsa_pdfs' : 'capsa_playlists';
  }

  function parseKind(kind) {
    if (kind !== 'pdf' && kind !== 'playlist') throw httpError(400, 'Unknown item type');
    return kind;
  }

  function signer() {
    if (!r2) throw httpError(503, 'File storage is not set up on the server yet.');
    return r2;
  }

  async function authenticate(authHeader) {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw httpError(401, 'Login required');
    }
    const token = authHeader.slice(7).trim();
    if (!token) throw httpError(401, 'Login required');
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) throw httpError(401, 'Invalid or expired login');
    const u = data.user;
    const meta = u.user_metadata || {};
    const rawName = meta.full_name || meta.name || (u.email ? u.email.split('@')[0] : 'User');
    return {
      id: u.id,
      email: u.email || '',
      name: firstNamePart(rawName),
    };
  }

  async function optionalUser(authHeader) {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    try {
      return await authenticate(authHeader);
    } catch {
      return null;
    }
  }

  async function getItemRow(kind, id) {
    const { data, error } = await supabase.from(table(kind)).select('*').eq('id', id).maybeSingle();
    if (error) throw httpError(500, 'Could not read item');
    return data;
  }

  async function loadStats(itemType, ids) {
    const stats = new Map();
    const cats = new Map();
    if (!ids.length) return { stats, cats };
    const [statsRes, catsRes] = await Promise.all([
      supabase.from('capsa_item_stats').select('*').eq('item_type', itemType).in('item_id', ids),
      supabase
        .from('capsa_category_stats')
        .select('*')
        .eq('item_type', itemType)
        .in('item_id', ids),
    ]);
    if (statsRes.error || catsRes.error) throw httpError(500, 'Could not read votes');
    for (const row of statsRes.data ?? []) {
      stats.set(row.item_id, {
        upVotes: row.up_votes ?? 0,
        downVotes: row.down_votes ?? 0,
        score: row.score ?? 0,
        lastVoteAt: row.last_vote_at,
      });
    }
    for (const row of catsRes.data ?? []) {
      const list = cats.get(row.item_id) ?? [];
      list.push({ category: row.category, votes: row.votes ?? 0 });
      cats.set(row.item_id, list);
    }
    return { stats, cats };
  }

  async function loadUserVotes(userId, itemType, ids) {
    const votes = new Map();
    const catVotes = new Map();
    if (!userId || !ids.length) return { votes, catVotes };
    const [v, c] = await Promise.all([
      supabase
        .from('capsa_votes')
        .select('item_id,value')
        .eq('user_id', userId)
        .eq('item_type', itemType)
        .in('item_id', ids),
      supabase
        .from('capsa_category_votes')
        .select('item_id,category')
        .eq('user_id', userId)
        .eq('item_type', itemType)
        .in('item_id', ids),
    ]);
    if (v.error || c.error) throw httpError(500, 'Could not read your votes');
    for (const row of v.data ?? []) votes.set(row.item_id, row.value);
    for (const row of c.data ?? []) catVotes.set(row.item_id, row.category);
    return { votes, catVotes };
  }

  async function loadPlaylistCounts(ids) {
    const counts = new Map();
    if (!ids.length) return counts;
    const { data, error } = await supabase
      .from('capsa_playlist_items')
      .select('playlist_id')
      .in('playlist_id', ids);
    if (error) throw httpError(500, 'Could not read playlists');
    for (const row of data ?? []) {
      counts.set(row.playlist_id, (counts.get(row.playlist_id) ?? 0) + 1);
    }
    return counts;
  }

  function topCategory(itemCategory, catList) {
    const sorted = [...(catList ?? [])].sort((a, b) => b.votes - a.votes);
    if (!sorted.length) return itemCategory;
    const best = sorted[0];
    const tied = sorted.filter((c) => c.votes === best.votes);
    if (tied.length > 1 && tied.some((c) => c.category === itemCategory)) return itemCategory;
    return best.category;
  }

  function decorate({ row, kind, stat, cats, myVote, myCatVote, pdfCount }) {
    const s = stat ?? { upVotes: 0, downVotes: 0, score: 0 };
    const categoryVotes = [...(cats ?? [])].sort((a, b) => b.votes - a.votes);
    return {
      id: row.id,
      kind,
      title: row.title,
      description: row.description ?? '',
      category: row.category,
      tags: row.tags ?? [],
      ownerId: row.owner_id,
      ownerName: row.owner_name ?? 'User',
      createdAt: row.created_at,
      hidden: !!row.hidden,
      score: s.score,
      upVotes: s.upVotes,
      downVotes: s.downVotes,
      myVote: myVote ?? 0,
      myCategoryVote: myCatVote ?? null,
      categoryVotes,
      topCategory: topCategory(row.category, categoryVotes),
      pdfCount: kind === 'playlist' ? pdfCount ?? 0 : 1,
      sizeBytes: kind === 'pdf' ? Number(row.size_bytes ?? 0) : 0,
      pageCount: kind === 'pdf' ? row.page_count ?? null : null,
    };
  }

  async function feed({ type = 'all', sort = 'new', category, query, limit = 20, offset = 0, userId = null } = {}) {
    const safeType = ['all', 'pdf', 'playlist'].includes(type) ? type : 'all';
    const safeSort = ['top', 'new', 'trending'].includes(sort) ? sort : 'new';
    const safeCategory = CATEGORIES.includes(category) ? category : null;
    const term = typeof query === 'string' ? query.trim().replace(/[%,()]/g, ' ').slice(0, 80) : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    function filterQuery(q) {
      let qq = q.eq('hidden', false);
      if (safeCategory) qq = qq.eq('category', safeCategory);
      if (term) qq = qq.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
      return qq;
    }

    const tasks = [];
    if (safeType !== 'playlist') tasks.push(filterQuery(supabase.from('capsa_pdfs').select('*')).eq('listed', true));
    if (safeType !== 'pdf') tasks.push(filterQuery(supabase.from('capsa_playlists').select('*')));
    const results = await Promise.all(tasks);
    for (const res of results) {
      if (res.error) throw httpError(500, 'Could not load the feed');
    }

    const pdfRows = safeType !== 'playlist' ? results[0].data ?? [] : [];
    const playlistRows = safeType === 'pdf' ? [] : (safeType === 'playlist' ? results[0].data ?? [] : results[1].data ?? []);

    const [pdfStats, playlistStats, pdfVotes, playlistVotes, counts] = await Promise.all([
      loadStats('pdf', pdfRows.map((r) => r.id)),
      loadStats('playlist', playlistRows.map((r) => r.id)),
      loadUserVotes(userId, 'pdf', pdfRows.map((r) => r.id)),
      loadUserVotes(userId, 'playlist', playlistRows.map((r) => r.id)),
      loadPlaylistCounts(playlistRows.map((r) => r.id)),
    ]);

    const pdfItems = pdfRows.map((row) =>
      decorate({
        row,
        kind: 'pdf',
        stat: pdfStats.stats.get(row.id),
        cats: pdfStats.cats.get(row.id),
        myVote: pdfVotes.votes.get(row.id),
        myCatVote: pdfVotes.catVotes.get(row.id),
      }),
    );
    const playlistItems = playlistRows.map((row) =>
      decorate({
        row,
        kind: 'playlist',
        stat: playlistStats.stats.get(row.id),
        cats: playlistStats.cats.get(row.id),
        myVote: playlistVotes.votes.get(row.id),
        myCatVote: playlistVotes.catVotes.get(row.id),
        pdfCount: counts.get(row.id) ?? 0,
      }),
    );

    const current = now().getTime();
    function trendingScore(item) {
      const stat = item.kind === 'pdf' ? pdfStats.stats.get(item.id) : playlistStats.stats.get(item.id);
      const stamp = stat?.lastVoteAt ? new Date(stat.lastVoteAt).getTime() : new Date(item.createdAt).getTime();
      const ageHours = Math.max(0, current - stamp) / 3600000;
      return item.score / Math.pow(ageHours + 2, 1.3);
    }

    const merged = [...pdfItems, ...playlistItems];
    if (safeSort === 'top') {
      merged.sort((a, b) => b.score - a.score || new Date(b.createdAt) - new Date(a.createdAt));
    } else if (safeSort === 'trending') {
      merged.sort((a, b) => trendingScore(b) - trendingScore(a) || new Date(b.createdAt) - new Date(a.createdAt));
    } else {
      merged.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    return {
      items: merged.slice(safeOffset, safeOffset + safeLimit),
      total: merged.length,
      hasMore: safeOffset + safeLimit < merged.length,
    };
  }

  async function detail({ kind, id, userId = null }) {
    parseKind(kind);
    const row = await getItemRow(kind, id);
    if (!row) throw httpError(404, 'Item not found');
    if (row.hidden && row.owner_id !== userId) throw httpError(404, 'Item not found');

    const storage = signer();
    const stats = await loadStats(kind, [id]);
    const myVotes = await loadUserVotes(userId, kind, [id]);

    if (kind === 'pdf') {
      const item = decorate({
        row,
        kind,
        stat: stats.stats.get(id),
        cats: stats.cats.get(id),
        myVote: myVotes.votes.get(id),
        myCatVote: myVotes.catVotes.get(id),
      });
      return { ...item, pdfUrl: await storage.readUrl(row.pdf_key), fileName: row.file_name ?? '' };
    }

    const [{ data: links, error: linkErr }, counts] = await Promise.all([
      supabase
        .from('capsa_playlist_items')
        .select('position, pdf:capsa_pdfs(*)')
        .eq('playlist_id', id)
        .order('position', { ascending: true }),
      loadPlaylistCounts([id]),
    ]);
    if (linkErr) throw httpError(500, 'Could not read playlist');
    const pdfs = [];
    for (const link of links ?? []) {
      const pdf = link.pdf;
      if (!pdf || pdf.hidden) continue;
      pdfs.push({
        id: pdf.id,
        title: pdf.title,
        fileName: pdf.file_name ?? '',
        category: pdf.category,
        ownerName: pdf.owner_name ?? 'User',
        sizeBytes: Number(pdf.size_bytes ?? 0),
        pageCount: pdf.page_count ?? null,
        pdfUrl: await storage.readUrl(pdf.pdf_key),
      });
    }
    const item = decorate({
      row,
      kind,
      stat: stats.stats.get(id),
      cats: stats.cats.get(id),
      myVote: myVotes.votes.get(id),
      myCatVote: myVotes.catVotes.get(id),
      pdfCount: counts.get(id) ?? 0,
    });
    return { ...item, pdfs };
  }

  async function createUploadUrl({ user, body }) {
    const parsed = uploadSchema.safeParse(body ?? {});
    if (!parsed.success) throw httpError(400, parsed.error.issues[0]?.message || 'Invalid upload request');
    const { fileName, contentType, sizeBytes } = parsed.data;
    if (contentType !== 'application/pdf') throw httpError(400, 'Only PDF files are allowed');
    if (sizeBytes > maxPdfBytes) {
      throw httpError(413, `PDF is too large. Maximum is ${Math.round(maxPdfBytes / (1024 * 1024))} MB.`);
    }
    const storage = signer();
    const key = `capsa/uploads/${user.id}/${randomUUID()}.pdf`;
    const uploadUrl = await storage.uploadUrl(key, 'application/pdf', sizeBytes);
    return { key, uploadUrl, fileName, expiresIn: 600 };
  }

  async function publishPdf({ user, data }) {
    const key = data.pdf.key;
    if (!key.startsWith(`capsa/uploads/${user.id}/`)) throw httpError(400, 'Invalid file upload key');
    const { data: row, error } = await supabase
      .from('capsa_pdfs')
      .insert({
        owner_id: user.id,
        owner_name: user.name,
        title: data.title,
        description: data.description,
        category: data.category,
        tags: cleanTags(data.tags),
        pdf_key: key,
        file_name: data.pdf.fileName || data.pdf.title || '',
        size_bytes: data.pdf.sizeBytes ?? 0,
        page_count: data.pdf.pageCount ?? null,
        listed: true,
      })
      .select('id,created_at')
      .single();
    if (error) throw httpError(500, 'Could not publish the PDF');
    return { id: row.id, kind: 'pdf', createdAt: row.created_at };
  }

  async function publishPlaylist({ user, data }) {
    const newPdfs = data.pdfs ?? [];
    const existingIds = [...new Set(data.existingPdfIds ?? [])];
    if (!newPdfs.length && !existingIds.length) {
      throw httpError(400, 'Add at least one PDF to the playlist');
    }
    for (const pdf of newPdfs) {
      if (!pdf.key.startsWith(`capsa/uploads/${user.id}/`)) throw httpError(400, 'Invalid file upload key');
    }
    let existingPdfs = [];
    if (existingIds.length) {
      const { data: rows, error } = await supabase
        .from('capsa_pdfs')
        .select('id,pdf_key,hidden')
        .in('id', existingIds)
        .eq('hidden', false);
      if (error) throw httpError(500, 'Could not read selected PDFs');
      existingPdfs = rows ?? [];
      if (existingPdfs.length !== existingIds.length) {
        throw httpError(400, 'One or more selected PDFs no longer exist');
      }
    }

    const { data: playlist, error: plErr } = await supabase
      .from('capsa_playlists')
      .insert({
        owner_id: user.id,
        owner_name: user.name,
        title: data.title,
        description: data.description,
        category: data.category,
        tags: cleanTags(data.tags),
      })
      .select('id,created_at')
      .single();
    if (plErr) throw httpError(500, 'Could not create the playlist');

    const createdPdfIds = [];
    try {
      const orderedPdfIds = [];
      for (const pdf of newPdfs) {
        const { data: inserted, error } = await supabase
          .from('capsa_pdfs')
          .insert({
            owner_id: user.id,
            owner_name: user.name,
            title: pdf.title?.trim() || pdf.fileName?.replace(/\.pdf$/i, '') || 'Untitled PDF',
            description: '',
            category: data.category,
            tags: [],
            pdf_key: pdf.key,
            file_name: pdf.fileName || '',
            size_bytes: pdf.sizeBytes ?? 0,
            page_count: pdf.pageCount ?? null,
            listed: false,
          })
          .select('id')
          .single();
        if (error) throw error;
        createdPdfIds.push(inserted.id);
        orderedPdfIds.push(inserted.id);
      }
      for (const row of existingPdfs) {
        const originalIndex = existingIds.indexOf(row.id);
        orderedPdfIds.splice(Math.min(originalIndex, orderedPdfIds.length), 0, row.id);
      }
      const rows = orderedPdfIds.map((pdfId, index) => ({
        playlist_id: playlist.id,
        pdf_id: pdfId,
        position: index,
      }));
      const { error: itemErr } = await supabase.from('capsa_playlist_items').insert(rows);
      if (itemErr) throw itemErr;
    } catch (err) {
      await supabase.from('capsa_playlists').delete().eq('id', playlist.id);
      if (createdPdfIds.length) {
        await supabase.from('capsa_pdfs').delete().in('id', createdPdfIds);
      }
      throw httpError(500, 'Could not save playlist items');
    }

    return { id: playlist.id, kind: 'playlist', createdAt: playlist.created_at };
  }

  async function publish({ user, body }) {
    const parsed = publishSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw httpError(400, parsed.error.issues[0]?.message || 'Invalid item');
    }
    signer();
    return parsed.data.kind === 'pdf'
      ? publishPdf({ user, data: parsed.data })
      : publishPlaylist({ user, data: parsed.data });
  }

  async function ensureVisibleItem(kind, id) {
    const row = await getItemRow(kind, id);
    if (!row || row.hidden) throw httpError(404, 'Item not found');
    return row;
  }

  async function vote({ user, kind, id, value }) {
    parseKind(kind);
    if (![1, -1, 0].includes(value)) throw httpError(400, 'Vote must be 1, -1 or 0');
    await ensureVisibleItem(kind, id);
    if (value === 0) {
      const { error } = await supabase
        .from('capsa_votes')
        .delete()
        .eq('user_id', user.id)
        .eq('item_type', kind)
        .eq('item_id', id);
      if (error) throw httpError(500, 'Could not remove your vote');
    } else {
      const { error } = await supabase.from('capsa_votes').upsert(
        {
          user_id: user.id,
          item_type: kind,
          item_id: id,
          value,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,item_type,item_id' },
      );
      if (error) throw httpError(500, 'Could not save your vote');
    }
    const stats = await loadStats(kind, [id]);
    const s = stats.stats.get(id) ?? { upVotes: 0, downVotes: 0, score: 0 };
    return { score: s.score, upVotes: s.upVotes, downVotes: s.downVotes, myVote: value };
  }

  async function categoryVote({ user, kind, id, category }) {
    parseKind(kind);
    if (!CATEGORIES.includes(category)) throw httpError(400, 'Unknown category');
    const row = await ensureVisibleItem(kind, id);
    const { error } = await supabase.from('capsa_category_votes').upsert(
      {
        user_id: user.id,
        item_type: kind,
        item_id: id,
        category,
      },
      { onConflict: 'user_id,item_type,item_id' },
    );
    if (error) throw httpError(500, 'Could not save your category vote');
    const stats = await loadStats(kind, [id]);
    const categoryVotes = [...(stats.cats.get(id) ?? [])].sort((a, b) => b.votes - a.votes);
    return {
      categoryVotes,
      topCategory: topCategory(row.category, categoryVotes),
      myCategoryVote: category,
    };
  }

  async function report({ user, kind, id, reason = '' }) {
    parseKind(kind);
    await ensureVisibleItem(kind, id);
    const { error } = await supabase
      .from('capsa_reports')
      .upsert(
        {
          user_id: user.id,
          item_type: kind,
          item_id: id,
          reason: String(reason ?? '').slice(0, 500),
        },
        { onConflict: 'user_id,item_type,item_id', ignoreDuplicates: true },
      );
    if (error) throw httpError(500, 'Could not send the report');
    const { count, error: countErr } = await supabase
      .from('capsa_reports')
      .select('user_id', { count: 'exact', head: true })
      .eq('item_type', kind)
      .eq('item_id', id);
    if (countErr) throw httpError(500, 'Could not count reports');
    const hiddenNow = (count ?? 0) >= reportsToHide;
    if (hiddenNow) {
      await supabase.from(table(kind)).update({ hidden: true }).eq('id', id);
    }
    return { reported: true, hidden: hiddenNow };
  }

  async function myItems({ user }) {
    const [pdfRes, plRes] = await Promise.all([
      supabase.from('capsa_pdfs').select('*').eq('owner_id', user.id).eq('listed', true),
      supabase.from('capsa_playlists').select('*').eq('owner_id', user.id),
    ]);
    if (pdfRes.error || plRes.error) throw httpError(500, 'Could not load your items');
    const pdfRows = pdfRes.data ?? [];
    const plRows = plRes.data ?? [];
    const [pStats, plStats, counts] = await Promise.all([
      loadStats('pdf', pdfRows.map((r) => r.id)),
      loadStats('playlist', plRows.map((r) => r.id)),
      loadPlaylistCounts(plRows.map((r) => r.id)),
    ]);
    const items = [
      ...pdfRows.map((row) =>
        decorate({ row, kind: 'pdf', stat: pStats.stats.get(row.id), cats: pStats.cats.get(row.id) }),
      ),
      ...plRows.map((row) =>
        decorate({
          row,
          kind: 'playlist',
          stat: plStats.stats.get(row.id),
          cats: plStats.cats.get(row.id),
          pdfCount: counts.get(row.id) ?? 0,
        }),
      ),
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { items };
  }

  async function updateItem({ user, kind, id, body }) {
    parseKind(kind);
    const parsed = updateSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw httpError(400, parsed.error.issues[0]?.message || 'Invalid update');
    }
    const row = await getItemRow(kind, id);
    if (!row) throw httpError(404, 'Item not found');
    if (row.owner_id !== user.id) throw httpError(403, 'You can only edit your own items');
    const patch = { ...parsed.data };
    if (patch.tags) patch.tags = cleanTags(patch.tags);
    const { data, error } = await supabase
      .from(table(kind))
      .update(patch)
      .eq('id', id)
      .eq('owner_id', user.id)
      .select('*')
      .single();
    if (error) throw httpError(500, 'Could not update the item');
    const stats = await loadStats(kind, [id]);
    return decorate({
      row: data,
      kind,
      stat: stats.stats.get(id),
      cats: stats.cats.get(id),
    });
  }

  async function deleteItem({ user, kind, id }) {
    parseKind(kind);
    const row = await getItemRow(kind, id);
    if (!row) throw httpError(404, 'Item not found');
    if (row.owner_id !== user.id) throw httpError(403, 'You can only delete your own items');

    const keysToRemove = [];
    const pdfIdsToDelete = [];

    if (kind === 'pdf') {
      keysToRemove.push(row.pdf_key);
      pdfIdsToDelete.push(row.id);
    } else {
      const { data: links, error } = await supabase
        .from('capsa_playlist_items')
        .select('pdf:capsa_pdfs(id,owner_id,listed,pdf_key)')
        .eq('playlist_id', id);
      if (error) throw httpError(500, 'Could not read playlist items');
      for (const link of links ?? []) {
        const pdf = link.pdf;
        if (pdf && !pdf.listed && pdf.owner_id === user.id) {
          pdfIdsToDelete.push(pdf.id);
          keysToRemove.push(pdf.pdf_key);
        }
      }
    }

    for (const pdfId of pdfIdsToDelete) {
      await supabase.from('capsa_votes').delete().eq('item_type', 'pdf').eq('item_id', pdfId);
      await supabase.from('capsa_category_votes').delete().eq('item_type', 'pdf').eq('item_id', pdfId);
      await supabase.from('capsa_reports').delete().eq('item_type', 'pdf').eq('item_id', pdfId);
    }
    if (kind === 'playlist') {
      await supabase.from('capsa_votes').delete().eq('item_type', 'playlist').eq('item_id', id);
      await supabase.from('capsa_category_votes').delete().eq('item_type', 'playlist').eq('item_id', id);
      await supabase.from('capsa_reports').delete().eq('item_type', 'playlist').eq('item_id', id);
    }
    if (pdfIdsToDelete.length) {
      await supabase.from('capsa_pdfs').delete().in('id', pdfIdsToDelete);
    }
    const { error } = await supabase
      .from(table(kind))
      .delete()
      .eq('id', id)
      .eq('owner_id', user.id);
    if (error) throw httpError(500, 'Could not delete the item');

    if (r2) {
      for (const key of keysToRemove) {
        try {
          await r2.remove(key);
        } catch {
          // Best effort: the database rows are already gone.
        }
      }
    }
    return { deleted: true };
  }

  return {
    authenticate,
    optionalUser,
    feed,
    detail,
    createUploadUrl,
    publish,
    vote,
    categoryVote,
    report,
    myItems,
    updateItem,
    deleteItem,
  };
}
