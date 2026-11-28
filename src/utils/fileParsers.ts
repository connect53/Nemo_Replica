import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type {
  ActiveQcStage,
  AttributeCategory,
  GuidelineRule,
  InboxTask,
  ProductRecord,
  SeedBatchOptions,
  SeedColumn,
} from '../types/nemo';
import { normalizeVerticalKey } from '../db/guidelinesDb';

function normalizeHeader(h: string): string {
  return (h || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function classifyAttributeCategory(raw: string, attrName: string): {
  category: AttributeCategory;
  isImage: boolean;
  editable: boolean;
  isComments?: boolean;
} {
  const cleanName = (attrName || '').trim().toLowerCase();
  const cleanRaw = (raw || '').trim().toUpperCase();

  const isImage =
    cleanName.startsWith('image') ||
    cleanName.includes('image_url') ||
    cleanName.includes('img_url') ||
    /^img\d*$/.test(cleanName);

  if (isImage) {
    return { category: 'Image', isImage: true, editable: false };
  }

  if (cleanName === 'comments' || cleanName === 'comment' || cleanName === 'qc_comments') {
    return { category: 'Info', isImage: false, editable: true, isComments: true };
  }

  const infoNames = new Set([
    'request id',
    'request_id',
    'requestid',
    'fsn',
    'seller id',
    'seller_id',
    'sellerid',
    'feed id',
    'feed_id',
    'feedid',
    'product_id',
    'product id',
    'productid',
    'namespace',
    'type',
    'tags',
  ]);

  if (cleanRaw === 'ID') {
    return { category: 'ID', isImage: false, editable: !infoNames.has(cleanName) || cleanName === 'vertical' };
  }
  if (cleanRaw === 'MND' || cleanRaw === 'MANDATORY') {
    return { category: 'MND', isImage: false, editable: true };
  }
  if (cleanRaw === 'GTH' || cleanRaw === 'GOOD TO HAVE' || cleanRaw === 'GOOD_TO_HAVE') {
    return { category: 'GTH', isImage: false, editable: true };
  }
  if (cleanRaw === 'INFO' || infoNames.has(cleanName)) {
    return { category: 'Info', isImage: false, editable: false };
  }

  // Default editable if non-info attribute
  return { category: 'GTH', isImage: false, editable: !infoNames.has(cleanName) };
}

async function readSpreadsheetAsMatrix(file: File): Promise<string[][]> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    return new Promise((resolve, reject) => {
      Papa.parse<string[]>(file, {
        skipEmptyLines: true,
        complete: (results) => resolve(results.data as string[][]),
        error: (err) => reject(err),
      });
    });
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  return rows.map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? '')) : []));
}

export interface ParsedSeedResult {
  columns: SeedColumn[];
  products: ProductRecord[];
  tasks: InboxTask[];
}

function deriveDefaultStage(typeStr: string): ActiveQcStage {
  const upper = typeStr.toUpperCase();
  if (upper.includes('EDIT')) return 'Edit_QC';
  if (upper.includes('STEP2')) return 'Step2 QC';
  return 'Step1 QC';
}

export function rebatchProductsIntoTasks(
  sourceProducts: ProductRecord[],
  existingTasks: InboxTask[],
  options: SeedBatchOptions
): { products: ProductRecord[]; tasks: InboxTask[] } {
  if (sourceProducts.length === 0) {
    return { products: [], tasks: [] };
  }

  const existingTaskMap = new Map(existingTasks.map((t) => [t.id, t]));
  const batchSize =
    options.listingsPerTask === 'ALL'
      ? Math.max(1, sourceProducts.length)
      : Math.max(1, Math.floor(options.listingsPerTask));

  const chunks: ProductRecord[][] = [];

  if (options.groupByVertical) {
    const byVertical = new Map<string, ProductRecord[]>();
    for (const prod of sourceProducts) {
      const vKey = (prod.vertical || 'general').trim().toLowerCase();
      const bucket = byVertical.get(vKey);
      if (bucket) {
        bucket.push(prod);
      } else {
        byVertical.set(vKey, [prod]);
      }
    }
    for (const groupItems of byVertical.values()) {
      for (let i = 0; i < groupItems.length; i += batchSize) {
        chunks.push(groupItems.slice(i, i + batchSize));
      }
    }
  } else {
    for (let i = 0; i < sourceProducts.length; i += batchSize) {
      chunks.push(sourceProducts.slice(i, i + batchSize));
    }
  }

  const totalBatches = chunks.length;
  const tasks: InboxTask[] = [];
  const updatedProducts: ProductRecord[] = [];

  chunks.forEach((chunk, idx) => {
    const batchNum = idx + 1;
    const first = chunk[0];
    const prevTask = existingTaskMap.get(first.taskId);

    const priority: 'P0' | 'P1' | 'P2' =
      first.priority ??
      prevTask?.priority ??
      (chunk.some((p) => p.tags.toUpperCase().includes('P1')) ? 'P1' : 'P0');

    const group = first.assignmentGroup ?? prevTask?.group ?? 'BERG_autoqc';
    const type = first.type || prevTask?.type || 'CREATE_QC';
    const tenant = first.namespace || prevTask?.tenant || 'xif0q';
    const feedId = first.feedId || prevTask?.feedId || `FD-BATCH-${batchNum}`;
    const defaultStage = prevTask?.defaultStage ?? deriveDefaultStage(type);

    const uniqueVerticals = Array.from(
      new Set(chunk.map((p) => p.vertical.trim()).filter(Boolean))
    );
    const verticalLabel =
      uniqueVerticals.length <= 2
        ? uniqueVerticals.join(', ')
        : `${uniqueVerticals.slice(0, 2).join(', ')} (+${uniqueVerticals.length - 2})`;

    const taskId = `TASK-B${String(batchNum).padStart(2, '0')}-${feedId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 10) || 'SEED'}`;

    const task: InboxTask = {
      id: taskId,
      feedId,
      priority,
      type,
      listingSize: chunk.length,
      tenant,
      group,
      tag: prevTask?.tag || priority,
      verticalSummary:
        totalBatches > 1
          ? `${verticalLabel || 'general'} · Batch ${batchNum}/${totalBatches}`
          : verticalLabel || 'general',
      defaultStage,
    };

    tasks.push(task);

    for (const p of chunk) {
      updatedProducts.push({
        ...p,
        taskId: task.id,
        priority,
        assignmentGroup: group,
      });
    }
  });

  return { products: updatedProducts, tasks };
}

export async function parseSeedFile(
  file: File,
  batchOptions: SeedBatchOptions = { listingsPerTask: 10, groupByVertical: false }
): Promise<ParsedSeedResult> {
  const matrix = await readSpreadsheetAsMatrix(file);
  if (matrix.length < 3) {
    throw new Error(
      'Seed file must contain at least 3 rows: Row 1 (Attribute Types like ID/MND/GTH/Info), Row 2 (Attribute Names), and at least 1 product data row.'
    );
  }

  const typeRow = matrix[0];
  const nameRow = matrix[1];
  const colCount = Math.max(typeRow.length, nameRow.length);

  const columns: SeedColumn[] = [];
  const usedKeys = new Set<string>();

  for (let c = 0; c < colCount; c++) {
    const rawCat = String(typeRow[c] ?? '').trim() || 'Info';
    const rawName = String(nameRow[c] ?? '').trim() || `Column_${c + 1}`;
    let key = rawName;
    let suffix = 2;
    while (usedKeys.has(key)) {
      key = `${rawName}_${suffix++}`;
    }
    usedKeys.add(key);

    const { category, isImage, editable, isComments } = classifyAttributeCategory(rawCat, rawName);
    columns.push({
      key,
      name: rawName,
      category,
      rawCategory: rawCat,
      editable,
      isImage,
      isComments,
    });
  }

  const hasCommentsCol = columns.some((c) => c.isComments);
  if (!hasCommentsCol) {
    columns.push({
      key: 'Comments',
      name: 'Comments',
      category: 'Info',
      rawCategory: 'Info',
      editable: true,
      isImage: false,
      isComments: true,
    });
  }

  const findValueByAliases = (rowValues: Record<string, string>, aliases: string[]): string => {
    for (const col of columns) {
      const norm = normalizeHeader(col.name);
      if (aliases.includes(norm)) {
        const val = rowValues[col.key];
        if (val !== undefined && val !== '') return val;
      }
    }
    return '';
  };

  const rawProducts: ProductRecord[] = [];

  for (let r = 2; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.every((cell) => !String(cell ?? '').trim())) continue;

    const values: Record<string, string> = {};
    for (let c = 0; c < columns.length; c++) {
      values[columns[c].key] = String(row[c] ?? '').trim();
    }

    const productId =
      findValueByAliases(values, ['productid', 'pid', 'sku', 'skuid', 'itemid']) ||
      `PRD-${String(r - 1).padStart(4, '0')}`;

    const vertical =
      findValueByAliases(values, ['vertical', 'category', 'productvertical']) || 'general';

    const requestId =
      findValueByAliases(values, ['requestid', 'reqid']) || `REQ-${100000 + r}`;
    const fsn = findValueByAliases(values, ['fsn']) || `FSN-${productId}`;
    const sellerId = findValueByAliases(values, ['sellerid']) || 'SLR-DEMO-01';
    const feedId =
      findValueByAliases(values, ['feedid']) ||
      `FD-${file.name.replace(/\.[^.]+$/, '').slice(0, 12).toUpperCase()}`;
    const namespace = findValueByAliases(values, ['namespace', 'tenant']) || 'xif0q';
    const type = findValueByAliases(values, ['type', 'qctype']) || 'CREATE_QC';
    const tags = findValueByAliases(values, ['tags', 'tag']) || 'Uploaded Seed';
    const group =
      findValueByAliases(values, ['group', 'assignmentgroup', 'autoassignmentgroup']) ||
      'BERG_autoqc';
    const rawPriority = findValueByAliases(values, ['priority']).toUpperCase();
    const priority: 'P0' | 'P1' | 'P2' =
      rawPriority === 'P1' ? 'P1' : rawPriority === 'P2' ? 'P2' : 'P0';
    const defaultStage = deriveDefaultStage(type);

    const mlFlagsRaw = findValueByAliases(values, [
      'mlflaggedattributes',
      'mlflags',
      'mlflag',
      'preflaggedattributes',
      'mlissues',
    ]);
    const mlGuideline =
      findValueByAliases(values, ['mlguideline', 'mlrule', 'preflaggedguideline']) ||
      'Universal guideline';
    const mlComment = findValueByAliases(values, ['mlcomment', 'mlcomments']);
    if (mlComment && !values['Comments']) {
      values['Comments'] = mlComment;
    }

    const initialMlFlags: Record<string, Record<string, boolean>> = {};
    if (mlFlagsRaw) {
      const flaggedNames = mlFlagsRaw
        .split(/[,;|]+/)
        .map((s) => normalizeHeader(s))
        .filter(Boolean);
      const scopeKey = `${defaultStage}::${mlGuideline}`;
      for (const normTarget of flaggedNames) {
        const matchedCol = columns.find(
          (col) =>
            normalizeHeader(col.name) === normTarget ||
            normalizeHeader(col.key) === normTarget
        );
        if (matchedCol) {
          if (!initialMlFlags[scopeKey]) initialMlFlags[scopeKey] = {};
          initialMlFlags[scopeKey][matchedCol.key] = true;
        }
      }
    }

    const cloneFlags = (src: Record<string, Record<string, boolean>>) => {
      const out: Record<string, Record<string, boolean>> = {};
      for (const [k, v] of Object.entries(src)) out[k] = { ...v };
      return out;
    };

    rawProducts.push({
      id: productId,
      taskId: '',
      requestId,
      fsn,
      sellerId,
      feedId,
      namespace,
      type,
      vertical,
      tags,
      priority,
      assignmentGroup: group,
      completed: false,
      lastStep: defaultStage,
      originalValues: { ...values },
      savedValues: { ...values },
      currentValues: { ...values },
      failuresByScope: cloneFlags(initialMlFlags),
      savedFailuresByScope: cloneFlags(initialMlFlags),
      mlFlagsByScope: cloneFlags(initialMlFlags),
      aptSeconds: 0,
    });
  }

  if (rawProducts.length === 0) {
    throw new Error('No product rows were found below the 2 header rows.');
  }

  const { products, tasks } = rebatchProductsIntoTasks(rawProducts, [], batchOptions);
  return { columns, products, tasks };
}

function mapGuidelineRow(
  row: Record<string, unknown>,
  colMap: { vertical: string; title: string; desc: string; step: string }
): Omit<GuidelineRule, 'id'> | null {
  const vertical = String(row[colMap.vertical] ?? '').trim();
  const title = String(row[colMap.title] ?? '').trim();
  const desc = String(row[colMap.desc] ?? '').trim();
  const step = String(row[colMap.step] ?? '').trim() || 'Step1';

  if (!vertical && !title && !desc) return null;
  if (!vertical) return null;

  return {
    vertical,
    verticalKey: normalizeVerticalKey(vertical),
    step,
    guideline_title: title || 'Untitled Guideline',
    guideline_description: desc || title || 'No description provided.',
  };
}

function detectGuidelineColumns(headers: string[]): {
  vertical: string;
  title: string;
  desc: string;
  step: string;
} {
  const findCol = (candidates: string[], fallbackIndex: number) => {
    for (const h of headers) {
      const n = normalizeHeader(h);
      if (candidates.includes(n)) return h;
    }
    for (const h of headers) {
      const n = normalizeHeader(h);
      if (candidates.some((c) => n.includes(c))) return h;
    }
    return headers[fallbackIndex] ?? headers[0] ?? '';
  };

  return {
    vertical: findCol(['vertical', 'productvertical', 'category'], 0),
    title: findCol(['guidelinetitle', 'title', 'rulename', 'rule'], 1),
    desc: findCol(['guidelinedescription', 'description', 'details', 'ruledescription'], 2),
    step: findCol(['step1step2', 'step1/step2', 'step', 'qcstep', 'stage'], 3),
  };
}

export async function parseGuidelinesFile(
  file: File,
  onParseProgress?: (percent: number, rowsParsed: number) => void
): Promise<Omit<GuidelineRule, 'id'>[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    const fileSize = Math.max(file.size, 1);
    const rules: Omit<GuidelineRule, 'id'>[] = [];
    let colMap: { vertical: string; title: string; desc: string; step: string } | null = null;

    await new Promise<void>((resolve, reject) => {
      Papa.parse<Record<string, unknown>>(file, {
        header: true,
        skipEmptyLines: true,
        chunkSize: 1024 * 512, // 512KB chunks
        chunk: (results) => {
          if (!colMap && results.meta.fields) {
            colMap = detectGuidelineColumns(results.meta.fields);
          }
          if (!colMap) return;
          for (const row of results.data) {
            const mapped = mapGuidelineRow(row, colMap);
            if (mapped) rules.push(mapped);
          }
          if (onParseProgress) {
            const cursor = results.meta.cursor ?? 0;
            const pct = Math.min(99, Math.round((cursor / fileSize) * 100));
            onParseProgress(pct, rules.length);
          }
        },
        complete: () => {
          if (onParseProgress) onParseProgress(100, rules.length);
          resolve();
        },
        error: (err) => reject(err),
      });
    });

    return rules;
  }

  // XLSX / XLS parsing
  if (onParseProgress) onParseProgress(15, 0);
  const buffer = await file.arrayBuffer();
  if (onParseProgress) onParseProgress(45, 0);
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  const sheet = workbook.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rows.length === 0) return [];

  const headers = Object.keys(rows[0]);
  const colMap = detectGuidelineColumns(headers);
  const rules: Omit<GuidelineRule, 'id'>[] = [];

  const BATCH = 5000;
  for (let i = 0; i < rows.length; i += BATCH) {
    const end = Math.min(i + BATCH, rows.length);
    for (let j = i; j < end; j++) {
      const mapped = mapGuidelineRow(rows[j], colMap);
      if (mapped) rules.push(mapped);
    }
    if (onParseProgress) {
      onParseProgress(45 + Math.round((end / rows.length) * 55), rules.length);
    }
    await new Promise((r) => setTimeout(r, 0));
  }

  return rules;
}

export function buildSampleSeedCsv(): string {
  const row1 = [
    'Info', 'Info', 'Info', 'Info', 'Info',
    'ID', 'ID', 'ID',
    'MND', 'MND', 'MND', 'MND',
    'GTH', 'GTH', 'GTH', 'GTH',
    'Info', 'Info',
  ];
  const row2 = [
    'Request ID', 'FSN', 'Seller ID', 'Feed ID', 'product_id',
    'Vertical', 'brand', 'style_code',
    'ideal_for', 'color', 'fabric', 'fit',
    'occasion', 'pattern', 'wash_care', 'description',
    'Image0', 'Image1',
  ];
  const row3 = [
    'REQ-88101', 'JEAG8SAMPLE001', 'SLR-77210', 'FD-9012', 'PRD-JNS-901',
    'jeans', 'denim lab', 'DL-SLM-09',
    'Men & Boys', 'Light Blue', 'denim cotton mix', 'Slim',
    'Casual', 'Solid', 'Machine wash', 'Best mens jeans 100% guarantee',
    '/src/assets/images/sample_jeans_front_1795859983265.jpg',
    '/src/assets/images/sample_jeans_back_1795859983720.jpg',
  ];
  return [row1, row2, row3]
    .map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

export function buildSampleGuidelinesCsv(): string {
  const headers = ['vertical', 'guideline_title', 'guideline_description', 'Step1/Step2'];
  const rows = [
    [
      'jeans',
      'Primary Color Must Match Product Image',
      'Verify the color attribute strictly matches the dominant garment shade in Image0.',
      'Step1',
    ],
    [
      'jeans',
      'Fabric Composition Formatting',
      'Normalize informal seller fabric names to Cotton Blend or Pure Cotton.',
      'Step2',
    ],
    [
      'earring',
      'Jewellery Pair Visibility in Image0',
      'Ensure Image0 shows the full pair clearly on a clean background.',
      'Step1',
    ],
  ];
  return [headers, ...rows]
    .map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n');
}
