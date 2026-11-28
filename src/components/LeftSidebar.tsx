import React, { useEffect } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  makeFailureScopeKey,
  type ActiveQcStage,
  type GuidelineRule,
  type GuidelinesMetadata,
  type ProductRecord,
  type QcTab,
} from '../types/nemo';

interface LeftSidebarProps {
  activeProduct: ProductRecord | null;
  sessionStage: ActiveQcStage;
  activeTab: QcTab;
  rules: GuidelineRule[];
  rulesLoading: boolean;
  guidelinesMeta: GuidelinesMetadata | null;
  activeRuleTitle: string | null;
  visitedRuleKeys: Set<string>;
  onSelectRule: (ruleTitle: string | null) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  activeProduct,
  sessionStage,
  activeTab,
  rules,
  rulesLoading,
  guidelinesMeta,
  activeRuleTitle,
  visitedRuleKeys,
  onSelectRule,
}) => {
  // Only clear activeRuleTitle if a previously selected rule no longer exists after stage/vertical change
  useEffect(() => {
    if (rulesLoading || activeRuleTitle === null) return;
    if (rules.length > 0 && !rules.some((r) => r.guideline_title === activeRuleTitle)) {
      onSelectRule(null);
    }
  }, [rules, rulesLoading, activeRuleTitle, onSelectRule]);

  const effectiveStage: ActiveQcStage =
    activeTab === 'Completed' ? activeProduct?.lastStep ?? sessionStage : activeTab;

  return (
    <aside className="w-full lg:w-[275px] xl:w-[290px] shrink-0 flex flex-col gap-3 min-h-0">
      {/* Top Card: Clean Colon-Aligned Metadata Panel */}
      <section className="bg-white border border-slate-300/90 rounded-[2px] shadow-[0_1px_3px_rgba(0,0,0,0.08)] flex flex-col shrink-0">
        {activeProduct ? (
          <div className="px-3.5 py-3 text-[12px] leading-[1.6] space-y-0.5">
            <div className="grid grid-cols-[78px_12px_1fr] items-baseline">
              <span className="font-semibold text-slate-900">Type</span>
              <span className="text-slate-700 font-semibold">:</span>
              <span className="text-slate-900 font-mono-tabular truncate">
                {activeProduct.type}
              </span>
            </div>

            <div className="grid grid-cols-[78px_12px_1fr] items-baseline">
              <span className="font-semibold text-slate-900">Namespace</span>
              <span className="text-slate-700 font-semibold">:</span>
              <span className="text-slate-800 truncate" title={activeProduct.namespace}>
                {activeProduct.namespace}
              </span>
            </div>

            <div className="grid grid-cols-[78px_12px_1fr] items-center">
              <span className="font-semibold text-slate-900">Vertical</span>
              <span className="text-slate-700 font-semibold">:</span>
              <div className="min-w-0">
                <span className="inline-block bg-[#8b00e8] text-white font-medium px-1.5 py-0.5 leading-none rounded-[2px] truncate max-w-full">
                  {activeProduct.vertical}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-[78px_12px_1fr] items-baseline">
              <span className="font-semibold text-slate-900">Tags</span>
              <span className="text-slate-700 font-semibold">:</span>
              <span className="text-slate-700 truncate" title={activeProduct.tags}>
                {activeProduct.tags}
              </span>
            </div>

            <div className="grid grid-cols-[78px_12px_1fr] items-baseline">
              <span className="font-semibold text-slate-900">Feed ID</span>
              <span className="text-slate-700 font-semibold">:</span>
              <span className="text-slate-800 font-mono-tabular truncate" title={activeProduct.feedId}>
                {activeProduct.feedId}
              </span>
            </div>

            <div className="grid grid-cols-[78px_12px_1fr] items-baseline">
              <span className="font-semibold text-slate-900">Seller ID</span>
              <span className="text-slate-700 font-semibold">:</span>
              <span className="text-slate-800 font-mono-tabular truncate" title={activeProduct.sellerId}>
                {activeProduct.sellerId}
              </span>
            </div>
          </div>
        ) : (
          <div className="p-4 text-xs text-slate-500 text-center">
            No product in {activeTab}.
          </div>
        )}
      </section>

      {/* Bottom Card: Rules List (Grey = unvisited, Green = visited, Red = active fail or ML pre-flag) */}
      <section className="bg-white border border-slate-300/90 rounded-[2px] shadow-[0_1px_3px_rgba(0,0,0,0.08)] flex flex-col flex-1 min-h-[260px] overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
          <h2 className="text-[13px] font-medium text-slate-600">Rules</h2>
          <span className="font-mono-tabular text-[11px] text-slate-400">
            {guidelinesMeta
              ? `${rules.length} · ${guidelinesMeta.totalCount.toLocaleString()} DB`
              : `${rules.length} rules`}
          </span>
        </div>

        <div className="overflow-y-auto divide-y divide-slate-200/70 flex-1">
          {rulesLoading ? (
            <div className="p-3.5 space-y-2">
              <div className="h-5 bg-slate-100 rounded animate-pulse" />
              <div className="h-5 bg-slate-100 rounded animate-pulse" />
              <div className="h-5 bg-slate-100 rounded animate-pulse" />
            </div>
          ) : !activeProduct ? (
            <div className="p-4 text-xs text-slate-400 text-center">
              Select a product row to view rules.
            </div>
          ) : rules.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 flex flex-col items-center text-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-slate-400" />
              <p>
                No rules found for{' '}
                <strong className="text-slate-700">{activeProduct.vertical}</strong> in{' '}
                <strong className="text-slate-700">{effectiveStage}</strong>.
              </p>
            </div>
          ) : (
            rules.map((rule, idx) => {
              const isSelected = rule.guideline_title === activeRuleTitle;
              const scopeKey = makeFailureScopeKey(effectiveStage, rule.guideline_title);
              const scopedFailures = activeProduct.failuresByScope[scopeKey] ?? {};
              const hasActiveFailOrMl = Object.values(scopedFailures).some(Boolean);
              const isVisited = visitedRuleKeys.has(`${activeProduct.id}::${scopeKey}`);

              const titleColorClass = hasActiveFailOrMl
                ? 'text-[#dc2626]'
                : isVisited
                  ? 'text-[#1b7a2f]'
                  : 'text-slate-700';

              return (
                <div key={`${rule.guideline_title}-${idx}`} className="bg-white">
                  <button
                    type="button"
                    onClick={() => onSelectRule(rule.guideline_title)}
                    className={`w-full text-left px-3.5 py-2.5 text-[12.5px] transition-colors cursor-pointer block ${
                      isSelected ? 'bg-[#e2e7e2] font-medium' : 'bg-white hover:bg-slate-50'
                    } ${titleColorClass}`}
                  >
                    {rule.guideline_title}
                  </button>

                  {isSelected && (
                    <div className="px-3.5 py-2.5 text-[12px] text-slate-600 leading-relaxed bg-[#f8f9f8] border-t border-slate-200/70">
                      {rule.guideline_description}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </aside>
  );
};
