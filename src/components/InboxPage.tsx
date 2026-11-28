import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  LogOut,
  Upload,
  UserCircle2,
  Users,
} from 'lucide-react';
import {
  AUTO_ASSIGNMENT_GROUPS,
  INBOX_TAGS,
  PRIORITY_OPTIONS,
  canUploadDataAndBatch,
  canViewDiffReport,
  canViewEmployeeDirectory,
  type AuthUser,
  type InboxTask,
  type ProductRecord,
  type SeedBatchOptions,
} from '../types/nemo';

interface InboxPageProps {
  tasks: InboxTask[];
  products: ProductRecord[];
  currentUser: AuthUser;
  batchOptions: SeedBatchOptions;
  onApplyBatchOptions: (opts: SeedBatchOptions) => void;
  onStartTask: (task: InboxTask) => void;
  onAddTagToTasks: (taskIds: string[], tag: string) => void;
  onOpenUpload: () => void;
  onOpenDiffReport: () => void;
  onOpenEmployeeDirectory: () => void;
  onLogout: () => void;
  actionCount: number;
}

export const InboxPage: React.FC<InboxPageProps> = ({
  tasks,
  products,
  currentUser,
  batchOptions,
  onApplyBatchOptions,
  onStartTask,
  onAddTagToTasks,
  onOpenUpload,
  onOpenDiffReport,
  onOpenEmployeeDirectory,
  onLogout,
  actionCount,
}) => {
  const showUploadAndBatch = canUploadDataAndBatch(currentUser.role);
  const showDiffReport = canViewDiffReport(currentUser.role);
  const showDirectory = canViewEmployeeDirectory(currentUser.role);
  const [selectedTag, setSelectedTag] = useState<string>('None');
  const [selectedGroup, setSelectedGroup] = useState<string>('None');
  const [selectedPriority, setSelectedPriority] = useState<string>('P0');
  const [customBatchInput, setCustomBatchInput] = useState<string>(
    batchOptions.listingsPerTask === 'ALL' ? '' : String(batchOptions.listingsPerTask)
  );

  const [colFilters, setColFilters] = useState({
    feedId: '',
    priority: '',
    type: '',
    listingSize: '',
    tenant: '',
    group: '',
  });

  const [checkedTaskIds, setCheckedTaskIds] = useState<Set<string>>(new Set());
  const [pageSize, setPageSize] = useState<number>(10);
  const [pageIndex, setPageIndex] = useState<number>(0);

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const taskStatsById = useMemo(() => {
    const map = new Map<string, { total: number; completed: number }>();
    for (const p of products) {
      const curr = map.get(p.taskId) ?? { total: 0, completed: 0 };
      curr.total += 1;
      if (p.completed) curr.completed += 1;
      map.set(p.taskId, curr);
    }
    return map;
  }, [products]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (selectedPriority !== 'All' && task.priority !== selectedPriority) {
        return false;
      }
      if (
        selectedGroup !== 'None' &&
        selectedGroup !== 'BERG_all' &&
        task.group !== selectedGroup
      ) {
        return false;
      }
      if (
        colFilters.feedId &&
        !task.feedId.toLowerCase().includes(colFilters.feedId.trim().toLowerCase())
      ) {
        return false;
      }
      if (
        colFilters.priority &&
        !task.priority.toLowerCase().includes(colFilters.priority.trim().toLowerCase())
      ) {
        return false;
      }
      if (
        colFilters.type &&
        !task.type.toLowerCase().includes(colFilters.type.trim().toLowerCase())
      ) {
        return false;
      }
      if (
        colFilters.listingSize &&
        !String(task.listingSize).includes(colFilters.listingSize.trim())
      ) {
        return false;
      }
      if (
        colFilters.tenant &&
        !task.tenant.toLowerCase().includes(colFilters.tenant.trim().toLowerCase())
      ) {
        return false;
      }
      if (
        colFilters.group &&
        !task.group.toLowerCase().includes(colFilters.group.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, selectedPriority, selectedGroup, colFilters]);

  useEffect(() => {
    setPageIndex(0);
  }, [selectedPriority, selectedGroup, colFilters, pageSize]);

  const totalCount = filteredTasks.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);
  const startOffset = safePageIndex * pageSize;
  const pagedTasks = filteredTasks.slice(startOffset, startOffset + pageSize);

  const rangeLabel =
    totalCount === 0
      ? '0–0 of 0'
      : `${startOffset + 1}–${Math.min(startOffset + pageSize, totalCount)} of ${totalCount}`;

  const allPagedChecked =
    pagedTasks.length > 0 && pagedTasks.every((t) => checkedTaskIds.has(t.id));

  const toggleAllPaged = () => {
    setCheckedTaskIds((prev) => {
      const next = new Set(prev);
      if (allPagedChecked) {
        for (const t of pagedTasks) next.delete(t.id);
      } else {
        for (const t of pagedTasks) next.add(t.id);
      }
      return next;
    });
  };

  const toggleRow = (taskId: string) => {
    setCheckedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const handleApplyTag = () => {
    const ids = Array.from(checkedTaskIds);
    onAddTagToTasks(ids, selectedTag);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#f5f6f8] text-slate-900">
      {/* Royal Blue Top Bar */}
      <header className="bg-[#2b4593] text-white h-[56px] px-5 flex items-center justify-between gap-4 shrink-0 shadow-sm select-none z-30">
        <div className="flex items-center gap-8 h-full">
          <span className="font-display text-[19px] font-medium tracking-tight text-white whitespace-nowrap">
            Nemo
          </span>

          <nav aria-label="Primary" className="h-full flex items-end">
            <button
              type="button"
              className="h-full px-5 flex items-center text-[13px] font-semibold uppercase tracking-wide text-white border-b-[3px] border-[#e91e63] whitespace-nowrap cursor-default"
            >
              INBOX
            </button>
          </nav>
        </div>

        {/* Right: Role-Scoped Utility Buttons + Logged-in Profile Dropdown */}
        <div className="flex items-center gap-2 shrink-0">
          {showDirectory && (
            <button
              type="button"
              onClick={onOpenEmployeeDirectory}
              className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 text-blue-50 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              title="Open Employee Directory (emp_directory)"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Employee Directory</span>
            </button>
          )}

          {showUploadAndBatch && (
            <button
              type="button"
              onClick={onOpenUpload}
              className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 text-blue-50 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              title="Upload ~89k Guidelines or 2-Header Seed File"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Data</span>
            </button>
          )}

          {showDiffReport && (
            <button
              type="button"
              onClick={onOpenDiffReport}
              className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 text-blue-50 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              title="Open Trainer Review / Diff Report"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Diff Report</span>
              {actionCount > 0 && (
                <span className="font-mono-tabular text-[11px] bg-white text-[#2b4593] font-semibold px-1.5 rounded-sm">
                  {actionCount}
                </span>
              )}
            </button>
          )}

          {(showDirectory || showUploadAndBatch || showDiffReport) && (
            <div className="h-5 w-px bg-white/20 mx-0.5 hidden sm:block" />
          )}

          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen((v) => !v)}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
            >
              <UserCircle2 className="w-5 h-5 text-white/95 shrink-0" />
              <div className="text-left leading-tight">
                <div className="text-[12.5px] font-medium text-white flex items-center gap-1.5">
                  <span>{currentUser.fullName}</span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[2px] bg-white/20 text-white uppercase tracking-wide">
                    {currentUser.role}
                  </span>
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-blue-100" />
            </button>

            {userMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-60 bg-white rounded-[4px] border border-slate-200 shadow-lg py-1 text-slate-800 z-50"
              >
                <div className="px-3 py-2.5 border-b border-slate-100 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-slate-900 truncate">
                      {currentUser.fullName}
                    </span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[2px] bg-[#2b4593] text-white uppercase shrink-0">
                      {currentUser.role}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 truncate">
                    {currentUser.email}
                  </div>
                </div>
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
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 px-4 pt-4 pb-16 flex flex-col gap-3 overflow-hidden">
        {/* Top Filter Strip */}
        <section className="bg-white border border-slate-200 rounded-[4px] px-4 py-3 flex flex-wrap items-end justify-between gap-4 shrink-0 shadow-xs">
          {/* Left: Tag + ADD TAG */}
          <div className="flex items-end gap-3">
            <div className="flex flex-col gap-1 min-w-[175px]">
              <label
                htmlFor="inbox-tag-select"
                className="text-[11px] font-medium text-slate-500"
              >
                Tag
              </label>
              <select
                id="inbox-tag-select"
                value={selectedTag}
                onChange={(e) => setSelectedTag(e.target.value)}
                className="h-[32px] text-[12.5px] text-slate-800 bg-transparent border-b border-slate-300 focus:border-[#2b4593] focus:outline-none cursor-pointer pr-4"
              >
                {INBOX_TAGS.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleApplyTag}
              className="h-[32px] px-3.5 rounded-[3px] bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-[11.5px] font-semibold uppercase tracking-wide whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              ADD TAG
            </button>
          </div>

          {/* Center: Auto Assignment Groups */}
          <div className="flex flex-col gap-1 min-w-[230px]">
            <label
              htmlFor="inbox-group-select"
              className="text-[11px] font-medium text-slate-500"
            >
              Auto Assignment Groups
            </label>
            <select
              id="inbox-group-select"
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="h-[32px] text-[12.5px] text-slate-800 bg-transparent border-b border-slate-300 focus:border-[#2b4593] focus:outline-none cursor-pointer pr-4"
            >
              {AUTO_ASSIGNMENT_GROUPS.map((grp) => (
                <option key={grp} value={grp}>
                  {grp}
                </option>
              ))}
            </select>
          </div>

          {/* Right: Auto Assignment Priority */}
          <div className="flex flex-col gap-1 min-w-[180px]">
            <label
              htmlFor="inbox-priority-select"
              className="text-[11px] font-medium text-slate-500"
            >
              Auto Assignment Priority
            </label>
            <select
              id="inbox-priority-select"
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="h-[32px] text-[12.5px] text-slate-800 bg-transparent border-b border-slate-300 focus:border-[#2b4593] focus:outline-none cursor-pointer pr-4"
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Quick Training Setting: Configurable Listings per Task ID (Hidden for Trainee role) */}
        {showUploadAndBatch && (
          <section className="bg-white border border-slate-200 rounded-[4px] px-4 py-2 flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-slate-700 whitespace-nowrap">
                Listings per Task ID:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {([3, 10, 25, 50, 'ALL'] as const).map((preset) => {
                  const isActive = batchOptions.listingsPerTask === preset;
                  return (
                    <button
                      key={String(preset)}
                      type="button"
                      onClick={() => {
                        setCustomBatchInput(preset === 'ALL' ? '' : String(preset));
                        onApplyBatchOptions({ ...batchOptions, listingsPerTask: preset });
                      }}
                      className={`px-2.5 py-1 rounded-[3px] text-[11.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#2b4593] text-white border-[#2b4593]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {preset === 'ALL' ? 'All in 1 Task' : String(preset)}
                    </button>
                  );
                })}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const val = parseInt(customBatchInput, 10);
                    if (Number.isFinite(val) && val > 0) {
                      onApplyBatchOptions({ ...batchOptions, listingsPerTask: val });
                    }
                  }}
                  className="flex items-center gap-1 ml-1"
                >
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={customBatchInput}
                    onChange={(e) => setCustomBatchInput(e.target.value)}
                    placeholder="Custom"
                    aria-label="Custom listings per task"
                    className="w-[66px] h-[26px] px-2 text-[11.5px] font-mono-tabular border border-slate-300 rounded-[3px] focus:border-[#2b4593] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-[26px] px-2.5 rounded-[3px] bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    Apply
                  </button>
                </form>
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer select-none text-[12px] text-slate-700">
              <input
                type="checkbox"
                checked={batchOptions.groupByVertical}
                onChange={(e) =>
                  onApplyBatchOptions({
                    ...batchOptions,
                    groupByVertical: e.target.checked,
                  })
                }
                className="w-3.5 h-3.5 accent-[#2b4593] rounded cursor-pointer"
              />
              <span>Group batches by Vertical</span>
            </label>
          </section>
        )}

        {/* Task Table Card */}
        <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-[4px] flex flex-col overflow-hidden shadow-xs">
          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                {/* Column Header Row */}
                <tr className="text-[12px] font-semibold text-slate-700 border-b border-slate-200">
                  <th className="w-[74px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={allPagedChecked}
                        onChange={toggleAllPaged}
                        aria-label="Select all visible tasks"
                        className="w-3.5 h-3.5 rounded border-slate-300 accent-[#2b4593] cursor-pointer"
                      />
                      <span>#</span>
                    </div>
                  </th>
                  <th className="w-[140px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                    Actions
                  </th>
                  <th className="min-w-[210px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                    Feed ID
                  </th>
                  <th className="w-[95px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                    Priority
                  </th>
                  <th className="w-[130px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                    Type
                  </th>
                  <th
                    className="w-[115px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap"
                    title="Listing Size"
                  >
                    Listing S...
                  </th>
                  <th className="w-[155px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                    Tenant
                  </th>
                  <th className="min-w-[165px] px-3 py-2.5 whitespace-nowrap">
                    Group
                  </th>
                </tr>

                {/* Per-Column Filter Row */}
                <tr className="bg-white border-b border-slate-200">
                  <th className="px-3 py-1.5 border-r border-slate-200" />
                  <th className="px-3 py-1.5 border-r border-slate-200" />
                  <th className="px-2.5 py-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={colFilters.feedId}
                      onChange={(e) =>
                        setColFilters((f) => ({ ...f, feedId: e.target.value }))
                      }
                      placeholder="Filter Feed ID"
                      aria-label="Filter by Feed ID"
                      className="w-full h-[26px] px-2 text-[11.5px] font-normal text-slate-800 border border-slate-200 rounded-[3px] focus:border-[#2b4593] focus:outline-none placeholder:text-slate-400"
                    />
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={colFilters.priority}
                      onChange={(e) =>
                        setColFilters((f) => ({ ...f, priority: e.target.value }))
                      }
                      placeholder="Filter"
                      aria-label="Filter by Priority"
                      className="w-full h-[26px] px-2 text-[11.5px] font-normal text-slate-800 border border-slate-200 rounded-[3px] focus:border-[#2b4593] focus:outline-none placeholder:text-slate-400"
                    />
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={colFilters.type}
                      onChange={(e) =>
                        setColFilters((f) => ({ ...f, type: e.target.value }))
                      }
                      placeholder="Filter Type"
                      aria-label="Filter by Type"
                      className="w-full h-[26px] px-2 text-[11.5px] font-normal text-slate-800 border border-slate-200 rounded-[3px] focus:border-[#2b4593] focus:outline-none placeholder:text-slate-400"
                    />
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={colFilters.listingSize}
                      onChange={(e) =>
                        setColFilters((f) => ({ ...f, listingSize: e.target.value }))
                      }
                      placeholder="Size"
                      aria-label="Filter by Listing Size"
                      className="w-full h-[26px] px-2 text-[11.5px] font-normal text-slate-800 border border-slate-200 rounded-[3px] focus:border-[#2b4593] focus:outline-none placeholder:text-slate-400"
                    />
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={colFilters.tenant}
                      onChange={(e) =>
                        setColFilters((f) => ({ ...f, tenant: e.target.value }))
                      }
                      placeholder="Filter Tenant"
                      aria-label="Filter by Tenant"
                      className="w-full h-[26px] px-2 text-[11.5px] font-normal text-slate-800 border border-slate-200 rounded-[3px] focus:border-[#2b4593] focus:outline-none placeholder:text-slate-400"
                    />
                  </th>
                  <th className="px-2.5 py-1.5">
                    <input
                      type="text"
                      value={colFilters.group}
                      onChange={(e) =>
                        setColFilters((f) => ({ ...f, group: e.target.value }))
                      }
                      placeholder="Filter Group"
                      aria-label="Filter by Group"
                      className="w-full h-[26px] px-2 text-[11.5px] font-normal text-slate-800 border border-slate-200 rounded-[3px] focus:border-[#2b4593] focus:outline-none placeholder:text-slate-400"
                    />
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 text-[12.5px]">
                {pagedTasks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-6 py-12 text-center text-slate-500 text-[13px]"
                    >
                      No tasks match the selected Priority, Group, or column filters. Try switching Priority to{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPriority('All');
                          setSelectedGroup('None');
                          setColFilters({
                            feedId: '',
                            priority: '',
                            type: '',
                            listingSize: '',
                            tenant: '',
                            group: '',
                          });
                        }}
                        className="text-[#2b4593] font-semibold hover:underline cursor-pointer"
                      >
                        All
                      </button>
                      .
                    </td>
                  </tr>
                ) : (
                  pagedTasks.map((task, idx) => {
                    const rowNumber = startOffset + idx + 1;
                    const stats = taskStatsById.get(task.id) ?? {
                      total: task.listingSize,
                      completed: 0,
                    };
                    const isChecked = checkedTaskIds.has(task.id);

                    return (
                      <tr
                        key={task.id}
                        className={`hover:bg-slate-50/90 transition-colors ${
                          isChecked ? 'bg-blue-50/40' : 'bg-white'
                        }`}
                      >
                        <td className="px-3 py-2.5 border-r border-slate-200 font-mono-tabular text-slate-600">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleRow(task.id)}
                              aria-label={`Select task ${task.feedId}`}
                              className="w-3.5 h-3.5 rounded border-slate-300 accent-[#2b4593] cursor-pointer"
                            />
                            <span>{rowNumber}</span>
                          </div>
                        </td>

                        <td className="px-3 py-2.5 border-r border-slate-200">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onStartTask(task)}
                              className="h-[28px] px-3.5 rounded-[3px] bg-[#e2e5ea] hover:bg-[#d3d7df] active:bg-[#c5cad4] text-slate-800 text-[11.5px] font-semibold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap"
                            >
                              START
                            </button>
                            {stats.completed > 0 && (
                              <span className="font-mono-tabular text-[11px] text-emerald-700 font-medium whitespace-nowrap">
                                {stats.completed}/{stats.total}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 border-r border-slate-200">
                          <div className="font-mono-tabular text-[12px] text-slate-800">
                            {task.feedId}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span>{task.verticalSummary}</span>
                            {task.tag && task.tag !== 'None' && (
                              <span className="text-slate-600">
                                · Tag: <strong className="font-medium text-slate-700">{task.tag}</strong>
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 border-r border-slate-200 font-mono-tabular font-medium text-slate-800">
                          {task.priority}
                        </td>

                        <td className="px-3 py-2.5 border-r border-slate-200 font-mono-tabular text-slate-700">
                          {task.type}
                        </td>

                        <td className="px-3 py-2.5 border-r border-slate-200 font-mono-tabular text-slate-800">
                          {stats.total}
                        </td>

                        <td className="px-3 py-2.5 border-r border-slate-200 text-slate-700">
                          {task.tenant}
                        </td>

                        <td className="px-3 py-2.5 font-mono-tabular text-[12px] text-slate-700">
                          {task.group}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom-right Pagination Bar */}
          <div className="px-5 py-3 pb-4 border-t border-slate-200 bg-white flex items-center justify-end gap-6 text-[12px] text-slate-600 shrink-0">
            <div className="flex items-center gap-2">
              <label htmlFor="inbox-rows-per-page">Rows per page:</label>
              <select
                id="inbox-rows-per-page"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="bg-transparent border-b border-slate-300 text-slate-800 font-mono-tabular py-0.5 pr-2 focus:outline-none cursor-pointer"
              >
                {[5, 10, 25, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div className="font-mono-tabular text-slate-700">{rangeLabel}</div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePageIndex === 0}
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                className="p-1 rounded hover:bg-slate-100 text-slate-700 disabled:text-slate-300 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePageIndex >= totalPages - 1}
                onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                className="p-1 rounded hover:bg-slate-100 text-slate-700 disabled:text-slate-300 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
