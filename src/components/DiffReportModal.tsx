import React, { useMemo, useState } from 'react';
import { X, Download, Filter } from 'lucide-react';
import {
  formatDurationHms,
  parseFailureScopeKey,
  type ActiveQcStage,
  type MlFlagStatus,
  type ProductRecord,
  type SeedColumn,
} from '../types/nemo';

interface DiffReportModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductRecord[];
  columns: SeedColumn[];
  sessionStage: ActiveQcStage;
  traineeName: string;
  traineeId: string;
}

type DiffActionType =
  | 'Edited'
  | 'Failed'
  | 'Edited & Failed'
  | 'False Positive Cleared'
  | 'Edited & FP Cleared'
  | 'Unchanged';

interface DiffEntry {
  productId: string;
  taskId: string;
  fsn: string;
  vertical: string;
  qcStep: string;
  attribute: string;
  category: string;
  actionType: DiffActionType;
  mlFlagStatus: MlFlagStatus;
  failedGuideline: string;
  originalValue: string;
  editedValue: string;
  aptSeconds: number;
  aptFormatted: string;
  taskAvgAptSeconds: number;
  hasActivity: boolean;
}

export const DiffReportModal: React.FC<DiffReportModalProps> = ({
  open,
  onClose,
  products,
  columns,
  sessionStage,
  traineeName,
  traineeId,
}) => {
  const [onlyActivity, setOnlyActivity] = useState(true);
  const [productFilter, setProductFilter] = useState('ALL');

  const reportableColumns = useMemo(
    () => columns.filter((c) => c.editable || c.isImage),
    [columns]
  );

  const taskAvgAptMap = useMemo(() => {
    const groups = new Map<string, { sum: number; count: number }>();
    for (const p of products) {
      if (p.aptSeconds <= 0 && !p.completed) continue;
      const curr = groups.get(p.taskId) ?? { sum: 0, count: 0 };
      curr.sum += p.aptSeconds;
      curr.count += 1;
      groups.set(p.taskId, curr);
    }
    const out = new Map<string, number>();
    for (const [taskId, g] of groups.entries()) {
      out.set(taskId, g.count > 0 ? Math.round(g.sum / g.count) : 0);
    }
    return out;
  }, [products]);

  const entries = useMemo(() => {
    const list: DiffEntry[] = [];

    for (const product of products) {
      const currentStepLabel = product.completed ? 'Completed' : sessionStage;
      const taskAvgApt = taskAvgAptMap.get(product.taskId) ?? product.aptSeconds;

      for (const col of reportableColumns) {
        const originalValue = product.originalValues[col.key] ?? '';
        const editedValue = product.currentValues[col.key] ?? '';
        const isEdited = col.editable && originalValue !== editedValue;

        const allScopes = new Set([
          ...Object.keys(product.failuresByScope),
          ...Object.keys(product.mlFlagsByScope),
        ]);

        const scopeHits: {
          step: string;
          guidelineTitle: string;
          currentlyFailed: boolean;
          wasMlFlagged: boolean;
        }[] = [];

        for (const scopeKey of allScopes) {
          const currentlyFailed = Boolean(product.failuresByScope[scopeKey]?.[col.key]);
          const wasMlFlagged = Boolean(product.mlFlagsByScope[scopeKey]?.[col.key]);
          if (currentlyFailed || wasMlFlagged) {
            const parsed = parseFailureScopeKey(scopeKey);
            scopeHits.push({
              step: parsed.step,
              guidelineTitle: parsed.guidelineTitle,
              currentlyFailed,
              wasMlFlagged,
            });
          }
        }

        if (scopeHits.length > 0) {
          for (const hit of scopeHits) {
            let mlFlagStatus: MlFlagStatus;
            let actionType: DiffActionType;

            if (hit.wasMlFlagged && hit.currentlyFailed) {
              mlFlagStatus = product.completed ? 'Confirmed Failed' : 'ML Flagged';
              actionType = isEdited ? 'Edited & Failed' : 'Failed';
            } else if (hit.wasMlFlagged && !hit.currentlyFailed) {
              mlFlagStatus = 'False Positive Cleared';
              actionType = isEdited ? 'Edited & FP Cleared' : 'False Positive Cleared';
            } else {
              mlFlagStatus = product.completed ? 'Confirmed Failed' : 'Manual Failed';
              actionType = isEdited ? 'Edited & Failed' : 'Failed';
            }

            list.push({
              productId: product.id,
              taskId: product.taskId,
              fsn: product.fsn,
              vertical: product.vertical,
              qcStep: product.completed ? `${hit.step} → Completed` : hit.step,
              attribute: col.name,
              category: col.isImage ? 'Image' : col.isComments ? 'Comments' : col.category,
              actionType,
              mlFlagStatus,
              failedGuideline: hit.guidelineTitle,
              originalValue,
              editedValue,
              aptSeconds: product.aptSeconds,
              aptFormatted: formatDurationHms(product.aptSeconds),
              taskAvgAptSeconds: taskAvgApt,
              hasActivity: true,
            });
          }
        } else {
          list.push({
            productId: product.id,
            taskId: product.taskId,
            fsn: product.fsn,
            vertical: product.vertical,
            qcStep: currentStepLabel,
            attribute: col.name,
            category: col.isImage ? 'Image' : col.isComments ? 'Comments' : col.category,
            actionType: isEdited ? 'Edited' : 'Unchanged',
            mlFlagStatus: isEdited ? 'Edited' : 'None',
            failedGuideline: '',
            originalValue,
            editedValue,
            aptSeconds: product.aptSeconds,
            aptFormatted: formatDurationHms(product.aptSeconds),
            taskAvgAptSeconds: taskAvgApt,
            hasActivity: isEdited,
          });
        }
      }
    }
    return list;
  }, [products, reportableColumns, sessionStage, taskAvgAptMap]);

  const stats = useMemo(() => {
    const editedCount = entries.filter(
      (e) =>
        e.actionType === 'Edited' ||
        e.actionType === 'Edited & Failed' ||
        e.actionType === 'Edited & FP Cleared'
    ).length;
    const failedCount = entries.filter(
      (e) => e.actionType === 'Failed' || e.actionType === 'Edited & Failed'
    ).length;
    const fpClearedCount = entries.filter(
      (e) => e.mlFlagStatus === 'False Positive Cleared'
    ).length;
    const completedProducts = products.filter((p) => p.completed).length;

    const workedProducts = products.filter((p) => p.aptSeconds > 0 || p.completed);
    const totalAptSeconds = workedProducts.reduce((sum, p) => sum + p.aptSeconds, 0);
    const avgAptSeconds =
      workedProducts.length > 0 ? Math.round(totalAptSeconds / workedProducts.length) : 0;

    return {
      totalProducts: products.length,
      editedCount,
      failedCount,
      fpClearedCount,
      completedProducts,
      avgAptSeconds,
      totalAptSeconds,
    };
  }, [entries, products]);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (onlyActivity && !e.hasActivity) return false;
      if (productFilter !== 'ALL' && e.productId !== productFilter) return false;
      return true;
    });
  }, [entries, onlyActivity, productFilter]);

  if (!open) return null;

  const handleExportCsv = () => {
    const overallAvgFormatted = formatDurationHms(stats.avgAptSeconds);
    const headers = [
      'Trainee Name',
      'Trainee ID',
      'Task ID',
      'Product ID',
      'FSN',
      'Vertical',
      'QC Step',
      'Attribute / Image',
      'Attribute Type',
      'Action Type',
      'ML Flag Status',
      'Failed Guideline',
      'Original Value',
      'New Value',
      'Product APT (HH:MM:SS)',
      'Product APT (Seconds)',
      'Task Avg APT (HH:MM:SS)',
      'Trainee Overall Avg APT (HH:MM:SS)',
    ];
    const rowsToExport = entries.filter((e) =>
      productFilter === 'ALL' ? true : e.productId === productFilter
    );
    const csvLines = [
      headers,
      ...rowsToExport.map((e) => [
        traineeName,
        traineeId,
        e.taskId,
        e.productId,
        e.fsn,
        e.vertical,
        e.qcStep,
        e.attribute,
        e.category,
        e.actionType,
        e.mlFlagStatus,
        e.failedGuideline,
        e.originalValue,
        e.editedValue,
        e.aptFormatted,
        String(e.aptSeconds),
        formatDurationHms(e.taskAvgAptSeconds),
        overallAvgFormatted,
      ]),
    ]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvLines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nemo_diff_report_${traineeId}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Trainer Review and Diff Report"
    >
      <div
        className="bg-white rounded-md border border-slate-200 max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Trainer Review · Diff, ML Flags & APT Report
            </h2>
            <p className="text-xs text-slate-500">
              Trainee: <strong className="text-slate-800">{traineeName}</strong> ({traineeId}) · Tracks Edits, ML False-Positive Clearing & Active Processing Time
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-1.5 rounded bg-[#2b4593] hover:bg-[#223777] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-6 border-b border-slate-200 divide-x divide-slate-200 bg-white">
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500 font-medium">Total Products</div>
            <div className="font-mono-tabular text-lg font-bold text-slate-900">
              {stats.totalProducts}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500 font-medium">Edited Attrs</div>
            <div className="font-mono-tabular text-lg font-bold text-amber-700">
              {stats.editedCount}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500 font-medium">Active / Confirmed Fails</div>
            <div className="font-mono-tabular text-lg font-bold text-rose-700">
              {stats.failedCount}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500 font-medium">ML FP Cleared</div>
            <div className="font-mono-tabular text-lg font-bold text-emerald-700">
              {stats.fpClearedCount}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500 font-medium">Trainee Avg APT</div>
            <div className="font-mono-tabular text-lg font-bold text-[#2b4593]">
              {formatDurationHms(stats.avgAptSeconds)}
            </div>
            <div className="font-mono-tabular text-[10px] text-slate-400">
              {stats.avgAptSeconds}s avg · {stats.totalAptSeconds}s total
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500 font-medium">Completed</div>
            <div className="font-mono-tabular text-lg font-bold text-slate-900">
              {stats.completedProducts}
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-800 text-xs font-mono-tabular focus:outline-none focus:border-[#2b4593]"
            >
              <option value="ALL">All Products ({products.length})</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} · {p.vertical} · APT {formatDurationHms(p.aptSeconds)}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 cursor-pointer select-none font-medium text-slate-700">
            <input
              type="checkbox"
              checked={onlyActivity}
              onChange={() => setOnlyActivity((v) => !v)}
              className="w-3.5 h-3.5 accent-[#2b4593] rounded cursor-pointer"
            />
            <span>Show Edited, Failed & ML Flagged Items Only</span>
          </label>
        </div>

        {/* Diff Table */}
        <div className="flex-1 overflow-auto">
          {filteredEntries.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              {onlyActivity
                ? 'No edits, failures, or ML flags recorded yet.'
                : 'No items match the selected filter.'}
            </div>
          ) : (
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Product ID</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Vertical · Step</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Attribute / Image</th>
                  <th className="text-left px-3 py-2.5 font-semibold">ML Flag Status</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Guideline</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Original Value</th>
                  <th className="text-left px-3 py-2.5 font-semibold">New Value</th>
                  <th className="text-left px-3 py-2.5 font-semibold">APT</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Trainee ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredEntries.map((row, idx) => (
                  <tr
                    key={`${row.productId}-${row.attribute}-${row.failedGuideline}-${idx}`}
                    className="hover:bg-slate-50"
                  >
                    <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-800 whitespace-nowrap">
                      {row.productId}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                      <span className="font-semibold text-[#8b00e8]">{row.vertical}</span>
                      <span className="mx-1 text-slate-300">·</span>
                      <span>{row.qcStep}</span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{row.attribute}</span>
                      <span className="ml-1.5 text-[11px] font-mono-tabular text-slate-500">
                        ({row.category})
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold ${
                          row.mlFlagStatus === 'Confirmed Failed' ||
                          row.mlFlagStatus === 'ML Flagged' ||
                          row.mlFlagStatus === 'Manual Failed'
                            ? 'text-rose-700'
                            : row.mlFlagStatus === 'False Positive Cleared'
                              ? 'text-emerald-700'
                              : row.mlFlagStatus === 'Edited'
                                ? 'text-amber-800'
                                : 'text-slate-400'
                        }`}
                      >
                        {row.mlFlagStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 max-w-[190px] break-words">
                      {row.failedGuideline || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 max-w-[180px] break-words">
                      {row.originalValue || <span className="italic text-slate-400">(empty)</span>}
                    </td>
                    <td
                      className={`px-3 py-2.5 max-w-[180px] break-words ${
                        row.actionType.includes('Edited')
                          ? 'font-semibold text-slate-900 bg-amber-50/70'
                          : 'text-slate-600'
                      }`}
                    >
                      {row.editedValue || <span className="italic text-slate-400">(empty)</span>}
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular text-slate-700 whitespace-nowrap">
                      <span>{row.aptFormatted}</span>
                      <span className="ml-1 text-[10.5px] text-slate-400">
                        ({row.aptSeconds}s)
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono-tabular text-slate-600 whitespace-nowrap">
                      {traineeId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
