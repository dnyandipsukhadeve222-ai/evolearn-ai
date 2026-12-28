export type PageId =
  | 'dashboard'
  | 'new_analysis'
  | 'live_agent'
  | 'experience_memory'
  | 'learning_insights'
  | 'analytics'
  | 'task_history';

export type AnalysisCategory =
  | 'sales'
  | 'student_marks'
  | 'expenses'
  | 'ecommerce'
  | 'inventory'
  | 'attendance'
  | 'customer_feedback';

export const CATEGORY_LABELS: Record<AnalysisCategory, string> = {
  sales: 'Sales Data',
  student_marks: 'Student Marks',
  expenses: 'Expense Data',
  ecommerce: 'E-commerce Orders',
  inventory: 'Inventory Data',
  attendance: 'Attendance Data',
  customer_feedback: 'Customer Feedback',
};

export interface HealthInfo {
  ok: boolean;
  database: string;
  aiConfigured: boolean;
  model: string;
  counts: { tasks: number; experiences: number; datasets: number };
}

export interface DemoDatasetMeta {
  id: string;
  label: string;
  badge: string;
  fileName: string;
  category: AnalysisCategory;
  description: string;
  suggestedPrompt: string;
}

export interface InspectedDataset {
  fileName: string;
  fileSize: number;
  fileType: string;
  sheets: string[];
  selectedSheet: string;
  rowCount: number;
  columnCount: number;
  columns: string[];
  previewRows: Array<Record<string, unknown>>;
}

export interface DashboardData {
  kpis: {
    totalAnalyses: number;
    successfulTasks: number;
    evaluatedTasks: number;
    agentSuccessRate: number | null;
    learnedExperiences: number;
    repeatedMistakesPrevented: number;
  };
  performanceTrend: Array<{
    label: string;
    taskId: string;
    taskName: string;
    score: number;
    beforeLearning: number | null;
    afterLearning: number | null;
  }>;
  experienceDistribution: Array<{ name: string; value: number; color: string }>;
  liveAgent: {
    taskId: string;
    taskName: string;
    fileName: string;
    status: string;
    currentStage: string;
    progressPct: number;
    executionMs: number | null;
    mode: string;
  } | null;
  recentActivity: Array<{
    id: string;
    taskId: string;
    taskName: string;
    stage: string;
    level: string;
    message: string;
    createdAt: string;
  }>;
  recommendations: Array<{
    id: string;
    title: string;
    detail: string;
    impact: string;
    confidence: number;
    source: string;
    taskId?: string;
  }>;
  recentTasks: Array<{
    id: string;
    taskName: string;
    datasetName: string;
    fileName: string;
    isDemo: boolean;
    category: AnalysisCategory;
    status: string;
    mode: string;
    evalStatus: string | null;
    executionMs: number | null;
    createdAt: string;
  }>;
  aiConfigured: boolean;
}

export interface AgentEvent {
  id: string;
  taskId: string;
  stage: string;
  stageStatus: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  level: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS' | 'LEARNING';
  message: string;
  details?: Record<string, unknown> | null;
  progressPct: number;
  createdAt: string;
}

export interface TaskMetric {
  key: string;
  label: string;
  value: number;
  formatted: string;
  unit?: string;
  note?: string;
  baselineValue?: number;
}

export interface TaskChart {
  id: string;
  title: string;
  type: 'bar' | 'line' | 'pie' | 'area';
  xKey: string;
  yKeys: Array<{ key: string; label: string; color: string }>;
  data: Array<Record<string, string | number>>;
}

export interface TaskDetailPayload {
  task: {
    id: string;
    datasetId: string;
    taskName: string;
    datasetName: string;
    fileName: string;
    fileSize: number;
    sheetName?: string;
    rowCount: number;
    columnCount: number;
    columns: string[];
    isDemo: boolean;
    category: AnalysisCategory;
    prompt: string;
    preferences: Record<string, boolean>;
    mode: 'learned' | 'baseline';
    status: 'pending' | 'running' | 'completed' | 'failed';
    currentStage: string;
    progressPct: number;
    attempts: number;
    executionMs: number | null;
    errorMessage: string | null;
    createdAt: string;
    startedAt: string | null;
    completedAt: string | null;
  };
  events: AgentEvent[];
  result: {
    metrics: TaskMetric[];
    charts: TaskChart[];
    summaryTable: Array<Record<string, string | number>>;
    summaryColumns: string[];
    dataQualityIssues: Array<{
      id: string;
      type: string;
      severity: 'high' | 'medium' | 'low';
      column?: string;
      count: number;
      message: string;
      sampleValues?: string[];
      proposedFix: string;
      requiresConfirmation: boolean;
      businessImpact?: string;
    }>;
    appliedTransformations: Array<{
      id: string;
      action: string;
      column?: string;
      affectedRows: number;
      reason: string;
      source: string;
      experienceId?: string;
      beforeValue?: number | string;
      afterValue?: number | string;
    }>;
    baselineComparison: {
      metricLabel: string;
      baselineValue: number;
      learnedValue: number;
      difference: number;
      percentDifference: number;
      explanation: string;
    } | null;
    aiInsights: {
      available: boolean;
      model: string;
      error?: string;
      executiveSummary: string;
      insights: string[];
      recommendations: Array<{
        title: string;
        detail: string;
        impact: string;
        confidence: number;
      }>;
      planSteps?: string[];
    } | null;
    rawSampleRows: Array<Record<string, unknown>>;
    cleanedSampleRows: Array<Record<string, unknown>>;
  } | null;
  evaluation: {
    id: string;
    status: string;
    passedChecks: number;
    totalChecks: number;
    scorePct: number;
    issuesDetectedCount: number;
    repeatedMistakePrevented: boolean;
    checks: Array<{ name: string; passed: boolean; detail: string; ruleKey?: string }>;
    summary: string;
    improvementMeasured: number | null;
    improvementUnit: string | null;
    evaluatedAt: string;
  } | null;
  retrievedExperiences: Array<{
    id: string;
    similarityScore: number;
    retrievalMethod: string;
    matchedTerms: string[];
    applied: boolean;
    preventedIssue: boolean;
    outcomeAfterReuse: string | null;
    problemDetected: string;
    rootCause: string;
    learnedLesson: string;
    recommendedAction: string;
    validationStatus: string;
    ruleKey: string;
    category: AnalysisCategory;
  }>;
  generatedLessons: Array<{
    id: string;
    category: AnalysisCategory;
    problemDetected: string;
    rootCause: string;
    learnedLesson: string;
    recommendedAction: string;
    validationStatus: string;
    confidenceScore: number;
    ruleKey: string;
    createdAt: string;
  }>;
  feedback: Array<{
    id: string;
    rating: string;
    comment: string;
    expectedNote: string | null;
    createdAt: string;
  }>;
}

export interface ExperienceItem {
  id: string;
  taskId: string;
  category: AnalysisCategory;
  problemDetected: string;
  rootCause: string;
  learnedLesson: string;
  recommendedAction: string;
  validationStatus: 'pending' | 'validated' | 'rejected' | 'archived';
  confidenceScore: number;
  keywords: string[];
  ruleKey: string;
  timesReused: number;
  outcomeSummary: string | null;
  hasEmbedding: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface AnalyticsPayload {
  summary: {
    totalTasks: number;
    evaluatedTasks: number;
    validatedSuccess: number;
    failedTasks: number;
    unevaluatedTasks: number;
    successRate: number | null;
    reuseRate: number | null;
  };
  charts: {
    successOverTime: Array<{ label: string; taskName: string; rate: number }>;
    beforeAfter: Array<{ group: string; avgScore: number; tasks: number }>;
    failureFrequency: Array<{ category: string; issues: number }>;
    mistakeReduction: Array<{ label: string; prevented: number; unmitigated: number }>;
    reuseTrend: Array<{ label: string; rate: number }>;
    executionTimes: Array<{ label: string; seconds: number; taskName: string }>;
    categoryDistribution: Array<{ name: string; value: number }>;
    stagePerformance: Array<{ stage: string; completed: number; warnings: number }>;
  };
}

export interface InsightsPayload {
  counts: {
    detectedMistakes: number;
    validatedLessons: number;
    pendingLessons: number;
    reusedLessons: number;
  };
  experiences: ExperienceItem[];
  timeline: Array<{
    taskId: string;
    taskName: string;
    category: AnalysisCategory;
    mode: string;
    evalStatus: string | null;
    scorePct: number | null;
    summary: string | null;
    repeatedMistakePrevented: boolean;
    createdAt: string;
  }>;
  comparisons: Array<{
    taskId: string;
    taskName: string;
    category: AnalysisCategory;
    createdAt: string;
    metricLabel: string;
    baselineValue: number;
    learnedValue: number;
    difference: number;
    percentDifference: number;
    explanation: string;
    learnedStrategy: string;
    actionTaken: string;
  }>;
  recurringPatterns: Array<{ ruleKey: string; occurrences: number }>;
}

export interface TaskListItem {
  id: string;
  datasetId: string;
  taskName: string;
  datasetName: string;
  fileName: string;
  isDemo: boolean;
  category: AnalysisCategory;
  mode: 'learned' | 'baseline';
  status: 'pending' | 'running' | 'completed' | 'failed';
  currentStage: string;
  progressPct: number;
  attempts: number;
  executionMs: number | null;
  evalStatus: string | null;
  evalScorePct: number | null;
  repeatedMistakePrevented: boolean;
  lessonsApplied: number;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface NotificationItem {
  id: string;
  taskId: string;
  taskName: string;
  level: string;
  stage: string;
  message: string;
  createdAt: string;
}

export type DiffRowStatus = 'unchanged' | 'modified' | 'removed' | 'flagged';

export interface DiffCellChange {
  column: string;
  before: string;
  after: string;
  kind: 'fixed' | 'flagged';
  reason: string;
}

export interface DiffRowItem {
  rowIndex: number;
  recordId: string;
  status: DiffRowStatus;
  reasons: string[];
  original: Record<string, unknown>;
  cleaned: Record<string, unknown> | null;
  cellDiffs: DiffCellChange[];
}

export interface DatasetDiffPayload {
  taskId: string;
  taskName: string;
  fileName: string;
  columns: string[];
  summary: {
    originalRowCount: number;
    cleanedRowCount: number;
    removedCount: number;
    modifiedCount: number;
    flaggedCount: number;
    unchangedCount: number;
    cellsFixedCount: number;
    cellsFlaggedCount: number;
    duplicateRowsRemoved: number;
    negativeRowsRemoved: number;
    casingFixes: number;
    numericFormatFixes: number;
    calculationFixes: number;
    dateFixes: number;
  };
  rows: DiffRowItem[];
  changeLog: Array<{
    rowIndex: number;
    recordId: string;
    status: DiffRowStatus;
    column: string;
    originalValue: string;
    cleanedValue: string;
    reason: string;
  }>;
}

