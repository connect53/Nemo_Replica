import React from 'react';
import { Undo2, Redo2, Replace } from 'lucide-react';
import type { SeedColumn } from '../types/nemo';

interface WorkspaceToolbarProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  exactHighlight: boolean;
  onToggleExactHighlight: () => void;
  partialReplace: boolean;
  onTogglePartialReplace: () => void;
  attributeFilter: string;
  onChangeAttributeFilter: (val: string) => void;
  columns: SeedColumn[];
  searchQuery: string;
  onChangeSearchQuery: (val: string) => void;
  replaceQuery: string;
  onChangeReplaceQuery: (val: string) => void;
  onExecuteReplace: () => void;
  matchCount: number;
}

const PillToggle: React.FC<{
  checked: boolean;
  onChange: () => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onChange}
    className="flex items-center gap-2 text-[12.5px] font-medium text-slate-800 cursor-pointer select-none whitespace-nowrap"
  >
    <span
      className={`relative inline-flex w-8 h-[14px] rounded-full transition-colors duration-150 ${
        checked ? 'bg-[#7dc589]' : 'bg-slate-300'
      }`}
    >
      <span
        className={`absolute top-1/2 -translate-y-1/2 w-[18px] h-[18px] rounded-full shadow-sm border transition-transform duration-150 ${
          checked
            ? 'translate-x-[15px] bg-[#2e9f43] border-[#248536]'
            : 'translate-x-[-1px] bg-white border-slate-300'
        }`}
      />
    </span>
    <span>{label}</span>
  </button>
);

export const WorkspaceToolbar: React.FC<WorkspaceToolbarProps> = ({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  exactHighlight,
  onToggleExactHighlight,
  partialReplace,
  onTogglePartialReplace,
  attributeFilter,
  onChangeAttributeFilter,
  columns,
  searchQuery,
  onChangeSearchQuery,
  replaceQuery,
  onChangeReplaceQuery,
  onExecuteReplace,
  matchCount,
}) => {
  return (
    <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white shrink-0">
      {/* Left: Undo / Redo Icon Arrows */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          className="p-1 text-slate-700 hover:text-[#2b4593] disabled:text-slate-300 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          className="p-1 text-slate-700 hover:text-[#2b4593] disabled:text-slate-300 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      </div>

      {/* Right: Toggles, Attribute Dropdown, Search, Replace, REPLACE button */}
      <div className="flex flex-wrap items-center gap-5 flex-1 justify-end min-w-0">
        <PillToggle
          checked={exactHighlight}
          onChange={onToggleExactHighlight}
          label="Exact Highlight"
        />

        <PillToggle
          checked={partialReplace}
          onChange={onTogglePartialReplace}
          label="Partial Replace"
        />

        {/* Attribute Dropdown (minimal bottom border matching screenshot) */}
        <select
          id="attr-filter"
          aria-label="Attribute Filter"
          value={attributeFilter}
          onChange={(e) => onChangeAttributeFilter(e.target.value)}
          className="w-[155px] pb-1 pt-0.5 text-[12.5px] bg-transparent border-b border-slate-300 text-slate-700 focus:outline-none focus:border-[#2b4593] cursor-pointer"
        >
          <option value="ALL">Attribute</option>
          <option value="CAT:ID">All ID Attributes</option>
          <option value="CAT:MND">All MND Attributes</option>
          <option value="CAT:GTH">All GTH Attributes</option>
          <option value="CAT:Info">Info / Images</option>
          <optgroup label="Specific Attributes">
            {columns.map((col) => (
              <option key={col.key} value={`COL:${col.key}`}>
                {col.name} ({col.category})
              </option>
            ))}
          </optgroup>
        </select>

        {/* Search Input (minimal bottom border) */}
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onChangeSearchQuery(e.target.value)}
          placeholder="Search"
          aria-label="Search"
          className="w-[135px] pb-1 pt-0.5 text-[12.5px] bg-transparent border-b border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2b4593]"
        />

        {/* Replace Input (minimal bottom border) */}
        <input
          type="text"
          value={replaceQuery}
          onChange={(e) => onChangeReplaceQuery(e.target.value)}
          placeholder="Replace"
          aria-label="Replace"
          className="w-[135px] pb-1 pt-0.5 text-[12.5px] bg-transparent border-b border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2b4593]"
        />

        {/* REPLACE Action */}
        <button
          type="button"
          onClick={onExecuteReplace}
          disabled={!searchQuery.trim() || matchCount === 0}
          className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-slate-700 hover:text-[#2b4593] disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>REPLACE{searchQuery.trim() ? ` (${matchCount})` : ''}</span>
          <Replace className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
