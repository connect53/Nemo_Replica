import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface SupabaseConfigState {
  configured: boolean;
  reason?: string;
  url?: string;
  key?: string;
}

function resolveSupabaseConfig(): SupabaseConfigState {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const rawKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!rawUrl || !rawKey) {
    return {
      configured: false,
      reason: 'Supabase environment variables are not set; using browser IndexedDB.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      configured: false,
      reason:
        'SUPABASE_URL / VITE_SUPABASE_URL is not a valid https:// project URL; using IndexedDB fallback.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    return {
      configured: false,
      reason: 'Supabase URL must use https://; using IndexedDB fallback.',
    };
  }

  return {
    configured: true,
    url: rawUrl,
    key: rawKey,
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function getSupabaseClient(): { client: SupabaseClient | null; status: SupabaseConfigState } {
  const cfg = resolveSupabaseConfig();
  if (!cfg.configured || !cfg.url || !cfg.key) {
    return { client: null, status: cfg };
  }
  const cacheSignature = `${cfg.url}::${cfg.key.length}`;
  if (!cachedClient || cachedConfigKey !== cacheSignature) {
    cachedClient = createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedConfigKey = cacheSignature;
  }
  return { client: cachedClient, status: cfg };
}

function normalizeVerticalKey(vertical: string): string {
  return vertical.trim().toLowerCase().replace(/\s+/g, '_');
}

function doesRuleMatchStep(ruleStepRaw: string, activeStep: string): boolean {
  const s = (ruleStepRaw || '').trim().toLowerCase();
  if (!s || s === 'all' || s === 'both' || s === 'any') return true;

  const hasStep1 = s.includes('step1') || s.includes('step 1') || s === '1' || s.includes('s1');
  const hasStep2 = s.includes('step2') || s.includes('step 2') || s === '2' || s.includes('s2');
  const hasEdit = s.includes('edit');

  if (activeStep === 'Step1 QC') return hasStep1;
  if (activeStep === 'Step2 QC') return hasStep2;
  if (activeStep === 'Edit_QC') return hasEdit || hasStep1 || hasStep2;
  return true;
}

function mapGuidelineRecord(row: Record<string, unknown>) {
  const vertical = String(row.vertical ?? row.Vertical ?? '').trim();
  const title = String(
    row.guideline_title ?? row.title ?? row.rule_title ?? row.rule ?? 'Untitled Guideline'
  ).trim();
  const desc = String(
    row.guideline_description ??
      row.description ??
      row.rule_description ??
      title
  ).trim();
  const step = String(
    row.step ??
      row.qc_step ??
      row.step1_step2 ??
      row['Step1/Step2'] ??
      row.stage ??
      'Step1'
  ).trim();

  return {
    id: typeof row.id === 'number' ? row.id : undefined,
    vertical,
    verticalKey: normalizeVerticalKey(vertical),
    step,
    guideline_title: title,
    guideline_description: desc,
  };
}

function isNonEmptyString(val: unknown, maxLen = 250): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // 1. Supabase Status
  app.get('/api/supabase/status', async (_req: Request, res: Response) => {
    const { client, status } = getSupabaseClient();
    if (!client) {
      res.json({ configured: false, reason: status.reason });
      return;
    }

    try {
      const [gCount, tCount, lCount] = await Promise.all([
        client.from('guidelines').select('*', { count: 'exact', head: true }),
        client.from('qc_tasks').select('*', { count: 'exact', head: true }),
        client.from('qc_listings').select('*', { count: 'exact', head: true }),
      ]);

      if (gCount.error && tCount.error && lCount.error) {
        res.json({
          configured: false,
          reason: `Supabase unreachable or tables missing: ${gCount.error.message}`,
        });
        return;
      }

      res.json({
        configured: true,
        counts: {
          guidelines: gCount.count ?? 0,
          tasks: tCount.count ?? 0,
          listings: lCount.count ?? 0,
        },
      });
    } catch {
      res.json({
        configured: false,
        reason: 'Unable to reach Supabase backend; using IndexedDB fallback.',
      });
    }
  });

  // 2. Guidelines Lookup (case-insensitive vertical + step)
  app.get('/api/supabase/guidelines', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    const vertical = typeof req.query.vertical === 'string' ? req.query.vertical.trim() : '';
    const step = typeof req.query.step === 'string' ? req.query.step.trim() : 'Step1 QC';
    if (!vertical || vertical.length > 150) {
      res.status(400).json({ error: 'Invalid vertical parameter' });
      return;
    }

    try {
      let { data, error } = await client
        .from('guidelines')
        .select('*')
        .ilike('vertical', vertical)
        .limit(500);

      if (error) {
        res.status(502).json({ error: error.message });
        return;
      }

      if (!data || data.length === 0) {
        const fuzzy = await client
          .from('guidelines')
          .select('*')
          .ilike('vertical', `%${vertical}%`)
          .limit(300);
        if (!fuzzy.error && fuzzy.data) {
          data = fuzzy.data;
        }
      }

      const mapped = (data ?? [])
        .map((row) => mapGuidelineRecord(row as Record<string, unknown>))
        .filter((rule) => doesRuleMatchStep(rule.step, step));

      res.json({ rules: mapped });
    } catch {
      res.status(502).json({ error: 'Failed to query Supabase guidelines' });
    }
  });

  // 3. Optional Chunked Guidelines Upload to Supabase
  app.post('/api/supabase/guidelines/bulk', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
    if (!rows || rows.length === 0 || rows.length > 5000) {
      res.status(400).json({ error: 'Expected rows array (1..5000 items per batch)' });
      return;
    }

    try {
      const payload = rows.map((r: Record<string, unknown>) => ({
        vertical: String(r.vertical ?? '').trim(),
        step: String(r.step ?? 'Step1').trim(),
        guideline_title: String(r.guideline_title ?? '').trim(),
        guideline_description: String(r.guideline_description ?? '').trim(),
      }));

      const { error } = await client.from('guidelines').insert(payload);
      if (error) {
        res.status(502).json({ error: error.message });
        return;
      }
      res.json({ inserted: payload.length });
    } catch {
      res.status(502).json({ error: 'Failed to insert guidelines batch' });
    }
  });

  // 4. Load Persisted Inbox Tasks & Listings
  app.get('/api/supabase/inbox', async (_req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    try {
      const [tasksRes, listingsRes] = await Promise.all([
        client.from('qc_tasks').select('*').order('created_at', { ascending: false }).limit(200),
        client.from('qc_listings').select('*').order('created_at', { ascending: true }).limit(2000),
      ]);

      if (tasksRes.error) {
        res.status(502).json({ error: tasksRes.error.message });
        return;
      }
      if (listingsRes.error) {
        res.status(502).json({ error: listingsRes.error.message });
        return;
      }

      res.json({
        tasks: tasksRes.data ?? [],
        listings: listingsRes.data ?? [],
      });
    } catch {
      res.status(502).json({ error: 'Failed to load qc_tasks and qc_listings' });
    }
  });

  // 5. Save Uploaded Seed Tasks + Listings to Supabase
  app.post('/api/supabase/seed', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : null;
    const listings = Array.isArray(req.body?.listings) ? req.body.listings : null;
    const columns = Array.isArray(req.body?.columns) ? req.body.columns : [];
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.slice(0, 200) : 'seed.csv';

    if (!tasks || !listings || tasks.length === 0 || listings.length === 0) {
      res.status(400).json({ error: 'Invalid tasks or listings payload' });
      return;
    }

    try {
      const taskRows = tasks.map((t: Record<string, unknown>) => ({
        id: String(t.id ?? ''),
        feed_id: String(t.feedId ?? ''),
        priority: String(t.priority ?? 'P0'),
        type: String(t.type ?? 'CREATE_QC'),
        listing_size: Number(t.listingSize ?? 1),
        tenant: String(t.tenant ?? 'xif0q'),
        group_name: String(t.group ?? 'BERG_autoqc'),
        tag: String(t.tag ?? ''),
        vertical_summary: String(t.verticalSummary ?? ''),
        default_stage: String(t.defaultStage ?? 'Step1 QC'),
        seed_file_name: fileName,
      }));

      const { error: taskErr } = await client
        .from('qc_tasks')
        .upsert(taskRows, { onConflict: 'id' });
      if (taskErr) {
        res.status(502).json({ error: taskErr.message });
        return;
      }

      const listingRows = listings.map((p: Record<string, unknown>) => ({
        id: String(p.id ?? ''),
        task_id: String(p.taskId ?? ''),
        request_id: String(p.requestId ?? ''),
        fsn: String(p.fsn ?? ''),
        seller_id: String(p.sellerId ?? ''),
        feed_id: String(p.feedId ?? ''),
        namespace: String(p.namespace ?? 'xif0q'),
        type: String(p.type ?? 'CREATE_QC'),
        vertical: String(p.vertical ?? ''),
        tags: String(p.tags ?? ''),
        completed: Boolean(p.completed),
        last_step: String(p.lastStep ?? 'Step1 QC'),
        columns_schema: columns,
        original_values: p.originalValues ?? {},
        saved_values: p.savedValues ?? {},
        current_values: p.currentValues ?? {},
        failures_by_scope: p.failuresByScope ?? {},
        saved_failures_by_scope: p.savedFailuresByScope ?? {},
        ml_flags_by_scope: p.mlFlagsByScope ?? {},
        apt_seconds: Number.isFinite(Number(p.aptSeconds)) ? Math.max(0, Math.floor(Number(p.aptSeconds))) : 0,
        submitted_at: p.submittedAt ?? null,
        submitted_failed_guideline: p.submittedFailedGuideline ?? null,
      }));

      const CHUNK = 200;
      for (let i = 0; i < listingRows.length; i += CHUNK) {
        const { error: listErr } = await client
          .from('qc_listings')
          .upsert(listingRows.slice(i, i + CHUNK), { onConflict: 'id' });
        if (listErr) {
          res.status(502).json({ error: listErr.message });
          return;
        }
      }

      res.json({ ok: true, tasksCount: taskRows.length, listingsCount: listingRows.length });
    } catch {
      res.status(502).json({ error: 'Failed to persist seed data to Supabase' });
    }
  });

  // 6. Persist Listing Edits, Failures, ML Flags, APT & Submission Status
  app.patch('/api/supabase/listings/:id', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    const id = req.params.id;
    if (!isNonEmptyString(id, 180)) {
      res.status(400).json({ error: 'Invalid listing ID' });
      return;
    }

    const body = req.body ?? {};
    const updateFields: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.currentValues && typeof body.currentValues === 'object') {
      updateFields.current_values = body.currentValues;
    }
    if (body.savedValues && typeof body.savedValues === 'object') {
      updateFields.saved_values = body.savedValues;
    }
    if (body.failuresByScope && typeof body.failuresByScope === 'object') {
      updateFields.failures_by_scope = body.failuresByScope;
    }
    if (body.savedFailuresByScope && typeof body.savedFailuresByScope === 'object') {
      updateFields.saved_failures_by_scope = body.savedFailuresByScope;
    }
    if (body.mlFlagsByScope && typeof body.mlFlagsByScope === 'object') {
      updateFields.ml_flags_by_scope = body.mlFlagsByScope;
    }
    if (typeof body.aptSeconds === 'number' && Number.isFinite(body.aptSeconds)) {
      updateFields.apt_seconds = Math.max(0, Math.floor(body.aptSeconds));
    }
    if (typeof body.completed === 'boolean') {
      updateFields.completed = body.completed;
    }
    if (typeof body.lastStep === 'string') {
      updateFields.last_step = body.lastStep;
    }
    if (body.submittedAt === null || typeof body.submittedAt === 'string') {
      updateFields.submitted_at = body.submittedAt;
    }
    if (
      body.submittedFailedGuideline === null ||
      typeof body.submittedFailedGuideline === 'string'
    ) {
      updateFields.submitted_failed_guideline = body.submittedFailedGuideline;
    }

    try {
      const { error } = await client
        .from('qc_listings')
        .update(updateFields)
        .eq('id', id);

      if (error) {
        res.status(502).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'Failed to update qc_listings record' });
    }
  });

  // 7. Update Task Tag in qc_tasks
  app.patch('/api/supabase/tasks/:id', async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    const id = req.params.id;
    const tag = typeof req.body?.tag === 'string' ? req.body.tag.slice(0, 100) : '';
    if (!isNonEmptyString(id, 180)) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }

    try {
      const { error } = await client
        .from('qc_tasks')
        .update({ tag })
        .eq('id', id);
      if (error) {
        res.status(502).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'Failed to update qc_tasks record' });
    }
  });

  // Serve Vite in dev or dist/ in prod
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const { status } = getSupabaseClient();
    console.log(
      `[Nemo] Server running on port ${PORT} (${status.configured ? 'Supabase connected' : 'IndexedDB fallback'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
