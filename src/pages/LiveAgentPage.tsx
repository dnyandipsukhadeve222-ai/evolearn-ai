import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileSearch,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  XCircle,
} from 'lucide-react';
import { api, formatDuration, subscribeTaskEvents } from '../api';
import { EmptyState, StatusText, useToast } from '../components/UiPrimitives';
import type { AgentEvent, PageId, TaskDetailPayload } from '../types';

const WORKFLOW_STAGES = [
  { id: 'user_task', label: 'User Task', icon: User },
  { id: 'dataset_validation', label: 'Dataset Validation', icon: FileSearch },
  { id: 'experience_retrieval', label: 'Experience Retrieval', icon: Brain },
  { id: 'data_analysis', label: 'Data Analysis Agent', icon: Cpu },
  { id: 'result_evaluation', label: 'Result Evaluation', icon: ShieldCheck },
  { id: 'reflection', label: 'Reflection Agent', icon: Sparkles },
  { id: 'learning', label: 'Learning Agent', icon: RefreshCw },
  { id: 'experience_memory', label: 'Experience Memory', icon: Database },
  { id: 'final_result', label: 'Final Result', icon: CheckCircle2 },
] as const;

export function LiveAgentPage({
  activeTaskId,
  onSelectTask,
  onOpenTaskDetail,
  onNavigate,
  onTaskComplete,
}: {
  activeTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenTaskDetail: (taskId: string) => void;
  onNavigate: (page: PageId) => void;
  onTaskComplete: () => void;
}) {
  const toast = useToast();
  const [recentTaskIds, setRecentTaskIds] = useState<Array<{ id: string; taskName: string; status: string }>>([]);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [detail, setDetail] = useState<TaskDetailPayload | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [streamDone, setStreamDone] = useState(false);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .listTasks({ limit: 8 })
      .then((res) => {
        setRecentTaskIds(res.tasks.map((t) => ({ id: t.id, taskName: t.taskName, status: t.status })));
        if (!activeTaskId && res.tasks.length > 0) {
          onSelectTask(res.tasks[0].id);
        }
      })
      .catch(() => {});
  }, [activeTaskId]);

  useEffect(() => {
    if (!activeTaskId) return;
    setEvents([]);
    setDetail(null);
    setStreamDone(false);
    const startTs = Date.now();
    setElapsedSec(0);

    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - startTs) / 1000);
    }, 150);

    api
      .getTask(activeTaskId)
      .then((res) => {
        setDetail(res);
        if (res.events.length) {
          setEvents(res.events);
        }
        if (res.task.status === 'completed' || res.task.status === 'failed') {
          setStreamDone(true);
          window.clearInterval(timer);
        }
      })
      .catch((err) =>
        toast.push({
          title: 'Failed to load task',
          description: err instanceof Error ? err.message : 'Request failed',
          variant: 'error',
        })
      );

    const unsubscribe = subscribeTaskEvents(
      activeTaskId,
      (evt) => {
        setEvents((prev) => {
          if (prev.some((e) => e.id === evt.id)) return prev;
          return [...prev, evt];
        });
      },
      () => {
        setStreamDone(true);
        window.clearInterval(timer);
        api
          .getTask(activeTaskId)
          .then((res) => {
            setDetail(res);
            onTaskComplete();
          })
          .catch(() => {});
      }
    );

    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [activeTaskId]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [events.length]);

  const stageStatusMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const st of WORKFLOW_STAGES) map.set(st.id, 'pending');
    for (const evt of events) {
      map.set(evt.stage, evt.stageStatus);
    }
    return map;
  }, [events]);

  const progressPct = events.length
    ? events[events.length - 1].progressPct
    : detail?.task.progressPct ?? 0;

  const currentStageId = events.length
    ? events[events.length - 1].stage
    : detail?.task.currentStage ?? 'user_task';

  const isRunning = !streamDone && detail?.task.status !== 'completed' && detail?.task.status !== 'failed';

  if (!activeTaskId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F8FAFC]">
            Live Agent
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Real-time Server-Sent Events monitor for EVOLearn AI execution stages.
          </p>
        </div>
        <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70">
          <EmptyState
            icon={Cpu}
            title="No analysis task selected"
            description="Launch a new analysis to watch each self-learning agent stage stream real events from the backend."
            actionLabel="Start New Analysis"
            onAction={() => onNavigate('new_analysis')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F8FAFC]">
              Live Agent Monitor
            </h1>
            {isRunning && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8B5CF6]">
                <span className="w-2 h-2 rounded-full bg-[#8B5CF6] animate-pulse" />
                Streaming
              </span>
            )}
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {detail?.task.taskName ?? 'Connecting to execution stream...'}
            {detail?.task.mode === 'baseline' ? ' · Baseline Control' : ' · Self-Learning Mode'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {recentTaskIds.length > 0 && (
            <select
              value={activeTaskId}
              onChange={(e) => onSelectTask(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#191C22] border border-[#30343D] text-xs text-[#F8FAFC] max-w-[230px]"
            >
              {recentTaskIds.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.taskName} ({t.status})
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => onOpenTaskDetail(activeTaskId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF6B35] hover:bg-[#ff7a49] text-xs font-semibold text-[#0B0D10] cursor-pointer"
          >
            View Full Report <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Top Execution Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-4">
          <p className="text-xs text-[#94A3B8]">Task Progress</p>
          <p className="font-display text-2xl font-bold text-[#F8FAFC] mt-1 tabular-nums">
            {progressPct}%
          </p>
          <div className="h-1.5 rounded-full bg-[#22262E] mt-2.5 overflow-hidden">
            <motion.div
              className="h-full bg-[#FF6B35] rounded-full"
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.25 }}
            />
          </div>
        </div>
        <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-4">
          <p className="text-xs text-[#94A3B8]">Current Stage</p>
          <p className="font-display text-base font-semibold text-[#F8FAFC] mt-2 capitalize truncate">
            {currentStageId.replaceAll('_', ' ')}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-1">
            Status: <StatusText status={detail?.task.status ?? (isRunning ? 'running' : 'completed')} />
          </p>
        </div>
        <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-4">
          <p className="text-xs text-[#94A3B8]">Elapsed Time</p>
          <p className="font-mono text-2xl font-bold text-[#F8FAFC] mt-1 tabular-nums flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#94A3B8]" />
            {detail?.task.executionMs
              ? formatDuration(detail.task.executionMs)
              : `${elapsedSec.toFixed(1)}s`}
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-1">
            Attempt #{detail?.task.attempts ?? 1}
          </p>
        </div>
        <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-4">
          <p className="text-xs text-[#94A3B8]">Learning Loop Impact</p>
          <p className="font-display text-2xl font-bold text-[#8B5CF6] mt-1 tabular-nums">
            {detail?.retrievedExperiences.length ?? 0} reused
          </p>
          <p className="text-[11px] text-[#94A3B8] mt-1">
            {detail?.generatedLessons.length ?? 0} new lesson(s) saved
          </p>
        </div>
      </div>

      {/* Main Split: Animated 9-Node Workflow + Live Event Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Workflow Graph */}
        <div className="xl:col-span-5 rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
          <h2 className="font-display text-base font-semibold text-[#F8FAFC] mb-4">
            Autonomous Agent Workflow
          </h2>
          <div className="flex flex-col">
            {WORKFLOW_STAGES.map((stage, idx) => {
              const Icon = stage.icon;
              const status = stageStatusMap.get(stage.id) ?? 'pending';
              const isCompleted = status === 'completed';
              const isStageRunning = status === 'running';
              const isFailed = status === 'failed';
              const isSkipped = status === 'skipped';

              const nodeBorder = isCompleted
                ? 'border-[#22C55E]/60 bg-[#22C55E]/5'
                : isStageRunning
                  ? 'border-[#FF6B35] bg-[#FF6B35]/10'
                  : isFailed
                    ? 'border-[#EF4444]/70 bg-[#EF4444]/10'
                    : isSkipped
                      ? 'border-[#30343D]/60 bg-[#111318]/60 opacity-65'
                      : 'border-[#30343D]/70 bg-[#111318]';

              return (
                <div key={stage.id} className="flex flex-col items-stretch">
                  <div className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border transition-colors ${nodeBorder}`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#22262E] flex items-center justify-center shrink-0">
                        {isStageRunning ? (
                          <Loader2 className="w-4 h-4 text-[#FF6B35] animate-spin" />
                        ) : isCompleted ? (
                          <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                        ) : isFailed ? (
                          <XCircle className="w-4 h-4 text-[#EF4444]" />
                        ) : (
                          <Icon className="w-4 h-4 text-[#94A3B8]" />
                        )}
                      </div>
                      <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                        {stage.label}
                      </span>
                    </div>
                    <span className="text-[11px] font-medium capitalize text-[#94A3B8] shrink-0">
                      {status}
                    </span>
                  </div>
                  {idx < WORKFLOW_STAGES.length - 1 && (
                    <div className="flex items-center justify-center h-5">
                      <ArrowDown
                        className={`w-3.5 h-3.5 ${
                          isCompleted
                            ? 'text-[#22C55E]'
                            : isStageRunning
                              ? 'text-[#FF6B35] animate-pulse'
                              : 'text-[#30343D]'
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Event Log Panel + Retrieved Lessons / Issues */}
        <div className="xl:col-span-7 space-y-5">
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
                Live Execution Log
              </h2>
              <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                {events.length} event(s)
              </span>
            </div>
            <div className="rounded-xl bg-[#0B0D10] border border-[#30343D]/70 p-4 font-mono text-xs max-h-[360px] overflow-y-auto space-y-2">
              {events.length === 0 ? (
                <p className="text-[#94A3B8]">Waiting for backend SSE events...</p>
              ) : (
                events.map((evt) => {
                  const lvlColor =
                    evt.level === 'SUCCESS'
                      ? 'text-[#22C55E]'
                      : evt.level === 'WARNING'
                        ? 'text-[#F59E0B]'
                        : evt.level === 'ERROR'
                          ? 'text-[#EF4444]'
                          : evt.level === 'LEARNING'
                            ? 'text-[#8B5CF6]'
                            : 'text-[#94A3B8]';
                  return (
                    <div key={evt.id} className="leading-relaxed">
                      <span className="text-[#64748B] mr-2">
                        {new Date(evt.createdAt).toLocaleTimeString('en-US', { hour12: false })}
                      </span>
                      <span className={`font-semibold mr-2 ${lvlColor}`}>[{evt.level}]</span>
                      <span className="text-[#F8FAFC]">{evt.message}</span>
                    </div>
                  );
                })
              )}
              <div ref={logEndRef} />
            </div>
          </div>

          {/* Retrieved Lessons & Detected Issues */}
          {detail && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
                <h3 className="font-display text-sm font-semibold text-[#F8FAFC] mb-3 flex items-center gap-2">
                  <Brain className="w-4 h-4 text-[#8B5CF6]" />
                  Retrieved Lessons ({detail.retrievedExperiences.length})
                </h3>
                {detail.retrievedExperiences.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">
                    {detail.task.mode === 'baseline'
                      ? 'Skipped in Baseline Control mode.'
                      : 'No prior matching lessons found for this pattern.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.retrievedExperiences.map((exp) => (
                      <div key={exp.id} className="rounded-xl bg-[#111318] border border-[#30343D]/70 p-3">
                        <p className="text-xs font-medium text-[#F8FAFC] leading-snug">
                          {exp.learnedLesson}
                        </p>
                        <p className="text-[11px] text-[#94A3B8] mt-1">
                          Match {(exp.similarityScore * 100).toFixed(0)}% ·{' '}
                          {exp.preventedIssue ? (
                            <span className="text-[#22C55E]">Prevented error</span>
                          ) : (
                            'Contextual'
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5">
                <h3 className="font-display text-sm font-semibold text-[#F8FAFC] mb-3 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                  Detected Issues ({detail.result?.dataQualityIssues.length ?? 0})
                </h3>
                {!detail.result || detail.result.dataQualityIssues.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">
                    No data quality anomalies detected.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.result.dataQualityIssues.slice(0, 4).map((iss) => (
                      <div key={iss.id} className="rounded-xl bg-[#111318] border border-[#30343D]/70 p-3">
                        <p className="text-xs font-medium text-[#F8FAFC] leading-snug">
                          {iss.message}
                        </p>
                        <p className="text-[11px] text-[#94A3B8] mt-1 capitalize">
                          Severity: {iss.severity} · {iss.type.replaceAll('_', ' ')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Baseline vs Learned Measured Diff Highlight */}
          {detail?.result?.baselineComparison && (
            <div className="rounded-2xl bg-[#191C22] border border-[#22C55E]/40 p-5">
              <h3 className="font-display text-sm font-semibold text-[#22C55E] mb-1">
                Verified Improvement Applied from Experience Memory
              </h3>
              <p className="text-xs text-[#F8FAFC] leading-relaxed">
                {detail.result.baselineComparison.explanation}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
