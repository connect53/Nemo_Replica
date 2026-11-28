import React, { useEffect, useMemo, useState } from 'react';
import { X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  parseFailureScopeKey,
  type ActiveQcStage,
  type GuidelineRule,
  type ProductRecord,
  type SeedColumn,
} from '../types/nemo';

interface SubmitModalProps {
  open: boolean;
  onClose: () => void;
  targetProducts: ProductRecord[];
  sessionStage: ActiveQcStage;
  columns: SeedColumn[];
  rules: GuidelineRule[];
  onConfirmSubmit: (selectedGuideline: string) => void;
}

export const SubmitModal: React.FC<SubmitModalProps> = ({
  open,
  onClose,
  targetProducts,
  sessionStage,
  columns,
  rules,
  onConfirmSubmit,
}) => {
  const failedItems = useMemo(() => {
    const items: {
      productId: string;
      attributeName: string;
      columnKey: string;
      value: string;
      guideline: string;
    }[] = [];

    for (const prod of targetProducts) {
      for (const [scopeKey, colMap] of Object.entries(prod.failuresByScope)) {
        const { step, guidelineTitle } = parseFailureScopeKey(scopeKey);
        if (step !== sessionStage) continue;
        for (const [colKey, failed] of Object.entries(colMap)) {
          if (!failed) continue;
          const col = columns.find((c) => c.key === colKey);
          items.push({
            productId: prod.id,
            attributeName: col?.name ?? colKey,
            columnKey: colKey,
            value: col?.isImage ? '(image)' : prod.currentValues[colKey] ?? '',
            guideline: guidelineTitle,
          });
        }
      }
    }
    return items;
  }, [targetProducts, sessionStage, columns]);

  const guidelineOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of failedItems) {
      if (item.guideline) set.add(item.guideline);
    }
    for (const r of rules) {
      if (r.guideline_title) set.add(r.guideline_title);
    }
    return Array.from(set);
  }, [failedItems, rules]);

  const [selectedGuideline, setSelectedGuideline] = useState('');

  useEffect(() => {
    if (failedItems.length > 0) {
      setSelectedGuideline(failedItems[0].guideline || guidelineOptions[0] || '');
    } else {
      setSelectedGuideline('');
    }
  }, [open, failedItems.length]);

  if (!open) return null;

  const hasFailures = failedItems.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Submit QC Verification"
    >
      <div
        className="bg-white rounded-[3px] border border-slate-300 max-w-md w-full shadow-xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2 className="font-display text-base font-bold text-slate-900">Submit</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-5 space-y-4 text-xs text-slate-700">
          <div className="text-[11px] text-slate-500">
            Submitting{' '}
            <strong className="font-mono-tabular text-slate-800">
              {targetProducts.length === 1
                ? targetProducts[0].id
                : `${targetProducts.length} selected items`}
            </strong>{' '}
            from <strong className="text-slate-800">{sessionStage}</strong> to{' '}
            <strong className="text-slate-800">Completed</strong>
          </div>

          {!hasFailures ? (
            <div className="p-4 rounded bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-slate-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="text-[13px] font-medium">There are no failed guidelines</span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {failedItems.length} failed{' '}
                    {failedItems.length === 1 ? 'item' : 'items'} flagged
                  </div>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-rose-800 max-h-32 overflow-y-auto">
                    {failedItems.map((item, idx) => (
                      <li key={`${item.productId}-${item.columnKey}-${item.guideline}-${idx}`}>
                        <span className="font-mono-tabular font-semibold">{item.attributeName}</span>
                        {item.value ? ` (${item.value})` : ''} —{' '}
                        <span className="font-semibold">{item.guideline}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div>
                <label
                  htmlFor="submit-failed-guideline"
                  className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5"
                >
                  Failed Guideline
                </label>
                <select
                  id="submit-failed-guideline"
                  value={selectedGuideline}
                  onChange={(e) => setSelectedGuideline(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-[2px] text-slate-900 focus:outline-none focus:border-[#2b4593]"
                >
                  {guidelineOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[3px] border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold tracking-wide cursor-pointer"
          >
            CANCEL
          </button>
          <button
            type="button"
            onClick={() => onConfirmSubmit(selectedGuideline)}
            className="px-5 py-2 rounded-[3px] bg-[#2b4593] hover:bg-[#223777] text-white text-xs font-semibold tracking-wide cursor-pointer"
          >
            SUBMIT
          </button>
        </div>
      </div>
    </div>
  );
};
