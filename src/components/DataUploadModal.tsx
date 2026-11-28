import React, { useRef, useState } from 'react';
import {
  X,
  Upload,
  Database,
  FileSpreadsheet,
  Download,
  Trash2,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type {
  GuidelinesMetadata,
  InboxTask,
  ProductRecord,
  SeedBatchOptions,
  SeedColumn,
} from '../types/nemo';
import {
  buildSampleGuidelinesCsv,
  buildSampleSeedCsv,
  parseGuidelinesFile,
  parseSeedFile,
} from '../utils/fileParsers';
import { clearGuidelinesDb, storeGuidelinesChunked } from '../db/guidelinesDb';
import {
  clearGuidelinesSessionCache,
  uploadGuidelinesToSupabase,
} from '../services/persistenceService';

interface DataUploadModalProps {
  open: boolean;
  onClose: () => void;
  guidelinesMeta: GuidelinesMetadata | null;
  onGuidelinesUpdated: (meta: GuidelinesMetadata | null) => void;
  onSeedLoaded: (
    columns: SeedColumn[],
    products: ProductRecord[],
    tasks: InboxTask[],
    fileName: string
  ) => void;
  onResetSampleData: () => void;
  seedInfo: { fileName: string; productCount: number; columnCount: number };
  batchOptions: SeedBatchOptions;
  onChangeBatchOptions: (opts: SeedBatchOptions) => void;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const DataUploadModal: React.FC<DataUploadModalProps> = ({
  open,
  onClose,
  guidelinesMeta,
  onGuidelinesUpdated,
  onSeedLoaded,
  onResetSampleData,
  seedInfo,
  batchOptions,
  onChangeBatchOptions,
}) => {
  const guidelinesInputRef = useRef<HTMLInputElement>(null);
  const seedInputRef = useRef<HTMLInputElement>(null);

  const [guidelineStatus, setGuidelineStatus] = useState<{
    busy: boolean;
    phase: string;
    percent: number;
    error: string | null;
    success: string | null;
  }>({ busy: false, phase: '', percent: 0, error: null, success: null });

  const [seedStatus, setSeedStatus] = useState<{
    busy: boolean;
    error: string | null;
    success: string | null;
  }>({ busy: false, error: null, success: null });

  if (!open) return null;

  const handleGuidelinesFile = async (file: File) => {
    setGuidelineStatus({
      busy: true,
      phase: `Parsing ${file.name}...`,
      percent: 5,
      error: null,
      success: null,
    });
    try {
      const rules = await parseGuidelinesFile(file, (pct, rowsParsed) => {
        setGuidelineStatus((prev) => ({
          ...prev,
          phase: `Parsing ${file.name} (${rowsParsed.toLocaleString()} rows)...`,
          percent: Math.round(pct * 0.45),
        }));
      });

      if (rules.length === 0) {
        throw new Error(
          'No valid guideline rows found. Expected columns: vertical, guideline_title, guideline_description, Step1/Step2.'
        );
      }

      const meta = await storeGuidelinesChunked(rules, file.name, (pct, processed, total) => {
        setGuidelineStatus((prev) => ({
          ...prev,
          phase: `Indexing locally: ${processed.toLocaleString()} / ${total.toLocaleString()} rules`,
          percent: 45 + Math.round(pct * 0.4),
        }));
      });

      const syncedToSupabase = await uploadGuidelinesToSupabase(rules, (pct, processed, total) => {
        setGuidelineStatus((prev) => ({
          ...prev,
          phase: `Syncing to Supabase: ${processed.toLocaleString()} / ${total.toLocaleString()} rules`,
          percent: 85 + Math.round(pct * 0.15),
        }));
      });

      clearGuidelinesSessionCache();
      onGuidelinesUpdated(meta);
      setGuidelineStatus({
        busy: false,
        phase: '',
        percent: 100,
        error: null,
        success: syncedToSupabase
          ? `Indexed ${meta.totalCount.toLocaleString()} rules in Supabase & local cache across ${meta.verticalsCount.toLocaleString()} verticals.`
          : `Indexed ${meta.totalCount.toLocaleString()} rules locally across ${meta.verticalsCount.toLocaleString()} verticals from ${file.name}.`,
      });
    } catch (err) {
      setGuidelineStatus({
        busy: false,
        phase: '',
        percent: 0,
        error: err instanceof Error ? err.message : 'Failed to parse guidelines file.',
        success: null,
      });
    }
  };

  const handleClearGuidelines = async () => {
    await clearGuidelinesDb();
    clearGuidelinesSessionCache();
    onGuidelinesUpdated(null);
    setGuidelineStatus({
      busy: false,
      phase: '',
      percent: 0,
      error: null,
      success: 'Cleared local IndexedDB guidelines cache.',
    });
  };

  const handleSeedFile = async (file: File) => {
    setSeedStatus({ busy: true, error: null, success: null });
    try {
      const { columns, products, tasks } = await parseSeedFile(file, batchOptions);
      onSeedLoaded(columns, products, tasks, file.name);
      setSeedStatus({
        busy: false,
        error: null,
        success: `Loaded ${products.length} products into ${tasks.length} INBOX task${tasks.length === 1 ? '' : 's'} and ${columns.length} paired attributes from ${file.name}.`,
      });
    } catch (err) {
      setSeedStatus({
        busy: false,
        error: err instanceof Error ? err.message : 'Failed to parse seed file.',
        success: null,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Upload QC Guidelines and Seed Files"
    >
      <div
        className="bg-white rounded-lg border border-slate-200 max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Training Data Upload & IndexedDB Lookup
            </h2>
            <p className="text-xs text-slate-500">
              Import large guideline sheets (~89,000 rows) and two-header-row QC seed sheets (CSV or XLSX).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two Uploaders Side by Side */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 1. Guidelines Uploader */}
          <section className="border border-slate-200 rounded-md p-4 flex flex-col gap-3 bg-white">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[#34479e] shrink-0" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    1. Guidelines Uploader
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Stored in IndexedDB & indexed by vertical + step
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile('sample_guidelines_template.csv', buildSampleGuidelinesCsv())
                }
                className="text-[11px] text-[#34479e] hover:underline font-medium flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Template CSV</span>
              </button>
            </div>

            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded p-2.5 leading-relaxed">
              Expected columns:{' '}
              <span className="font-mono-tabular text-[11px] text-slate-800">
                vertical, guideline_title, guideline_description, Step1/Step2
              </span>
            </div>

            {guidelinesMeta ? (
              <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-emerald-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>{guidelinesMeta.fileName}</span>
                  </div>
                  <div className="text-emerald-800 font-mono-tabular text-[11px] mt-0.5">
                    {guidelinesMeta.totalCount.toLocaleString()} rules ·{' '}
                    {guidelinesMeta.verticalsCount.toLocaleString()} verticals indexed
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearGuidelines}
                  disabled={guidelineStatus.busy}
                  className="p-1.5 rounded hover:bg-emerald-100 text-emerald-800 cursor-pointer"
                  title="Clear IndexedDB guidelines"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Using built-in sample guidelines (<strong className="text-slate-800">jeans</strong> &{' '}
                <strong className="text-slate-800">earring</strong>).
              </div>
            )}

            <input
              ref={guidelinesInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleGuidelinesFile(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={guidelineStatus.busy}
              onClick={() => guidelinesInputRef.current?.click()}
              className="mt-auto w-full py-4 px-4 rounded border-2 border-dashed border-slate-300 hover:border-[#34479e] hover:bg-slate-50 transition-colors flex flex-col items-center justify-center gap-1.5 text-xs text-slate-700 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-5 h-5 text-[#34479e]" />
              <span className="font-semibold">
                {guidelineStatus.busy ? 'Processing Guidelines...' : 'Choose Guidelines CSV / XLSX'}
              </span>
              <span className="text-[11px] text-slate-400">
                Chunked background indexing supports ~89k+ rows
              </span>
            </button>

            {guidelineStatus.busy && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span className="truncate">{guidelineStatus.phase}</span>
                  <span className="font-mono-tabular font-semibold">{guidelineStatus.percent}%</span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#34479e] transition-all duration-150"
                    style={{ width: `${guidelineStatus.percent}%` }}
                  />
                </div>
              </div>
            )}

            {guidelineStatus.error && (
              <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{guidelineStatus.error}</span>
              </div>
            )}

            {guidelineStatus.success && (
              <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                {guidelineStatus.success}
              </div>
            )}
          </section>

          {/* 2. Seed File Uploader */}
          <section className="border border-slate-200 rounded-md p-4 flex flex-col gap-3 bg-white">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#6a1b9a] shrink-0" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    2. Seed File Uploader
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Two-header-row sheet (Row 1 Types + Row 2 Names)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => downloadTextFile('sample_seed_template.csv', buildSampleSeedCsv())}
                className="text-[11px] text-[#34479e] hover:underline font-medium flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Template CSV</span>
              </button>
            </div>

            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded p-2.5 leading-relaxed">
              Row 1: <span className="font-mono-tabular text-[11px]">ID, MND, GTH, Info</span>
              <br />
              Row 2:{' '}
              <span className="font-mono-tabular text-[11px]">
                Vertical, brand, color, fabric, product_id, Image0...
              </span>
            </div>

            <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 truncate">{seedInfo.fileName}</div>
                <div className="text-[11px] text-slate-500 font-mono-tabular">
                  {seedInfo.productCount} products · {seedInfo.columnCount} columns
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onResetSampleData();
                  setSeedStatus({
                    busy: false,
                    error: null,
                    success: 'Restored built-in sample dataset (jeans & earring).',
                  });
                }}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Sample</span>
              </button>
            </div>

            {/* Batch Splitting Configuration */}
            <div className="p-3 rounded bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="seed-listings-per-task"
                  className="font-semibold text-slate-800"
                >
                  Listings per Task ID
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="seed-listings-per-task"
                    type="number"
                    min={1}
                    max={500}
                    value={batchOptions.listingsPerTask === 'ALL' ? '' : batchOptions.listingsPerTask}
                    placeholder="All"
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (Number.isFinite(val) && val > 0) {
                        onChangeBatchOptions({ ...batchOptions, listingsPerTask: val });
                      }
                    }}
                    className="w-16 h-[26px] px-2 text-xs font-mono-tabular border border-slate-300 rounded bg-white text-slate-900 focus:border-[#2b4593] focus:outline-none"
                    aria-label="Custom listings per task"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([3, 10, 25, 50, 'ALL'] as const).map((preset) => {
                  const isActive = batchOptions.listingsPerTask === preset;
                  return (
                    <button
                      key={String(preset)}
                      type="button"
                      onClick={() =>
                        onChangeBatchOptions({ ...batchOptions, listingsPerTask: preset })
                      }
                      className={`px-2.5 py-1 rounded-[3px] text-[11px] font-medium border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#2b4593] text-white border-[#2b4593]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {preset === 'ALL' ? 'All in 1 Task' : `${preset}`}
                    </button>
                  );
                })}
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none text-[11.5px] text-slate-700 pt-0.5">
                <input
                  type="checkbox"
                  checked={batchOptions.groupByVertical}
                  onChange={(e) =>
                    onChangeBatchOptions({
                      ...batchOptions,
                      groupByVertical: e.target.checked,
                    })
                  }
                  className="w-3.5 h-3.5 accent-[#2b4593] rounded cursor-pointer"
                />
                <span>Group batches by Vertical</span>
              </label>
            </div>

            <input
              ref={seedInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleSeedFile(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={seedStatus.busy}
              onClick={() => seedInputRef.current?.click()}
              className="mt-auto w-full py-4 px-4 rounded border-2 border-dashed border-slate-300 hover:border-[#6a1b9a] hover:bg-slate-50 transition-colors flex flex-col items-center justify-center gap-1.5 text-xs text-slate-700 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-5 h-5 text-[#6a1b9a]" />
              <span className="font-semibold">
                {seedStatus.busy ? 'Parsing Seed Sheet...' : 'Choose Seed CSV / XLSX'}
              </span>
              <span className="text-[11px] text-slate-400">
                Auto-pairs Row 1 types & triggers Vertical guideline lookup
              </span>
            </button>

            {seedStatus.error && (
              <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{seedStatus.error}</span>
              </div>
            )}

            {seedStatus.success && (
              <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                {seedStatus.success}
              </div>
            )}
          </section>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-[#34479e] hover:bg-[#293984] text-white text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
