import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitCompareArrows,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type { DatasetDiffPayload, DiffCellChange, DiffRowStatus } from '../types';

type FilterMode = 'changes' | 'modified' | 'removed' | 'flagged' | 'all';
type ViewMode = 'table' | 'changelog';

const STATUS_STYLE: Record<DiffRowStatus, { label: string; textClass: string; rowBg: string }> = {
  removed: {
    label: 'REMOVED',
    textClass: 'text-[#EF4444]',
    rowBg: 'bg-[#EF4444]/8',
  },
  modified: {
    label: 'MODIFIED',
    textClass: 'text-[#22C55E]',
    rowBg: 'bg-[#22C55E]/5',
  },
  flagged: {
    label: 'FLAGGED',
    textClass: 'text-[#F59E0B]',
    rowBg: 'bg-[#F59E0B]/6',
  },
  unchanged: {
    label: 'CLEAN',
    textClass: 'text-[#94A3B8]',
    rowBg: '',
  },
};

export function DiffViewer({ taskId }: { taskId: string }) {
  const [data, setData] = useState<DatasetDiffPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('changes');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getTaskDiff(taskId)
      .then((res) => {
        if (!active) return;
        setData(res);
        const totalChanges = res.summary.modifiedCount + res.summary.removedCount + res.summary.flaggedCount;
        setFilter(totalChanges > 0 ? 'changes' : 'all');
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load dataset diff.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [taskId]);

  const filteredRows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.rows.filter((row) => {
      if (filter === 'changes' && row.status === 'unchanged') return false;
      if (filter === 'modified' && row.status !== 'modified') return false;
      if (filter === 'removed' && row.status !== 'removed') return false;
      if (filter === 'flagged' && row.status !== 'flagged') return false;
      if (!q) return true;
      const hay = [
        String(row.rowIndex),
        row.recordId,
        row.status,
        ...row.reasons,
        ...Object.values(row.original).map((v) => String(v ?? '')),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [data, filter, search]);

  const filteredLog = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.changeLog.filter((item) => {
      if (filter === 'modified' && item.status !== 'modified') return false;
      if (filter === 'removed' && item.status !== 'removed') return false;
      if (filter === 'flagged' && item.status !== 'flagged') return false;
      if (!q) return true;
      return `${item.rowIndex} ${item.recordId} ${item.column} ${item.originalValue} ${item.cleanedValue} ${item.reason}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, filter, search]);

  if (loading) {
    return <div className="h-64 rounded-xl skeleton-shimmer" />;
  }

  if (error || !data) {
    return (
      <div className="rounded-xl bg-[#111318] border border-[#30343D] p-6 text-center text-xs text-[#EF4444]">
        {error ?? 'No diff data available for this task.'}
      </div>
    );
  }

  const { summary, columns } = data;
  const totalAffectedRows = summary.removedCount + summary.modifiedCount + summary.flaggedCount;

  const summaryItems = [
    { label: 'Original Rows', value: summary.originalRowCount, color: 'text-[#F8FAFC]' },
    { label: 'Cleaned Rows', value: summary.cleanedRowCount, color: 'text-[#22C55E]' },
    { label: 'Modified', value: summary.modifiedCount, color: 'text-[#22C55E]' },
    { label: 'Removed', value: summary.removedCount, color: 'text-[#EF4444]' },
    { label: 'Flagged', value: summary.flaggedCount, color: 'text-[#F59E0B]' },
    { label: 'Cells Fixed', value: summary.cellsFixedCount, color: 'text-[#FF6B35]' },
  ];

  const fixBreakdown: string[] = [];
  if (summary.duplicateRowsRemoved > 0) fixBreakdown.push(`${summary.duplicateRowsRemoved} duplicate removed`);
  if (summary.negativeRowsRemoved > 0) fixBreakdown.push(`${summary.negativeRowsRemoved} negative isolated`);
  if (summary.calculationFixes > 0) fixBreakdown.push(`${summary.calculationFixes} total recalculated`);
  if (summary.casingFixes > 0) fixBreakdown.push(`${summary.casingFixes} casing normalized`);
  if (summary.numericFormatFixes > 0) fixBreakdown.push(`${summary.numericFormatFixes} numeric formatted`);
  if (summary.dateFixes > 0) fixBreakdown.push(`${summary.dateFixes} date standardized`);

  return (
    <div className="space-y-4">
      {/* Compact Stats + Download Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 rounded-xl bg-[#111318] border border-[#30343D]/70 p-4">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-4">
          {summaryItems.map((s) => (
            <div key={s.label}>
              <p className="text-[10px] font-medium text-[#94A3B8] whitespace-nowrap">{s.label}</p>
              <p className={`font-display text-lg font-bold tabular-nums ${s.color}`}>
                {s.value.toLocaleString()}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={`/api/tasks/${encodeURIComponent(taskId)}/export/csv`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#22C55E]" />
            Cleaned CSV
          </a>
          <a
            href={`/api/tasks/${encodeURIComponent(taskId)}/export/xlsx`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#22C55E] hover:bg-[#16a34a] text-xs font-semibold text-[#0B0D10] transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Cleaned Excel (.xlsx)
          </a>
        </div>
      </div>

      {/* Breakdown line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8] px-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <GitCompareArrows className="w-3.5 h-3.5 text-[#FF6B35]" />
          {fixBreakdown.length > 0 ? (
            <span>
              Applied automatically: <span className="text-[#F8FAFC] font-medium">{fixBreakdown.join(' · ')}</span>
            </span>
          ) : (
            <span>Original dataset is clean — zero automatic row removals or value edits needed.</span>
          )}
        </div>
        <span>Excel export includes Cleaned_Data, Change_Log, and Original_Data sheets</span>
      </div>

      {/* Filter & View Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'changes', label: `Changes Only (${totalAffectedRows})` },
              { id: 'modified', label: `Modified (${summary.modifiedCount})` },
              { id: 'removed', label: `Removed (${summary.removedCount})` },
              { id: 'flagged', label: `Flagged (${summary.flaggedCount})` },
              { id: 'all', label: `All Rows (${summary.originalRowCount})` },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((btn) => (
            <button
              key={btn.id}
              onClick={() => setFilter(btn.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                filter === btn.id
                  ? 'bg-[#FF6B35]/15 border-[#FF6B35] text-[#F8FAFC]'
                  : 'bg-[#111318] border-[#30343D] text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter row, ID, or reason..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] w-52 focus:outline-none focus:border-[#FF6B35]"
            />
          </div>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#111318] border border-[#30343D]">
            <button
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                viewMode === 'table' ? 'bg-[#F8FAFC] text-[#0B0D10]' : 'text-[#94A3B8]'
              }`}
            >
              Row Diff
            </button>
            <button
              onClick={() => setViewMode('changelog')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                viewMode === 'changelog' ? 'bg-[#F8FAFC] text-[#0B0D10]' : 'text-[#94A3B8]'
              }`}
            >
              Change Log ({data.changeLog.length})
            </button>
          </div>
        </div>
      </div>

      {/* Main Viewer Surface */}
      <div className="overflow-x-auto rounded-xl border border-[#30343D]/70 bg-[#111318] max-h-[480px] overflow-y-auto">
        {viewMode === 'table' ? (
          filteredRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#94A3B8] space-y-2">
              <CheckCircle2 className="w-6 h-6 text-[#22C55E] mx-auto" />
              <p>No rows match the current filter.</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-[#191C22] border-b border-[#30343D]">
                <tr>
                  <th className="px-3 py-2.5 font-mono text-[11px] text-[#94A3B8] whitespace-nowrap">#</th>
                  <th className="px-3 py-2.5 text-[11px] font-medium text-[#94A3B8] whitespace-nowrap">Status</th>
                  {columns.map((col) => (
                    <th key={col} className="px-3 py-2.5 font-mono text-[11px] text-[#94A3B8] whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-[11px] font-medium text-[#94A3B8] whitespace-nowrap min-w-[220px]">
                    Audit Note
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#30343D]/40">
                {filteredRows.slice(0, 200).map((row) => {
                  const st = STATUS_STYLE[row.status];
                  const cellMap = new Map<string, DiffCellChange>();
                  for (const d of row.cellDiffs) cellMap.set(d.column, d);

                  return (
                    <tr key={row.rowIndex} className={`${st.rowBg} align-top`}>
                      <td className="px-3 py-2 font-mono text-[#94A3B8] tabular-nums whitespace-nowrap">
                        {row.rowIndex}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold ${st.textClass}`}>
                          {row.status === 'removed' && <Trash2 className="w-3 h-3" />}
                          {row.status === 'flagged' && <AlertTriangle className="w-3 h-3" />}
                          {row.status === 'modified' && <CheckCircle2 className="w-3 h-3" />}
                          {st.label}
                        </span>
                      </td>
                      {columns.map((col) => {
                        const diff = cellMap.get(col);
                        const origVal = row.original[col];
                        const displayOrig =
                          origVal === '' || origVal === null || origVal === undefined
                            ? '(empty)'
                            : String(origVal);

                        if (row.status === 'removed') {
                          return (
                            <td
                              key={col}
                              className="px-3 py-2 text-[#EF4444]/85 line-through tabular-nums whitespace-nowrap"
                            >
                              {displayOrig}
                            </td>
                          );
                        }

                        if (diff && diff.kind === 'fixed') {
                          return (
                            <td key={col} className="px-3 py-2 whitespace-nowrap tabular-nums" title={diff.reason}>
                              <div className="flex items-center gap-1.5">
                                <span className="line-through text-[#EF4444]">{diff.before}</span>
                                <span className="text-[#94A3B8]">→</span>
                                <span className="font-semibold text-[#22C55E]">{diff.after}</span>
                              </div>
                            </td>
                          );
                        }

                        if (diff && diff.kind === 'flagged') {
                          return (
                            <td
                              key={col}
                              className="px-3 py-2 whitespace-nowrap tabular-nums"
                              title={diff.reason}
                            >
                              <span className="text-[#F59E0B] underline decoration-dotted underline-offset-2 font-medium">
                                {diff.before}
                              </span>
                            </td>
                          );
                        }

                        return (
                          <td key={col} className="px-3 py-2 text-[#F8FAFC] tabular-nums whitespace-nowrap">
                            {displayOrig}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-[11px] text-[#94A3B8] leading-snug">
                        {row.reasons.length > 0 ? row.reasons.join('; ') : 'Verified clean'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        ) : filteredLog.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#94A3B8]">
            No change log entries match the current filter.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-[#191C22] border-b border-[#30343D]">
              <tr>
                <th className="px-3 py-2.5 font-mono text-[11px] text-[#94A3B8] whitespace-nowrap">Row</th>
                <th className="px-3 py-2.5 font-mono text-[11px] text-[#94A3B8] whitespace-nowrap">Record ID</th>
                <th className="px-3 py-2.5 text-[11px] font-medium text-[#94A3B8] whitespace-nowrap">Status</th>
                <th className="px-3 py-2.5 font-mono text-[11px] text-[#94A3B8] whitespace-nowrap">Column</th>
                <th className="px-3 py-2.5 text-[11px] font-medium text-[#94A3B8] whitespace-nowrap">Original</th>
                <th className="px-3 py-2.5 text-[11px] font-medium text-[#94A3B8] whitespace-nowrap">Cleaned</th>
                <th className="px-3 py-2.5 text-[11px] font-medium text-[#94A3B8]">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#30343D]/40">
              {filteredLog.slice(0, 300).map((item, idx) => {
                const st = STATUS_STYLE[item.status];
                return (
                  <tr key={`${item.rowIndex}-${item.column}-${idx}`} className={st.rowBg}>
                    <td className="px-3 py-2 font-mono text-[#94A3B8] tabular-nums whitespace-nowrap">
                      {item.rowIndex}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#F8FAFC] whitespace-nowrap">
                      {item.recordId}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className={`font-mono text-[10px] font-semibold ${st.textClass}`}>{st.label}</span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[#94A3B8] whitespace-nowrap">{item.column}</td>
                    <td className="px-3 py-2 text-[#EF4444] line-through tabular-nums whitespace-nowrap">
                      {item.originalValue}
                    </td>
                    <td
                      className={`px-3 py-2 font-medium tabular-nums whitespace-nowrap ${
                        item.status === 'removed'
                          ? 'text-[#EF4444]'
                          : item.status === 'flagged'
                            ? 'text-[#F59E0B]'
                            : 'text-[#22C55E]'
                      }`}
                    >
                      {item.cleanedValue}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-[#94A3B8]">{item.reason}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {viewMode === 'table' && filteredRows.length > 200 && (
        <p className="text-[11px] text-[#94A3B8] text-right">
          Showing first 200 of {filteredRows.length.toLocaleString()} matching rows. Full dataset is included in CSV/Excel downloads.
        </p>
      )}
    </div>
  );
}
