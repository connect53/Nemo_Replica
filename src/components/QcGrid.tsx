import React, { useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Image as ImageIcon,
  Pin,
  PinOff,
  RotateCcw,
  CheckCircle2,
  AlertOctagon,
  Save,
  RefreshCw,
} from 'lucide-react';
import {
  makeFailureScopeKey,
  type ActiveQcStage,
  type AttributeCategory,
  type ProductRecord,
  type QcTab,
  type SeedColumn,
} from '../types/nemo';

interface QcGridProps {
  toolbar?: React.ReactNode;
  columns: SeedColumn[];
  productsInStep: ProductRecord[];
  activeProductId: string | null;
  sessionStage: ActiveQcStage;
  activeTab: QcTab;
  activeRuleTitle: string | null;
  checkedIds: Set<string>;
  onToggleRowChecked: (productId: string) => void;
  onToggleAllChecked: () => void;
  onSelectProduct: (productId: string) => void;
  onCellChange: (productId: string, columnKey: string, value: string) => void;
  onToggleCellFail: (productId: string, columnKey: string) => void;
  onPopoutCell: (productId: string, column: SeedColumn) => void;
  onPreviewImages: (productId: string, imageColumnKey: string) => void;
  searchQuery: string;
  exactHighlight: boolean;
  showOriginalPreview: boolean;
  onToggleShowOriginalPreview: () => void;
  onPassAll: () => void;
  onFailAll: () => void;
  onResetItem: () => void;
  onSaveDraft: () => void;
  onCancelAction: () => void;
  onOpenSubmit: () => void;
  onJumpToSessionStage: () => void;
  hasUnsavedChanges: boolean;
  hasAnyModificationsOrFailures: boolean;
}

function getHeaderAndCellStyle(col: SeedColumn): {
  headerBg: string;
  headerText: string;
  cellBg: string;
} {
  if (col.isComments) {
    return {
      headerBg: 'bg-white',
      headerText: 'text-slate-800',
      cellBg: 'bg-white',
    };
  }

  const category: AttributeCategory = col.category;
  switch (category) {
    case 'ID':
      return {
        headerBg: 'bg-[#689f38]',
        headerText: 'text-white',
        cellBg: 'bg-[#e6efe2]',
      };
    case 'MND':
      return {
        headerBg: 'bg-[#5c6bc0]',
        headerText: 'text-white',
        cellBg: 'bg-[#e6efe2]',
      };
    case 'GTH':
      return {
        headerBg: 'bg-[#3898ec]',
        headerText: 'text-white',
        cellBg: 'bg-[#e6efe2]',
      };
    case 'Image':
    case 'Info':
    default:
      return {
        headerBg: 'bg-white',
        headerText: 'text-slate-700',
        cellBg: 'bg-white',
      };
  }
}

const ThumbnailCell: React.FC<{
  url: string;
  label: string;
  isFailed: boolean;
  onSingleClick: () => void;
  onDoubleClick: () => void;
}> = ({ url, label, isFailed, onSingleClick, onDoubleClick }) => {
  const [failedImg, setFailedImg] = useState(false);

  if (!url) {
    return (
      <div className="w-12 h-12 rounded-[2px] border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400">
        None
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onSingleClick();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick();
      }}
      className={`w-[54px] h-[54px] rounded-[2px] p-1 overflow-hidden flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
        isFailed
          ? 'bg-[#e08b8d] border-2 border-[#c95c5e]'
          : 'bg-[#edf4ea] border border-[#c5d6be] hover:border-[#2b4593]'
      }`}
      title="Single-click to fail/pass image · Double-click to zoom & pan"
    >
      {failedImg ? (
        <ImageIcon className="w-4 h-4 text-slate-400" />
      ) : (
        <img
          src={url}
          alt={label}
          referrerPolicy="no-referrer"
          onError={() => setFailedImg(true)}
          className="w-full h-full object-cover bg-white pointer-events-none"
        />
      )}
    </button>
  );
};

const ROW_COL_WIDTH = 48;
const IMAGE_COL_WIDTH = 175;
const CLICK_DEBOUNCE_MS = 220;

export const QcGrid: React.FC<QcGridProps> = ({
  toolbar,
  columns,
  productsInStep,
  activeProductId,
  sessionStage,
  activeTab,
  activeRuleTitle,
  checkedIds,
  onToggleRowChecked,
  onToggleAllChecked,
  onSelectProduct,
  onCellChange,
  onToggleCellFail,
  onPopoutCell,
  onPreviewImages,
  searchQuery,
  exactHighlight,
  showOriginalPreview,
  onToggleShowOriginalPreview,
  onPassAll,
  onFailAll,
  onResetItem,
  onSaveDraft,
  onCancelAction,
  onOpenSubmit,
  onJumpToSessionStage,
  hasUnsavedChanges,
  hasAnyModificationsOrFailures,
}) => {
  const [freezeImages, setFreezeImages] = useState(true);
  const [editingCell, setEditingCell] = useState<{
    productId: string;
    columnKey: string;
  } | null>(null);

  const clickTimerRef = useRef<number | null>(null);

  const cancelPendingClick = () => {
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
  };

  const scheduleSingleClick = (fn: () => void) => {
    cancelPendingClick();
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      fn();
    }, CLICK_DEBOUNCE_MS);
  };

  const isCompletedTab = activeTab === 'Completed';
  const showNoRuleEmptyState = !isCompletedTab && activeRuleTitle === null && productsInStep.length > 0;
  const trimmedQuery = searchQuery.trim().toLowerCase();

  // Order columns: Image columns first -> Comments column -> Attribute & Info columns
  const orderedColumns = useMemo(() => {
    const imgCols = columns.filter((c) => c.isImage);
    const commentCols = columns.filter((c) => !c.isImage && c.isComments);
    const otherCols = columns.filter((c) => !c.isImage && !c.isComments);
    return [...imgCols, ...commentCols, ...otherCols];
  }, [columns]);

  const imageColumnsCount = useMemo(
    () => orderedColumns.filter((c) => c.isImage).length,
    [orderedColumns]
  );

  const stickyLeftOffsets = useMemo(() => {
    const offsets: Record<string, number> = {};
    if (!freezeImages) return offsets;
    let currentLeft = ROW_COL_WIDTH;
    for (const col of orderedColumns) {
      if (col.isImage) {
        offsets[col.key] = currentLeft;
        currentLeft += IMAGE_COL_WIDTH;
      }
    }
    return offsets;
  }, [orderedColumns, freezeImages]);

  const allChecked =
    productsInStep.length > 0 && productsInStep.every((p) => checkedIds.has(p.id));

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {/* Main White Card containing Toolbar + Framed Scrollable Table (or No Rule Selected Empty State) */}
      <div className="flex-1 min-h-0 bg-white border border-slate-300/90 rounded-[2px] shadow-[0_1px_3px_rgba(0,0,0,0.08)] flex flex-col overflow-hidden">
        {!showNoRuleEmptyState && toolbar}
        <div className="flex-1 min-h-0 p-2.5 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 border border-slate-300 flex flex-col overflow-hidden">
            {showNoRuleEmptyState ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center bg-white select-none">
                <h3 className="font-display text-[17px] font-semibold text-slate-800 mb-1.5">
                  No rule is selected
                </h3>
                <p className="text-[13px] text-slate-500">
                  Select a rule from the rules list to continue
                </p>
              </div>
            ) : productsInStep.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                <CheckCircle2 className="w-10 h-10 text-slate-300 mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-800 mb-1">
                  No items in {activeTab}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mb-4">
                  {isCompletedTab
                    ? 'Products submitted via the Submit modal appear here for review, SHOW ORIGINAL inspection, or diff export.'
                    : 'All items in this session have been submitted to Completed, or upload a new seed file.'}
                </p>
                {isCompletedTab && (
                  <button
                    type="button"
                    onClick={onJumpToSessionStage}
                    className="px-4 py-2 rounded-[3px] bg-[#2b4593] hover:bg-[#223777] text-white text-xs font-semibold cursor-pointer"
                  >
                    Go to {sessionStage}
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-auto relative bg-white">
                <table className="border-collapse w-max min-w-full text-[12px]">
                  <thead className="sticky top-0 z-30">
                    <tr>
                      {/* Checkbox + # sticky header */}
                      <th
                        style={{ width: ROW_COL_WIDTH, minWidth: ROW_COL_WIDTH, left: 0 }}
                        className="sticky z-40 bg-white border-b border-r border-slate-300 px-2 py-2.5 text-slate-700 font-semibold"
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={allChecked}
                            onChange={onToggleAllChecked}
                            aria-label="Select all rows"
                            className="w-3.5 h-3.5 accent-[#2b4593] rounded-none cursor-pointer"
                          />
                          <span>#</span>
                        </div>
                      </th>

                      {orderedColumns.map((col, colIdx) => {
                        const style = getHeaderAndCellStyle(col);
                        const isFrozenImage = freezeImages && col.isImage;
                        const isLastFrozen =
                          isFrozenImage && colIdx === imageColumnsCount - 1;
                        const stickyLeft = stickyLeftOffsets[col.key];

                        return (
                          <th
                            key={`hdr-${col.key}`}
                            style={{
                              width: col.isImage ? IMAGE_COL_WIDTH : col.isComments ? 200 : undefined,
                              minWidth: col.isImage ? IMAGE_COL_WIDTH : col.isComments ? 200 : 160,
                              left: isFrozenImage ? stickyLeft : undefined,
                            }}
                            title={col.name}
                            className={`${style.headerBg} ${style.headerText} ${
                              isFrozenImage ? 'sticky z-40' : 'relative z-10'
                            } ${
                              isLastFrozen
                                ? 'border-r-2 border-slate-300 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.16)]'
                                : 'border-r border-slate-300/80'
                            } border-b border-slate-300 px-3 py-2.5 font-medium text-center whitespace-nowrap select-none`}
                          >
                            <div className="flex items-center justify-center gap-1">
                              <span>{col.name}</span>
                              {col.isImage && colIdx === 0 && (
                                <button
                                  type="button"
                                  onClick={() => setFreezeImages((f) => !f)}
                                  className={`ml-1 p-0.5 rounded transition-colors cursor-pointer ${
                                    freezeImages
                                      ? 'text-[#2b4593] bg-blue-50 hover:bg-blue-100'
                                      : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                                  }`}
                                  title={
                                    freezeImages
                                      ? 'Unfreeze image column(s)'
                                      : 'Freeze image column(s) on left'
                                  }
                                >
                                  {freezeImages ? (
                                    <Pin className="w-3.5 h-3.5" />
                                  ) : (
                                    <PinOff className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody>
                    {productsInStep.map((product, rowIdx) => {
                      const isSelected = product.id === activeProductId;
                      const isChecked = checkedIds.has(product.id);
                      const effectiveStage: ActiveQcStage = isCompletedTab
                        ? product.lastStep
                        : sessionStage;
                      const activeScopeKey = activeRuleTitle
                        ? makeFailureScopeKey(effectiveStage, activeRuleTitle)
                        : '';
                      const scopedFailures = activeScopeKey
                        ? product.failuresByScope[activeScopeKey] ?? {}
                        : {};
                      const scopedMlFlags = activeScopeKey
                        ? product.mlFlagsByScope[activeScopeKey] ?? {}
                        : {};

                      return (
                        <tr
                          key={product.id}
                          onClick={() => onSelectProduct(product.id)}
                          className="border-b border-slate-300/80"
                        >
                          {/* Sticky Left Checkbox + Row Number */}
                          <td
                            style={{ width: ROW_COL_WIDTH, minWidth: ROW_COL_WIDTH, left: 0 }}
                            className={`sticky z-20 border-r border-slate-300 px-2 py-2 text-center align-top ${
                              isSelected ? 'bg-[#f3f6fc]' : 'bg-white'
                            }`}
                          >
                            <div className="flex flex-col items-center gap-1 pt-1">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() => onToggleRowChecked(product.id)}
                                aria-label={`Select row ${rowIdx + 1}`}
                                className="w-3.5 h-3.5 accent-[#2b4593] cursor-pointer"
                              />
                              <span className="font-mono-tabular text-[11px] text-slate-600">
                                {rowIdx + 1}
                              </span>
                            </div>
                          </td>

                          {orderedColumns.map((col, colIdx) => {
                            const style = getHeaderAndCellStyle(col);
                            const originalVal = product.originalValues[col.key] ?? '';
                            const currentVal = product.currentValues[col.key] ?? '';
                            const displayedVal = showOriginalPreview ? originalVal : currentVal;
                            const isModified = currentVal !== originalVal;
                            const isFailed = Boolean(scopedFailures[col.key]);
                            const isMlPreFlagged = Boolean(scopedMlFlags[col.key]);

                            const isFrozenImage = freezeImages && col.isImage;
                            const isLastFrozen =
                              isFrozenImage && colIdx === imageColumnsCount - 1;
                            const stickyLeft = stickyLeftOffsets[col.key];

                            const isExactMatch =
                              trimmedQuery.length > 0 &&
                              (exactHighlight
                                ? displayedVal.toLowerCase() === trimmedQuery
                                : displayedVal.toLowerCase().includes(trimmedQuery));

                            const rightBorderClass = isLastFrozen
                              ? 'border-r-2 border-slate-300 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.16)]'
                              : 'border-r border-slate-300/80';

                            // 1. Frozen Image Cell: Single click = fail/pass, Double click = preview modal
                            if (col.isImage) {
                              return (
                                <td
                                  key={`${product.id}-${col.key}`}
                                  style={{
                                    width: IMAGE_COL_WIDTH,
                                    minWidth: IMAGE_COL_WIDTH,
                                    left: isFrozenImage ? stickyLeft : undefined,
                                  }}
                                  className={`${isFrozenImage ? 'sticky z-20' : ''} ${
                                    isSelected ? 'bg-[#f8faff]' : 'bg-white'
                                  } ${rightBorderClass} px-3 py-2 align-middle`}
                                >
                                  <div className="h-[68px] flex items-center">
                                    <ThumbnailCell
                                      url={displayedVal}
                                      label={`${product.id} · ${col.name}`}
                                      isFailed={!showOriginalPreview && isFailed}
                                      onSingleClick={() => {
                                        onSelectProduct(product.id);
                                        if (isCompletedTab || showOriginalPreview) return;
                                        scheduleSingleClick(() =>
                                          onToggleCellFail(product.id, col.key)
                                        );
                                      }}
                                      onDoubleClick={() => {
                                        cancelPendingClick();
                                        onSelectProduct(product.id);
                                        onPreviewImages(product.id, col.key);
                                      }}
                                    />
                                  </div>
                                </td>
                              );
                            }

                            // 2. Read-Only Info / Completed / Original Preview Cells
                            if (!col.editable || isCompletedTab || showOriginalPreview) {
                              return (
                                <td
                                  key={`${product.id}-${col.key}`}
                                  className={`${
                                    isExactMatch
                                      ? 'bg-amber-200'
                                      : isFailed && !showOriginalPreview
                                        ? 'bg-[#d98a8c] ring-1 ring-inset ring-slate-900'
                                        : style.cellBg
                                  } ${rightBorderClass} p-0 align-middle max-w-[260px] relative`}
                                  title={
                                    isFailed && !showOriginalPreview
                                      ? `Failed under "${activeRuleTitle}"`
                                      : isModified && !showOriginalPreview
                                        ? `Original: ${originalVal || '(empty)'}`
                                        : displayedVal
                                  }
                                >
                                  <div className="h-[78px] w-full px-3 py-2 flex items-center justify-center relative">
                                    {col.editable && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onPopoutCell(product.id, col);
                                        }}
                                        className="absolute top-1.5 right-1.5 text-slate-700 hover:text-[#2b4593] cursor-pointer"
                                        title={`Inspect ${col.name}`}
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <div
                                      className={`max-h-[62px] w-full overflow-y-auto text-center break-words pr-4 ${
                                        col.category === 'Info' && !col.isComments
                                          ? 'font-mono-tabular text-slate-700 text-[11px]'
                                          : 'text-slate-900 text-[12px]'
                                      }`}
                                    >
                                      {displayedVal || (
                                        <span className="text-slate-400 italic">
                                          {col.isComments ? '' : 'empty'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>
                              );
                            }

                            // 3. Comments Cell (directly editable for notes, white bg + dark focus ring)
                            if (col.isComments) {
                              return (
                                <td
                                  key={`${product.id}-${col.key}`}
                                  className={`${
                                    isExactMatch ? 'bg-amber-200' : 'bg-white'
                                  } ${rightBorderClass} p-0 align-middle min-w-[185px] max-w-[260px] relative focus-within:ring-2 focus-within:ring-inset focus-within:ring-slate-900`}
                                >
                                  <div className="h-[78px] w-full relative flex flex-col justify-center">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectProduct(product.id);
                                        onPopoutCell(product.id, col);
                                      }}
                                      className="absolute top-1.5 right-1.5 text-slate-800 hover:text-[#2b4593] cursor-pointer"
                                      title="Pop-out Comments editor"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </button>
                                    <textarea
                                      value={currentVal}
                                      onFocus={() => onSelectProduct(product.id)}
                                      onChange={(e) =>
                                        onCellChange(product.id, col.key, e.target.value)
                                      }
                                      aria-label={`${product.id} Comments`}
                                      rows={2}
                                      className="w-full h-[64px] pl-2.5 pr-7 py-1 text-[12px] leading-snug bg-transparent resize-none overflow-y-auto focus:outline-none text-left text-slate-900"
                                    />
                                  </div>
                                </td>
                              );
                            }

                            // 4. Editable Attribute Cell:
                            //    Single click (220ms debounce) = toggle fail for active guideline
                            //    Double click = enter inline edit mode WITHOUT marking cell failed
                            const isInlineEditing =
                              editingCell?.productId === product.id &&
                              editingCell?.columnKey === col.key;

                            const cellBgClass = isExactMatch
                              ? 'bg-amber-200'
                              : isFailed
                                ? 'bg-[#d98a8c] ring-2 ring-inset ring-slate-900'
                                : isModified
                                  ? 'bg-[#dcead6]'
                                  : style.cellBg;

                            return (
                              <td
                                key={`${product.id}-${col.key}`}
                                onClick={(e) => {
                                  if (isInlineEditing) return;
                                  e.stopPropagation();
                                  onSelectProduct(product.id);
                                  scheduleSingleClick(() =>
                                    onToggleCellFail(product.id, col.key)
                                  );
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  cancelPendingClick();
                                  onSelectProduct(product.id);
                                  setEditingCell({ productId: product.id, columnKey: col.key });
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  cancelPendingClick();
                                  onSelectProduct(product.id);
                                  onToggleCellFail(product.id, col.key);
                                }}
                                className={`${cellBgClass} ${rightBorderClass} p-0 align-middle min-w-[165px] max-w-[260px] relative select-none cursor-pointer ${
                                  isInlineEditing ? 'ring-2 ring-inset ring-[#2b4593] bg-white' : ''
                                }`}
                                title={
                                  isMlPreFlagged
                                    ? isFailed
                                      ? 'ML Pre-Flagged · Single-click to clear false positive · Double-click to edit'
                                      : 'ML False Positive Cleared · Single-click to re-flag · Double-click to edit'
                                    : 'Single-click to fail/pass · Double-click to edit inline'
                                }
                              >
                                <div className="h-[78px] w-full relative flex flex-col justify-center">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      cancelPendingClick();
                                      onSelectProduct(product.id);
                                      onPopoutCell(product.id, col);
                                    }}
                                    onDoubleClick={(e) => e.stopPropagation()}
                                    className="absolute top-1.5 right-1.5 text-slate-800 hover:text-[#2b4593] cursor-pointer z-10"
                                    title={`Pop-out editor for ${col.name}`}
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>

                                  {isInlineEditing ? (
                                    <textarea
                                      autoFocus
                                      value={currentVal}
                                      onClick={(e) => e.stopPropagation()}
                                      onDoubleClick={(e) => e.stopPropagation()}
                                      onChange={(e) =>
                                        onCellChange(product.id, col.key, e.target.value)
                                      }
                                      onBlur={() => setEditingCell(null)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Escape') {
                                          setEditingCell(null);
                                        }
                                      }}
                                      aria-label={`${product.id} ${col.name}`}
                                      rows={2}
                                      className="w-full h-[64px] pl-2.5 pr-7 py-1 text-[12px] leading-snug bg-white resize-none overflow-y-auto focus:outline-none text-center font-medium text-slate-900 select-text"
                                    />
                                  ) : (
                                    <div className="w-full px-2.5 pr-6 py-1 flex flex-col items-center justify-center">
                                      <div
                                        className={`max-h-[54px] w-full overflow-y-auto text-center break-words leading-snug text-[12px] ${
                                          isModified || isFailed
                                            ? 'font-semibold text-slate-950'
                                            : 'text-slate-900'
                                        }`}
                                      >
                                        {currentVal || (
                                          <span className="text-slate-400 italic">empty</span>
                                        )}
                                      </div>
                                      {isModified && !isFailed && (
                                        <div className="w-full text-[10px] leading-tight text-slate-600 text-center truncate mt-0.5">
                                          Orig: {originalVal || '(empty)'}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full Bottom Action Bar: PASS ALL / FAIL ALL (left) + CANCEL / SHOW ORIGINAL / RESET / SAVE / Submit (right) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5 pb-4 shrink-0">
        {/* Left: PASS ALL & FAIL ALL */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onPassAll}
            disabled={!activeProductId || isCompletedTab || !activeRuleTitle}
            title={
              activeRuleTitle
                ? `Clear failed highlights under "${activeRuleTitle}"`
                : 'Select a rule first'
            }
            className="px-4 py-2 rounded-[3px] border border-emerald-600 bg-white hover:bg-emerald-50 text-emerald-800 text-[12px] font-semibold tracking-wide flex items-center gap-1.5 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>PASS ALL</span>
          </button>

          <button
            type="button"
            onClick={onFailAll}
            disabled={!activeProductId || isCompletedTab || !activeRuleTitle}
            title={
              activeRuleTitle
                ? `Mark all editable attributes failed under "${activeRuleTitle}"`
                : 'Select a rule first'
            }
            className="px-4 py-2 rounded-[3px] border border-[#c95c5e] bg-white hover:bg-rose-50 text-rose-800 text-[12px] font-semibold tracking-wide flex items-center gap-1.5 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            <span>FAIL ALL</span>
          </button>

          {showOriginalPreview && (
            <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-[2px]">
              Showing Original Seller Values
            </span>
          )}
        </div>

        {/* Right: CANCEL, SHOW ORIGINAL, RESET, SAVE, Submit */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onCancelAction}
            disabled={!activeProductId || (!isCompletedTab && !hasUnsavedChanges)}
            title={
              isCompletedTab
                ? `Cancel completion and return item to ${sessionStage}`
                : 'Discard unsaved edits/failures since last SAVE'
            }
            className="px-4 py-2 rounded-[3px] bg-[#df7777] hover:bg-[#d36262] text-slate-900 text-[12px] font-semibold tracking-wide flex items-center gap-1.5 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <span>CANCEL</span>
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleShowOriginalPreview}
            disabled={!activeProductId}
            title="Toggle between original seller values and trainee values"
            className={`px-4 py-2 rounded-[3px] text-[12px] font-semibold tracking-wide shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors ${
              showOriginalPreview
                ? 'bg-amber-500 hover:bg-amber-600 text-white'
                : 'bg-[#e0e0e0] hover:bg-[#d2d2d2] text-slate-800'
            }`}
          >
            {showOriginalPreview ? 'EXIT ORIGINAL' : 'SHOW ORIGINAL'}
          </button>

          {!isCompletedTab && (
            <>
              <button
                type="button"
                onClick={onResetItem}
                disabled={!activeProductId || !hasAnyModificationsOrFailures}
                title="Reset all edits and failures on current item to original seller values"
                className="px-4 py-2 rounded-[3px] border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[12px] font-semibold tracking-wide flex items-center gap-1.5 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>RESET</span>
              </button>

              <button
                type="button"
                onClick={onSaveDraft}
                disabled={!activeProductId || !hasUnsavedChanges}
                title="Save draft edits & failures without submitting"
                className="px-4 py-2 rounded-[3px] border border-[#2b4593] bg-white hover:bg-blue-50 text-[#2b4593] text-[12px] font-semibold tracking-wide flex items-center gap-1.5 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>SAVE</span>
              </button>

              <button
                type="button"
                onClick={onOpenSubmit}
                disabled={!activeProductId}
                title="Submit item(s)"
                className="px-5 py-2 rounded-[3px] bg-[#2b4593] hover:bg-[#223777] text-white text-[12px] font-semibold shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                Submit
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
