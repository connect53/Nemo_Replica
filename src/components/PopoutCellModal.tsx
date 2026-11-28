import React, { useEffect, useState } from 'react';
import { X, RotateCcw, AlertOctagon, CheckCircle2 } from 'lucide-react';
import type { PopoutCellState } from '../types/nemo';

interface PopoutCellModalProps {
  popout: PopoutCellState | null;
  currentValue: string;
  originalValue: string;
  isFailed: boolean;
  failedReason?: string;
  readOnly: boolean;
  onClose: () => void;
  onSave: (productId: string, columnKey: string, nextValue: string) => void;
  onToggleFail: (productId: string, columnKey: string) => void;
}

export const PopoutCellModal: React.FC<PopoutCellModalProps> = ({
  popout,
  currentValue,
  originalValue,
  isFailed,
  failedReason,
  readOnly,
  onClose,
  onSave,
  onToggleFail,
}) => {
  const [draft, setDraft] = useState(currentValue);

  useEffect(() => {
    setDraft(currentValue);
  }, [currentValue, popout?.productId, popout?.column.key]);

  if (!popout) return null;

  const { productId, column } = popout;

  const catColor =
    column.isComments
      ? 'bg-slate-200 text-slate-800'
      : column.category === 'ID'
        ? 'bg-[#689f38] text-white'
        : column.category === 'MND'
          ? 'bg-[#5c6bc0] text-white'
          : column.category === 'GTH'
            ? 'bg-[#3898ec] text-white'
            : 'bg-slate-200 text-slate-800';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!readOnly && draft !== currentValue) {
      onSave(productId, column.key, draft);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Edit Attribute Cell"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-md border border-slate-200 max-w-lg w-full overflow-hidden flex flex-col shadow-xl"
      >
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${catColor}`}>
              {column.isComments ? 'Comments' : column.category}
            </span>
            <h3 className="font-display text-sm font-semibold text-slate-900 truncate">
              {column.name}
            </h3>
            <span className="text-slate-300">·</span>
            <span className="font-mono-tabular text-xs text-slate-500">{productId}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {!column.isComments && !readOnly && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded border border-slate-200 bg-slate-50">
              <div className="text-xs">
                <span className="font-semibold text-slate-700">Attribute QC Status: </span>
                {isFailed ? (
                  <span className="text-rose-700 font-semibold">
                    Failed ({failedReason || 'Guideline violation'})
                  </span>
                ) : (
                  <span className="text-emerald-700 font-medium">Passed</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onToggleFail(productId, column.key)}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                  isFailed
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-[#df7777] hover:bg-[#d36262] text-slate-900'
                }`}
              >
                {isFailed ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Passed</span>
                  </>
                ) : (
                  <>
                    <AlertOctagon className="w-3.5 h-3.5" />
                    <span>Mark Failed</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              Original Seller Value
            </div>
            <div className="px-3 py-2 rounded bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap break-words max-h-28 overflow-y-auto">
              {originalValue || <span className="italic text-slate-400">(empty)</span>}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="popout-editor-input"
                className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider"
              >
                {readOnly ? 'Value (Read-Only)' : 'Trainee Edited Value'}
              </label>
              {!readOnly && draft !== originalValue && (
                <button
                  type="button"
                  onClick={() => setDraft(originalValue)}
                  className="text-[11px] font-medium text-[#2b4593] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset to Original</span>
                </button>
              )}
            </div>
            <textarea
              id="popout-editor-input"
              rows={4}
              value={draft}
              readOnly={readOnly}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded border border-slate-300 text-slate-900 focus:outline-none focus:border-[#2b4593] resize-y"
              autoFocus
            />
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Close
          </button>
          {!readOnly && (
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-[#2b4593] hover:bg-[#223777] text-white text-xs font-semibold cursor-pointer"
            >
              Apply Change
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
