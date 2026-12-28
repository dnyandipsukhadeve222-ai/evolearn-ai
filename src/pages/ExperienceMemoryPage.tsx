import { useEffect, useState } from 'react';
import {
  Archive,
  Brain,
  CheckCircle2,
  Edit3,
  Eye,
  Search,
  Trash2,
} from 'lucide-react';
import { api, formatDateTime } from '../api';
import { EmptyState, Modal, StatusText, useToast } from '../components/UiPrimitives';
import { CATEGORY_LABELS } from '../types';
import type { ExperienceItem, PageId } from '../types';

export function ExperienceMemoryPage({
  onNavigate,
  onOpenTask,
  refreshKey,
}: {
  onNavigate: (page: PageId) => void;
  onOpenTask: (taskId: string) => void;
  refreshKey: number;
}) {
  const toast = useToast();
  const [items, setItems] = useState<ExperienceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('newest');

  const [selected, setSelected] = useState<ExperienceItem | null>(null);
  const [editing, setEditing] = useState<ExperienceItem | null>(null);
  const [editLesson, setEditLesson] = useState('');
  const [editAction, setEditAction] = useState('');
  const [editRoot, setEditRoot] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ExperienceItem | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.listExperiences({ search, category, status, sort });
      setItems(res.experiences);
    } catch (err) {
      toast.push({
        title: 'Failed to load Experience Memory',
        description: err instanceof Error ? err.message : 'Request failed',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [category, status, sort, refreshKey]);

  const handleSaveEdit = async () => {
    if (!editing) return;
    try {
      await api.updateExperience(editing.id, {
        learnedLesson: editLesson.trim(),
        recommendedAction: editAction.trim(),
        rootCause: editRoot.trim(),
      });
      toast.push({ title: 'Lesson updated', description: 'Saved changes to persistent memory.', variant: 'success' });
      setEditing(null);
      void load();
    } catch (err) {
      toast.push({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Could not update lesson.',
        variant: 'error',
      });
    }
  };

  const handleStatusChange = async (
    item: ExperienceItem,
    nextStatus: 'validated' | 'archived'
  ) => {
    try {
      await api.updateExperience(item.id, { validationStatus: nextStatus });
      toast.push({
        title: nextStatus === 'validated' ? 'Lesson validated' : 'Lesson archived',
        description: `Status updated for ${item.id}.`,
        variant: 'success',
      });
      void load();
    } catch (err) {
      toast.push({
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Server error',
        variant: 'error',
      });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteExperience(deleteTarget.id);
      toast.push({ title: 'Experience deleted', description: `Removed ${deleteTarget.id}.`, variant: 'info' });
      setDeleteTarget(null);
      void load();
    } catch (err) {
      toast.push({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Server error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F8FAFC]">
            Experience Memory
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Persistent memory-based adaptive learning store. Retrieved via semantic embeddings with keyword fallback.
          </p>
        </div>
        <span className="text-xs text-[#94A3B8] tabular-nums">
          {items.length} stored experience(s)
        </span>
      </div>

      {/* Filters bar */}
      <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
          className="relative flex-1"
        >
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lessons, problems, root causes, keywords..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]/60 focus:outline-none focus:border-[#8B5CF6]"
          />
        </form>
        <div className="flex flex-wrap gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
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
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC]"
          >
            <option value="all">All Statuses</option>
            <option value="validated">Validated</option>
            <option value="pending">Pending Review</option>
            <option value="rejected">Rejected</option>
            <option value="archived">Archived</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC]"
          >
            <option value="newest">Newest First</option>
            <option value="most_reused">Most Reused</option>
            <option value="highest_confidence">Highest Confidence</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>
      </div>

      {/* Cards Grid */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-52 rounded-2xl skeleton-shimmer" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70">
          <EmptyState
            icon={Brain}
            title="Experience Memory is empty"
            description="When EVOLearn AI detects data quality mistakes or evaluates outcomes, verified reusable lessons are persisted here and retrieved on future tasks."
            actionLabel="Run First Analysis"
            onAction={() => onNavigate('new_analysis')}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 hover:border-[#8B5CF6]/60 transition-colors p-5 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-[11px] text-[#94A3B8]">
                    <span className="font-mono">{item.id}</span> · {CATEGORY_LABELS[item.category]} ·{' '}
                    <StatusText status={item.validationStatus} />
                  </div>
                  <span className="font-mono text-xs text-[#8B5CF6] tabular-nums shrink-0">
                    {Math.round(item.confidenceScore * 100)}%
                  </span>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-[#94A3B8]">Problem Detected</p>
                  <p className="text-xs text-[#F8FAFC] mt-0.5 leading-relaxed">
                    {item.problemDetected}
                  </p>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-[#8B5CF6]">Learned Lesson</p>
                  <p className="text-sm font-semibold text-[#F8FAFC] mt-0.5 leading-snug">
                    {item.learnedLesson}
                  </p>
                </div>

                <div className="text-[11px] text-[#94A3B8] flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Reused {item.timesReused}x</span>
                  <span>·</span>
                  <span>{item.hasEmbedding ? 'Semantic Vector' : 'Keyword Rule'}</span>
                  <span>·</span>
                  <span>Created {formatDateTime(item.createdAt)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 mt-4 border-t border-[#30343D]/60">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setSelected(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#22262E] hover:bg-[#2c313b] text-[11px] font-medium text-[#F8FAFC] cursor-pointer"
                  >
                    <Eye className="w-3 h-3" /> Details
                  </button>
                  <button
                    onClick={() => {
                      setEditing(item);
                      setEditLesson(item.learnedLesson);
                      setEditAction(item.recommendedAction);
                      setEditRoot(item.rootCause);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#22262E] hover:bg-[#2c313b] text-[11px] font-medium text-[#F8FAFC] cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  {item.validationStatus !== 'validated' && (
                    <button
                      onClick={() => void handleStatusChange(item, 'validated')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#22C55E]/15 hover:bg-[#22C55E]/25 text-[11px] font-medium text-[#22C55E] cursor-pointer"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Validate
                    </button>
                  )}
                  {item.validationStatus !== 'archived' && (
                    <button
                      onClick={() => void handleStatusChange(item, 'archived')}
                      className="p-1.5 rounded-lg bg-[#22262E] hover:bg-[#2c313b] text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                      title="Archive lesson"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => setDeleteTarget(item)}
                    className="p-1.5 rounded-lg bg-[#22262E] hover:bg-[#EF4444]/15 text-[#94A3B8] hover:text-[#EF4444] cursor-pointer"
                    title="Delete lesson"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Details Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Experience ${selected.id}` : ''}
        subtitle={selected ? `${CATEGORY_LABELS[selected.category]} · Rule: ${selected.ruleKey}` : ''}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div>
              <p className="text-[#94A3B8] font-medium mb-1">Problem Detected</p>
              <p className="text-[#F8FAFC] leading-relaxed">{selected.problemDetected}</p>
            </div>
            <div>
              <p className="text-[#94A3B8] font-medium mb-1">Root Cause</p>
              <p className="text-[#F8FAFC] leading-relaxed">{selected.rootCause}</p>
            </div>
            <div>
              <p className="text-[#8B5CF6] font-medium mb-1">Learned Lesson</p>
              <p className="text-[#F8FAFC] font-medium leading-relaxed">{selected.learnedLesson}</p>
            </div>
            <div>
              <p className="text-[#94A3B8] font-medium mb-1">Recommended Action</p>
              <p className="text-[#F8FAFC] leading-relaxed">{selected.recommendedAction}</p>
            </div>
            {selected.outcomeSummary && (
              <div>
                <p className="text-[#22C55E] font-medium mb-1">Outcome After Reuse</p>
                <p className="text-[#F8FAFC] leading-relaxed">{selected.outcomeSummary}</p>
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-[#30343D]/70">
              <div>
                <p className="text-[#94A3B8]">Status</p>
                <p className="mt-0.5"><StatusText status={selected.validationStatus} /></p>
              </div>
              <div>
                <p className="text-[#94A3B8]">Confidence</p>
                <p className="text-[#F8FAFC] font-mono mt-0.5">{Math.round(selected.confidenceScore * 100)}%</p>
              </div>
              <div>
                <p className="text-[#94A3B8]">Times Reused</p>
                <p className="text-[#F8FAFC] font-mono mt-0.5">{selected.timesReused}</p>
              </div>
            </div>
            <div className="pt-2">
              <button
                onClick={() => {
                  const tid = selected.taskId;
                  setSelected(null);
                  onOpenTask(tid);
                }}
                className="text-[#FF6B35] hover:underline font-medium cursor-pointer"
              >
                Open originating task ({selected.taskId}) →
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit Experience Lesson"
        subtitle="Refine root cause, reusable lesson, or recommended action."
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Root Cause</label>
            <textarea
              rows={2}
              value={editRoot}
              onChange={(e) => setEditRoot(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FF6B35]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Learned Lesson</label>
            <textarea
              rows={3}
              value={editLesson}
              onChange={(e) => setEditLesson(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FF6B35]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Recommended Action</label>
            <textarea
              rows={2}
              value={editAction}
              onChange={(e) => setEditAction(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FF6B35]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setEditing(null)}
              className="px-4 py-2 rounded-lg bg-[#22262E] text-xs font-medium text-[#F8FAFC] cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => void handleSaveEdit()}
              className="px-4 py-2 rounded-lg bg-[#FF6B35] text-xs font-semibold text-[#0B0D10] cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Experience Lesson?"
        maxWidth="max-w-md"
      >
        <p className="text-xs text-[#94A3B8] leading-relaxed">
          This permanently removes <span className="font-mono text-[#F8FAFC]">{deleteTarget?.id}</span> from
          persistent Experience Memory. Future tasks will no longer retrieve this rule.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={() => setDeleteTarget(null)}
            className="px-4 py-2 rounded-lg bg-[#22262E] text-xs font-medium text-[#F8FAFC] cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => void handleDelete()}
            className="px-4 py-2 rounded-lg bg-[#EF4444] text-xs font-semibold text-white cursor-pointer"
          >
            Delete Lesson
          </button>
        </div>
      </Modal>
    </div>
  );
}
