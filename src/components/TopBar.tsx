import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  UserCircle2,
  Check,
  Pencil,
  ArrowLeft,
  ChevronDown,
  LogOut,
  Inbox,
} from 'lucide-react';
import {
  ACTIVE_QC_STAGES,
  formatDurationHms,
  type ActiveQcStage,
  type QcTab,
} from '../types/nemo';

interface TopBarProps {
  sessionStage: ActiveQcStage;
  onChangeSessionStage: (stage: ActiveQcStage) => void;
  activeTab: QcTab;
  onSelectTab: (tab: QcTab) => void;
  activeCount: number;
  completedCount: number;
  traineeName: string;
  traineeId: string;
  onUpdateTrainee: (name: string, id: string) => void;
  onOpenUpload: () => void;
  onOpenDiffReport: () => void;
  onBackToInbox: () => void;
  onLogout: () => void;
  actionCount: number;
  activeAptSeconds: number;
  isAptPaused: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  sessionStage,
  onChangeSessionStage,
  activeTab,
  onSelectTab,
  activeCount,
  completedCount,
  traineeName,
  traineeId,
  onUpdateTrainee,
  onOpenUpload,
  onOpenDiffReport,
  onBackToInbox,
  onLogout,
  actionCount,
  activeAptSeconds,
  isAptPaused,
}) => {
  const [editingTrainee, setEditingTrainee] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [draftName, setDraftName] = useState(traineeName);
  const [draftId, setDraftId] = useState(traineeId);

  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSaveTrainee = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateTrainee(draftName.trim() || 'mayank.semwal', draftId.trim() || 'TRN-104');
    setEditingTrainee(false);
  };

  const isStageTabActive = activeTab !== 'Completed';
  const isCompletedTabActive = activeTab === 'Completed';

  return (
    <header className="bg-[#2b4593] text-white h-[56px] px-5 flex items-center justify-between gap-4 shrink-0 select-none shadow-sm z-30">
      {/* Left: Nemo Brand + Back to INBOX */}
      <div className="flex items-center gap-3 shrink-0 min-w-[140px]">
        <span className="font-display text-[19px] font-medium tracking-tight text-white whitespace-nowrap">
          Nemo
        </span>
        <button
          type="button"
          onClick={onBackToInbox}
          className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-blue-50 text-[11.5px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          title="Return to INBOX task queue"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>INBOX</span>
        </button>
      </div>

      {/* Center: Only [Active Step] and [Completed] tabs */}
      <nav aria-label="QC Stages" className="flex items-center gap-2 py-1">
        <button
          type="button"
          onClick={() => onSelectTab(sessionStage)}
          className={`h-[38px] px-8 rounded-[4px] flex items-center justify-center gap-2 text-[14px] whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            isStageTabActive
              ? 'bg-[#f57c7c] text-slate-900 font-semibold shadow-md ring-1 ring-black/10'
              : 'bg-[#e8edf8]/90 hover:bg-white text-slate-800 font-medium shadow-sm'
          }`}
        >
          <span>{sessionStage}</span>
          <span
            className={`font-mono-tabular text-[11px] ${
              isStageTabActive ? 'text-slate-900/75 font-semibold' : 'text-slate-600'
            }`}
          >
            ({activeCount})
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('Completed')}
          className={`h-[38px] px-8 rounded-[4px] flex items-center justify-center gap-2 text-[14px] whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            isCompletedTabActive
              ? 'bg-[#d8edd9] text-slate-900 font-semibold ring-2 ring-white/90 shadow-md'
              : 'bg-[#e7f3e8] hover:bg-[#dcefe0] text-slate-800 font-medium shadow-sm'
          }`}
        >
          <span>Completed</span>
          <span
            className={`font-mono-tabular text-[11px] ${
              isCompletedTabActive ? 'text-slate-900/75 font-semibold' : 'text-slate-600'
            }`}
          >
            ({completedCount})
          </span>
        </button>
      </nav>

      {/* Right: Stage Switcher, Discreet Utility Links & Trainee Profile Dropdown + Live APT Timer */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Clean Session Step Switcher */}
        <div className="flex items-center gap-1.5 bg-white/10 rounded px-2 py-1">
          <label htmlFor="session-stage-select" className="text-[11px] text-blue-100 hidden md:inline">
            Stage:
          </label>
          <select
            id="session-stage-select"
            value={sessionStage}
            onChange={(e) => onChangeSessionStage(e.target.value as ActiveQcStage)}
            className="bg-transparent text-white text-xs font-medium focus:outline-none cursor-pointer"
            title="Switch active QC stage for this session"
          >
            {ACTIVE_QC_STAGES.map((st) => (
              <option key={st} value={st} className="text-slate-900 bg-white">
                {st}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenUpload}
          className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 text-blue-50 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          title="Upload ~89k Guidelines or 2-Header Seed File"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Upload Data</span>
        </button>

        <button
          type="button"
          onClick={onOpenDiffReport}
          className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 text-blue-50 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          title="Open Trainer Review / Diff Report"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Diff Report</span>
          {actionCount > 0 && (
            <span className="font-mono-tabular text-[11px] bg-white text-[#2b4593] font-semibold px-1.5 rounded-sm">
              {actionCount}
            </span>
          )}
        </button>

        <div className="h-5 w-px bg-white/20 mx-0.5 hidden sm:block" />

        {editingTrainee ? (
          <form onSubmit={handleSaveTrainee} className="flex items-center gap-1.5">
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="trainee.name"
              className="w-28 px-2 py-1 text-xs rounded bg-white text-slate-900 focus:outline-none"
              aria-label="Trainee Name"
            />
            <input
              type="text"
              value={draftId}
              onChange={(e) => setDraftId(e.target.value)}
              placeholder="ID"
              className="w-20 px-2 py-1 text-xs rounded bg-white text-slate-900 font-mono-tabular focus:outline-none"
              aria-label="Trainee ID"
            />
            <button
              type="submit"
              className="p-1 rounded bg-emerald-500 hover:bg-emerald-600 text-white cursor-pointer"
              title="Save Trainee Profile"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen((v) => !v)}
              className="flex items-center gap-2 px-2 py-1 rounded hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0 text-right"
              title={`Trainee ID: ${traineeId} · Active Processing Time (APT): ${formatDurationHms(activeAptSeconds)}${isAptPaused ? ' (Paused)' : ''}`}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
            >
              <div className="leading-tight">
                <div className="text-[12.5px] font-medium text-white flex items-center justify-end gap-1">
                  <span>{traineeName}</span>
                  <ChevronDown className="w-3 h-3 text-blue-200" />
                </div>
                <div className="font-mono-tabular text-[10.5px] text-blue-100/90 flex items-center justify-end gap-1">
                  <span className="text-[9.5px] uppercase tracking-wider text-blue-200/80">
                    APT
                  </span>
                  <span>{formatDurationHms(activeAptSeconds)}</span>
                  {isAptPaused && (
                    <span className="text-[9.5px] text-amber-200">(Paused)</span>
                  )}
                </div>
              </div>
              <UserCircle2 className="w-5 h-5 text-white/95 shrink-0" />
            </button>

            {userMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-48 bg-white rounded-[4px] border border-slate-200 shadow-lg py-1 text-slate-800 z-50"
              >
                <div className="px-3 py-2 border-b border-slate-100">
                  <div className="text-[12px] font-semibold text-slate-900 truncate">
                    {traineeName}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500">
                    ID: {traineeId}
                  </div>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onBackToInbox();
                  }}
                  className="w-full px-3 py-2 text-left text-[12.5px] text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                >
                  <Inbox className="w-3.5 h-3.5 text-slate-500" />
                  <span>Back to INBOX</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setDraftName(traineeName);
                    setDraftId(traineeId);
                    setEditingTrainee(true);
                  }}
                  className="w-full px-3 py-2 text-left text-[12.5px] text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-slate-500" />
                  <span>Edit Trainee ID</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full px-3 py-2 text-left text-[12.5px] text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
};
