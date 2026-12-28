import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  MessageSquare,
  Play,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, formatBytes, formatDateTime, formatDuration } from '../api';
import { DiffViewer } from '../components/DiffViewer';
import { EmptyState, Modal, StatusText, useToast } from '../components/UiPrimitives';
import { CATEGORY_LABELS } from '../types';
import type { PageId, TaskChart, TaskDetailPayload, TaskListItem } from '../types';

const PIE_COLORS = ['#FF6B35', '#8B5CF6', '#22C55E', '#F59E0B', '#EF4444'];
const tooltipStyle = {
  backgroundColor: '#111318',
  border: '1px solid #30343D',
  borderRadius: '10px',
  fontSize: '12px',
  color: '#F8FAFC',
};

function DynamicChart({ chart }: { chart: TaskChart }) {
  return (
    <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
      <h4 className="font-display text-sm font-semibold text-[#F8FAFC] mb-4">{chart.title}</h4>
      <ResponsiveContainer width="100%" height={230}>
        {chart.type === 'bar' ? (
          <BarChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
            <XAxis dataKey={chart.xKey} stroke="#94A3B8" fontSize={10} />
            <YAxis stroke="#94A3B8" fontSize={10} />
            <Tooltip contentStyle={tooltipStyle} />
            {chart.yKeys.map((yk) => (
              <Bar key={yk.key} dataKey={yk.key} name={yk.label} fill={yk.color} radius={[5, 5, 0, 0]} />
            ))}
          </BarChart>
        ) : chart.type === 'area' ? (
          <AreaChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
            <XAxis dataKey={chart.xKey} stroke="#94A3B8" fontSize={10} />
            <YAxis stroke="#94A3B8" fontSize={10} />
            <Tooltip contentStyle={tooltipStyle} />
            {chart.yKeys.map((yk) => (
              <Area
                key={yk.key}
                type="monotone"
                dataKey={yk.key}
                name={yk.label}
                stroke={yk.color}
                fill={yk.color}
                fillOpacity={0.2}
                strokeWidth={2}
              />
            ))}
          </AreaChart>
        ) : chart.type === 'line' ? (
          <LineChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
            <XAxis dataKey={chart.xKey} stroke="#94A3B8" fontSize={10} />
            <YAxis stroke="#94A3B8" fontSize={10} />
            <Tooltip contentStyle={tooltipStyle} />
            {chart.yKeys.map((yk) => (
              <Line key={yk.key} type="monotone" dataKey={yk.key} name={yk.label} stroke={yk.color} strokeWidth={2} />
            ))}
          </LineChart>
        ) : (
          <PieChart>
            <Pie data={chart.data} dataKey={chart.yKeys[0]?.key ?? 'value'} nameKey={chart.xKey} innerRadius={48} outerRadius={80} paddingAngle={3}>
              {chart.data.map((_, idx) => (
                <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
          </PieChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export function TaskHistoryPage({
  selectedTaskId,
  onSelectTask,
  onNavigate,
  onOpenLive,
  onTaskDeleted,
  refreshKey,
}: {
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  onNavigate: (page: PageId) => void;
  onOpenLive: (taskId: string) => void;
  onTaskDeleted?: (taskId: string) => void;
  refreshKey: number;
}) {
  const toast = useToast();
  const [tasks, setTasks] = useState<TaskListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);

  const [detail, setDetail] = useState<TaskDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [datasetTab, setDatasetTab] = useState<'diff' | 'summary' | 'raw' | 'cleaned'>('diff');
  const [fbRating, setFbRating] = useState<'accurate' | 'needs_improvement' | 'incorrect'>('accurate');
  const [fbComment, setFbComment] = useState('');
  const [fbExpected, setFbExpected] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; taskName: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadList = async () => {
    setLoading(true);
    try {
      const res = await api.listTasks({ search, category, status, page, limit: 12 });
      setTasks(res.tasks);
      setTotal(res.total);
    } catch (err) {
      toast.push({
        title: 'Failed to load task history',
        description: err instanceof Error ? err.message : 'Request failed',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, [page, category, status, refreshKey]);

  useEffect(() => {
    if (!selectedTaskId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    api
      .getTask(selectedTaskId)
      .then(setDetail)
      .catch((err) =>
        toast.push({
          title: 'Failed to load task details',
          description: err instanceof Error ? err.message : 'Not found',
          variant: 'error',
        })
      )
      .finally(() => setDetailLoading(false));
  }, [selectedTaskId, refreshKey]);

  const handleRerun = async (taskId: string, mode: 'learned' | 'baseline') => {
    try {
      const res = await api.rerunTask(taskId, mode);
      toast.push({
        title: 'Re-run started',
        description: `Executing in ${mode} mode.`,
        variant: 'success',
      });
      onOpenLive(res.taskId);
    } catch (err) {
      toast.push({
        title: 'Re-run failed',
        description: err instanceof Error ? err.message : 'Server error',
        variant: 'error',
      });
    }
  };

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTaskId || !fbComment.trim()) return;
    try {
      await api.submitFeedback(selectedTaskId, {
        rating: fbRating,
        comment: fbComment.trim(),
        expectedNote: fbExpected.trim() || undefined,
      });
      setFbComment('');
      setFbExpected('');
      toast.push({
        title: 'Feedback saved',
        description: 'Task lesson validation status updated based on your feedback.',
        variant: 'success',
      });
      const updated = await api.getTask(selectedTaskId);
      setDetail(updated);
    } catch (err) {
      toast.push({
        title: 'Could not save feedback',
        description: err instanceof Error ? err.message : 'Request failed',
        variant: 'error',
      });
    }
  };

  const handleDeleteTask = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const removedId = deleteTarget.id;
      await api.deleteTask(removedId);
      setDeleteTarget(null);
      if (selectedTaskId === removedId) {
        onSelectTask(null);
      }
      onTaskDeleted?.(removedId);
      toast.push({
        title: 'Task deleted',
        description: `Removed "${deleteTarget.taskName}" (${removedId}).`,
        variant: 'info',
      });
      await loadList();
    } catch (err) {
      toast.push({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Server error',
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  // Full Task Detail View
  if (selectedTaskId) {
    if (detailLoading && !detail) {
      return <div className="h-96 rounded-2xl skeleton-shimmer" />;
    }
    if (!detail) return null;

    const { task, result, evaluation, events, retrievedExperiences, generatedLessons, feedback } = detail;
    const rawCols = result?.rawSampleRows[0] ? Object.keys(result.rawSampleRows[0]) : task.columns;
    const cleanCols = result?.cleanedSampleRows[0] ? Object.keys(result.cleanedSampleRows[0]) : task.columns;

    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <button
              onClick={() => onSelectTask(null)}
              className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Task History
            </button>
            <h1 className="font-display text-[24px] font-bold text-[#F8FAFC]">
              {task.taskName}
            </h1>
            <p className="text-xs text-[#94A3B8]">
              <span className="font-mono">{task.id}</span> · {task.fileName}
              {task.isDemo ? ' (Demo Data)' : ''} · {CATEGORY_LABELS[task.category]} ·{' '}
              {formatBytes(task.fileSize)} · {task.rowCount.toLocaleString()} rows × {task.columnCount} cols ·{' '}
              <StatusText status={evaluation?.status ?? task.status} />
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onOpenLive(task.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC] cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Live Log
            </button>
            <button
              onClick={() => void handleRerun(task.id, 'baseline')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Re-run Baseline
            </button>
            <button
              onClick={() => void handleRerun(task.id, 'learned')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#9c72f7] text-xs font-medium text-white cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Re-run Learned
            </button>
            <a
              href={`/api/tasks/${task.id}/export/csv`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC]"
            >
              <Download className="w-3.5 h-3.5" /> Cleaned CSV
            </a>
            <a
              href={`/api/tasks/${task.id}/export/xlsx`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#22C55E] hover:bg-[#16a34a] text-xs font-semibold text-[#0B0D10]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
            </a>
            <a
              href={`/api/tasks/${task.id}/export/json`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FF6B35] hover:bg-[#ff7a49] text-xs font-semibold text-[#0B0D10]"
            >
              <Download className="w-3.5 h-3.5" /> JSON Report
            </a>
            <button
              onClick={() => setDeleteTarget({ id: task.id, taskName: task.taskName })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#EF4444] hover:bg-[#dc2626] text-xs font-semibold text-white transition-colors cursor-pointer"
              title="Delete task"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </div>
        </div>

        {/* Executive Summary & AI status */}
        {result?.aiInsights && (
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
                Executive Summary
              </h2>
              <span className="text-[11px] text-[#94A3B8]">
                {result.aiInsights.available
                  ? `Model: ${result.aiInsights.model}`
                  : 'Deterministic Engine Output (LLM unavailable)'}
              </span>
            </div>
            <p className="text-sm text-[#F8FAFC]/90 leading-relaxed">
              {result.aiInsights.executiveSummary}
            </p>
            {result.aiInsights.error && (
              <p className="text-xs text-[#F59E0B]">{result.aiInsights.error}</p>
            )}
            {result.aiInsights.insights.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-xs text-[#94A3B8]">
                {result.aiInsights.insights.map((ins, i) => (
                  <li key={i}>{ins}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Deterministic Key Metrics */}
        {result && result.metrics.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {result.metrics.map((m) => (
              <div key={m.key} className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
                <p className="text-xs text-[#94A3B8]">{m.label}</p>
                <p className="font-display text-2xl font-bold text-[#F8FAFC] mt-1 tabular-nums">
                  {m.formatted}
                </p>
                {m.baselineValue !== undefined && (
                  <p className="text-[11px] text-[#22C55E] mt-1 tabular-nums">
                    Raw uncleaned: {m.baselineValue.toLocaleString()}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Baseline Comparison Banner */}
        {result?.baselineComparison && (
          <div className="rounded-2xl bg-[#191C22] border border-[#22C55E]/50 p-5">
            <h3 className="font-display text-sm font-semibold text-[#22C55E] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> Measured Learning Improvement
            </h3>
            <p className="text-xs text-[#F8FAFC] mt-1 leading-relaxed">
              {result.baselineComparison.explanation}
            </p>
          </div>
        )}

        {/* Charts */}
        {result && result.charts.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {result.charts.map((chart) => (
              <DynamicChart key={chart.id} chart={chart} />
            ))}
          </div>
        )}

        {/* Data Quality & Transformations */}
        {result && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#F8FAFC] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                Data Quality Findings ({result.dataQualityIssues.length})
              </h3>
              {result.dataQualityIssues.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No data quality issues detected.</p>
              ) : (
                <div className="space-y-2.5">
                  {result.dataQualityIssues.map((iss) => (
                    <div key={iss.id} className="rounded-xl bg-[#111318] border border-[#30343D]/70 p-3 text-xs space-y-1">
                      <p className="text-[#F8FAFC] font-medium">{iss.message}</p>
                      <p className="text-[#94A3B8]">Proposed fix: {iss.proposedFix}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                Applied Transformations ({result.appliedTransformations.length})
              </h3>
              {result.appliedTransformations.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No transformations were applied; raw dataset values were analyzed directly.</p>
              ) : (
                <div className="space-y-2.5">
                  {result.appliedTransformations.map((tx) => (
                    <div key={tx.id} className="rounded-xl bg-[#111318] border border-[#30343D]/70 p-3 text-xs space-y-1">
                      <p className="text-[#22C55E] font-medium">{tx.action}</p>
                      <p className="text-[#94A3B8]">
                        {tx.affectedRows} row(s) adjusted · Source: {tx.source.replaceAll('_', ' ')}
                      </p>
                      <p className="text-[#F8FAFC]/80">{tx.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Evaluation Checks & Feedback */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {evaluation && (
            <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                  Evaluation Result
                </h3>
                <span className="font-mono text-xs text-[#F8FAFC] tabular-nums">
                  {evaluation.passedChecks}/{evaluation.totalChecks} checks ({evaluation.scorePct}%)
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">{evaluation.summary}</p>
              <div className="space-y-2 pt-1">
                {evaluation.checks.map((c, i) => (
                  <div key={i} className="flex items-start gap-2.5 text-xs py-1.5 border-b border-[#30343D]/40 last:border-0">
                    <span className={`font-semibold shrink-0 ${c.passed ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                      {c.passed ? 'PASS' : 'FAIL'}
                    </span>
                    <div>
                      <p className="text-[#F8FAFC] font-medium">{c.name}</p>
                      <p className="text-[#94A3B8]">{c.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* User feedback form */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F8FAFC] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#8B5CF6]" /> Submit Feedback
            </h3>
            <form onSubmit={handleFeedback} className="space-y-3">
              <div className="flex gap-2">
                {(['accurate', 'needs_improvement', 'incorrect'] as const).map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => setFbRating(r)}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                      fbRating === r
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#F8FAFC]'
                        : 'bg-[#111318] border-[#30343D] text-[#94A3B8]'
                    }`}
                  >
                    {r.replaceAll('_', ' ')}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
                placeholder="Confirm whether the result matched business expectations..."
                className="w-full px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FF6B35]"
              />
              <input
                type="text"
                value={fbExpected}
                onChange={(e) => setFbExpected(e.target.value)}
                placeholder="Expected output note (optional)"
                className="w-full px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FF6B35]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#FF6B35] text-xs font-semibold text-[#0B0D10] cursor-pointer"
              >
                Save Feedback
              </button>
            </form>
            {feedback.length > 0 && (
              <div className="pt-3 border-t border-[#30343D]/60 space-y-2">
                {feedback.map((f) => (
                  <div key={f.id} className="text-[11px] text-[#94A3B8]">
                    <span className="text-[#F8FAFC] capitalize font-medium">{f.rating.replaceAll('_', ' ')}</span>:{' '}
                    {f.comment}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Summary / Diff Viewer / Original / Cleaned Dataset viewer */}
        {result && (
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                Dataset Diff & Exports
              </h3>
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#111318] border border-[#30343D]">
                {(['diff', 'summary', 'raw', 'cleaned'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setDatasetTab(tab)}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                      datasetTab === tab ? 'bg-[#F8FAFC] text-[#0B0D10]' : 'text-[#94A3B8]'
                    }`}
                  >
                    {tab === 'diff'
                      ? 'Diff Viewer'
                      : tab === 'summary'
                        ? 'Summary'
                        : tab === 'raw'
                          ? 'Original Data'
                          : 'Processed Data'}
                  </button>
                ))}
              </div>
            </div>

            {datasetTab === 'diff' ? (
              <DiffViewer taskId={task.id} />
            ) : (
            <div className="overflow-x-auto rounded-xl border border-[#30343D]/60 bg-[#111318]">
              {datasetTab === 'summary' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#30343D] bg-[#191C22]">
                      {result.summaryColumns.map((c) => (
                        <th key={c} className="px-3 py-2 text-[#94A3B8] font-medium whitespace-nowrap">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#30343D]/40">
                    {result.summaryTable.map((row, i) => (
                      <tr key={i}>
                        {result.summaryColumns.map((c) => (
                          <td key={c} className="px-3 py-2 text-[#F8FAFC] tabular-nums whitespace-nowrap">
                            {String(row[c] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {datasetTab === 'raw' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#30343D] bg-[#191C22]">
                      {rawCols.map((c) => (
                        <th key={c} className="px-3 py-2 font-mono text-[#94A3B8] whitespace-nowrap">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#30343D]/40">
                    {result.rawSampleRows.map((row, i) => (
                      <tr key={i}>
                        {rawCols.map((c) => (
                          <td key={c} className="px-3 py-2 text-[#F8FAFC] tabular-nums whitespace-nowrap">
                            {String(row[c] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {datasetTab === 'cleaned' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#30343D] bg-[#191C22]">
                      {cleanCols.map((c) => (
                        <th key={c} className="px-3 py-2 font-mono text-[#94A3B8] whitespace-nowrap">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#30343D]/40">
                    {result.cleanedSampleRows.map((row, i) => (
                      <tr key={i}>
                        {cleanCols.map((c) => (
                          <td key={c} className="px-3 py-2 text-[#F8FAFC] tabular-nums whitespace-nowrap">
                            {String(row[c] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            )}
          </div>
        )}

        {/* Lessons Retrieved & Generated + Execution Events */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
              Lessons Retrieved ({retrievedExperiences.length}) & Generated ({generatedLessons.length})
            </h3>
            {retrievedExperiences.length === 0 && generatedLessons.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">No lessons were retrieved or generated during this task.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {retrievedExperiences.map((r) => (
                  <div key={r.id} className="rounded-xl bg-[#111318] border border-[#8B5CF6]/40 p-3">
                    <p className="text-[#8B5CF6] font-medium">Retrieved · {(r.similarityScore * 100).toFixed(0)}% match</p>
                    <p className="text-[#F8FAFC] mt-0.5">{r.learnedLesson}</p>
                    {r.outcomeAfterReuse && (
                      <p className="text-[#22C55E] mt-1 text-[11px]">{r.outcomeAfterReuse}</p>
                    )}
                  </div>
                ))}
                {generatedLessons.map((g) => (
                  <div key={g.id} className="rounded-xl bg-[#111318] border border-[#FF6B35]/40 p-3">
                    <p className="text-[#FF6B35] font-medium">Generated Lesson ({g.validationStatus})</p>
                    <p className="text-[#F8FAFC] mt-0.5">{g.learnedLesson}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
              Execution Logs ({events.length})
            </h3>
            <div className="rounded-xl bg-[#0B0D10] border border-[#30343D]/60 p-3 max-h-64 overflow-y-auto font-mono text-[11px] space-y-1.5">
              {events.map((e) => (
                <div key={e.id}>
                  <span className="text-[#64748B] mr-1.5">
                    {new Date(e.createdAt).toLocaleTimeString('en-US', { hour12: false })}
                  </span>
                  <span className="text-[#8B5CF6] mr-1.5">[{e.level}]</span>
                  <span className="text-[#F8FAFC]">{e.message}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Confirm delete modal (detail view) */}
        <Modal
          open={Boolean(deleteTarget)}
          onClose={() => !deleting && setDeleteTarget(null)}
          title="Delete Analysis Task?"
          maxWidth="max-w-md"
        >
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            This permanently deletes{' '}
            <span className="font-semibold text-[#F8FAFC]">{deleteTarget?.taskName}</span> (
            <span className="font-mono text-[#F8FAFC]">{deleteTarget?.id}</span>) along with its
            execution logs, evaluation, and any lessons created solely by this task.
          </p>
          <div className="flex justify-end gap-2 mt-5">
            <button
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 rounded-lg bg-[#22262E] text-xs font-medium text-[#F8FAFC] disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              disabled={deleting}
              onClick={() => void handleDeleteTask()}
              className="px-4 py-2 rounded-lg bg-[#EF4444] hover:bg-[#dc2626] text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {deleting ? 'Deleting...' : 'Delete Task'}
            </button>
          </div>
        </Modal>
      </div>
    );
  }

  // Task History List Table View
  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F8FAFC]">
            Task History
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Complete audit trail of dataset analyses, evaluations, lessons applied, and re-runs.
          </p>
        </div>
        <span className="text-xs text-[#94A3B8] tabular-nums">{total} total task(s)</span>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-4 flex flex-col md:flex-row gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            void loadList();
          }}
          className="relative flex-1"
        >
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by task name, ID, dataset, or prompt..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FF6B35]"
          />
        </form>
        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC]"
        >
          <option value="all">All Categories</option>
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC]"
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="running">Running</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
        {loading && tasks.length === 0 ? (
          <div className="h-56 skeleton-shimmer rounded-xl" />
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={History}
            title="No analysis tasks yet"
            description="Upload a CSV/Excel dataset or try the labeled Demo Datasets to build a persistent history."
            actionLabel="New Analysis"
            onAction={() => onNavigate('new_analysis')}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#30343D] text-[11px] font-medium text-[#94A3B8]">
                    <th className="py-2.5 pr-4">Task ID</th>
                    <th className="py-2.5 pr-4">Task Name</th>
                    <th className="py-2.5 pr-4">Dataset</th>
                    <th className="py-2.5 pr-4">Category</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4 text-right">Lessons Applied</th>
                    <th className="py-2.5 pr-4 text-right">Execution</th>
                    <th className="py-2.5 pr-4">Created At</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#30343D]/50">
                  {tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-[#22262E]/40 transition-colors">
                      <td className="py-3 pr-4 font-mono text-[#94A3B8] whitespace-nowrap">{t.id}</td>
                      <td className="py-3 pr-4 font-medium text-[#F8FAFC] max-w-[180px] truncate">{t.taskName}</td>
                      <td className="py-3 pr-4 text-[#94A3B8] max-w-[150px] truncate">
                        {t.fileName}
                        {t.isDemo ? ' · Demo' : ''}
                      </td>
                      <td className="py-3 pr-4 text-[#94A3B8] whitespace-nowrap">{CATEGORY_LABELS[t.category]}</td>
                      <td className="py-3 pr-4 whitespace-nowrap"><StatusText status={t.evalStatus ?? t.status} /></td>
                      <td className="py-3 pr-4 text-right font-mono text-[#8B5CF6] tabular-nums">{t.lessonsApplied}</td>
                      <td className="py-3 pr-4 text-right font-mono text-[#94A3B8] tabular-nums whitespace-nowrap">{formatDuration(t.executionMs)}</td>
                      <td className="py-3 pr-4 text-[#94A3B8] whitespace-nowrap">{formatDateTime(t.createdAt)}</td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            onClick={() => onSelectTask(t.id)}
                            className="text-[#FF6B35] hover:underline font-medium cursor-pointer"
                          >
                            Details
                          </button>
                          <button
                            onClick={() => void handleRerun(t.id, t.mode)}
                            className="text-[#8B5CF6] hover:underline font-medium cursor-pointer"
                          >
                            Re-run
                          </button>
                          <button
                            onClick={() => setDeleteTarget({ id: t.id, taskName: t.taskName })}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#EF4444]/15 hover:bg-[#EF4444] border border-[#EF4444]/40 text-[#EF4444] hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                            aria-label={`Delete ${t.taskName}`}
                            title="Delete task"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {total > 12 && (
              <div className="flex items-center justify-between pt-4 mt-4 border-t border-[#30343D]/60 text-xs">
                <span className="text-[#94A3B8]">
                  Page {page} of {Math.ceil(total / 12)}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="px-3 py-1.5 rounded-lg bg-[#111318] border border-[#30343D] disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    disabled={page >= Math.ceil(total / 12)}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg bg-[#111318] border border-[#30343D] disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Confirm delete modal (list view) */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Analysis Task?"
        maxWidth="max-w-md"
      >
        <p className="text-xs text-[#94A3B8] leading-relaxed">
          This permanently deletes{' '}
          <span className="font-semibold text-[#F8FAFC]">{deleteTarget?.taskName}</span> (
          <span className="font-mono text-[#F8FAFC]">{deleteTarget?.id}</span>) along with its
          execution logs, evaluation, and any lessons created solely by this task.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            disabled={deleting}
            onClick={() => setDeleteTarget(null)}
            className="px-4 py-2 rounded-lg bg-[#22262E] text-xs font-medium text-[#F8FAFC] disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            disabled={deleting}
            onClick={() => void handleDeleteTask()}
            className="px-4 py-2 rounded-lg bg-[#EF4444] hover:bg-[#dc2626] text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            {deleting ? 'Deleting...' : 'Delete Task'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
