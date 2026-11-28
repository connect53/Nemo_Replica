import type {
  ActiveQcStage,
  GuidelineRule,
  InboxTask,
  ProductRecord,
  QcTab,
  SeedColumn,
} from '../types/nemo';
import {
  clearSessionFromIdb,
  doesRuleMatchStep,
  loadSessionFromIdb,
  normalizeVerticalKey,
  queryGuidelinesFromDb,
  saveListingToIdb,
  saveSeedToIdb,
  saveTaskTagToIdb,
} from '../db/guidelinesDb';
import { SAMPLE_COLUMNS, SAMPLE_GUIDELINES } from '../data/sampleData';
import { authHeaders } from './authService';

export interface BackendStatus {
  configured: boolean;
  reason?: string;
  counts?: {
    guidelines: number;
    tasks: number;
    listings: number;
  };
}

// In-memory session cache for instant vertical+step guideline switching
const guidelinesSessionCache = new Map<string, GuidelineRule[]>();

let cachedStatus: BackendStatus | null = null;

function makeGuidelineCacheKey(vertical: string, step: QcTab): string {
  return `${normalizeVerticalKey(vertical)}::${step}`;
}

export function clearGuidelinesSessionCache(): void {
  guidelinesSessionCache.clear();
}

export async function fetchBackendStatus(forceRefresh = false): Promise<BackendStatus> {
  if (cachedStatus && !forceRefresh) return cachedStatus;
  try {
    const res = await fetch('/api/supabase/status', {
      headers: authHeaders(),
    });
    if (!res.ok) {
      cachedStatus = { configured: false, reason: 'Using browser IndexedDB.' };
      return cachedStatus;
    }
    const data = (await res.json()) as BackendStatus;
    cachedStatus = data;
    return data;
  } catch {
    cachedStatus = { configured: false, reason: 'Using browser IndexedDB.' };
    return cachedStatus;
  }
}

export async function queryGuidelinesWithCache(
  vertical: string,
  step: QcTab,
  hasIndexedDbGuidelines: boolean
): Promise<GuidelineRule[]> {
  const cacheKey = makeGuidelineCacheKey(vertical, step);
  const cached = guidelinesSessionCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const status = await fetchBackendStatus();
  if (status.configured) {
    try {
      const params = new URLSearchParams({ vertical, step });
      const res = await fetch(`/api/supabase/guidelines?${params.toString()}`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as { rules?: GuidelineRule[] };
        const rules = Array.isArray(json.rules) ? json.rules : [];
        guidelinesSessionCache.set(cacheKey, rules);
        return rules;
      }
    } catch {
      // Fall back cleanly to IndexedDB / built-in sample guidelines
    }
  }

  if (hasIndexedDbGuidelines) {
    const idbRules = await queryGuidelinesFromDb(vertical, step);
    guidelinesSessionCache.set(cacheKey, idbRules);
    return idbRules;
  }

  const targetKey = normalizeVerticalKey(vertical);
  const sampleMatched = SAMPLE_GUIDELINES.filter((g) => {
    const vMatch =
      g.verticalKey === targetKey ||
      g.verticalKey.includes(targetKey) ||
      targetKey.includes(g.verticalKey);
    return vMatch && doesRuleMatchStep(g.step, step);
  });
  guidelinesSessionCache.set(cacheKey, sampleMatched);
  return sampleMatched;
}

export async function prewarmGuidelinesForProducts(
  products: ProductRecord[],
  defaultStage: ActiveQcStage,
  hasIndexedDbGuidelines: boolean
): Promise<void> {
  const seen = new Set<string>();
  const pairs: { vertical: string; step: ActiveQcStage }[] = [];
  for (const p of products) {
    const step = p.lastStep || defaultStage;
    const key = makeGuidelineCacheKey(p.vertical, step);
    if (!seen.has(key) && !guidelinesSessionCache.has(key)) {
      seen.add(key);
      pairs.push({ vertical: p.vertical, step });
    }
  }

  // Warm up to 10 distinct vertical+step pairs concurrently in small chunks
  for (const pair of pairs.slice(0, 10)) {
    await queryGuidelinesWithCache(pair.vertical, pair.step, hasIndexedDbGuidelines);
  }
}

export async function uploadGuidelinesToSupabase(
  rules: Omit<GuidelineRule, 'id'>[],
  onProgress?: (percent: number, processed: number, total: number) => void
): Promise<boolean> {
  const status = await fetchBackendStatus();
  if (!status.configured) return false;

  const CHUNK = 2000;
  let processed = 0;
  for (let i = 0; i < rules.length; i += CHUNK) {
    const batch = rules.slice(i, i + CHUNK);
    const res = await fetch('/api/supabase/guidelines/bulk', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ rows: batch }),
    });
    if (!res.ok) {
      return false;
    }
    processed += batch.length;
    if (onProgress) {
      onProgress(Math.round((processed / Math.max(1, rules.length)) * 100), processed, rules.length);
    }
  }
  clearGuidelinesSessionCache();
  await fetchBackendStatus(true);
  return true;
}

function mapSupabaseTask(row: Record<string, unknown>): InboxTask {
  const rawPriority = String(row.priority ?? 'P0').toUpperCase();
  const priority: 'P0' | 'P1' | 'P2' =
    rawPriority === 'P1' ? 'P1' : rawPriority === 'P2' ? 'P2' : 'P0';
  const rawStage = String(row.default_stage ?? 'Step1 QC');
  const defaultStage: ActiveQcStage =
    rawStage === 'Step2 QC' ? 'Step2 QC' : rawStage === 'Edit_QC' ? 'Edit_QC' : 'Step1 QC';

  return {
    id: String(row.id ?? ''),
    feedId: String(row.feed_id ?? ''),
    priority,
    type: String(row.type ?? 'CREATE_QC'),
    listingSize: Number(row.listing_size ?? 1),
    tenant: String(row.tenant ?? 'xif0q'),
    group: String(row.group_name ?? row.group ?? 'BERG_autoqc'),
    tag: String(row.tag ?? ''),
    verticalSummary: String(row.vertical_summary ?? ''),
    defaultStage,
  };
}

function mapSupabaseListing(row: Record<string, unknown>): ProductRecord {
  const rawStage = String(row.last_step ?? 'Step1 QC');
  const lastStep: ActiveQcStage =
    rawStage === 'Step2 QC' ? 'Step2 QC' : rawStage === 'Edit_QC' ? 'Edit_QC' : 'Step1 QC';

  return {
    id: String(row.id ?? ''),
    taskId: String(row.task_id ?? ''),
    requestId: String(row.request_id ?? ''),
    fsn: String(row.fsn ?? ''),
    sellerId: String(row.seller_id ?? ''),
    feedId: String(row.feed_id ?? ''),
    namespace: String(row.namespace ?? 'xif0q'),
    type: String(row.type ?? 'CREATE_QC'),
    vertical: String(row.vertical ?? ''),
    tags: String(row.tags ?? ''),
    completed: Boolean(row.completed),
    lastStep,
    originalValues: (row.original_values as Record<string, string>) ?? {},
    savedValues: (row.saved_values as Record<string, string>) ?? {},
    currentValues: (row.current_values as Record<string, string>) ?? {},
    failuresByScope: (row.failures_by_scope as Record<string, Record<string, boolean>>) ?? {},
    savedFailuresByScope:
      (row.saved_failures_by_scope as Record<string, Record<string, boolean>>) ?? {},
    mlFlagsByScope: (row.ml_flags_by_scope as Record<string, Record<string, boolean>>) ?? {},
    aptSeconds: Number(row.apt_seconds ?? 0),
    submittedAt: typeof row.submitted_at === 'string' ? row.submitted_at : undefined,
    submittedFailedGuideline:
      typeof row.submitted_failed_guideline === 'string'
        ? row.submitted_failed_guideline
        : undefined,
  };
}

export async function loadPersistedSessionData(): Promise<{
  source: 'supabase' | 'indexeddb' | 'none';
  fileName?: string;
  columns?: SeedColumn[];
  tasks?: InboxTask[];
  listings?: ProductRecord[];
}> {
  const status = await fetchBackendStatus();
  if (status.configured) {
    try {
      const res = await fetch('/api/supabase/inbox', {
        headers: authHeaders(),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          tasks?: Record<string, unknown>[];
          listings?: Record<string, unknown>[];
        };
        const tasks = Array.isArray(data.tasks) ? data.tasks.map(mapSupabaseTask) : [];
        const listings = Array.isArray(data.listings)
          ? data.listings.map(mapSupabaseListing)
          : [];
        if (tasks.length > 0 && listings.length > 0) {
          const firstRowCols = data.listings?.[0]?.columns_schema;
          const columns =
            Array.isArray(firstRowCols) && firstRowCols.length > 0
              ? (firstRowCols as SeedColumn[])
              : SAMPLE_COLUMNS;
          const seedName =
            typeof data.tasks?.[0]?.seed_file_name === 'string' && data.tasks[0].seed_file_name
              ? String(data.tasks[0].seed_file_name)
              : 'Supabase Workspace';
          return { source: 'supabase', fileName: seedName, columns, tasks, listings };
        }
      }
    } catch {
      // Fall back to IndexedDB
    }
  }

  try {
    const idb = await loadSessionFromIdb();
    if (idb && idb.tasks.length > 0 && idb.listings.length > 0) {
      return {
        source: 'indexeddb',
        fileName: idb.fileName,
        columns: idb.columns,
        tasks: idb.tasks,
        listings: idb.listings,
      };
    }
  } catch {
    // Ignore IndexedDB unavailability
  }

  return { source: 'none' };
}

export async function persistSeedBatch(
  columns: SeedColumn[],
  listings: ProductRecord[],
  tasks: InboxTask[],
  fileName: string
): Promise<'supabase' | 'indexeddb'> {
  try {
    await saveSeedToIdb({ fileName, columns, tasks, listings });
  } catch {
    // Best-effort local persistence
  }

  const status = await fetchBackendStatus();
  if (status.configured) {
    try {
      const res = await fetch('/api/supabase/seed', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ fileName, columns, tasks, listings }),
      });
      if (res.ok) {
        await fetchBackendStatus(true);
        return 'supabase';
      }
    } catch {
      // Fall back to IndexedDB
    }
  }
  return 'indexeddb';
}

export async function persistListingState(product: ProductRecord): Promise<void> {
  try {
    await saveListingToIdb(product);
  } catch {
    // Ignore IndexedDB errors
  }

  const status = await fetchBackendStatus();
  if (!status.configured) return;

  try {
    await fetch(`/api/supabase/listings/${encodeURIComponent(product.id)}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        currentValues: product.currentValues,
        savedValues: product.savedValues,
        failuresByScope: product.failuresByScope,
        savedFailuresByScope: product.savedFailuresByScope,
        mlFlagsByScope: product.mlFlagsByScope,
        aptSeconds: product.aptSeconds,
        completed: product.completed,
        lastStep: product.lastStep,
        submittedAt: product.submittedAt ?? null,
        submittedFailedGuideline: product.submittedFailedGuideline ?? null,
      }),
    });
  } catch {
    // Local IndexedDB copy already persisted
  }
}

export async function persistTaskTag(taskId: string, tag: string): Promise<void> {
  try {
    await saveTaskTagToIdb(taskId, tag);
  } catch {
    // Ignore IndexedDB errors
  }

  const status = await fetchBackendStatus();
  if (!status.configured) return;

  try {
    await fetch(`/api/supabase/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ tag }),
    });
  } catch {
    // Local IndexedDB copy already persisted
  }
}

export async function resetPersistedSessionData(): Promise<void> {
  try {
    await clearSessionFromIdb();
  } catch {
    // Ignore IndexedDB errors
  }
}
