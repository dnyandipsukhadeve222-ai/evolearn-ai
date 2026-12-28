export type AnalysisCategory =
  | 'sales'
  | 'student_marks'
  | 'expenses'
  | 'ecommerce'
  | 'inventory'
  | 'attendance'
  | 'customer_feedback';

export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed';
export type StageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
export type ValidationStatus = 'pending' | 'validated' | 'rejected' | 'archived';

export type WorkflowStageId =
  | 'user_task'
  | 'dataset_validation'
  | 'experience_retrieval'
  | 'data_analysis'
  | 'result_evaluation'
  | 'reflection'
  | 'learning'
  | 'experience_memory'
  | 'final_result';

export interface DataQualityIssue {
  id: string;
  type:
    | 'duplicate_records'
    | 'missing_values'
    | 'invalid_dates'
    | 'invalid_numeric'
    | 'inconsistent_columns'
    | 'invalid_types'
    | 'negative_values'
    | 'outliers'
    | 'calculation_risk';
  severity: 'high' | 'medium' | 'low';
  column?: string;
  count: number;
  message: string;
  sampleValues?: string[];
  proposedFix: string;
  requiresConfirmation: boolean;
  businessImpact?: string;
}

export interface TransformationRecord {
  id: string;
  action: string;
  column?: string;
  affectedRows: number;
  reason: string;
  source: 'validation' | 'experience_lesson' | 'user_preference';
  experienceId?: string;
  beforeValue?: number | string;
  afterValue?: number | string;
}

export interface AnalysisMetric {
  key: string;
  label: string;
  value: number;
  formatted: string;
  unit?: string;
  note?: string;
  baselineValue?: number;
}

export interface ChartSeries {
  id: string;
  title: string;
  type: 'bar' | 'line' | 'pie' | 'area';
  xKey: string;
  yKeys: Array<{ key: string; label: string; color: string }>;
  data: Array<Record<string, string | number>>;
}

export interface DeterministicAnalysisResult {
  category: AnalysisCategory;
  rowCountRaw: number;
  rowCountAnalyzed: number;
  columnCount: number;
  columns: Array<{ name: string; inferredType: string; missingCount: number; uniqueCount: number }>;
  metrics: AnalysisMetric[];
  charts: ChartSeries[];
  summaryTable: Array<Record<string, string | number>>;
  summaryTableColumns: string[];
  dataQualityIssues: DataQualityIssue[];
  appliedTransformations: TransformationRecord[];
  baselineComparison?: {
    metricLabel: string;
    baselineValue: number;
    learnedValue: number;
    difference: number;
    percentDifference: number;
    explanation: string;
  };
  cleanedRows: Array<Record<string, unknown>>;
  rawSampleRows: Array<Record<string, unknown>>;
  cleanedSampleRows: Array<Record<string, unknown>>;
  findings: string[];
  categorySpecificNotes: string[];
}

export interface AiInsightsPayload {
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
}

export interface ReflectionPayload {
  available: boolean;
  model: string;
  error?: string;
  problemDetected: string;
  rootCause: string;
  learnedLesson: string;
  recommendedAction: string;
  applicableCategories: AnalysisCategory[];
  keywords: string[];
  ruleKey: string;
  severity: 'high' | 'medium' | 'low';
}

export interface AgentEventRecord {
  id: string;
  taskId: string;
  stage: WorkflowStageId;
  stageStatus: StageStatus;
  level: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS' | 'LEARNING';
  message: string;
  details?: Record<string, unknown> | null;
  progressPct: number;
  createdAt: string;
}

export interface ExperienceRecord {
  id: string;
  taskId: string;
  category: AnalysisCategory;
  problemDetected: string;
  rootCause: string;
  learnedLesson: string;
  recommendedAction: string;
  validationStatus: ValidationStatus;
  confidenceScore: number;
  keywords: string[];
  ruleKey: string;
  timesReused: number;
  outcomeSummary: string | null;
  hasEmbedding: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface RetrievedExperienceMatch {
  experience: ExperienceRecord;
  score: number;
  method: 'semantic_hybrid' | 'keyword';
  matchedTerms: string[];
  applied: boolean;
}
