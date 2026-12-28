-- EVOLearn AI Supabase PostgreSQL + pgvector Migration (002)
-- Optional cloud database migration for production PostgreSQL deployments

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  file_type TEXT NOT NULL,
  sheet_name TEXT,
  available_sheets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  category TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  column_count INTEGER NOT NULL,
  columns_json JSONB NOT NULL,
  raw_rows_json JSONB NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS analysis_tasks (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  task_name TEXT NOT NULL,
  category TEXT NOT NULL,
  prompt TEXT NOT NULL,
  preferences_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  mode TEXT NOT NULL DEFAULT 'learned',
  status TEXT NOT NULL DEFAULT 'pending',
  current_stage TEXT NOT NULL DEFAULT 'user_task',
  progress_pct INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 1,
  execution_ms INTEGER,
  error_message TEXT,
  parent_task_id TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_results (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL UNIQUE REFERENCES analysis_tasks(id) ON DELETE CASCADE,
  metrics_json JSONB NOT NULL,
  charts_json JSONB NOT NULL,
  summary_table_json JSONB NOT NULL,
  summary_columns_json JSONB NOT NULL,
  data_quality_issues_json JSONB NOT NULL,
  applied_transformations_json JSONB NOT NULL,
  cleaned_rows_json JSONB NOT NULL,
  baseline_comparison_json JSONB,
  ai_insights_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_events (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES analysis_tasks(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  stage_status TEXT NOT NULL,
  level TEXT NOT NULL,
  message TEXT NOT NULL,
  details_json JSONB,
  progress_pct INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evaluations (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL UNIQUE REFERENCES analysis_tasks(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  passed_checks INTEGER NOT NULL,
  total_checks INTEGER NOT NULL,
  score_pct DOUBLE PRECISION NOT NULL,
  issues_detected_count INTEGER NOT NULL,
  repeated_mistake_prevented BOOLEAN NOT NULL DEFAULT FALSE,
  checks_json JSONB NOT NULL,
  summary TEXT NOT NULL,
  improvement_measured DOUBLE PRECISION,
  improvement_unit TEXT,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS experiences (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES analysis_tasks(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  problem_detected TEXT NOT NULL,
  root_cause TEXT NOT NULL,
  learned_lesson TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  validation_status TEXT NOT NULL DEFAULT 'pending',
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0.75,
  keywords_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  rule_key TEXT NOT NULL,
  embedding vector(768),
  times_reused INTEGER NOT NULL DEFAULT 0,
  outcome_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS experience_usage (
  id TEXT PRIMARY KEY,
  experience_id TEXT NOT NULL REFERENCES experiences(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES analysis_tasks(id) ON DELETE CASCADE,
  similarity_score DOUBLE PRECISION NOT NULL,
  retrieval_method TEXT NOT NULL,
  matched_terms_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  applied BOOLEAN NOT NULL DEFAULT TRUE,
  prevented_issue BOOLEAN NOT NULL DEFAULT FALSE,
  outcome_after_reuse TEXT,
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_feedback (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES analysis_tasks(id) ON DELETE CASCADE,
  rating TEXT NOT NULL,
  comment TEXT NOT NULL,
  expected_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS generated_reports (
  id TEXT PRIMARY KEY,
  task_id TEXT REFERENCES analysis_tasks(id) ON DELETE SET NULL,
  report_type TEXT NOT NULL,
  format TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_experiences_embedding ON experiences USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON analysis_tasks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_task_id ON agent_events(task_id, created_at ASC);
