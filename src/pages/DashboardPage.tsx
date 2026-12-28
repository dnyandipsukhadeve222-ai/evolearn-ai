import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Brain,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Layers,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, formatDateTime, formatDuration, formatRelativeTime } from '../api';
import { AnimatedNumber, EmptyState, StatusText, useToast } from '../components/UiPrimitives';
import { CATEGORY_LABELS } from '../types';
import type { DashboardData, PageId } from '../types';

const RANGES = ['7D', '30D', '90D', 'ALL'] as const;

export function DashboardPage({
  onNavigate,
  onOpenTask,
  refreshKey,
}: {
  onNavigate: (page: PageId) => void;
  onOpenTask: (taskId: string, live?: boolean) => void;
  refreshKey: number;
}) {
  const toast = useToast();
  const [range, setRange] = useState<(typeof RANGES)[number]>('30D');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tableSearch, setTableSearch] = useState('');

  const load = async (selectedRange = range) => {
    setLoading(true);
    try {
      const res = await api.dashboard(selectedRange);
      setData(res);
    } catch (err) {
      toast.push({
        title: 'Failed to load dashboard',
        description: err instanceof Error ? err.message : 'Server request error',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(range);
  }, [range, refreshKey]);

  const filteredTasks = useMemo(() => {
    if (!data) return [];
    const q = tableSearch.trim().toLowerCase();
    if (!q) return data.recentTasks;
    return data.recentTasks.filter(
      (t) =>
        t.taskName.toLowerCase().includes(q) ||
        t.fileName.toLowerCase().includes(q) ||
        CATEGORY_LABELS[t.category].toLowerCase().includes(q)
    );
  }, [data, tableSearch]);

  const totalExperiences =
    data?.experienceDistribution.reduce((acc, item) => acc + item.value, 0) ?? 0;

  const exportDashboardReport = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), range, ...data }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `evolearn_dashboard_report_${range.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.push({ title: 'Report exported', description: 'Downloaded current dashboard snapshot as JSON.', variant: 'success' });
  };

  const kpiCards = [
    {
      label: 'Total Analyses',
      icon: Layers,
      value: data?.kpis.totalAnalyses ?? 0,
      isNull: false,
      decimals: 0,
      suffix: '',
      meta: `${data?.kpis.evaluatedTasks ?? 0} evaluated`,
      accent: 'text-[#94A3B8]',
    },
    {
      label: 'Successful Tasks',
      icon: CheckCircle2,
      value: data?.kpis.successfulTasks ?? 0,
      isNull: false,
      decimals: 0,
      suffix: '',
      meta: 'Validated outputs',
      accent: 'text-[#22C55E]',
    },
    {
      label: 'Agent Success Rate',
      icon: TrendingUp,
      value: data?.kpis.agentSuccessRate ?? 0,
      isNull: data?.kpis.agentSuccessRate === null || data?.kpis.agentSuccessRate === undefined,
      decimals: 1,
      suffix: '%',
      meta: 'Passed / evaluated',
      accent: 'text-[#FF6B35]',
    },
    {
      label: 'Learned Experiences',
      icon: Brain,
      value: data?.kpis.learnedExperiences ?? 0,
      isNull: false,
      decimals: 0,
      suffix: '',
      meta: 'Active memory rules',
      accent: 'text-[#8B5CF6]',
    },
    {
      label: 'Mistakes Prevented',
      icon: ShieldCheck,
      value: data?.kpis.repeatedMistakesPrevented ?? 0,
      isNull: false,
      decimals: 0,
      suffix: '',
      meta: 'Repeated errors blocked',
      accent: 'text-[#22C55E]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header matching reference screenshot cadence */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F8FAFC]">
            EVOLearn AI Dashboard
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Your self-learning AI analytics workspace. Analyze, reflect, learn, and improve.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => void load(range)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>
          <button
            onClick={exportDashboardReport}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Report
          </button>
          <button
            onClick={() => onNavigate('new_analysis')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FF6B35] hover:bg-[#ff7a49] text-xs font-semibold text-[#0B0D10] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Analysis
          </button>
        </div>
      </div>

      {/* 5 Dynamic KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 hover:border-[#3f4450] transition-colors"
            >
              <div className="flex items-center justify-between mb-4">
                <div className="w-9 h-9 rounded-xl bg-[#22262E] border border-[#30343D] flex items-center justify-center">
                  <Icon className={`w-4 h-4 ${card.accent}`} />
                </div>
                <span className="text-[11px] font-medium text-[#94A3B8] whitespace-nowrap">
                  Live DB
                </span>
              </div>
              <p className="text-xs font-medium text-[#94A3B8]">{card.label}</p>
              <div className="font-display text-[26px] font-bold text-[#F8FAFC] mt-1 leading-tight tabular-nums">
                {loading && !data ? (
                  <div className="h-7 w-16 rounded skeleton-shimmer" />
                ) : card.isNull ? (
                  '—'
                ) : (
                  <AnimatedNumber
                    value={card.value}
                    decimals={card.decimals}
                    suffix={card.suffix}
                  />
                )}
              </div>
              <p className="text-[11px] text-[#94A3B8]/80 mt-2">{card.meta}</p>
            </div>
          );
        })}
      </div>

      {/* Primary Visual Row: Learning Performance Chart + Right Stack */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Main Trend Chart */}
        <div className="xl:col-span-8 rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                Learning Performance Trends
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Evaluation check score (%) across completed tasks — baseline vs self-learning mode
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111318] border border-[#30343D]/70 self-start">
              {RANGES.map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    range === r
                      ? 'bg-[#F8FAFC] text-[#0B0D10]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {r === 'ALL' ? 'All Time' : r}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-[280px]">
            {data && data.performanceTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart
                  data={data.performanceTrend}
                  margin={{ top: 10, right: 12, left: -16, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="evoOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FF6B35" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#FF6B35" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="evoPurpleGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#30343D" opacity={0.55} />
                  <XAxis
                    dataKey="label"
                    stroke="#94A3B8"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#30343D' }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    stroke="#94A3B8"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111318',
                      border: '1px solid #30343D',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#F8FAFC',
                    }}
                    formatter={(val: unknown, name: unknown) => [
                      val === null || val === undefined ? '—' : `${val}%`,
                      String(name),
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="afterLearning"
                    name="After Learning (Memory)"
                    stroke="#FF6B35"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#evoOrangeGrad)"
                    connectNulls
                    dot={{ r: 4, fill: '#FF6B35', strokeWidth: 0 }}
                    activeDot={{ r: 6, fill: '#FF6B35', stroke: '#0B0D10', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="beforeLearning"
                    name="Before Learning (Baseline)"
                    stroke="#94A3B8"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#evoPurpleGrad)"
                    connectNulls
                    dot={{ r: 3.5, fill: '#94A3B8', strokeWidth: 0 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState
                icon={Activity}
                title="No evaluated tasks yet"
                description="Upload a CSV or Excel dataset — or load a clearly labeled Demo Dataset in New Analysis — to populate real evaluation curves."
                actionLabel="Run First Analysis"
                onAction={() => onNavigate('new_analysis')}
              />
            )}
          </div>

          {data && data.performanceTrend.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-6 pt-4 mt-2 border-t border-[#30343D]/60 text-xs text-[#94A3B8]">
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF6B35]" />
                After Learning (Memory Active)
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#94A3B8]" />
                Before Learning (Baseline)
              </span>
            </div>
          )}
        </div>

        {/* Right Stack: Experience Distribution + Live Agent Status */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          {/* Donut Chart */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6 flex-1">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                Experience Distribution
              </h2>
              <button
                onClick={() => onNavigate('experience_memory')}
                className="text-xs text-[#FF6B35] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Memory
              </button>
            </div>
            {totalExperiences > 0 && data ? (
              <div className="flex items-center gap-4">
                <div className="relative w-36 h-36 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.experienceDistribution.filter((d) => d.value > 0)}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={44}
                        outerRadius={64}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {data.experienceDistribution
                          .filter((d) => d.value > 0)
                          .map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#111318',
                          border: '1px solid #30343D',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: '#F8FAFC',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="font-display text-xl font-bold text-[#F8FAFC] tabular-nums">
                      {totalExperiences}
                    </span>
                    <span className="text-[10px] text-[#94A3B8]">Total</span>
                  </div>
                </div>
                <div className="flex-1 space-y-2.5 min-w-0">
                  {data.experienceDistribution.map((entry) => {
                    const pct = totalExperiences ? Math.round((entry.value / totalExperiences) * 100) : 0;
                    return (
                      <div key={entry.name} className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2 text-[#F8FAFC] truncate">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: entry.color }}
                          />
                          <span className="truncate">{entry.name}</span>
                        </span>
                        <span className="font-mono text-[#94A3B8] tabular-nums shrink-0">
                          {entry.value} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-6 text-center">
                <p className="text-sm text-[#94A3B8]">No stored lessons yet.</p>
                <p className="text-xs text-[#94A3B8]/70 mt-1">
                  Lessons appear here as the agent detects issues and validates fixes.
                </p>
              </div>
            )}
          </div>

          {/* Live Agent Status Card */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
                Live Agent Status
              </h2>
              {data?.liveAgent && (
                <button
                  onClick={() => onOpenTask(data.liveAgent!.taskId, true)}
                  className="text-xs text-[#8B5CF6] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Monitor
                </button>
              )}
            </div>
            {data?.liveAgent ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#94A3B8]">State</span>
                  <StatusText status={data.liveAgent.status} />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#94A3B8]">Task</span>
                  <span className="text-[#F8FAFC] font-medium truncate max-w-[190px]">
                    {data.liveAgent.taskName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#94A3B8]">Stage</span>
                  <span className="text-[#F8FAFC] capitalize">
                    {data.liveAgent.currentStage.replaceAll('_', ' ')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#94A3B8]">Duration</span>
                  <span className="font-mono text-[#F8FAFC] tabular-nums">
                    {formatDuration(data.liveAgent.executionMs)}
                  </span>
                </div>
                <div className="pt-1">
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="text-[#94A3B8]">Progress</span>
                    <span className="font-mono text-[#F8FAFC] tabular-nums">
                      {data.liveAgent.progressPct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#22262E] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#FF6B35] transition-all duration-300"
                      style={{ width: `${data.liveAgent.progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#94A3B8] space-y-2">
                <p>Agent is idle and ready for dataset analysis.</p>
                <button
                  onClick={() => onNavigate('new_analysis')}
                  className="text-[#FF6B35] font-medium hover:underline cursor-pointer"
                >
                  Start a new analysis task →
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* AI Recommendations Row (inspired by bottom 3-card row in reference screenshot) */}
      <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
            <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
              AI Recommendations
            </h2>
          </div>
          <span className="text-xs text-[#94A3B8]">
            Derived strictly from stored analysis results & lessons
          </span>
        </div>

        {data && data.recommendations.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl bg-[#111318] border border-[#30343D]/80 p-5 flex flex-col justify-between hover:border-[#8B5CF6]/60 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <h3 className="font-display text-sm font-semibold text-[#F8FAFC] leading-snug">
                      {rec.title}
                    </h3>
                    <span className="font-mono text-xs text-[#94A3B8] tabular-nums shrink-0">
                      {rec.confidence}%
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-relaxed line-clamp-3">
                    {rec.detail}
                  </p>
                </div>
                <div className="pt-4 mt-4 border-t border-[#30343D]/60">
                  <p className="text-[11px] text-[#94A3B8]">Impact</p>
                  <p className="text-xs font-medium text-[#22C55E] mt-0.5 line-clamp-2">
                    {rec.impact}
                  </p>
                  {rec.taskId && (
                    <button
                      onClick={() => onOpenTask(rec.taskId!, false)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#FF6B35] hover:underline mt-3 cursor-pointer"
                    >
                      Inspect source task <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-6 text-center text-sm text-[#94A3B8]">
            No recommendations yet. Run an analysis to generate evidence-backed insights.
          </div>
        )}
      </div>

      {/* Bottom Split: Recent Analyses Table + Recent Learning Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
              Recent Analyses
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filter analyses..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]/60 focus:outline-none focus:border-[#FF6B35]"
              />
            </div>
          </div>

          {filteredTasks.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#30343D] text-[11px] font-medium text-[#94A3B8]">
                    <th className="py-2.5 pr-4">Task</th>
                    <th className="py-2.5 pr-4">Dataset</th>
                    <th className="py-2.5 pr-4">Category</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4 text-right">Time</th>
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#30343D]/50 text-xs">
                  {filteredTasks.map((t) => (
                    <tr key={t.id} className="hover:bg-[#22262E]/40 transition-colors">
                      <td className="py-3 pr-4 font-medium text-[#F8FAFC] max-w-[180px] truncate">
                        {t.taskName}
                      </td>
                      <td className="py-3 pr-4 text-[#94A3B8] max-w-[150px] truncate">
                        {t.fileName}
                        {t.isDemo ? ' · Demo' : ''}
                      </td>
                      <td className="py-3 pr-4 text-[#94A3B8] whitespace-nowrap">
                        {CATEGORY_LABELS[t.category]}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <StatusText status={t.evalStatus ?? t.status} />
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-[#94A3B8] tabular-nums whitespace-nowrap">
                        {formatDuration(t.executionMs)}
                      </td>
                      <td className="py-3 pr-4 text-[#94A3B8] whitespace-nowrap">
                        {formatDateTime(t.createdAt)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => onOpenTask(t.id, false)}
                          className="text-[#FF6B35] hover:underline font-medium cursor-pointer"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={FileSpreadsheet}
              title="No analyses recorded"
              description="Upload a CSV, XLSX, or XLS file to run your first self-learning analysis task."
              actionLabel="New Analysis"
              onAction={() => onNavigate('new_analysis')}
            />
          )}
        </div>

        {/* Recent Learning Activity */}
        <div className="xl:col-span-4 rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
              Recent Learning Activity
            </h2>
          </div>
          {data && data.recentActivity.length > 0 ? (
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {data.recentActivity.map((act) => {
                const levelColor =
                  act.level === 'SUCCESS'
                    ? 'text-[#22C55E]'
                    : act.level === 'LEARNING'
                      ? 'text-[#8B5CF6]'
                      : act.level === 'WARNING'
                        ? 'text-[#F59E0B]'
                        : act.level === 'ERROR'
                          ? 'text-[#EF4444]'
                          : 'text-[#94A3B8]';
                return (
                  <button
                    key={act.id}
                    onClick={() => onOpenTask(act.taskId, false)}
                    className="w-full text-left pb-3 border-b border-[#30343D]/50 last:border-0 hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`font-mono font-medium ${levelColor}`}>
                        {act.level}
                      </span>
                      <span className="text-[#94A3B8]">
                        {formatRelativeTime(act.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#F8FAFC] mt-1 leading-relaxed line-clamp-2">
                      {act.message}
                    </p>
                    <p className="text-[11px] text-[#94A3B8]/80 mt-0.5 truncate">
                      {act.taskName} · {act.stage.replaceAll('_', ' ')}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center">
              <Database className="w-6 h-6 text-[#94A3B8]/60 mx-auto mb-2" />
              <p className="text-xs text-[#94A3B8]">
                Real backend agent events will stream here once you run a task.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
