import { useEffect, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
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
import { api } from '../api';
import { EmptyState, useToast } from '../components/UiPrimitives';
import { CATEGORY_LABELS } from '../types';
import type { AnalyticsPayload, PageId } from '../types';

const PIE_COLORS = ['#FF6B35', '#8B5CF6', '#22C55E', '#F59E0B', '#EF4444', '#64748B', '#38BDF8'];

const tooltipStyle = {
  backgroundColor: '#111318',
  border: '1px solid #30343D',
  borderRadius: '10px',
  fontSize: '12px',
  color: '#F8FAFC',
};

export function AnalyticsPage({
  onNavigate,
  refreshKey,
}: {
  onNavigate: (page: PageId) => void;
  refreshKey: number;
}) {
  const toast = useToast();
  const [range, setRange] = useState('ALL');
  const [category, setCategory] = useState('all');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .analytics(range, category)
      .then(setData)
      .catch((err) =>
        toast.push({
          title: 'Failed to load analytics',
          description: err instanceof Error ? err.message : 'Request failed',
          variant: 'error',
        })
      )
      .finally(() => setLoading(false));
  }, [range, category, refreshKey]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value'],
      ['Total Tasks', data.summary.totalTasks],
      ['Evaluated Tasks', data.summary.evaluatedTasks],
      ['Validated Successful Tasks', data.summary.validatedSuccess],
      ['Failed Tasks', data.summary.failedTasks],
      ['Unevaluated Tasks', data.summary.unevaluatedTasks],
      ['Success Rate (%)', data.summary.successRate ?? 'N/A'],
      ['Experience Reuse Rate (%)', data.summary.reuseRate ?? 'N/A'],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `evolearn_analytics_${range.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.push({ title: 'CSV exported', description: 'Saved analytics summary metrics.', variant: 'success' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F8FAFC]">
            Analytics
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Real database metrics measuring self-learning impact, evaluation accuracy, and reuse rates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#191C22] border border-[#30343D] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FF6B35]"
          >
            <option value="all">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111318] border border-[#30343D]">
            {['7D', '30D', '90D', 'ALL'].map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  range === r ? 'bg-[#F8FAFC] text-[#0B0D10]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {r === 'ALL' ? 'All' : r}
              </button>
            ))}
          </div>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF Report
          </button>
        </div>
      </div>

      {/* Consistent metric definitions strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: 'Success Rate', value: data?.summary.successRate !== null && data?.summary.successRate !== undefined ? `${data.summary.successRate}%` : '—', sub: 'Validated / Evaluated' },
          { label: 'Experience Reuse Rate', value: data?.summary.reuseRate !== null && data?.summary.reuseRate !== undefined ? `${data.summary.reuseRate}%` : '—', sub: 'Tasks w/ Lessons / Total' },
          { label: 'Evaluated Tasks', value: String(data?.summary.evaluatedTasks ?? 0), sub: `${data?.summary.validatedSuccess ?? 0} passed` },
          { label: 'Failed Tasks', value: String(data?.summary.failedTasks ?? 0), sub: 'Tracked separately' },
          { label: 'Unevaluated', value: String(data?.summary.unevaluatedTasks ?? 0), sub: 'Pending or skipped' },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-4"
          >
            <p className="text-xs text-[#94A3B8]">{item.label}</p>
            <p className="font-display text-2xl font-bold text-[#F8FAFC] mt-1 tabular-nums">
              {item.value}
            </p>
            <p className="text-[11px] text-[#94A3B8]/75 mt-1">{item.sub}</p>
          </div>
        ))}
      </div>

      {loading && !data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-72 rounded-2xl skeleton-shimmer" />
          ))}
        </div>
      ) : !data || data.summary.totalTasks === 0 ? (
        <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70">
          <EmptyState
            icon={BarChart3}
            title="No analytics records yet"
            description="Analytics charts are computed strictly from real database task and evaluation records. Run an analysis to populate all 8 performance visualizations."
            actionLabel="Start New Analysis"
            onAction={() => onNavigate('new_analysis')}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 1. Success Rate Over Time */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
            <h3 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
              1. Agent Success Rate Over Time
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={data.charts.successOverTime}>
                <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#94A3B8" fontSize={11} tickFormatter={(v) => `${v}%`} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="rate" name="Cumulative Success %" stroke="#22C55E" fill="#22C55E" fillOpacity={0.18} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* 2. Before vs After Learning */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
            <h3 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
              2. Before vs After Learning (Avg Eval Score)
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.charts.beforeAfter}>
                <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
                <XAxis dataKey="group" stroke="#94A3B8" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#94A3B8" fontSize={11} tickFormatter={(v) => `${v}%`} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="avgScore" name="Avg Eval Score %" radius={[6, 6, 0, 0]}>
                  {data.charts.beforeAfter.map((entry, idx) => (
                    <Cell key={entry.group} fill={idx === 0 ? '#94A3B8' : '#FF6B35'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* 3. Failure Frequency */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
            <h3 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
              3. Issue / Failure Frequency by Category
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.charts.failureFrequency}>
                <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
                <XAxis dataKey="category" stroke="#94A3B8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="issues" name="Tasks Flagged" fill="#EF4444" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* 4. Repeated Mistake Reduction */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
            <h3 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
              4. Repeated Mistake Prevention Trend
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={data.charts.mistakeReduction}>
                <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="prevented" name="Mistakes Prevented" stroke="#22C55E" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="unmitigated" name="Unmitigated Issues" stroke="#EF4444" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* 5. Experience Reuse Rate */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
            <h3 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
              5. Experience Reuse Rate (%)
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={data.charts.reuseTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#94A3B8" fontSize={11} tickFormatter={(v) => `${v}%`} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="rate" name="Reuse Rate %" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.2} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* 6. Task Execution Time */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
            <h3 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
              6. Task Execution Time (seconds)
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.charts.executionTimes}>
                <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="seconds" name="Duration (s)" fill="#FF6B35" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* 7. Category Distribution */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
            <h3 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
              7. Analysis Category Distribution
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={data.charts.categoryDistribution} dataKey="value" nameKey="name" innerRadius={50} outerRadius={84} paddingAngle={3}>
                  {data.charts.categoryDistribution.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* 8. Agent Performance by Stage */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
            <h3 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
              8. Agent Activity by Pipeline Stage
            </h3>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.charts.stagePerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.5} />
                <XAxis dataKey="stage" stroke="#94A3B8" fontSize={10} angle={-18} textAnchor="end" height={50} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="completed" name="Completed" fill="#22C55E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="warnings" name="Warnings/Errors" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
