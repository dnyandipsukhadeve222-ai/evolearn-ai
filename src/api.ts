import type {
  AgentEvent,
  AnalyticsPayload,
  AnalysisCategory,
  DashboardData,
  DatasetDiffPayload,
  DemoDatasetMeta,
  ExperienceItem,
  HealthInfo,
  InsightsPayload,
  InspectedDataset,
  NotificationItem,
  TaskDetailPayload,
  TaskListItem,
} from './types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) errMsg = body.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(errMsg);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => requestJson<HealthInfo>('/api/health'),
  dashboard: (range: string) =>
    requestJson<DashboardData>(`/api/dashboard?range=${encodeURIComponent(range)}`),
  demoDatasets: () => requestJson<{ datasets: DemoDatasetMeta[] }>('/api/demo-datasets'),
  inspectDataset: async (file: File, sheetName?: string): Promise<InspectedDataset> => {
    const fd = new FormData();
    fd.append('file', file);
    if (sheetName) fd.append('sheetName', sheetName);
    return requestJson<InspectedDataset>('/api/datasets/inspect', {
      method: 'POST',
      body: fd,
    });
  },
  uploadDataset: async (
    file: File,
    category: AnalysisCategory,
    sheetName?: string,
    name?: string
  ) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', category);
    if (sheetName) fd.append('sheetName', sheetName);
    if (name) fd.append('name', name);
    return requestJson<{ id: string; name: string; fileName: string; rowCount: number; columnCount: number }>(
      '/api/datasets/upload',
      { method: 'POST', body: fd }
    );
  },
  loadDemoDataset: (demoId: string) =>
    requestJson<{
      id: string;
      name: string;
      fileName: string;
      fileSize: number;
      sheets: string[];
      selectedSheet: string;
      category: AnalysisCategory;
      rowCount: number;
      columnCount: number;
      columns: string[];
      previewRows: Array<Record<string, unknown>>;
      suggestedPrompt: string;
      isDemo: boolean;
    }>('/api/datasets/load-demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ demoId }),
    }),
  createTask: (payload: {
    datasetId: string;
    taskName?: string;
    category: AnalysisCategory;
    prompt: string;
    mode?: 'learned' | 'baseline';
    preferences: {
      automaticAnalysis: boolean;
      customAnalysis: boolean;
      dataQualityValidation: boolean;
      usePreviousLearning: boolean;
      saveExperience: boolean;
      autoCleanQuality?: boolean;
    };
  }) =>
    requestJson<{ taskId: string; status: string }>('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  listTasks: (params: {
    search?: string;
    category?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.category) qs.set('category', params.category);
    if (params.status) qs.set('status', params.status);
    qs.set('page', String(params.page ?? 1));
    qs.set('limit', String(params.limit ?? 15));
    return requestJson<{ total: number; page: number; limit: number; tasks: TaskListItem[] }>(
      `/api/tasks?${qs.toString()}`
    );
  },
  getTask: (taskId: string) => requestJson<TaskDetailPayload>(`/api/tasks/${taskId}`),
  getTaskDiff: (taskId: string) => requestJson<DatasetDiffPayload>(`/api/tasks/${taskId}/diff`),
  deleteTask: (taskId: string) =>
    requestJson<{ ok: boolean; id: string }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
    }),
  rerunTask: (taskId: string, mode: 'learned' | 'baseline') =>
    requestJson<{ taskId: string; status: string; mode: string }>(`/api/tasks/${taskId}/rerun`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    }),
  submitFeedback: (
    taskId: string,
    payload: { rating: 'accurate' | 'needs_improvement' | 'incorrect'; comment: string; expectedNote?: string }
  ) =>
    requestJson<{ id: string }>(`/api/tasks/${taskId}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  listExperiences: (params: {
    search?: string;
    category?: string;
    status?: string;
    sort?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.category) qs.set('category', params.category);
    if (params.status) qs.set('status', params.status);
    if (params.sort) qs.set('sort', params.sort);
    return requestJson<{ experiences: ExperienceItem[] }>(`/api/experiences?${qs.toString()}`);
  },
  updateExperience: (
    id: string,
    payload: {
      learnedLesson?: string;
      recommendedAction?: string;
      rootCause?: string;
      validationStatus?: 'pending' | 'validated' | 'rejected' | 'archived';
    }
  ) =>
    requestJson<{ ok: boolean }>(`/api/experiences/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteExperience: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/experiences/${id}`, { method: 'DELETE' }),
  analytics: (range: string, category: string) =>
    requestJson<AnalyticsPayload>(
      `/api/analytics?range=${encodeURIComponent(range)}&category=${encodeURIComponent(category)}`
    ),
  insights: () => requestJson<InsightsPayload>('/api/insights'),
  notifications: () => requestJson<{ notifications: NotificationItem[] }>('/api/notifications'),
  search: (q: string) =>
    requestJson<{
      tasks: Array<{ id: string; task_name: string; category: string; status: string; file_name: string }>;
      experiences: Array<{ id: string; category: string; learned_lesson: string; problem_detected: string; validation_status: string }>;
    }>(`/api/search?q=${encodeURIComponent(q)}`),
  clearWorkspace: () => requestJson<{ ok: boolean }>('/api/workspace/clear', { method: 'POST' }),
};

export function subscribeTaskEvents(
  taskId: string,
  onEvent: (event: AgentEvent) => void,
  onDone?: () => void
): () => void {
  const source = new EventSource(`/api/tasks/${encodeURIComponent(taskId)}/stream`);
  source.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as AgentEvent;
      onEvent(parsed);
    } catch {
      // ignore malformed frames
    }
  };
  source.addEventListener('done', () => {
    onDone?.();
    source.close();
  });
  source.onerror = () => {
    // Allow graceful completion; browser auto-reconnects if still open
  };
  return () => source.close();
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
