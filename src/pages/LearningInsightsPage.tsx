import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  GitCompare,
  Sparkles,
} from 'lucide-react';
import { api, formatDateTime } from '../api';
import { EmptyState, StatusText, useToast } from '../components/UiPrimitives';
import { CATEGORY_LABELS } from '../types';
import type { InsightsPayload, PageId } from '../types';

export function LearningInsightsPage({
  onNavigate,
  onOpenTask,
  refreshKey,
}: {
  onNavigate: (page: PageId) => void;
  onOpenTask: (taskId: string) => void;
  refreshKey: number;
}) {
  const toast = useToast();
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .insights()
      .then(setData)
      .catch((err) =>
        toast.push({
          title: 'Failed to load learning insights',
          description: err instanceof Error ? err.message : 'Request failed',
          variant: 'error',
        })
      )
      .finally(() => setLoading(false));
  }, [refreshKey]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F8FAFC]">
          Learning Insights
        </h1>
        <p className="text-sm text-[#94A3B8] mt-1">
          Reflection timeline, root cause explanations, and verified before-vs-after improvements from memory-based learning.
        </p>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Detected Issues / Mistakes', value: data?.counts.detectedMistakes ?? 0, color: 'text-[#F59E0B]' },
          { label: 'Validated Lessons', value: data?.counts.validatedLessons ?? 0, color: 'text-[#22C55E]' },
          { label: 'Pending Review', value: data?.counts.pendingLessons ?? 0, color: 'text-[#8B5CF6]' },
          { label: 'Reused Lessons', value: data?.counts.reusedLessons ?? 0, color: 'text-[#FF6B35]' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5"
          >
            <p className="text-xs text-[#94A3B8]">{kpi.label}</p>
            <p className={`font-display text-2xl font-bold mt-1 tabular-nums ${kpi.color}`}>
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {loading && !data ? (
        <div className="h-64 rounded-2xl skeleton-shimmer" />
      ) : !data || (data.timeline.length === 0 && data.experiences.length === 0) ? (
        <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70">
          <EmptyState
            icon={Sparkles}
            title="No reflections recorded yet"
            description="Run the Sales Q1 and Sales Q2 demo datasets (or upload your own files) to see verified root-cause lessons and before-vs-after comparisons."
            actionLabel="Go to New Analysis"
            onAction={() => onNavigate('new_analysis')}
          />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Verified Before vs After Comparison */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
            <div className="flex items-center gap-2 mb-4">
              <GitCompare className="w-4 h-4 text-[#22C55E]" />
              <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                Verified Before vs After Comparisons
              </h2>
            </div>
            {data.comparisons.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-4">
                No measured before-vs-after differences yet. Only improvements supported by actual evaluation deltas appear here.
              </p>
            ) : (
              <div className="space-y-4">
                {data.comparisons.map((cmp) => (
                  <div
                    key={cmp.taskId}
                    className="rounded-xl bg-[#111318] border border-[#30343D]/70 p-5 grid grid-cols-1 lg:grid-cols-3 gap-4 items-center"
                  >
                    <div>
                      <p className="text-[11px] text-[#94A3B8]">Previous Approach (Raw)</p>
                      <p className="font-mono text-lg font-semibold text-[#EF4444] mt-1 tabular-nums">
                        {cmp.metricLabel}: {cmp.baselineValue.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-[#94A3B8] mt-1">
                        {cmp.taskName} · {CATEGORY_LABELS[cmp.category]}
                      </p>
                    </div>
                    <div className="text-xs text-[#F8FAFC] space-y-1">
                      <p className="text-[11px] text-[#8B5CF6] font-medium">Learned Strategy Applied</p>
                      <p className="font-medium">{cmp.actionTaken}</p>
                      <p className="text-[11px] text-[#94A3B8] leading-snug">{cmp.learnedStrategy}</p>
                    </div>
                    <div className="lg:text-right">
                      <p className="text-[11px] text-[#22C55E]">Verified New Result</p>
                      <p className="font-mono text-lg font-semibold text-[#22C55E] mt-1 tabular-nums">
                        {cmp.learnedValue.toLocaleString()} ({cmp.percentDifference >= 0 ? '+' : ''}
                        {cmp.percentDifference}%)
                      </p>
                      <button
                        onClick={() => onOpenTask(cmp.taskId)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#FF6B35] hover:underline mt-2 cursor-pointer"
                      >
                        Inspect evidence <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Learning Timeline & Recurring Patterns */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
              <div className="flex items-center gap-2 mb-5">
                <Brain className="w-4 h-4 text-[#8B5CF6]" />
                <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                  Learning Timeline
                </h2>
              </div>
              <div className="space-y-4">
                {data.timeline.map((step) => (
                  <div
                    key={step.taskId}
                    className="flex items-start justify-between gap-4 pb-4 border-b border-[#30343D]/50 last:border-0"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-[#F8FAFC]">{step.taskName}</span>
                        <span className="text-[#94A3B8]">·</span>
                        <span className="text-[#94A3B8]">{CATEGORY_LABELS[step.category]}</span>
                        <span className="text-[#94A3B8]">·</span>
                        <StatusText status={step.evalStatus} />
                        {step.repeatedMistakePrevented && (
                          <span className="inline-flex items-center gap-1 text-[#22C55E] font-medium">
                            <CheckCircle2 className="w-3 h-3" /> Error prevented
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#94A3B8] leading-relaxed">
                        {step.summary ?? 'Task awaiting evaluation summary.'}
                      </p>
                      <p className="text-[11px] text-[#94A3B8]/70">
                        {formatDateTime(step.createdAt)} · Mode: {step.mode}
                        {step.scorePct !== null ? ` · Eval ${step.scorePct}%` : ''}
                      </p>
                    </div>
                    <button
                      onClick={() => onOpenTask(step.taskId)}
                      className="text-xs text-[#FF6B35] hover:underline shrink-0 cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="xl:col-span-4 rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
              <h2 className="font-display text-lg font-semibold text-[#F8FAFC] mb-4">
                Recurring Patterns
              </h2>
              {data.recurringPatterns.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No recurring patterns identified yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.recurringPatterns.map((p) => (
                    <div
                      key={p.ruleKey}
                      className="flex items-center justify-between gap-3 py-2 border-b border-[#30343D]/50 last:border-0 text-xs"
                    >
                      <span className="text-[#F8FAFC] capitalize">{p.ruleKey}</span>
                      <span className="font-mono text-[#8B5CF6] tabular-nums">
                        {p.occurrences} event(s)
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-6 pt-4 border-t border-[#30343D]/60 text-[11px] text-[#94A3B8] leading-relaxed">
                EVOLearn AI uses memory-based adaptive learning: validated rules are retrieved and applied at runtime without claiming base model weight retraining.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
