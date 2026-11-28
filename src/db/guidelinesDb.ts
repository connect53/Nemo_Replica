import type {
  GuidelineRule,
  GuidelinesMetadata,
  InboxTask,
  ProductRecord,
  QcTab,
  SeedColumn,
} from '../types/nemo';

const DB_NAME = 'nemo_qc_training_db';
const DB_VERSION = 2;
const STORE_GUIDELINES = 'guidelines';
const STORE_META = 'meta';
const STORE_TASKS = 'qc_tasks';
const STORE_LISTINGS = 'qc_listings';
const META_KEY = 'guidelines_info';
const SEED_META_KEY = 'seed_info';

export interface StoredSeedSnapshot {
  fileName: string;
  columns: SeedColumn[];
  tasks: InboxTask[];
  listings: ProductRecord[];
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_GUIDELINES)) {
        const store = db.createObjectStore(STORE_GUIDELINES, {
          keyPath: 'id',
          autoIncrement: true,
        });
        store.createIndex('by_vertical', 'verticalKey', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_TASKS)) {
        db.createObjectStore(STORE_TASKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LISTINGS)) {
        const listingStore = db.createObjectStore(STORE_LISTINGS, { keyPath: 'id' });
        listingStore.createIndex('by_task', 'taskId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export function normalizeVerticalKey(vertical: string): string {
  return vertical.trim().toLowerCase().replace(/\s+/g, '_');
}

export async function getGuidelinesMetadata(): Promise<GuidelinesMetadata | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const store = tx.objectStore(STORE_META);
    const req = store.get(META_KEY);
    req.onsuccess = () => resolve((req.result as GuidelinesMetadata) ?? null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function clearGuidelinesDb(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_GUIDELINES, STORE_META], 'readwrite');
    tx.objectStore(STORE_GUIDELINES).clear();
    tx.objectStore(STORE_META).delete(META_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function storeGuidelinesChunked(
  rules: Omit<GuidelineRule, 'id'>[],
  fileName: string,
  onProgress?: (percent: number, processed: number, total: number) => void
): Promise<GuidelinesMetadata> {
  const db = await openDatabase();

  // Clear existing records first
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_GUIDELINES, STORE_META], 'readwrite');
    tx.objectStore(STORE_GUIDELINES).clear();
    tx.objectStore(STORE_META).delete(META_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  const CHUNK_SIZE = 3000;
  const total = rules.length;
  const uniqueVerticals = new Set<string>();

  for (let start = 0; start < total; start += CHUNK_SIZE) {
    const end = Math.min(start + CHUNK_SIZE, total);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GUIDELINES, 'readwrite');
      const store = tx.objectStore(STORE_GUIDELINES);
      for (let i = start; i < end; i++) {
        const rule = rules[i];
        uniqueVerticals.add(rule.verticalKey);
        store.add(rule);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    if (onProgress) {
      const pct = total === 0 ? 100 : Math.round((end / total) * 100);
      onProgress(pct, end, total);
    }

    // Yield to browser UI thread so progress updates smoothly
    await new Promise((r) => setTimeout(r, 0));
  }

  const meta: GuidelinesMetadata = {
    fileName,
    totalCount: total,
    verticalsCount: uniqueVerticals.size,
    uploadedAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(meta, META_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  db.close();
  return meta;
}

export function doesRuleMatchStep(ruleStepRaw: string, activeStep: QcTab): boolean {
  const s = (ruleStepRaw || '').trim().toLowerCase();
  if (!s || s === 'all' || s === 'both' || s === 'any') return true;

  const hasStep1 = s.includes('step1') || s.includes('step 1') || s === '1' || s.includes('s1');
  const hasStep2 = s.includes('step2') || s.includes('step 2') || s === '2' || s.includes('s2');
  const hasEdit = s.includes('edit');

  if (activeStep === 'Step1 QC') return hasStep1;
  if (activeStep === 'Step2 QC') return hasStep2;
  if (activeStep === 'Edit_QC') return hasEdit || hasStep1 || hasStep2;
  if (activeStep === 'Completed') return true;
  return true;
}

export async function queryGuidelinesFromDb(
  vertical: string,
  step: QcTab
): Promise<GuidelineRule[]> {
  const targetKey = normalizeVerticalKey(vertical);
  if (!targetKey) return [];

  const db = await openDatabase();

  const exactMatches: GuidelineRule[] = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_GUIDELINES, 'readonly');
    const store = tx.objectStore(STORE_GUIDELINES);
    const index = store.index('by_vertical');
    const range = IDBKeyRange.only(targetKey);
    const req = index.getAll(range);
    req.onsuccess = () => resolve((req.result as GuidelineRule[]) ?? []);
    req.onerror = () => reject(req.error);
  });

  // Fallback: if exact key has 0 matches (e.g. "jeans" vs "mens_jeans" or "jeans & denim"), scan cursor
  let candidates = exactMatches;
  if (candidates.length === 0) {
    const altSpaceKey = vertical.trim().toLowerCase();
    candidates = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_GUIDELINES, 'readonly');
      const store = tx.objectStore(STORE_GUIDELINES);
      const index = store.index('by_vertical');
      const results: GuidelineRule[] = [];
      const req = index.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(results);
          return;
        }
        const key = String(cursor.key || '');
        const rule = cursor.value as GuidelineRule;
        const ruleLower = rule.vertical.trim().toLowerCase();
        if (
          key === altSpaceKey ||
          key.includes(targetKey) ||
          targetKey.includes(key) ||
          ruleLower === altSpaceKey
        ) {
          results.push(rule);
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  db.close();
  return candidates.filter((rule) => doesRuleMatchStep(rule.step, step));
}

export async function saveSeedToIdb(snapshot: StoredSeedSnapshot): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TASKS, STORE_LISTINGS, STORE_META], 'readwrite');
    const tasksStore = tx.objectStore(STORE_TASKS);
    const listingsStore = tx.objectStore(STORE_LISTINGS);
    const metaStore = tx.objectStore(STORE_META);

    tasksStore.clear();
    listingsStore.clear();

    for (const task of snapshot.tasks) {
      tasksStore.put(task);
    }
    for (const listing of snapshot.listings) {
      listingsStore.put(listing);
    }
    metaStore.put({ fileName: snapshot.fileName, columns: snapshot.columns }, SEED_META_KEY);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadSessionFromIdb(): Promise<StoredSeedSnapshot | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TASKS, STORE_LISTINGS, STORE_META], 'readonly');
    const tasksReq = tx.objectStore(STORE_TASKS).getAll();
    const listingsReq = tx.objectStore(STORE_LISTINGS).getAll();
    const metaReq = tx.objectStore(STORE_META).get(SEED_META_KEY);

    tx.oncomplete = () => {
      db.close();
      const tasks = (tasksReq.result as InboxTask[]) ?? [];
      const listings = (listingsReq.result as ProductRecord[]) ?? [];
      const meta = metaReq.result as { fileName: string; columns: SeedColumn[] } | undefined;
      if (tasks.length === 0 || listings.length === 0 || !meta?.columns) {
        resolve(null);
        return;
      }
      resolve({
        fileName: meta.fileName || 'Local IndexedDB Workspace',
        columns: meta.columns,
        tasks,
        listings,
      });
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function saveListingToIdb(listing: ProductRecord): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LISTINGS, 'readwrite');
    tx.objectStore(STORE_LISTINGS).put(listing);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function saveTaskTagToIdb(taskId: string, tag: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TASKS, 'readwrite');
    const store = tx.objectStore(STORE_TASKS);
    const req = store.get(taskId);
    req.onsuccess = () => {
      const existing = req.result as InboxTask | undefined;
      if (existing) {
        store.put({ ...existing, tag });
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function clearSessionFromIdb(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TASKS, STORE_LISTINGS, STORE_META], 'readwrite');
    tx.objectStore(STORE_TASKS).clear();
    tx.objectStore(STORE_LISTINGS).clear();
    tx.objectStore(STORE_META).delete(SEED_META_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

