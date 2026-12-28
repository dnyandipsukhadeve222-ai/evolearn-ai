import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'evolearn.db');

export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_type TEXT NOT NULL,
      sheet_name TEXT,
      available_sheets_json TEXT NOT NULL DEFAULT '[]',
      category TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      column_count INTEGER NOT NULL,
      columns_json TEXT NOT NULL,
      raw_rows_json TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analysis_tasks (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      task_name TEXT NOT NULL,
      category TEXT NOT NULL,
      prompt TEXT NOT NULL,
      preferences_json TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'learned',
      status TEXT NOT NULL DEFAULT 'pending',
      current_stage TEXT NOT NULL DEFAULT 'user_task',
      progress_pct INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 1,
      execution_ms INTEGER,
      error_message TEXT,
      parent_task_id TEXT,
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS task_results (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL UNIQUE,
      metrics_json TEXT NOT NULL,
      charts_json TEXT NOT NULL,
      summary_table_json TEXT NOT NULL,
      summary_columns_json TEXT NOT NULL,
      data_quality_issues_json TEXT NOT NULL,
      applied_transformations_json TEXT NOT NULL,
      cleaned_rows_json TEXT NOT NULL,
      baseline_comparison_json TEXT,
      ai_insights_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES analysis_tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS agent_events (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      stage_status TEXT NOT NULL,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      details_json TEXT,
      progress_pct INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES analysis_tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS evaluations (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL,
      passed_checks INTEGER NOT NULL,
      total_checks INTEGER NOT NULL,
      score_pct REAL NOT NULL,
      issues_detected_count INTEGER NOT NULL,
      repeated_mistake_prevented INTEGER NOT NULL DEFAULT 0,
      checks_json TEXT NOT NULL,
      summary TEXT NOT NULL,
      improvement_measured REAL,
      improvement_unit TEXT,
      evaluated_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES analysis_tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS experiences (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      category TEXT NOT NULL,
      problem_detected TEXT NOT NULL,
      root_cause TEXT NOT NULL,
      learned_lesson TEXT NOT NULL,
      recommended_action TEXT NOT NULL,
      validation_status TEXT NOT NULL DEFAULT 'pending',
      confidence_score REAL NOT NULL DEFAULT 0.75,
      keywords_json TEXT NOT NULL DEFAULT '[]',
      rule_key TEXT NOT NULL,
      embedding_json TEXT,
      times_reused INTEGER NOT NULL DEFAULT 0,
      outcome_summary TEXT,
      created_at TEXT NOT NULL,
      last_used_at TEXT,
      FOREIGN KEY (task_id) REFERENCES analysis_tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS experience_usage (
      id TEXT PRIMARY KEY,
      experience_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      similarity_score REAL NOT NULL,
      retrieval_method TEXT NOT NULL,
      matched_terms_json TEXT NOT NULL DEFAULT '[]',
      applied INTEGER NOT NULL DEFAULT 1,
      prevented_issue INTEGER NOT NULL DEFAULT 0,
      outcome_after_reuse TEXT,
      used_at TEXT NOT NULL,
      FOREIGN KEY (experience_id) REFERENCES experiences(id) ON DELETE CASCADE,
      FOREIGN KEY (task_id) REFERENCES analysis_tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_feedback (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      rating TEXT NOT NULL,
      comment TEXT NOT NULL,
      expected_note TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES analysis_tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS generated_reports (
      id TEXT PRIMARY KEY,
      task_id TEXT,
      report_type TEXT NOT NULL,
      format TEXT NOT NULL,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES analysis_tasks(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status ON analysis_tasks(status);
    CREATE INDEX IF NOT EXISTS idx_tasks_category ON analysis_tasks(category);
    CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON analysis_tasks(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_events_task_id ON agent_events(task_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_experiences_category ON experiences(category);
    CREATE INDEX IF NOT EXISTS idx_experiences_rule_key ON experiences(rule_key);
    CREATE INDEX IF NOT EXISTS idx_experiences_status ON experiences(validation_status);
    CREATE INDEX IF NOT EXISTS idx_usage_task_id ON experience_usage(task_id);
    CREATE INDEX IF NOT EXISTS idx_usage_experience_id ON experience_usage(experience_id);
  `);
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getDbPath(): string {
  return DB_PATH;
}
