import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LoginScreen } from './components/LoginScreen';
import { InboxPage } from './components/InboxPage';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { QcGrid } from './components/QcGrid';
import { ImagePreviewModal } from './components/ImagePreviewModal';
import { PopoutCellModal } from './components/PopoutCellModal';
import { DataUploadModal } from './components/DataUploadModal';
import { DiffReportModal } from './components/DiffReportModal';
import { SubmitModal } from './components/SubmitModal';
import { EmployeeDirectoryModal } from './components/EmployeeDirectoryModal';
import {
  SAMPLE_COLUMNS,
  UNIVERSAL_BASELINE_RULES,
  createSampleInboxTasks,
  createSampleProducts,
} from './data/sampleData';
import { getGuidelinesMetadata } from './db/guidelinesDb';
import { logoutSession, setAuthToken } from './services/authService';
import {
  fetchBackendStatus,
  loadPersistedSessionData,
  persistListingState,
  persistSeedBatch,
  persistTaskTag,
  prewarmGuidelinesForProducts,
  queryGuidelinesWithCache,
  resetPersistedSessionData,
} from './services/persistenceService';
import {
  canUploadDataAndBatch,
  canViewDiffReport,
  canViewEmployeeDirectory,
  makeFailureScopeKey,
  type ActiveQcStage,
  type AppScreen,
  type AuthUser,
  type CellChange,
  type FailChange,
  type GuidelineRule,
  type GuidelinesMetadata,
  type HistoryBatch,
  type ImagePreviewState,
  type InboxTask,
  type PopoutCellState,
  type ProductRecord,
  type QcTab,
  type SeedBatchOptions,
  type SeedColumn,
} from './types/nemo';
import { rebatchProductsIntoTasks } from './utils/fileParsers';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mergeWithUniversalRules(matched: GuidelineRule[]): GuidelineRule[] {
  const seen = new Set(matched.map((r) => r.guideline_title.trim().toLowerCase()));
  const prefix = UNIVERSAL_BASELINE_RULES.filter(
    (u) => !seen.has(u.guideline_title.trim().toLowerCase())
  );
  return [...prefix, ...matched];
}

function areFailuresEqual(
  a: Record<string, Record<string, boolean>>,
  b: Record<string, Record<string, boolean>>
): boolean {
  const allScopes = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const scope of allScopes) {
    const mapA = a[scope] ?? {};
    const mapB = b[scope] ?? {};
    const allCols = new Set([...Object.keys(mapA), ...Object.keys(mapB)]);
    for (const col of allCols) {
      if (Boolean(mapA[col]) !== Boolean(mapB[col])) return false;
    }
  }
  return true;
}

function cloneFailures(
  src: Record<string, Record<string, boolean>>
): Record<string, Record<string, boolean>> {
  const out: Record<string, Record<string, boolean>> = {};
  for (const [scope, cols] of Object.entries(src)) {
    out[scope] = { ...cols };
  }
  return out;
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('login');
  const [sessionStage, setSessionStage] = useState<ActiveQcStage>('Step1 QC');
  const [activeTab, setActiveTab] = useState<QcTab>('Step1 QC');
  const [columns, setColumns] = useState<SeedColumn[]>(SAMPLE_COLUMNS);
  const [inboxTasks, setInboxTasks] = useState<InboxTask[]>(() => createSampleInboxTasks());
  const [activeTaskId, setActiveTaskId] = useState<string | null>('TASK-EAR-01');
  const [products, setProducts] = useState<ProductRecord[]>(() => createSampleProducts());
  const [activeProductId, setActiveProductId] = useState<string | null>('ERGHRWDFDEKN8H3X');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [seedInfo, setSeedInfo] = useState({
    fileName: 'Built-in Sample (Earring & Jeans)',
    productCount: 4,
    columnCount: SAMPLE_COLUMNS.length,
  });
  const [batchOptions, setBatchOptions] = useState<SeedBatchOptions>({
    listingsPerTask: 10,
    groupByVertical: false,
  });

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [lastEmail, setLastEmail] = useState('');

  const [undoStack, setUndoStack] = useState<HistoryBatch[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryBatch[]>([]);

  const [exactHighlight, setExactHighlight] = useState(true);
  const [partialReplace, setPartialReplace] = useState(false);
  const [attributeFilter, setAttributeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [showOriginalPreview, setShowOriginalPreview] = useState(false);

  const [guidelinesMeta, setGuidelinesMeta] = useState<GuidelinesMetadata | null>(null);
  const [rules, setRules] = useState<GuidelineRule[]>([]);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [activeRuleTitle, setActiveRuleTitle] = useState<string | null>(null);
  const [visitedRuleKeys, setVisitedRuleKeys] = useState<Set<string>>(new Set());

  const [imagePreview, setImagePreview] = useState<ImagePreviewState | null>(null);
  const [popoutCell, setPopoutCell] = useState<PopoutCellState | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isTabHidden, setIsTabHidden] = useState(
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false
  );
  const [isIdlePaused, setIsIdlePaused] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    getGuidelinesMetadata()
      .then((meta) => {
        if (meta) setGuidelinesMeta(meta);
      })
      .catch(() => {
        // Ignore IndexedDB unavailability
      });
  }, []);

  const latestProductsRef = useRef<ProductRecord[]>(products);
  latestProductsRef.current = products;
  const dirtyListingIdsRef = useRef<Set<string>>(new Set());

  const flushDirtyListings = useCallback(() => {
    const ids = Array.from(dirtyListingIdsRef.current);
    if (ids.length === 0) return;
    dirtyListingIdsRef.current.clear();
    const map = new Map(latestProductsRef.current.map((p) => [p.id, p]));
    for (const id of ids) {
      const prod = map.get(id);
      if (prod) {
        void persistListingState(prod);
      }
    }
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      flushDirtyListings();
    }, 1500);
    return () => window.clearInterval(id);
  }, [flushDirtyListings]);

  const taskProducts = useMemo(() => {
    if (!activeTaskId) return products;
    return products.filter((p) => p.taskId === activeTaskId);
  }, [products, activeTaskId]);

  const activeCount = useMemo(
    () => taskProducts.filter((p) => !p.completed).length,
    [taskProducts]
  );
  const completedCount = useMemo(
    () => taskProducts.filter((p) => p.completed).length,
    [taskProducts]
  );

  const productsInStep = useMemo(() => {
    if (activeTab === 'Completed') {
      return taskProducts.filter((p) => p.completed);
    }
    return taskProducts.filter((p) => !p.completed);
  }, [taskProducts, activeTab]);

  useEffect(() => {
    if (productsInStep.length === 0) {
      setActiveProductId(null);
      return;
    }
    if (!activeProductId || !productsInStep.some((p) => p.id === activeProductId)) {
      setActiveProductId(productsInStep[0].id);
    }
  }, [productsInStep, activeProductId]);

  const activeProduct = useMemo(
    () => productsInStep.find((p) => p.id === activeProductId) ?? null,
    [productsInStep, activeProductId]
  );

  // Track tab visibility & idle state for clean APT pausing
  useEffect(() => {
    const markActive = () => {
      lastActivityRef.current = Date.now();
      setIsIdlePaused(false);
    };
    const onVisibility = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
      if (document.visibilityState === 'visible') markActive();
    };
    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('mousemove', markActive, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('mousemove', markActive);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const isAptPaused =
    screen !== 'workspace' ||
    !activeProduct ||
    activeProduct.completed ||
    activeTab === 'Completed' ||
    uploadOpen ||
    diffOpen ||
    submitOpen ||
    Boolean(imagePreview) ||
    Boolean(popoutCell) ||
    isTabHidden ||
    isIdlePaused;

  useEffect(() => {
    if (isAptPaused || !activeProduct?.id) return;
    const targetId = activeProduct.id;
    const intervalId = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current > 60000) {
        setIsIdlePaused(true);
        return;
      }
      dirtyListingIdsRef.current.add(targetId);
      setProducts((prev) =>
        prev.map((p) => (p.id === targetId ? { ...p, aptSeconds: p.aptSeconds + 1 } : p))
      );
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isAptPaused, activeProduct?.id]);

  const handleSelectRule = useCallback(
    (ruleTitle: string | null) => {
      setActiveRuleTitle(ruleTitle);
      if (ruleTitle && activeProduct) {
        const effectiveStage: ActiveQcStage =
          activeTab === 'Completed' ? activeProduct.lastStep : sessionStage;
        const scopeKey = makeFailureScopeKey(effectiveStage, ruleTitle);
        const visitKey = `${activeProduct.id}::${scopeKey}`;
        setVisitedRuleKeys((prev) => {
          if (prev.has(visitKey)) return prev;
          const next = new Set(prev);
          next.add(visitKey);
          return next;
        });
      }
    },
    [activeProduct, activeTab, sessionStage]
  );

  const targetActionProducts = useMemo(() => {
    const checkedInStep = productsInStep.filter((p) => checkedIds.has(p.id));
    if (checkedInStep.length > 0) return checkedInStep;
    return activeProduct ? [activeProduct] : [];
  }, [productsInStep, checkedIds, activeProduct]);

  useEffect(() => {
    let cancelled = false;

    async function loadRules() {
      if (!activeProduct) {
        setRules([]);
        return;
      }

      const vertical = activeProduct.vertical;
      const lookupStage = activeTab === 'Completed' ? activeProduct.lastStep : sessionStage;
      const hasIndexedDbGuidelines = Boolean(guidelinesMeta && guidelinesMeta.totalCount > 0);
      setRulesLoading(true);
      try {
        const matched = await queryGuidelinesWithCache(
          vertical,
          lookupStage,
          hasIndexedDbGuidelines
        );
        if (!cancelled) setRules(mergeWithUniversalRules(matched));
      } catch {
        if (!cancelled) setRules(mergeWithUniversalRules([]));
      } finally {
        if (!cancelled) setRulesLoading(false);
      }
    }

    loadRules();
    return () => {
      cancelled = true;
    };
  }, [activeProduct?.vertical, activeProduct?.id, sessionStage, activeTab, guidelinesMeta]);

  const visibleColumns = useMemo(() => {
    if (attributeFilter === 'ALL') return columns;
    if (attributeFilter.startsWith('CAT:')) {
      const targetCat = attributeFilter.slice(4);
      return columns.filter((c) => {
        if (targetCat === 'Info') return c.category === 'Info' || c.category === 'Image';
        return c.category === targetCat || c.isImage;
      });
    }
    if (attributeFilter.startsWith('COL:')) {
      const targetKey = attributeFilter.slice(4);
      return columns.filter((c) => c.key === targetKey || c.isImage);
    }
    return columns;
  }, [columns, attributeFilter]);

  const applyHistoryBatch = useCallback(
    (label: string, changes: CellChange[], failChanges: FailChange[] = []) => {
      const validEdits = changes.filter((c) => c.previousValue !== c.nextValue);
      const validFails = failChanges.filter((f) => f.previousFailed !== f.nextFailed);
      if (validEdits.length === 0 && validFails.length === 0) return;

      setProducts((prev) =>
        prev.map((prod) => {
          const prodEdits = validEdits.filter((c) => c.productId === prod.id);
          const prodFails = validFails.filter((f) => f.productId === prod.id);
          if (prodEdits.length === 0 && prodFails.length === 0) return prod;
          dirtyListingIdsRef.current.add(prod.id);

          const nextValues = { ...prod.currentValues };
          for (const ch of prodEdits) {
            nextValues[ch.columnKey] = ch.nextValue;
          }

          const nextFailures = cloneFailures(prod.failuresByScope);
          for (const f of prodFails) {
            if (!nextFailures[f.scopeKey]) nextFailures[f.scopeKey] = {};
            if (f.nextFailed) {
              nextFailures[f.scopeKey][f.columnKey] = true;
            } else {
              delete nextFailures[f.scopeKey][f.columnKey];
            }
          }

          return {
            ...prod,
            currentValues: nextValues,
            failuresByScope: nextFailures,
          };
        })
      );

      setUndoStack((prev) => [
        ...prev.slice(-99),
        { label, changes: validEdits, failChanges: validFails },
      ]);
      setRedoStack([]);
    },
    []
  );

  const handleCellChange = useCallback(
    (productId: string, columnKey: string, nextValue: string) => {
      const target = products.find((p) => p.id === productId);
      if (!target) return;
      const previousValue = target.currentValues[columnKey] ?? '';
      if (previousValue === nextValue) return;
      applyHistoryBatch(`Edit ${columnKey}`, [
        { productId, columnKey, previousValue, nextValue },
      ]);
    },
    [products, applyHistoryBatch]
  );

  const handleToggleCellFail = useCallback(
    (productId: string, columnKey: string) => {
      const target = products.find((p) => p.id === productId);
      if (!target || target.completed || !activeRuleTitle) return;
      const scopeKey = makeFailureScopeKey(sessionStage, activeRuleTitle);
      const previousFailed = Boolean(target.failuresByScope[scopeKey]?.[columnKey]);
      const nextFailed = !previousFailed;
      const wasMlFlagged = Boolean(target.mlFlagsByScope[scopeKey]?.[columnKey]);

      applyHistoryBatch(
        nextFailed ? `Fail ${columnKey}` : `Pass ${columnKey}`,
        [],
        [{ productId, scopeKey, columnKey, previousFailed, nextFailed }]
      );

      if (wasMlFlagged) {
        showToast(
          nextFailed
            ? `Re-flagged ML issue on ${columnKey}.`
            : `Cleared ML false positive on ${columnKey}.`
        );
      }
    },
    [products, activeRuleTitle, sessionStage, applyHistoryBatch, showToast]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setProducts((currProducts) =>
        currProducts.map((prod) => {
          const prodEdits = last.changes.filter((c) => c.productId === prod.id);
          const prodFails = (last.failChanges ?? []).filter((f) => f.productId === prod.id);
          if (prodEdits.length === 0 && prodFails.length === 0) return prod;
          dirtyListingIdsRef.current.add(prod.id);

          const nextValues = { ...prod.currentValues };
          for (let i = prodEdits.length - 1; i >= 0; i--) {
            nextValues[prodEdits[i].columnKey] = prodEdits[i].previousValue;
          }

          const nextFailures = cloneFailures(prod.failuresByScope);
          for (let i = prodFails.length - 1; i >= 0; i--) {
            const f = prodFails[i];
            if (!nextFailures[f.scopeKey]) nextFailures[f.scopeKey] = {};
            if (f.previousFailed) {
              nextFailures[f.scopeKey][f.columnKey] = true;
            } else {
              delete nextFailures[f.scopeKey][f.columnKey];
            }
          }

          return {
            ...prod,
            currentValues: nextValues,
            failuresByScope: nextFailures,
          };
        })
      );
      setRedoStack((r) => [...r, last]);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setProducts((currProducts) =>
        currProducts.map((prod) => {
          const prodEdits = last.changes.filter((c) => c.productId === prod.id);
          const prodFails = (last.failChanges ?? []).filter((f) => f.productId === prod.id);
          if (prodEdits.length === 0 && prodFails.length === 0) return prod;
          dirtyListingIdsRef.current.add(prod.id);

          const nextValues = { ...prod.currentValues };
          for (const ch of prodEdits) {
            nextValues[ch.columnKey] = ch.nextValue;
          }

          const nextFailures = cloneFailures(prod.failuresByScope);
          for (const f of prodFails) {
            if (!nextFailures[f.scopeKey]) nextFailures[f.scopeKey] = {};
            if (f.nextFailed) {
              nextFailures[f.scopeKey][f.columnKey] = true;
            } else {
              delete nextFailures[f.scopeKey][f.columnKey];
            }
          }

          return {
            ...prod,
            currentValues: nextValues,
            failuresByScope: nextFailures,
          };
        })
      );
      setUndoStack((u) => [...u, last]);
      return prev.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (
          e.key.toLowerCase() === 'y' ||
          (e.key.toLowerCase() === 'z' && e.shiftKey)
        ) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const searchMatchCount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return 0;
    let count = 0;
    for (const prod of productsInStep) {
      for (const col of visibleColumns) {
        if (!col.editable) continue;
        const val = (prod.currentValues[col.key] ?? '').toLowerCase();
        const isMatch = exactHighlight ? val === q : val.includes(q);
        if (isMatch) count++;
      }
    }
    return count;
  }, [productsInStep, visibleColumns, searchQuery, exactHighlight]);

  const handleExecuteReplace = () => {
    const q = searchQuery.trim();
    if (!q || activeTab === 'Completed') return;

    const qLower = q.toLowerCase();
    const regex = new RegExp(escapeRegExp(q), 'gi');
    const changes: CellChange[] = [];

    for (const prod of productsInStep) {
      for (const col of visibleColumns) {
        if (!col.editable) continue;
        const prevVal = prod.currentValues[col.key] ?? '';
        const prevLower = prevVal.toLowerCase();
        const isMatch = exactHighlight ? prevLower === qLower : prevLower.includes(qLower);
        if (!isMatch) continue;

        const nextVal = partialReplace ? prevVal.replace(regex, replaceQuery) : replaceQuery;
        if (nextVal !== prevVal) {
          changes.push({
            productId: prod.id,
            columnKey: col.key,
            previousValue: prevVal,
            nextValue: nextVal,
          });
        }
      }
    }

    if (changes.length > 0) {
      applyHistoryBatch(`Replace "${q}"`, changes);
      showToast(`Replaced ${changes.length} attribute ${changes.length === 1 ? 'cell' : 'cells'}.`);
    }
  };

  const hasUnsavedChanges = useMemo(() => {
    if (!activeProduct) return false;
    const valuesDirty = columns.some(
      (c) =>
        c.editable &&
        (activeProduct.currentValues[c.key] ?? '') !==
          (activeProduct.savedValues[c.key] ?? '')
    );
    const failsDirty = !areFailuresEqual(
      activeProduct.failuresByScope,
      activeProduct.savedFailuresByScope
    );
    return valuesDirty || failsDirty;
  }, [activeProduct, columns]);

  const hasAnyModificationsOrFailures = useMemo(() => {
    if (!activeProduct) return false;
    const valuesChanged = columns.some(
      (c) =>
        c.editable &&
        (activeProduct.currentValues[c.key] ?? '') !==
          (activeProduct.originalValues[c.key] ?? '')
    );
    const failuresChangedFromInitial = !areFailuresEqual(
      activeProduct.failuresByScope,
      activeProduct.mlFlagsByScope
    );
    return valuesChanged || failuresChangedFromInitial;
  }, [activeProduct, columns]);

  // PASS ALL: clears failed highlights under active guideline on target rows
  const handlePassAll = () => {
    if (targetActionProducts.length === 0) return;
    const guidelineTitle = activeRuleTitle || rules[0]?.guideline_title || 'Universal guideline';
    const scopeKey = makeFailureScopeKey(sessionStage, guidelineTitle);
    const failChanges: FailChange[] = [];

    for (const prod of targetActionProducts) {
      const colMap = prod.failuresByScope[scopeKey] ?? {};
      for (const [colKey, isFailed] of Object.entries(colMap)) {
        if (isFailed) {
          failChanges.push({
            productId: prod.id,
            scopeKey,
            columnKey: colKey,
            previousFailed: true,
            nextFailed: false,
          });
        }
      }
    }

    if (failChanges.length > 0) {
      applyHistoryBatch('PASS ALL', [], failChanges);
      showToast(`Cleared ${failChanges.length} failed highlights under "${guidelineTitle}".`);
    } else {
      showToast(`No failed cells under "${guidelineTitle}".`);
    }
  };

  // FAIL ALL: marks all editable attribute cells (excluding Comments) failed under active guideline
  const handleFailAll = () => {
    if (targetActionProducts.length === 0) return;
    const guidelineTitle = activeRuleTitle || rules[0]?.guideline_title || 'Universal guideline';
    const scopeKey = makeFailureScopeKey(sessionStage, guidelineTitle);
    const failChanges: FailChange[] = [];

    for (const prod of targetActionProducts) {
      const colMap = prod.failuresByScope[scopeKey] ?? {};
      for (const col of columns) {
        if (!col.editable || col.isComments) continue;
        if (!colMap[col.key]) {
          failChanges.push({
            productId: prod.id,
            scopeKey,
            columnKey: col.key,
            previousFailed: false,
            nextFailed: true,
          });
        }
      }
    }

    if (failChanges.length > 0) {
      applyHistoryBatch('FAIL ALL', [], failChanges);
      showToast(`Marked ${failChanges.length} attributes failed under "${guidelineTitle}".`);
    }
  };

  // RESET: resets edits and failures on active product back to initial seller values & ML pre-flags
  const handleResetItem = () => {
    if (!activeProduct) return;
    const changes: CellChange[] = [];
    for (const col of columns) {
      if (!col.editable) continue;
      const prev = activeProduct.currentValues[col.key] ?? '';
      const orig = activeProduct.originalValues[col.key] ?? '';
      if (prev !== orig) {
        changes.push({
          productId: activeProduct.id,
          columnKey: col.key,
          previousValue: prev,
          nextValue: orig,
        });
      }
    }

    const failChanges: FailChange[] = [];
    const allScopes = new Set([
      ...Object.keys(activeProduct.failuresByScope),
      ...Object.keys(activeProduct.mlFlagsByScope),
    ]);
    for (const scopeKey of allScopes) {
      const currMap = activeProduct.failuresByScope[scopeKey] ?? {};
      const mlMap = activeProduct.mlFlagsByScope[scopeKey] ?? {};
      const allCols = new Set([...Object.keys(currMap), ...Object.keys(mlMap)]);
      for (const colKey of allCols) {
        const prevFailed = Boolean(currMap[colKey]);
        const initialFailed = Boolean(mlMap[colKey]);
        if (prevFailed !== initialFailed) {
          failChanges.push({
            productId: activeProduct.id,
            scopeKey,
            columnKey: colKey,
            previousFailed: prevFailed,
            nextFailed: initialFailed,
          });
        }
      }
    }

    if (changes.length > 0 || failChanges.length > 0) {
      applyHistoryBatch('Reset Item', changes, failChanges);
      showToast(`Reset ${activeProduct.id} edits and failures to initial state.`);
    }
  };

  const handleSaveDraft = () => {
    if (!activeProduct) return;
    const updatedProduct: ProductRecord = {
      ...activeProduct,
      savedValues: { ...activeProduct.currentValues },
      savedFailuresByScope: cloneFailures(activeProduct.failuresByScope),
    };
    setProducts((prev) =>
      prev.map((p) => (p.id === activeProduct.id ? updatedProduct : p))
    );
    dirtyListingIdsRef.current.delete(activeProduct.id);
    void persistListingState(updatedProduct);
    showToast(`Saved draft progress for ${activeProduct.id}.`);
  };

  const handleCancelAction = () => {
    if (!activeProduct) return;

    if (activeTab === 'Completed') {
      const reopened: ProductRecord = { ...activeProduct, completed: false };
      setProducts((prev) =>
        prev.map((p) => (p.id === activeProduct.id ? reopened : p))
      );
      dirtyListingIdsRef.current.delete(activeProduct.id);
      void persistListingState(reopened);
      showToast(`Cancelled completion for ${activeProduct.id} — returned to ${sessionStage}.`);
      return;
    }

    const changes: CellChange[] = [];
    for (const col of columns) {
      if (!col.editable) continue;
      const prev = activeProduct.currentValues[col.key] ?? '';
      const saved = activeProduct.savedValues[col.key] ?? '';
      if (prev !== saved) {
        changes.push({
          productId: activeProduct.id,
          columnKey: col.key,
          previousValue: prev,
          nextValue: saved,
        });
      }
    }

    const failChanges: FailChange[] = [];
    const allScopes = new Set([
      ...Object.keys(activeProduct.failuresByScope),
      ...Object.keys(activeProduct.savedFailuresByScope),
    ]);
    for (const scopeKey of allScopes) {
      const currMap = activeProduct.failuresByScope[scopeKey] ?? {};
      const savedMap = activeProduct.savedFailuresByScope[scopeKey] ?? {};
      const allCols = new Set([...Object.keys(currMap), ...Object.keys(savedMap)]);
      for (const colKey of allCols) {
        const prevFailed = Boolean(currMap[colKey]);
        const savedFailed = Boolean(savedMap[colKey]);
        if (prevFailed !== savedFailed) {
          failChanges.push({
            productId: activeProduct.id,
            scopeKey,
            columnKey: colKey,
            previousFailed: prevFailed,
            nextFailed: savedFailed,
          });
        }
      }
    }

    if (changes.length > 0 || failChanges.length > 0) {
      applyHistoryBatch('Cancel Unsaved Changes', changes, failChanges);
      showToast(`Discarded unsaved changes for ${activeProduct.id}.`);
    }
  };

  const handleConfirmSubmit = (selectedGuideline: string) => {
    if (targetActionProducts.length === 0) return;
    const targetIds = new Set(targetActionProducts.map((p) => p.id));
    const timestamp = new Date().toISOString();

    const updatedList: ProductRecord[] = [];
    setProducts((prev) =>
      prev.map((p) => {
        if (!targetIds.has(p.id)) return p;
        const nextProd: ProductRecord = {
          ...p,
          completed: true,
          lastStep: sessionStage,
          savedValues: { ...p.currentValues },
          savedFailuresByScope: cloneFailures(p.failuresByScope),
          submittedAt: timestamp,
          submittedFailedGuideline: selectedGuideline || undefined,
        };
        updatedList.push(nextProd);
        return nextProd;
      })
    );
    for (const prod of updatedList) {
      dirtyListingIdsRef.current.delete(prod.id);
      void persistListingState(prod);
    }

    setCheckedIds((prev) => {
      const next = new Set(prev);
      for (const id of targetIds) next.delete(id);
      return next;
    });

    setSubmitOpen(false);
    showToast(
      `Submitted ${targetIds.size === 1 ? targetActionProducts[0].id : `${targetIds.size} items`} to Completed.`
    );
  };

  const handleToggleRowChecked = (productId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const handleToggleAllChecked = () => {
    const allChecked =
      productsInStep.length > 0 && productsInStep.every((p) => checkedIds.has(p.id));
    if (allChecked) {
      setCheckedIds((prev) => {
        const next = new Set(prev);
        for (const p of productsInStep) next.delete(p.id);
        return next;
      });
    } else {
      setCheckedIds((prev) => {
        const next = new Set(prev);
        for (const p of productsInStep) next.add(p.id);
        return next;
      });
    }
  };

  const handlePreviewImages = (productId: string, clickedColKey: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const imageCols = columns.filter((c) => c.isImage && prod.currentValues[c.key]);
    if (imageCols.length === 0) return;

    const images = imageCols.map((c) => ({
      label: c.name,
      url: prod.currentValues[c.key],
    }));
    const activeIndex = Math.max(
      0,
      imageCols.findIndex((c) => c.key === clickedColKey)
    );
    setImagePreview({ productId, images, activeIndex });
  };

  const totalActionCount = useMemo(() => {
    let count = 0;
    for (const p of products) {
      for (const c of columns) {
        if (c.editable && (p.currentValues[c.key] ?? '') !== (p.originalValues[c.key] ?? '')) {
          count++;
        }
      }
      const allScopes = new Set([
        ...Object.keys(p.failuresByScope),
        ...Object.keys(p.mlFlagsByScope),
      ]);
      for (const scopeKey of allScopes) {
        const failMap = p.failuresByScope[scopeKey] ?? {};
        const mlMap = p.mlFlagsByScope[scopeKey] ?? {};
        const allCols = new Set([...Object.keys(failMap), ...Object.keys(mlMap)]);
        for (const colKey of allCols) {
          if (failMap[colKey] || mlMap[colKey]) count++;
        }
      }
    }
    return count;
  }, [products, columns]);

  const handleSeedLoaded = (
    newColumns: SeedColumn[],
    newProducts: ProductRecord[],
    newTasks: InboxTask[],
    fileName: string
  ) => {
    setColumns(newColumns);
    setProducts(newProducts);
    setInboxTasks(newTasks);
    setActiveTaskId(newTasks[0]?.id ?? null);
    const nextStage = newTasks[0]?.defaultStage ?? sessionStage;
    setActiveTab(nextStage);
    if (newTasks[0]?.defaultStage) {
      setSessionStage(newTasks[0].defaultStage);
    }
    setActiveProductId(newProducts[0]?.id ?? null);
    setActiveRuleTitle(null);
    setVisitedRuleKeys(new Set());
    setCheckedIds(new Set());
    setUndoStack([]);
    setRedoStack([]);
    setAttributeFilter('ALL');
    setShowOriginalPreview(false);
    setSeedInfo({
      fileName,
      productCount: newProducts.length,
      columnCount: newColumns.length,
    });

    const hasIdbGuidelines = Boolean(guidelinesMeta && guidelinesMeta.totalCount > 0);
    void persistSeedBatch(newColumns, newProducts, newTasks, fileName).then((target) => {
      showToast(
        `Saved ${newProducts.length} listings across ${newTasks.length} INBOX tasks (${target === 'supabase' ? 'Supabase' : 'IndexedDB'}).`
      );
    });
    void prewarmGuidelinesForProducts(newProducts, nextStage, hasIdbGuidelines);
  };

  const handleResetSampleData = () => {
    const sampleProds = createSampleProducts();
    const sampleTasks = createSampleInboxTasks();
    setColumns(SAMPLE_COLUMNS);
    setProducts(sampleProds);
    setInboxTasks(sampleTasks);
    setActiveTaskId(sampleTasks[0]?.id ?? null);
    setSessionStage('Step1 QC');
    setActiveTab('Step1 QC');
    setActiveProductId(sampleProds[0]?.id ?? null);
    setActiveRuleTitle(null);
    setVisitedRuleKeys(new Set());
    setCheckedIds(new Set());
    setUndoStack([]);
    setRedoStack([]);
    setAttributeFilter('ALL');
    setShowOriginalPreview(false);
    setSeedInfo({
      fileName: 'Built-in Sample (Earring & Jeans)',
      productCount: sampleProds.length,
      columnCount: SAMPLE_COLUMNS.length,
    });
    dirtyListingIdsRef.current.clear();
    void resetPersistedSessionData();
    showToast('Restored built-in sample dataset (earring & jeans).');
  };

  const handleLoginSuccess = (user: AuthUser, token: string) => {
    setAuthToken(token);
    setCurrentUser(user);
    setLastEmail(user.email);
    setScreen('inbox');
    showToast(`Signed in as ${user.fullName} (${user.role}).`);

    void fetchBackendStatus(true).then(() =>
      loadPersistedSessionData()
        .then((session) => {
          if (
            session.source !== 'none' &&
            session.columns &&
            session.tasks &&
            session.listings
          ) {
            setColumns(session.columns);
            setInboxTasks(session.tasks);
            setProducts(session.listings);
            setActiveTaskId(session.tasks[0]?.id ?? null);
            setActiveProductId(session.listings[0]?.id ?? null);
            setSeedInfo({
              fileName: session.fileName ?? 'Saved Workspace',
              productCount: session.listings.length,
              columnCount: session.columns.length,
            });
          }
        })
        .catch(() => {
          // Keep built-in sample data
        })
    );
  };

  const handleLogout = () => {
    flushDirtyListings();
    void logoutSession();
    setAuthToken(null);
    setCurrentUser(null);
    setUploadOpen(false);
    setDiffOpen(false);
    setDirectoryOpen(false);
    setSubmitOpen(false);
    setImagePreview(null);
    setPopoutCell(null);
    setScreen('login');
  };

  const handleStartTask = (task: InboxTask) => {
    const taskProds = products.filter((p) => p.taskId === task.id);
    const firstActive = taskProds.find((p) => !p.completed) ?? taskProds[0] ?? null;
    setActiveTaskId(task.id);
    setSessionStage(task.defaultStage);
    setActiveTab(
      taskProds.length > 0 && taskProds.every((p) => p.completed)
        ? 'Completed'
        : task.defaultStage
    );
    setActiveProductId(firstActive?.id ?? null);
    setActiveRuleTitle(null);
    setCheckedIds(new Set());
    setAttributeFilter('ALL');
    setShowOriginalPreview(false);
    lastActivityRef.current = Date.now();
    setIsIdlePaused(false);
    setScreen('workspace');
  };

  const handleBackToInbox = () => {
    flushDirtyListings();
    setShowOriginalPreview(false);
    setCheckedIds(new Set());
    setScreen('inbox');
  };

  const handleAddTagToTasks = (taskIds: string[], tag: string) => {
    if (taskIds.length === 0) {
      showToast('Check one or more INBOX tasks before clicking ADD TAG.');
      return;
    }
    const idSet = new Set(taskIds);
    setInboxTasks((prev) =>
      prev.map((t) => (idSet.has(t.id) ? { ...t, tag } : t))
    );
    for (const tid of taskIds) {
      void persistTaskTag(tid, tag);
    }
    showToast(`Applied tag "${tag}" to ${taskIds.length} task${taskIds.length === 1 ? '' : 's'}.`);
  };

  const handleApplyBatchOptions = (nextOpts: SeedBatchOptions) => {
    setBatchOptions(nextOpts);
    if (products.length === 0) return;
    const { products: rebatchedProducts, tasks: rebatchedTasks } = rebatchProductsIntoTasks(
      products,
      inboxTasks,
      nextOpts
    );
    setProducts(rebatchedProducts);
    setInboxTasks(rebatchedTasks);
    setActiveTaskId(rebatchedTasks[0]?.id ?? null);
    setActiveProductId(rebatchedProducts[0]?.id ?? null);
    void persistSeedBatch(columns, rebatchedProducts, rebatchedTasks, seedInfo.fileName);
    showToast(
      `Split ${rebatchedProducts.length} listings into ${rebatchedTasks.length} INBOX task${rebatchedTasks.length === 1 ? '' : 's'}.`
    );
  };

  const popoutProduct = popoutCell
    ? products.find((p) => p.id === popoutCell.productId) ?? null
    : null;
  const popoutScopeKey = activeRuleTitle
    ? makeFailureScopeKey(sessionStage, activeRuleTitle)
    : '';
  const popoutIsFailed =
    popoutCell && popoutProduct && popoutScopeKey
      ? Boolean(popoutProduct.failuresByScope[popoutScopeKey]?.[popoutCell.column.key])
      : false;

  const openUploadIfAllowed = () => {
    if (currentUser && canUploadDataAndBatch(currentUser.role)) {
      setUploadOpen(true);
    }
  };

  const openDiffIfAllowed = () => {
    if (currentUser && canViewDiffReport(currentUser.role)) {
      setDiffOpen(true);
    }
  };

  const openDirectoryIfAllowed = () => {
    if (currentUser && canViewEmployeeDirectory(currentUser.role)) {
      setDirectoryOpen(true);
    }
  };

  return (
    <>
      {screen === 'login' || !currentUser ? (
        <LoginScreen initialEmail={lastEmail} onLoginSuccess={handleLoginSuccess} />
      ) : screen === 'inbox' ? (
        <InboxPage
          tasks={inboxTasks}
          products={products}
          currentUser={currentUser}
          batchOptions={batchOptions}
          onApplyBatchOptions={(nextOpts) => {
            if (canUploadDataAndBatch(currentUser.role)) {
              handleApplyBatchOptions(nextOpts);
            }
          }}
          onStartTask={handleStartTask}
          onAddTagToTasks={handleAddTagToTasks}
          onOpenUpload={openUploadIfAllowed}
          onOpenDiffReport={openDiffIfAllowed}
          onOpenEmployeeDirectory={openDirectoryIfAllowed}
          onLogout={handleLogout}
          actionCount={totalActionCount}
        />
      ) : (
        <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#f7f8fa] text-slate-900">
          <TopBar
            sessionStage={sessionStage}
            onChangeSessionStage={(stage) => {
              setSessionStage(stage);
              if (activeTab !== 'Completed') {
                setActiveTab(stage);
              }
              setShowOriginalPreview(false);
            }}
            activeTab={activeTab}
            onSelectTab={(tab) => {
              setActiveTab(tab);
              setShowOriginalPreview(false);
            }}
            activeCount={activeCount}
            completedCount={completedCount}
            currentUser={currentUser}
            onOpenUpload={openUploadIfAllowed}
            onOpenDiffReport={openDiffIfAllowed}
            onOpenEmployeeDirectory={openDirectoryIfAllowed}
            onBackToInbox={handleBackToInbox}
            onLogout={handleLogout}
            actionCount={totalActionCount}
            activeAptSeconds={activeProduct?.aptSeconds ?? 0}
            isAptPaused={isAptPaused}
          />

          {/* Main Split Workspace */}
          <main className="flex-1 min-h-0 px-3 pt-3 pb-16 flex flex-col lg:flex-row gap-3 overflow-hidden">
            <LeftSidebar
              activeProduct={activeProduct}
              sessionStage={sessionStage}
              activeTab={activeTab}
              rules={rules}
              rulesLoading={rulesLoading}
              guidelinesMeta={guidelinesMeta}
              activeRuleTitle={activeRuleTitle}
              visitedRuleKeys={visitedRuleKeys}
              onSelectRule={handleSelectRule}
            />

            <div className="flex-1 min-w-0 min-h-0 flex flex-col">
              <QcGrid
                toolbar={
                  <WorkspaceToolbar
                    canUndo={undoStack.length > 0}
                    canRedo={redoStack.length > 0}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    exactHighlight={exactHighlight}
                    onToggleExactHighlight={() => setExactHighlight((v) => !v)}
                    partialReplace={partialReplace}
                    onTogglePartialReplace={() => setPartialReplace((v) => !v)}
                    attributeFilter={attributeFilter}
                    onChangeAttributeFilter={setAttributeFilter}
                    columns={columns}
                    searchQuery={searchQuery}
                    onChangeSearchQuery={setSearchQuery}
                    replaceQuery={replaceQuery}
                    onChangeReplaceQuery={setReplaceQuery}
                    onExecuteReplace={handleExecuteReplace}
                    matchCount={searchMatchCount}
                  />
                }
                columns={visibleColumns}
                productsInStep={productsInStep}
                activeProductId={activeProduct?.id ?? null}
                sessionStage={sessionStage}
                activeTab={activeTab}
                activeRuleTitle={activeRuleTitle}
                checkedIds={checkedIds}
                onToggleRowChecked={handleToggleRowChecked}
                onToggleAllChecked={handleToggleAllChecked}
                onSelectProduct={(id) => setActiveProductId(id)}
                onCellChange={handleCellChange}
                onToggleCellFail={handleToggleCellFail}
                onPopoutCell={(productId, column) => setPopoutCell({ productId, column })}
                onPreviewImages={handlePreviewImages}
                searchQuery={searchQuery}
                exactHighlight={exactHighlight}
                showOriginalPreview={showOriginalPreview}
                onToggleShowOriginalPreview={() => setShowOriginalPreview((v) => !v)}
                onPassAll={handlePassAll}
                onFailAll={handleFailAll}
                onResetItem={handleResetItem}
                onSaveDraft={handleSaveDraft}
                onCancelAction={handleCancelAction}
                onOpenSubmit={() => setSubmitOpen(true)}
                onJumpToSessionStage={() => setActiveTab(sessionStage)}
                hasUnsavedChanges={hasUnsavedChanges}
                hasAnyModificationsOrFailures={hasAnyModificationsOrFailures}
              />
            </div>
          </main>

          {/* Workspace-Only Modals */}
          <ImagePreviewModal
            preview={imagePreview}
            onClose={() => setImagePreview(null)}
            onSelectIndex={(idx) =>
              setImagePreview((prev) => (prev ? { ...prev, activeIndex: idx } : null))
            }
          />

          <PopoutCellModal
            popout={popoutCell}
            currentValue={
              popoutCell && popoutProduct
                ? popoutProduct.currentValues[popoutCell.column.key] ?? ''
                : ''
            }
            originalValue={
              popoutCell && popoutProduct
                ? popoutProduct.originalValues[popoutCell.column.key] ?? ''
                : ''
            }
            isFailed={popoutIsFailed}
            failedReason={popoutIsFailed ? (activeRuleTitle ?? undefined) : undefined}
            readOnly={activeTab === 'Completed' || showOriginalPreview || !popoutCell?.column.editable}
            onClose={() => setPopoutCell(null)}
            onSave={handleCellChange}
            onToggleFail={handleToggleCellFail}
          />

          <SubmitModal
            open={submitOpen}
            onClose={() => setSubmitOpen(false)}
            targetProducts={targetActionProducts}
            sessionStage={sessionStage}
            columns={columns}
            rules={rules}
            onConfirmSubmit={handleConfirmSubmit}
          />
        </div>
      )}

      {/* Role-Gated Session Modals */}
      {currentUser && canUploadDataAndBatch(currentUser.role) && (
        <DataUploadModal
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          guidelinesMeta={guidelinesMeta}
          onGuidelinesUpdated={setGuidelinesMeta}
          onSeedLoaded={handleSeedLoaded}
          onResetSampleData={handleResetSampleData}
          seedInfo={seedInfo}
          batchOptions={batchOptions}
          onChangeBatchOptions={setBatchOptions}
        />
      )}

      {currentUser && canViewDiffReport(currentUser.role) && (
        <DiffReportModal
          open={diffOpen}
          onClose={() => setDiffOpen(false)}
          products={products}
          columns={columns}
          sessionStage={sessionStage}
          traineeName={currentUser.fullName}
          traineeId={currentUser.email}
        />
      )}

      {currentUser && canViewEmployeeDirectory(currentUser.role) && (
        <EmployeeDirectoryModal
          open={directoryOpen}
          onClose={() => setDirectoryOpen(false)}
          currentUser={currentUser}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-24 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded shadow-lg border border-slate-700"
        >
          {toastMessage}
        </div>
      )}
    </>
  );
}
