import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { buildDatasetDiff, neutralizeSpreadsheetFormula } from './server/cleaner.ts';
import { db, initDatabase, safeJsonParse } from './server/db.ts';
import { DEMO_DATASETS } from './server/demoDatasets.ts';
import { executeTaskPipeline, taskEventBus } from './server/engine.ts';
import { getGeminiModelName, isGeminiConfigured } from './server/gemini.ts';
import type { AnalysisCategory } from './server/types.ts';

dotenv.config();
initDatabase();

const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = Number(process.env.PORT || 3000);
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_EXTENSIONS = new Set(['.csv', '.xlsx', '.xls']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported file type. Upload a CSV, XLSX, or XLS file.'));
      return;
    }
    cb(null, true);
  },
});

const CATEGORY_VALUES = [
  'sales',
  'student_marks',
  'expenses',
  'ecommerce',
  'inventory',
  'attendance',
  'customer_feedback',
] as const;

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function parseSpreadsheetBuffer(
  buffer: Buffer,
  fileName: string,
  requestedSheet?: string
): {
  sheets: string[];
  selectedSheet: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
} {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.csv') {
    const text = buffer.toString('utf8');
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: 'greedy',
      dynamicTyping: false,
    });
    const rows = (parsed.data ?? []).filter((r) =>
      Object.values(r).some((v) => v !== null && v !== undefined && String(v).trim() !== '')
    );
    const columns = parsed.meta.fields?.filter(Boolean) ?? (rows[0] ? Object.keys(rows[0]) : []);
    return {
      sheets: ['Sheet1'],
      selectedSheet: 'Sheet1',
      columns,
      rows,
    };
  }

  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheets = workbook.SheetNames;
  if (!sheets.length) {
    throw new Error('The uploaded Excel workbook contains no sheets.');
  }
  const selectedSheet =
    requestedSheet && sheets.includes(requestedSheet) ? requestedSheet : sheets[0];
  const worksheet = workbook.Sheets[selectedSheet];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
    raw: false,
  });
  const columns = rows.length ? Object.keys(rows[0]) : [];
  return {
    sheets,
    selectedSheet,
    columns,
    rows,
  };
}

function getDateCutoff(range: string): string | null {
  const now = Date.now();
  if (range === '7D' || range === '7d') return new Date(now - 7 * 86400_000).toISOString();
  if (range === '30D' || range === '30d') return new Date(now - 30 * 86400_000).toISOString();
  if (range === '90D' || range === '90d') return new Date(now - 90 * 86400_000).toISOString();
  return null;
}

// Health check
app.get('/api/health', (_req, res) => {
  const counts = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM analysis_tasks) AS tasks,
        (SELECT COUNT(*) FROM experiences) AS experiences,
        (SELECT COUNT(*) FROM datasets) AS datasets`
    )
    .get() as { tasks: number; experiences: number; datasets: number };

  res.json({
    ok: true,
    database: 'sqlite',
    aiConfigured: isGeminiConfigured(),
    model: getGeminiModelName(),
    counts,
  });
});

// Demo Datasets (explicitly labeled as Demo Data)
app.get('/api/demo-datasets', (_req, res) => {
  res.json({
    datasets: DEMO_DATASETS.map((d) => ({
      id: d.id,
      label: d.label,
      badge: d.badge,
      fileName: d.fileName,
      category: d.category,
      description: d.description,
      suggestedPrompt: d.suggestedPrompt,
    })),
  });
});

app.get('/api/demo-datasets/:id/download', (req, res) => {
  const def = DEMO_DATASETS.find((d) => d.id === req.params.id);
  if (!def) {
    res.status(404).json({ error: 'Demo dataset not found.' });
    return;
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${def.fileName}"`);
  res.send(def.csvContent);
});

// Inspect file before saving (sheet detection + preview)
app.post('/api/datasets/inspect', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }
    const requestedSheet = typeof req.body?.sheetName === 'string' ? req.body.sheetName : undefined;
    const parsed = parseSpreadsheetBuffer(req.file.buffer, req.file.originalname, requestedSheet);
    if (!parsed.rows.length || !parsed.columns.length) {
      res.status(400).json({ error: 'The uploaded file appears to be empty.' });
      return;
    }
    res.json({
      fileName: req.file.originalname,
      fileSize: req.file.size,
      fileType: path.extname(req.file.originalname).toLowerCase().replace('.', ''),
      sheets: parsed.sheets,
      selectedSheet: parsed.selectedSheet,
      rowCount: parsed.rows.length,
      columnCount: parsed.columns.length,
      columns: parsed.columns,
      previewRows: parsed.rows.slice(0, 12),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to parse uploaded file.';
    res.status(400).json({ error: message });
  }
});

// Upload & save immutable raw dataset
app.post('/api/datasets/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }
    const categoryParsed = z.enum(CATEGORY_VALUES).safeParse(req.body?.category ?? 'sales');
    const category: AnalysisCategory = categoryParsed.success ? categoryParsed.data : 'sales';
    const requestedSheet = typeof req.body?.sheetName === 'string' ? req.body.sheetName : undefined;

    const parsed = parseSpreadsheetBuffer(req.file.buffer, req.file.originalname, requestedSheet);
    if (!parsed.rows.length || !parsed.columns.length) {
      res.status(400).json({ error: 'The uploaded file contains no data rows.' });
      return;
    }

    const id = makeId('ds');
    const name =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : req.file.originalname.replace(/\.[^.]+$/, '');
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO datasets (
        id, name, file_name, file_size, file_type, sheet_name, available_sheets_json,
        category, row_count, column_count, columns_json, raw_rows_json, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      id,
      name,
      req.file.originalname,
      req.file.size,
      path.extname(req.file.originalname).toLowerCase().replace('.', ''),
      parsed.selectedSheet,
      JSON.stringify(parsed.sheets),
      category,
      parsed.rows.length,
      parsed.columns.length,
      JSON.stringify(parsed.columns),
      JSON.stringify(parsed.rows),
      now
    );

    res.status(201).json({
      id,
      name,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      sheets: parsed.sheets,
      selectedSheet: parsed.selectedSheet,
      category,
      rowCount: parsed.rows.length,
      columnCount: parsed.columns.length,
      columns: parsed.columns,
      previewRows: parsed.rows.slice(0, 12),
      isDemo: false,
      createdAt: now,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to store uploaded dataset.';
    res.status(400).json({ error: message });
  }
});

// Explicitly load a labeled demo dataset into DB
app.post('/api/datasets/load-demo', (req, res) => {
  const schema = z.object({ demoId: z.string().min(1) });
  const parsedBody = schema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ error: 'Invalid demo dataset ID.' });
    return;
  }
  const def = DEMO_DATASETS.find((d) => d.id === parsedBody.data.demoId);
  if (!def) {
    res.status(404).json({ error: 'Demo dataset not found.' });
    return;
  }

  const parsed = parseSpreadsheetBuffer(Buffer.from(def.csvContent, 'utf8'), def.fileName);
  const id = makeId('ds');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO datasets (
      id, name, file_name, file_size, file_type, sheet_name, available_sheets_json,
      category, row_count, column_count, columns_json, raw_rows_json, is_demo, created_at
    ) VALUES (?, ?, ?, ?, 'csv', 'Sheet1', '["Sheet1"]', ?, ?, ?, ?, ?, 1, ?)`
  ).run(
    id,
    def.label,
    def.fileName,
    Buffer.byteLength(def.csvContent, 'utf8'),
    def.category,
    parsed.rows.length,
    parsed.columns.length,
    JSON.stringify(parsed.columns),
    JSON.stringify(parsed.rows),
    now
  );

  res.status(201).json({
    id,
    name: def.label,
    fileName: def.fileName,
    fileSize: Buffer.byteLength(def.csvContent, 'utf8'),
    sheets: ['Sheet1'],
    selectedSheet: 'Sheet1',
    category: def.category,
    rowCount: parsed.rows.length,
    columnCount: parsed.columns.length,
    columns: parsed.columns,
    previewRows: parsed.rows.slice(0, 12),
    suggestedPrompt: def.suggestedPrompt,
    isDemo: true,
    createdAt: now,
  });
});

app.get('/api/datasets/:id', (req, res) => {
  const row = db.prepare(`SELECT * FROM datasets WHERE id = ?`).get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }
  const rawRows = safeJsonParse<Array<Record<string, unknown>>>(row.raw_rows_json as string, []);
  res.json({
    id: row.id,
    name: row.name,
    fileName: row.file_name,
    fileSize: row.file_size,
    fileType: row.file_type,
    sheetName: row.sheet_name,
    category: row.category,
    rowCount: row.row_count,
    columnCount: row.column_count,
    columns: safeJsonParse<string[]>(row.columns_json as string, []),
    previewRows: rawRows.slice(0, 50),
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
  });
});

// Create and start a real AI analysis task
app.post('/api/tasks', (req, res) => {
  const schema = z.object({
    datasetId: z.string().min(1),
    taskName: z.string().min(1).max(160).optional(),
    category: z.enum(CATEGORY_VALUES),
    prompt: z.string().min(3).max(2000),
    mode: z.enum(['learned', 'baseline']).optional().default('learned'),
    preferences: z
      .object({
        automaticAnalysis: z.boolean().default(true),
        customAnalysis: z.boolean().default(false),
        dataQualityValidation: z.boolean().default(true),
        usePreviousLearning: z.boolean().default(true),
        saveExperience: z.boolean().default(true),
        autoCleanQuality: z.boolean().optional().default(false),
      })
      .optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid analysis request.', details: parsed.error.flatten() });
    return;
  }

  const ds = db.prepare(`SELECT id, name, category FROM datasets WHERE id = ?`).get(parsed.data.datasetId) as
    | { id: string; name: string; category: string }
    | undefined;
  if (!ds) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }

  const taskId = makeId('tsk');
  const now = new Date().toISOString();
  const taskName =
    parsed.data.taskName?.trim() ||
    `${ds.name} — ${parsed.data.mode === 'baseline' ? 'Baseline Check' : 'AI Analysis'}`;

  const prefs = parsed.data.preferences ?? {
    automaticAnalysis: true,
    customAnalysis: false,
    dataQualityValidation: true,
    usePreviousLearning: true,
    saveExperience: true,
    autoCleanQuality: false,
  };

  db.prepare(
    `INSERT INTO analysis_tasks (
      id, dataset_id, task_name, category, prompt, preferences_json, mode,
      status, current_stage, progress_pct, attempts, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'user_task', 0, 1, ?)`
  ).run(taskId, ds.id, taskName, parsed.data.category, parsed.data.prompt, JSON.stringify(prefs), parsed.data.mode, now);

  // Trigger real async pipeline immediately without blocking response
  setImmediate(() => {
    void executeTaskPipeline(taskId);
  });

  res.status(201).json({ taskId, status: 'pending' });
});

// List tasks with search, filter, pagination
app.get('/api/tasks', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
  const offset = (page - 1) * limit;

  const where: string[] = [];
  const params: unknown[] = [];

  if (category && category !== 'all') {
    where.push('t.category = ?');
    params.push(category);
  }
  if (status && status !== 'all') {
    where.push('t.status = ?');
    params.push(status);
  }
  if (search) {
    where.push('(LOWER(t.task_name) LIKE ? OR LOWER(d.file_name) LIKE ? OR LOWER(t.id) LIKE ? OR LOWER(t.prompt) LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM analysis_tasks t JOIN datasets d ON d.id = t.dataset_id ${whereSql}`
    )
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(
      `SELECT
        t.*,
        d.name AS dataset_name,
        d.file_name AS file_name,
        d.is_demo AS is_demo,
        e.status AS eval_status,
        e.score_pct AS eval_score_pct,
        e.repeated_mistake_prevented AS repeated_mistake_prevented,
        (SELECT COUNT(*) FROM experience_usage eu WHERE eu.task_id = t.id AND eu.applied = 1) AS lessons_applied
      FROM analysis_tasks t
      JOIN datasets d ON d.id = t.dataset_id
      LEFT JOIN evaluations e ON e.task_id = t.id
      ${whereSql}
      ORDER BY t.created_at DESC
      LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;

  res.json({
    total: totalRow.cnt,
    page,
    limit,
    tasks: rows.map((r) => ({
      id: r.id,
      datasetId: r.dataset_id,
      taskName: r.task_name,
      datasetName: r.dataset_name,
      fileName: r.file_name,
      isDemo: Boolean(r.is_demo),
      category: r.category,
      mode: r.mode,
      status: r.status,
      currentStage: r.current_stage,
      progressPct: Number(r.progress_pct ?? 0),
      attempts: Number(r.attempts ?? 1),
      executionMs: r.execution_ms !== null ? Number(r.execution_ms) : null,
      evalStatus: r.eval_status ?? null,
      evalScorePct: r.eval_score_pct !== null && r.eval_score_pct !== undefined ? Number(r.eval_score_pct) : null,
      repeatedMistakePrevented: Boolean(r.repeated_mistake_prevented),
      lessonsApplied: Number(r.lessons_applied ?? 0),
      errorMessage: r.error_message ?? null,
      createdAt: r.created_at,
      completedAt: r.completed_at ?? null,
    })),
  });
});

// Get complete task details
app.get('/api/tasks/:id', (req, res) => {
  const taskId = req.params.id;
  const task = db
    .prepare(
      `SELECT t.*, d.name AS dataset_name, d.file_name, d.file_size, d.row_count, d.column_count,
              d.columns_json, d.raw_rows_json, d.is_demo, d.sheet_name
       FROM analysis_tasks t
       JOIN datasets d ON d.id = t.dataset_id
       WHERE t.id = ?`
    )
    .get(taskId) as Record<string, unknown> | undefined;

  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }

  const events = db
    .prepare(`SELECT * FROM agent_events WHERE task_id = ? ORDER BY created_at ASC`)
    .all(taskId) as Array<Record<string, unknown>>;

  const resultRow = db
    .prepare(`SELECT * FROM task_results WHERE task_id = ?`)
    .get(taskId) as Record<string, unknown> | undefined;

  const evalRow = db
    .prepare(`SELECT * FROM evaluations WHERE task_id = ?`)
    .get(taskId) as Record<string, unknown> | undefined;

  const retrieved = db
    .prepare(
      `SELECT eu.*, ex.problem_detected, ex.root_cause, ex.learned_lesson, ex.recommended_action,
              ex.validation_status, ex.rule_key, ex.category AS exp_category
       FROM experience_usage eu
       JOIN experiences ex ON ex.id = eu.experience_id
       WHERE eu.task_id = ?
       ORDER BY eu.similarity_score DESC`
    )
    .all(taskId) as Array<Record<string, unknown>>;

  const generatedLessons = db
    .prepare(`SELECT * FROM experiences WHERE task_id = ? ORDER BY created_at DESC`)
    .all(taskId) as Array<Record<string, unknown>>;

  const feedback = db
    .prepare(`SELECT * FROM user_feedback WHERE task_id = ? ORDER BY created_at DESC`)
    .all(taskId) as Array<Record<string, unknown>>;

  const rawRows = safeJsonParse<Array<Record<string, unknown>>>(task.raw_rows_json as string, []);
  const cleanedRows = resultRow
    ? safeJsonParse<Array<Record<string, unknown>>>(resultRow.cleaned_rows_json as string, [])
    : [];

  res.json({
    task: {
      id: task.id,
      datasetId: task.dataset_id,
      taskName: task.task_name,
      datasetName: task.dataset_name,
      fileName: task.file_name,
      fileSize: Number(task.file_size),
      sheetName: task.sheet_name,
      rowCount: Number(task.row_count),
      columnCount: Number(task.column_count),
      columns: safeJsonParse<string[]>(task.columns_json as string, []),
      isDemo: Boolean(task.is_demo),
      category: task.category,
      prompt: task.prompt,
      preferences: safeJsonParse(task.preferences_json as string, {}),
      mode: task.mode,
      status: task.status,
      currentStage: task.current_stage,
      progressPct: Number(task.progress_pct ?? 0),
      attempts: Number(task.attempts ?? 1),
      executionMs: task.execution_ms !== null ? Number(task.execution_ms) : null,
      errorMessage: task.error_message ?? null,
      createdAt: task.created_at,
      startedAt: task.started_at ?? null,
      completedAt: task.completed_at ?? null,
    },
    events: events.map((e) => ({
      id: e.id,
      taskId: e.task_id,
      stage: e.stage,
      stageStatus: e.stage_status,
      level: e.level,
      message: e.message,
      details: safeJsonParse(e.details_json as string, null),
      progressPct: Number(e.progress_pct ?? 0),
      createdAt: e.created_at,
    })),
    result: resultRow
      ? {
          metrics: safeJsonParse(resultRow.metrics_json as string, []),
          charts: safeJsonParse(resultRow.charts_json as string, []),
          summaryTable: safeJsonParse(resultRow.summary_table_json as string, []),
          summaryColumns: safeJsonParse(resultRow.summary_columns_json as string, []),
          dataQualityIssues: safeJsonParse(resultRow.data_quality_issues_json as string, []),
          appliedTransformations: safeJsonParse(resultRow.applied_transformations_json as string, []),
          baselineComparison: safeJsonParse(resultRow.baseline_comparison_json as string, null),
          aiInsights: safeJsonParse(resultRow.ai_insights_json as string, null),
          rawSampleRows: rawRows.slice(0, 25),
          cleanedSampleRows: cleanedRows.slice(0, 25),
        }
      : null,
    evaluation: evalRow
      ? {
          id: evalRow.id,
          status: evalRow.status,
          passedChecks: Number(evalRow.passed_checks),
          totalChecks: Number(evalRow.total_checks),
          scorePct: Number(evalRow.score_pct),
          issuesDetectedCount: Number(evalRow.issues_detected_count),
          repeatedMistakePrevented: Boolean(evalRow.repeated_mistake_prevented),
          checks: safeJsonParse(evalRow.checks_json as string, []),
          summary: evalRow.summary,
          improvementMeasured: evalRow.improvement_measured !== null ? Number(evalRow.improvement_measured) : null,
          improvementUnit: evalRow.improvement_unit ?? null,
          evaluatedAt: evalRow.evaluated_at,
        }
      : null,
    retrievedExperiences: retrieved.map((r) => ({
      id: r.experience_id,
      similarityScore: Number(r.similarity_score),
      retrievalMethod: r.retrieval_method,
      matchedTerms: safeJsonParse<string[]>(r.matched_terms_json as string, []),
      applied: Boolean(r.applied),
      preventedIssue: Boolean(r.prevented_issue),
      outcomeAfterReuse: r.outcome_after_reuse,
      problemDetected: r.problem_detected,
      rootCause: r.root_cause,
      learnedLesson: r.learned_lesson,
      recommendedAction: r.recommended_action,
      validationStatus: r.validation_status,
      ruleKey: r.rule_key,
      category: r.exp_category,
    })),
    generatedLessons: generatedLessons.map((g) => ({
      id: g.id,
      category: g.category,
      problemDetected: g.problem_detected,
      rootCause: g.root_cause,
      learnedLesson: g.learned_lesson,
      recommendedAction: g.recommended_action,
      validationStatus: g.validation_status,
      confidenceScore: Number(g.confidence_score),
      ruleKey: g.rule_key,
      createdAt: g.created_at,
    })),
    feedback: feedback.map((f) => ({
      id: f.id,
      rating: f.rating,
      comment: f.comment,
      expectedNote: f.expected_note,
      createdAt: f.created_at,
    })),
  });
});

// Real-time Server-Sent Events (SSE) for Live Agent page
app.get('/api/tasks/:id/stream', (req, res) => {
  const taskId = req.params.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  // Replay persisted events in chronological order
  const existing = db
    .prepare(`SELECT * FROM agent_events WHERE task_id = ? ORDER BY created_at ASC`)
    .all(taskId) as Array<Record<string, unknown>>;

  const seenIds = new Set<string>();
  for (const e of existing) {
    seenIds.add(String(e.id));
    res.write(
      `data: ${JSON.stringify({
        id: e.id,
        taskId: e.task_id,
        stage: e.stage,
        stageStatus: e.stage_status,
        level: e.level,
        message: e.message,
        details: safeJsonParse(e.details_json as string, null),
        progressPct: Number(e.progress_pct ?? 0),
        createdAt: e.created_at,
      })}\n\n`
    );
  }

  const onEvent = (evt: { id: string; stage: string; stageStatus: string }) => {
    if (seenIds.has(evt.id)) return;
    seenIds.add(evt.id);
    res.write(`data: ${JSON.stringify(evt)}\n\n`);
    if (evt.stage === 'final_result' && (evt.stageStatus === 'completed' || evt.stageStatus === 'failed')) {
      res.write(`event: done\ndata: ${JSON.stringify({ taskId })}\n\n`);
    }
  };

  taskEventBus.on(`task:${taskId}`, onEvent);

  const taskStatus = db
    .prepare(`SELECT status FROM analysis_tasks WHERE id = ?`)
    .get(taskId) as { status: string } | undefined;
  if (taskStatus && (taskStatus.status === 'completed' || taskStatus.status === 'failed')) {
    res.write(`event: done\ndata: ${JSON.stringify({ taskId })}\n\n`);
  }

  const heartbeat = setInterval(() => {
    res.write(`: heartbeat\n\n`);
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    taskEventBus.off(`task:${taskId}`, onEvent);
  });
});

// Re-run analysis (optionally in baseline or learned mode)
app.post('/api/tasks/:id/rerun', (req, res) => {
  const prev = db.prepare(`SELECT * FROM analysis_tasks WHERE id = ?`).get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!prev) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }

  const mode = req.body?.mode === 'baseline' ? 'baseline' : 'learned';
  const newTaskId = makeId('tsk');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO analysis_tasks (
      id, dataset_id, task_name, category, prompt, preferences_json, mode,
      status, current_stage, progress_pct, attempts, parent_task_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'user_task', 0, ?, ?, ?)`
  ).run(
    newTaskId,
    prev.dataset_id,
    `${String(prev.task_name).replace(/ — (Baseline|Re-run).*$/, '')} — ${
      mode === 'baseline' ? 'Baseline Control' : 'Re-run (Learned)'
    }`,
    prev.category,
    prev.prompt,
    prev.preferences_json,
    mode,
    Number(prev.attempts ?? 1) + 1,
    prev.id,
    now
  );

  setImmediate(() => {
    void executeTaskPipeline(newTaskId);
  });

  res.status(201).json({ taskId: newTaskId, status: 'pending', mode });
});

// Submit user feedback on a task result (validates or flags generated lessons)
app.post('/api/tasks/:id/feedback', (req, res) => {
  const schema = z.object({
    rating: z.enum(['accurate', 'needs_improvement', 'incorrect']),
    comment: z.string().min(1).max(1500),
    expectedNote: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid rating and feedback comment.' });
    return;
  }
  const taskExists = db.prepare(`SELECT id FROM analysis_tasks WHERE id = ?`).get(req.params.id);
  if (!taskExists) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  const fbId = makeId('fb');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_feedback (id, task_id, rating, comment, expected_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(fbId, req.params.id, parsed.data.rating, parsed.data.comment, parsed.data.expectedNote ?? null, now);

  // Use user feedback to adjust validation status on experiences created by this task
  if (parsed.data.rating === 'accurate') {
    db.prepare(
      `UPDATE experiences SET validation_status = 'validated', confidence_score = MIN(0.99, confidence_score + 0.08)
       WHERE task_id = ? AND validation_status = 'pending'`
    ).run(req.params.id);
  } else if (parsed.data.rating === 'incorrect') {
    db.prepare(
      `UPDATE experiences SET validation_status = 'rejected', confidence_score = MAX(0.2, confidence_score - 0.15)
       WHERE task_id = ? AND validation_status = 'pending'`
    ).run(req.params.id);
  }

  res.status(201).json({ id: fbId, rating: parsed.data.rating, createdAt: now });
});

// Delete a task and its cascaded records (cleaning up orphaned dataset if no other task uses it)
app.delete('/api/tasks/:id', (req, res) => {
  const taskId = req.params.id;
  const existing = db
    .prepare(`SELECT id, dataset_id FROM analysis_tasks WHERE id = ?`)
    .get(taskId) as { id: string; dataset_id: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }

  const removeTaskTx = db.transaction((tid: string, dsId: string) => {
    db.prepare(`UPDATE analysis_tasks SET parent_task_id = NULL WHERE parent_task_id = ?`).run(tid);
    db.prepare(`DELETE FROM analysis_tasks WHERE id = ?`).run(tid);
    const remaining = db
      .prepare(`SELECT COUNT(*) AS cnt FROM analysis_tasks WHERE dataset_id = ?`)
      .get(dsId) as { cnt: number };
    if (remaining.cnt === 0) {
      db.prepare(`DELETE FROM datasets WHERE id = ?`).run(dsId);
    }
  });

  removeTaskTx(existing.id, existing.dataset_id);
  res.json({ ok: true, id: existing.id });
});

// Row & cell-level diff between immutable original dataset and cleaned output
app.get('/api/tasks/:id/diff', (req, res) => {
  const taskId = req.params.id;
  const task = db
    .prepare(
      `SELECT t.id, t.task_name, d.file_name, d.columns_json, d.raw_rows_json
       FROM analysis_tasks t
       JOIN datasets d ON d.id = t.dataset_id
       WHERE t.id = ?`
    )
    .get(taskId) as Record<string, unknown> | undefined;

  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }

  const rawRows = safeJsonParse<Array<Record<string, unknown>>>(task.raw_rows_json as string, []);
  const columns = safeJsonParse<string[]>(task.columns_json as string, []);
  const diff = buildDatasetDiff(rawRows, columns);

  res.json({
    taskId: task.id,
    taskName: task.task_name,
    fileName: task.file_name,
    columns: diff.columns,
    summary: diff.summary,
    rows: diff.rows,
    changeLog: diff.changeLog,
  });
});

// Export task cleaned CSV, multi-sheet Excel (.xlsx), or JSON report
app.get('/api/tasks/:id/export/:format', (req, res) => {
  const { id, format } = req.params;
  if (format !== 'csv' && format !== 'xlsx' && format !== 'json') {
    res.status(400).json({ error: 'Unsupported export format. Use csv, xlsx, or json.' });
    return;
  }

  const task = db
    .prepare(
      `SELECT t.*, d.file_name, d.name AS dataset_name, d.columns_json, d.raw_rows_json
       FROM analysis_tasks t
       JOIN datasets d ON d.id = t.dataset_id
       WHERE t.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  const result = db.prepare(`SELECT * FROM task_results WHERE task_id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  const evaluation = db.prepare(`SELECT * FROM evaluations WHERE task_id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;

  if (!task || !result) {
    res.status(404).json({ error: 'Task result not found.' });
    return;
  }

  const rawRows = safeJsonParse<Array<Record<string, unknown>>>(task.raw_rows_json as string, []);
  const columns = safeJsonParse<string[]>(task.columns_json as string, []);
  const diff = buildDatasetDiff(rawRows, columns);
  const safeBaseName = String(task.file_name ?? id)
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 48);

  const sanitizeRow = (row: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = neutralizeSpreadsheetFormula(v);
    }
    return out;
  };

  db.prepare(
    `INSERT INTO generated_reports (id, task_id, report_type, format, title, created_at)
     VALUES (?, ?, 'task_export', ?, ?, ?)`
  ).run(makeId('rpt'), id, format, `${task.task_name} (${format.toUpperCase()})`, new Date().toISOString());

  if (format === 'csv') {
    const safeRows = diff.cleanedRows.map(sanitizeRow);
    const csv = Papa.unparse(safeRows, { columns: diff.columns });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeBaseName}_${id}_cleaned.csv"`);
    res.send(`\uFEFF${csv}`);
    return;
  }

  if (format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    const cleanedWs = XLSX.utils.json_to_sheet(diff.cleanedRows.map(sanitizeRow), {
      header: diff.columns,
    });
    const logRows = diff.changeLog.length
      ? diff.changeLog.map((item) => ({
          Row: item.rowIndex,
          Record_ID: neutralizeSpreadsheetFormula(item.recordId),
          Status: item.status.toUpperCase(),
          Column: item.column,
          Original_Value: neutralizeSpreadsheetFormula(item.originalValue),
          Cleaned_Value: neutralizeSpreadsheetFormula(item.cleanedValue),
          Reason: neutralizeSpreadsheetFormula(item.reason),
        }))
      : [{ Row: '-', Record_ID: '-', Status: 'CLEAN', Column: '-', Original_Value: '-', Cleaned_Value: '-', Reason: 'No changes or anomalies detected.' }];
    const changeLogWs = XLSX.utils.json_to_sheet(logRows);
    const originalWs = XLSX.utils.json_to_sheet(rawRows.map(sanitizeRow), {
      header: columns,
    });

    XLSX.utils.book_append_sheet(wb, cleanedWs, 'Cleaned_Data');
    XLSX.utils.book_append_sheet(wb, changeLogWs, 'Change_Log');
    XLSX.utils.book_append_sheet(wb, originalWs, 'Original_Data');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeBaseName}_${id}_cleaned.xlsx"`);
    res.send(buffer);
    return;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeBaseName}_${id}_report.json"`);
  res.json({
    generatedAt: new Date().toISOString(),
    task: {
      id: task.id,
      taskName: task.task_name,
      datasetName: task.dataset_name,
      fileName: task.file_name,
      category: task.category,
      mode: task.mode,
      status: task.status,
      executionMs: task.execution_ms,
      prompt: task.prompt,
      createdAt: task.created_at,
    },
    cleaningSummary: diff.summary,
    metrics: safeJsonParse(result.metrics_json as string, []),
    dataQualityIssues: safeJsonParse(result.data_quality_issues_json as string, []),
    appliedTransformations: safeJsonParse(result.applied_transformations_json as string, []),
    baselineComparison: safeJsonParse(result.baseline_comparison_json as string, null),
    aiInsights: safeJsonParse(result.ai_insights_json as string, null),
    evaluation: evaluation
      ? {
          status: evaluation.status,
          scorePct: evaluation.score_pct,
          summary: evaluation.summary,
          checks: safeJsonParse(evaluation.checks_json as string, []),
        }
      : null,
  });
});

// Experience Memory CRUD
app.get('/api/experiences', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';

  const where: string[] = [];
  const params: unknown[] = [];

  if (category && category !== 'all') {
    where.push('category = ?');
    params.push(category);
  }
  if (status && status !== 'all') {
    where.push('validation_status = ?');
    params.push(status);
  }
  if (search) {
    where.push(
      '(LOWER(problem_detected) LIKE ? OR LOWER(root_cause) LIKE ? OR LOWER(learned_lesson) LIKE ? OR LOWER(keywords_json) LIKE ? OR LOWER(id) LIKE ?)'
    );
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }

  const orderSql =
    sort === 'most_reused'
      ? 'times_reused DESC, created_at DESC'
      : sort === 'highest_confidence'
        ? 'confidence_score DESC, created_at DESC'
        : sort === 'oldest'
          ? 'created_at ASC'
          : 'created_at DESC';

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM experiences ${whereSql} ORDER BY ${orderSql}`)
    .all(...params) as Array<Record<string, unknown>>;

  res.json({
    experiences: rows.map((r) => ({
      id: r.id,
      taskId: r.task_id,
      category: r.category,
      problemDetected: r.problem_detected,
      rootCause: r.root_cause,
      learnedLesson: r.learned_lesson,
      recommendedAction: r.recommended_action,
      validationStatus: r.validation_status,
      confidenceScore: Number(r.confidence_score),
      keywords: safeJsonParse<string[]>(r.keywords_json as string, []),
      ruleKey: r.rule_key,
      timesReused: Number(r.times_reused),
      outcomeSummary: r.outcome_summary,
      hasEmbedding: Boolean(r.embedding_json),
      createdAt: r.created_at,
      lastUsedAt: r.last_used_at,
    })),
  });
});

app.patch('/api/experiences/:id', (req, res) => {
  const schema = z.object({
    learnedLesson: z.string().min(3).max(1000).optional(),
    recommendedAction: z.string().min(3).max(1000).optional(),
    rootCause: z.string().min(3).max(1000).optional(),
    validationStatus: z.enum(['pending', 'validated', 'rejected', 'archived']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid experience update payload.' });
    return;
  }

  const existing = db.prepare(`SELECT * FROM experiences WHERE id = ?`).get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Experience not found.' });
    return;
  }

  db.prepare(
    `UPDATE experiences
     SET learned_lesson = ?, recommended_action = ?, root_cause = ?, validation_status = ?
     WHERE id = ?`
  ).run(
    parsed.data.learnedLesson ?? existing.learned_lesson,
    parsed.data.recommendedAction ?? existing.recommended_action,
    parsed.data.rootCause ?? existing.root_cause,
    parsed.data.validationStatus ?? existing.validation_status,
    req.params.id
  );

  res.json({ ok: true, id: req.params.id });
});

app.delete('/api/experiences/:id', (req, res) => {
  const result = db.prepare(`DELETE FROM experiences WHERE id = ?`).run(req.params.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Experience not found.' });
    return;
  }
  res.json({ ok: true });
});

// Dashboard real-data aggregation endpoint
app.get('/api/dashboard', (req, res) => {
  const range = typeof req.query.range === 'string' ? req.query.range : '30D';
  const cutoff = getDateCutoff(range);

  const taskFilter = cutoff ? `WHERE t.created_at >= ?` : '';
  const filterParams = cutoff ? [cutoff] : [];

  const allTaskStats = db
    .prepare(
      `SELECT
        COUNT(*) AS total_tasks,
        SUM(CASE WHEN e.status = 'passed' THEN 1 ELSE 0 END) AS successful_tasks,
        SUM(CASE WHEN e.id IS NOT NULL THEN 1 ELSE 0 END) AS evaluated_tasks,
        SUM(CASE WHEN t.status = 'failed' OR e.status = 'failed' THEN 1 ELSE 0 END) AS failed_tasks,
        SUM(CASE WHEN e.repeated_mistake_prevented = 1 THEN 1 ELSE 0 END) AS mistakes_prevented
      FROM analysis_tasks t
      LEFT JOIN evaluations e ON e.task_id = t.id`
    )
    .get() as {
    total_tasks: number;
    successful_tasks: number | null;
    evaluated_tasks: number | null;
    failed_tasks: number | null;
    mistakes_prevented: number | null;
  };

  const expCountRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM experiences WHERE validation_status != 'archived'`)
    .get() as { cnt: number };

  const totalAnalyses = Number(allTaskStats.total_tasks ?? 0);
  const successfulTasks = Number(allTaskStats.successful_tasks ?? 0);
  const evaluatedTasks = Number(allTaskStats.evaluated_tasks ?? 0);
  const agentSuccessRate =
    evaluatedTasks > 0 ? Math.round((successfulTasks / evaluatedTasks) * 1000) / 10 : null;
  const learnedExperiences = Number(expCountRow.cnt ?? 0);
  const repeatedMistakesPrevented = Number(allTaskStats.mistakes_prevented ?? 0);

  // Learning Performance Trend (real task scores grouped chronologically)
  const trendRows = db
    .prepare(
      `SELECT t.id, t.task_name, t.mode, t.created_at, e.score_pct, e.repeated_mistake_prevented
       FROM analysis_tasks t
       JOIN evaluations e ON e.task_id = t.id
       ${taskFilter}
       ORDER BY t.created_at ASC`
    )
    .all(...filterParams) as Array<{
    id: string;
    task_name: string;
    mode: string;
    created_at: string;
    score_pct: number;
    repeated_mistake_prevented: number;
  }>;

  const performanceTrend = trendRows.map((row, idx) => {
    const dt = new Date(row.created_at);
    const label = `${dt.toLocaleString('en-US', { month: 'short', day: 'numeric' })} #${idx + 1}`;
    const isLearned = row.mode === 'learned' || row.repeated_mistake_prevented === 1;
    return {
      label,
      taskId: row.id,
      taskName: row.task_name,
      score: Number(row.score_pct),
      beforeLearning: !isLearned ? Number(row.score_pct) : null,
      afterLearning: isLearned ? Number(row.score_pct) : null,
    };
  });

  // Experience distribution donut
  const expDistRows = db
    .prepare(
      `SELECT
        SUM(CASE WHEN validation_status = 'validated' AND times_reused > 0 THEN 1 ELSE 0 END) AS successful_strategies,
        SUM(CASE WHEN validation_status = 'validated' AND times_reused = 0 THEN 1 ELSE 0 END) AS validated_experiences,
        SUM(CASE WHEN validation_status = 'pending' THEN 1 ELSE 0 END) AS pending_experiences,
        SUM(CASE WHEN validation_status = 'rejected' THEN 1 ELSE 0 END) AS failure_lessons
      FROM experiences
      WHERE validation_status != 'archived'`
    )
    .get() as {
    successful_strategies: number | null;
    validated_experiences: number | null;
    pending_experiences: number | null;
    failure_lessons: number | null;
  };

  const experienceDistribution = [
    { name: 'Reused Strategies', value: Number(expDistRows.successful_strategies ?? 0), color: '#FF6B35' },
    { name: 'Validated Lessons', value: Number(expDistRows.validated_experiences ?? 0), color: '#22C55E' },
    { name: 'Pending Review', value: Number(expDistRows.pending_experiences ?? 0), color: '#8B5CF6' },
    { name: 'Rejected / Failure', value: Number(expDistRows.failure_lessons ?? 0), color: '#EF4444' },
  ];

  // Live agent latest/active task
  const activeTask = db
    .prepare(
      `SELECT t.*, d.file_name FROM analysis_tasks t
       JOIN datasets d ON d.id = t.dataset_id
       ORDER BY CASE WHEN t.status = 'running' THEN 0 ELSE 1 END, t.created_at DESC
       LIMIT 1`
    )
    .get() as Record<string, unknown> | undefined;

  // Recent learning activity from real agent_events
  const recentActivity = db
    .prepare(
      `SELECT ev.*, t.task_name FROM agent_events ev
       JOIN analysis_tasks t ON t.id = ev.task_id
       ORDER BY ev.created_at DESC
       LIMIT 10`
    )
    .all() as Array<Record<string, unknown>>;

  // Real AI recommendations derived from latest completed task results + stored validated experiences
  const recommendations: Array<{
    id: string;
    title: string;
    detail: string;
    impact: string;
    confidence: number;
    source: string;
    taskId?: string;
  }> = [];

  const latestResults = db
    .prepare(
      `SELECT tr.task_id, tr.ai_insights_json, t.task_name FROM task_results tr
       JOIN analysis_tasks t ON t.id = tr.task_id
       ORDER BY tr.created_at DESC LIMIT 3`
    )
    .all() as Array<{ task_id: string; ai_insights_json: string; task_name: string }>;

  for (const lr of latestResults) {
    const ai = safeJsonParse<{
      recommendations?: Array<{ title: string; detail: string; impact: string; confidence: number }>;
    }>(lr.ai_insights_json, {});
    for (const rec of ai.recommendations ?? []) {
      if (recommendations.length >= 3) break;
      recommendations.push({
        id: `rec_${lr.task_id}_${recommendations.length}`,
        title: rec.title,
        detail: rec.detail,
        impact: rec.impact,
        confidence: rec.confidence,
        source: `Analysis · ${lr.task_name}`,
        taskId: lr.task_id,
      });
    }
  }

  if (recommendations.length < 3) {
    const expRecs = db
      .prepare(
        `SELECT id, task_id, learned_lesson, recommended_action, confidence_score, problem_detected
         FROM experiences WHERE validation_status != 'archived' ORDER BY times_reused DESC, confidence_score DESC LIMIT 3`
      )
      .all() as Array<Record<string, unknown>>;

    for (const e of expRecs) {
      if (recommendations.length >= 3) break;
      recommendations.push({
        id: `exp_rec_${e.id}`,
        title: String(e.learned_lesson).slice(0, 68),
        detail: String(e.recommended_action),
        impact: `Addresses: ${String(e.problem_detected).slice(0, 64)}`,
        confidence: Math.round(Number(e.confidence_score ?? 0.75) * 100),
        source: 'Experience Memory',
        taskId: String(e.task_id),
      });
    }
  }

  const recentTasks = db
    .prepare(
      `SELECT t.id, t.task_name, t.category, t.status, t.mode, t.execution_ms, t.created_at,
              d.name AS dataset_name, d.file_name, d.is_demo, e.status AS eval_status
       FROM analysis_tasks t
       JOIN datasets d ON d.id = t.dataset_id
       LEFT JOIN evaluations e ON e.task_id = t.id
       ORDER BY t.created_at DESC
       LIMIT 10`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    kpis: {
      totalAnalyses,
      successfulTasks,
      evaluatedTasks,
      agentSuccessRate,
      learnedExperiences,
      repeatedMistakesPrevented,
    },
    performanceTrend,
    experienceDistribution,
    liveAgent: activeTask
      ? {
          taskId: activeTask.id,
          taskName: activeTask.task_name,
          fileName: activeTask.file_name,
          status: activeTask.status,
          currentStage: activeTask.current_stage,
          progressPct: Number(activeTask.progress_pct ?? 0),
          executionMs: activeTask.execution_ms !== null ? Number(activeTask.execution_ms) : null,
          mode: activeTask.mode,
        }
      : null,
    recentActivity: recentActivity.map((a) => ({
      id: a.id,
      taskId: a.task_id,
      taskName: a.task_name,
      stage: a.stage,
      level: a.level,
      message: a.message,
      createdAt: a.created_at,
    })),
    recommendations,
    recentTasks: recentTasks.map((t) => ({
      id: t.id,
      taskName: t.task_name,
      datasetName: t.dataset_name,
      fileName: t.file_name,
      isDemo: Boolean(t.is_demo),
      category: t.category,
      status: t.status,
      mode: t.mode,
      evalStatus: t.eval_status ?? null,
      executionMs: t.execution_ms !== null ? Number(t.execution_ms) : null,
      createdAt: t.created_at,
    })),
    aiConfigured: isGeminiConfigured(),
  });
});

// Analytics page: 8 real database-backed charts + consistent metric definitions
app.get('/api/analytics', (req, res) => {
  const range = typeof req.query.range === 'string' ? req.query.range : 'ALL';
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';
  const cutoff = getDateCutoff(range);

  const clauses: string[] = [];
  const params: unknown[] = [];
  if (cutoff) {
    clauses.push('t.created_at >= ?');
    params.push(cutoff);
  }
  if (category && category !== 'all') {
    clauses.push('t.category = ?');
    params.push(category);
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

  const tasks = db
    .prepare(
      `SELECT t.*, e.status AS eval_status, e.score_pct, e.repeated_mistake_prevented,
              (SELECT COUNT(*) FROM experience_usage eu WHERE eu.task_id = t.id AND eu.applied = 1) AS lessons_applied
       FROM analysis_tasks t
       LEFT JOIN evaluations e ON e.task_id = t.id
       ${whereSql}
       ORDER BY t.created_at ASC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const totalTasks = tasks.length;
  const evaluated = tasks.filter((t) => t.eval_status !== null);
  const validatedSuccess = evaluated.filter((t) => t.eval_status === 'passed');
  const failedTasks = tasks.filter((t) => t.status === 'failed' || t.eval_status === 'failed');
  const unevaluated = tasks.filter((t) => t.eval_status === null);
  const tasksUsingLessons = tasks.filter((t) => Number(t.lessons_applied ?? 0) > 0);

  const successRate =
    evaluated.length > 0 ? Math.round((validatedSuccess.length / evaluated.length) * 1000) / 10 : null;
  const reuseRate =
    totalTasks > 0 ? Math.round((tasksUsingLessons.length / totalTasks) * 1000) / 10 : null;

  // 1. Success Rate Over Time (cumulative)
  let cumEval = 0;
  let cumPass = 0;
  const successOverTime = tasks
    .filter((t) => t.eval_status !== null)
    .map((t, i) => {
      cumEval += 1;
      if (t.eval_status === 'passed') cumPass += 1;
      return {
        label: `#${i + 1}`,
        taskName: String(t.task_name),
        rate: Math.round((cumPass / cumEval) * 1000) / 10,
      };
    });

  // 2. Before vs After Learning
  const baselineTasks = evaluated.filter((t) => t.mode === 'baseline');
  const learnedTasks = evaluated.filter((t) => t.mode === 'learned');
  const beforeAfter = [
    {
      group: 'Baseline (No Memory)',
      avgScore: baselineTasks.length
        ? Math.round((baselineTasks.reduce((a, b) => a + Number(b.score_pct ?? 0), 0) / baselineTasks.length) * 10) / 10
        : 0,
      tasks: baselineTasks.length,
    },
    {
      group: 'Learned (Memory Active)',
      avgScore: learnedTasks.length
        ? Math.round((learnedTasks.reduce((a, b) => a + Number(b.score_pct ?? 0), 0) / learnedTasks.length) * 10) / 10
        : 0,
      tasks: learnedTasks.length,
    },
  ];

  // 3. Failure Frequency by Category
  const failByCat = new Map<string, number>();
  for (const t of tasks) {
    const c = String(t.category);
    if (!failByCat.has(c)) failByCat.set(c, 0);
    if (t.status === 'failed' || t.eval_status === 'failed' || t.eval_status === 'needs_review') {
      failByCat.set(c, (failByCat.get(c) ?? 0) + 1);
    }
  }
  const failureFrequency = [...failByCat.entries()].map(([cat, issues]) => ({
    category: cat.replaceAll('_', ' '),
    issues,
  }));

  // 4. Repeated Mistake Reduction (over tasks)
  let cumPrevented = 0;
  let cumUnmitigated = 0;
  const mistakeReduction = evaluated.map((t, i) => {
    if (Boolean(t.repeated_mistake_prevented)) cumPrevented += 1;
    else if (t.eval_status !== 'passed') cumUnmitigated += 1;
    return {
      label: `#${i + 1}`,
      prevented: cumPrevented,
      unmitigated: cumUnmitigated,
    };
  });

  // 5. Experience Reuse Rate by Task Sequence
  let cumUsed = 0;
  const reuseTrend = tasks.map((t, i) => {
    if (Number(t.lessons_applied ?? 0) > 0) cumUsed += 1;
    return {
      label: `#${i + 1}`,
      rate: Math.round((cumUsed / (i + 1)) * 1000) / 10,
    };
  });

  // 6. Execution Time
  const executionTimes = tasks
    .filter((t) => t.execution_ms !== null)
    .map((t, i) => ({
      label: `#${i + 1}`,
      seconds: Math.round((Number(t.execution_ms) / 1000) * 100) / 100,
      taskName: String(t.task_name),
    }));

  // 7. Category Distribution
  const catDist = new Map<string, number>();
  for (const t of tasks) {
    const c = String(t.category).replaceAll('_', ' ');
    catDist.set(c, (catDist.get(c) ?? 0) + 1);
  }
  const categoryDistribution = [...catDist.entries()].map(([name, value]) => ({ name, value }));

  // 8. Stage Activity Performance (events count & warning/error rates per stage)
  const stageRows = db
    .prepare(
      `SELECT stage,
              COUNT(*) AS events,
              SUM(CASE WHEN stage_status = 'completed' THEN 1 ELSE 0 END) AS completed,
              SUM(CASE WHEN level IN ('WARNING', 'ERROR') THEN 1 ELSE 0 END) AS warnings
       FROM agent_events
       GROUP BY stage`
    )
    .all() as Array<{ stage: string; events: number; completed: number; warnings: number }>;

  const stagePerformance = stageRows.map((s) => ({
    stage: s.stage.replaceAll('_', ' '),
    completed: Number(s.completed),
    warnings: Number(s.warnings),
  }));

  res.json({
    summary: {
      totalTasks,
      evaluatedTasks: evaluated.length,
      validatedSuccess: validatedSuccess.length,
      failedTasks: failedTasks.length,
      unevaluatedTasks: unevaluated.length,
      successRate,
      reuseRate,
    },
    charts: {
      successOverTime,
      beforeAfter,
      failureFrequency,
      mistakeReduction,
      reuseTrend,
      executionTimes,
      categoryDistribution,
      stagePerformance,
    },
  });
});

// Learning Insights page (Timeline, verified Before vs After, opportunities)
app.get('/api/insights', (_req, res) => {
  const experiences = db
    .prepare(`SELECT * FROM experiences ORDER BY created_at DESC`)
    .all() as Array<Record<string, unknown>>;

  const timeline = db
    .prepare(
      `SELECT t.id, t.task_name, t.category, t.mode, t.status, t.created_at,
              e.status AS eval_status, e.score_pct, e.summary AS eval_summary,
              e.repeated_mistake_prevented,
              tr.baseline_comparison_json,
              tr.applied_transformations_json
       FROM analysis_tasks t
       LEFT JOIN evaluations e ON e.task_id = t.id
       LEFT JOIN task_results tr ON tr.task_id = t.id
       ORDER BY t.created_at DESC
       LIMIT 30`
    )
    .all() as Array<Record<string, unknown>>;

  const comparisons = timeline
    .filter((row) => Boolean(row.baseline_comparison_json))
    .map((row) => {
      const bc = safeJsonParse<{
        metricLabel: string;
        baselineValue: number;
        learnedValue: number;
        difference: number;
        percentDifference: number;
        explanation: string;
      }>(row.baseline_comparison_json as string, {
        metricLabel: '',
        baselineValue: 0,
        learnedValue: 0,
        difference: 0,
        percentDifference: 0,
        explanation: '',
      });
      const transforms = safeJsonParse<Array<{ action: string; reason: string; experienceId?: string }>>(
        row.applied_transformations_json as string,
        []
      );
      return {
        taskId: row.id,
        taskName: row.task_name,
        category: row.category,
        createdAt: row.created_at,
        ...bc,
        learnedStrategy: transforms[0]?.reason ?? 'Applied validated experience rule.',
        actionTaken: transforms[0]?.action ?? 'Applied data validation check.',
      };
    });

  const recurringCounts = new Map<string, number>();
  for (const exp of experiences) {
    const k = String(exp.rule_key);
    recurringCounts.set(k, (recurringCounts.get(k) ?? 0) + 1 + Number(exp.times_reused ?? 0));
  }

  res.json({
    counts: {
      detectedMistakes: experiences.length,
      validatedLessons: experiences.filter((e) => e.validation_status === 'validated').length,
      pendingLessons: experiences.filter((e) => e.validation_status === 'pending').length,
      reusedLessons: experiences.filter((e) => Number(e.times_reused ?? 0) > 0).length,
    },
    experiences: experiences.map((e) => ({
      id: e.id,
      taskId: e.task_id,
      category: e.category,
      problemDetected: e.problem_detected,
      rootCause: e.root_cause,
      learnedLesson: e.learned_lesson,
      recommendedAction: e.recommended_action,
      validationStatus: e.validation_status,
      timesReused: Number(e.times_reused ?? 0),
      outcomeSummary: e.outcome_summary,
      ruleKey: e.rule_key,
      createdAt: e.created_at,
    })),
    timeline: timeline.map((row) => ({
      taskId: row.id,
      taskName: row.task_name,
      category: row.category,
      mode: row.mode,
      evalStatus: row.eval_status,
      scorePct: row.score_pct !== null ? Number(row.score_pct) : null,
      summary: row.eval_summary,
      repeatedMistakePrevented: Boolean(row.repeated_mistake_prevented),
      createdAt: row.created_at,
    })),
    comparisons,
    recurringPatterns: [...recurringCounts.entries()]
      .map(([ruleKey, occurrences]) => ({ ruleKey: ruleKey.replaceAll('_', ' '), occurrences }))
      .sort((a, b) => b.occurrences - a.occurrences)
      .slice(0, 6),
  });
});

// Real notifications derived from recent agent events
app.get('/api/notifications', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT ev.id, ev.task_id, ev.level, ev.stage, ev.message, ev.created_at, t.task_name
       FROM agent_events ev
       JOIN analysis_tasks t ON t.id = ev.task_id
       WHERE ev.level IN ('WARNING', 'ERROR', 'LEARNING', 'SUCCESS')
         AND ev.stage IN ('dataset_validation', 'result_evaluation', 'experience_memory', 'final_result')
       ORDER BY ev.created_at DESC
       LIMIT 15`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    notifications: rows.map((r) => ({
      id: r.id,
      taskId: r.task_id,
      taskName: r.task_name,
      level: r.level,
      stage: r.stage,
      message: r.message,
      createdAt: r.created_at,
    })),
  });
});

// Global Search across tasks and experiences
app.get('/api/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  if (!q) {
    res.json({ tasks: [], experiences: [] });
    return;
  }
  const like = `%${q}%`;
  const tasks = db
    .prepare(
      `SELECT t.id, t.task_name, t.category, t.status, d.file_name
       FROM analysis_tasks t JOIN datasets d ON d.id = t.dataset_id
       WHERE LOWER(t.task_name) LIKE ? OR LOWER(d.file_name) LIKE ? OR LOWER(t.id) LIKE ?
       ORDER BY t.created_at DESC LIMIT 6`
    )
    .all(like, like, like);

  const experiences = db
    .prepare(
      `SELECT id, category, learned_lesson, problem_detected, validation_status
       FROM experiences
       WHERE LOWER(learned_lesson) LIKE ? OR LOWER(problem_detected) LIKE ? OR LOWER(keywords_json) LIKE ?
       ORDER BY created_at DESC LIMIT 6`
    )
    .all(like, like, like);

  res.json({ tasks, experiences });
});

// Reset demo/database data (optional action inside user profile menu)
app.post('/api/workspace/clear', (_req, res) => {
  db.exec(`
    DELETE FROM generated_reports;
    DELETE FROM user_feedback;
    DELETE FROM experience_usage;
    DELETE FROM experiences;
    DELETE FROM evaluations;
    DELETE FROM agent_events;
    DELETE FROM task_results;
    DELETE FROM analysis_tasks;
    DELETE FROM datasets;
  `);
  res.json({ ok: true });
});

// Global error handler for multer / JSON errors
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    res.status(400).json({ error: err.message || 'Request failed.' });
  }
);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || fs.existsSync(path.resolve('dist/index.html'));

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EVOLearn AI server listening on http://localhost:${PORT}`);
  });
}

void startServer();
