import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { db, safeJsonParse } from './db.ts';
import {
  formatCurrency,
  mapIssueToRuleKey,
  runDeterministicAnalysis,
} from './analyzer.ts';
import {
  cosineSimilarity,
  generateAnalysisInsights,
  generateEmbedding,
  generateReflectionLesson,
  isGeminiConfigured,
} from './gemini.ts';
import type {
  AgentEventRecord,
  AnalysisCategory,
  DataQualityIssue,
  ExperienceRecord,
  RetrievedExperienceMatch,
  StageStatus,
  WorkflowStageId,
} from './types.ts';

export const taskEventBus = new EventEmitter();
taskEventBus.setMaxListeners(100);

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

export interface TaskPreferences {
  automaticAnalysis: boolean;
  customAnalysis: boolean;
  dataQualityValidation: boolean;
  usePreviousLearning: boolean;
  saveExperience: boolean;
  autoCleanQuality?: boolean;
}

export function emitAndSaveEvent(params: {
  taskId: string;
  stage: WorkflowStageId;
  stageStatus: StageStatus;
  level: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS' | 'LEARNING';
  message: string;
  details?: Record<string, unknown>;
  progressPct: number;
}): AgentEventRecord {
  const event: AgentEventRecord = {
    id: makeId('evt'),
    taskId: params.taskId,
    stage: params.stage,
    stageStatus: params.stageStatus,
    level: params.level,
    message: params.message,
    details: params.details ?? null,
    progressPct: params.progressPct,
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO agent_events (id, task_id, stage, stage_status, level, message, details_json, progress_pct, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    event.id,
    event.taskId,
    event.stage,
    event.stageStatus,
    event.level,
    event.message,
    event.details ? JSON.stringify(event.details) : null,
    event.progressPct,
    event.createdAt
  );

  db.prepare(
    `UPDATE analysis_tasks SET current_stage = ?, progress_pct = ? WHERE id = ?`
  ).run(event.stage, event.progressPct, event.taskId);

  taskEventBus.emit(`task:${event.taskId}`, event);
  taskEventBus.emit('global', event);
  return event;
}

function rowToExperience(row: Record<string, unknown>): ExperienceRecord {
  return {
    id: String(row.id),
    taskId: String(row.task_id),
    category: row.category as AnalysisCategory,
    problemDetected: String(row.problem_detected),
    rootCause: String(row.root_cause),
    learnedLesson: String(row.learned_lesson),
    recommendedAction: String(row.recommended_action),
    validationStatus: row.validation_status as ExperienceRecord['validationStatus'],
    confidenceScore: Number(row.confidence_score ?? 0.75),
    keywords: safeJsonParse<string[]>(row.keywords_json as string, []),
    ruleKey: String(row.rule_key),
    timesReused: Number(row.times_reused ?? 0),
    outcomeSummary: row.outcome_summary ? String(row.outcome_summary) : null,
    hasEmbedding: Boolean(row.embedding_json),
    createdAt: String(row.created_at),
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
  };
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 2)
  );
}

export async function retrieveRelevantExperiences(params: {
  category: AnalysisCategory;
  prompt: string;
  detectedIssues: DataQualityIssue[];
  columns: string[];
}): Promise<RetrievedExperienceMatch[]> {
  const rows = db
    .prepare(
      `SELECT * FROM experiences WHERE validation_status IN ('validated', 'pending') ORDER BY created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  if (!rows.length) return [];

  const issueRuleKeys = new Set(
    params.detectedIssues.map((i) => mapIssueToRuleKey(i, params.category))
  );
  const queryText = [
    params.category,
    params.prompt,
    ...params.columns,
    ...params.detectedIssues.map((i) => `${i.type} ${i.column ?? ''} ${i.message}`),
  ].join(' ');
  const queryTokens = tokenize(queryText);

  let queryEmbedding: number[] | null = null;
  if (isGeminiConfigured() && rows.some((r) => Boolean(r.embedding_json))) {
    queryEmbedding = await generateEmbedding(queryText);
  }

  const matches: RetrievedExperienceMatch[] = [];

  for (const row of rows) {
    const exp = rowToExperience(row);
    const expTokens = tokenize(
      `${exp.category} ${exp.problemDetected} ${exp.rootCause} ${exp.learnedLesson} ${exp.keywords.join(' ')} ${exp.ruleKey.replaceAll('_', ' ')}`
    );

    const matchedTerms: string[] = [];
    for (const t of expTokens) {
      if (queryTokens.has(t)) matchedTerms.push(t);
    }

    const keywordOverlap = expTokens.size > 0 ? matchedTerms.length / Math.min(expTokens.size, 12) : 0;
    const categoryBonus = exp.category === params.category ? 0.25 : 0;
    const ruleBonus =
      issueRuleKeys.has(exp.ruleKey) ||
      (exp.ruleKey.startsWith('dedupe_') &&
        params.detectedIssues.some((i) => i.type === 'duplicate_records'))
        ? 0.45
        : 0;
    const validationBonus = exp.validationStatus === 'validated' ? 0.1 : 0;

    let score = Math.min(0.99, keywordOverlap * 0.45 + categoryBonus + ruleBonus + validationBonus);
    let method: 'semantic_hybrid' | 'keyword' = 'keyword';

    if (queryEmbedding && row.embedding_json) {
      const expVec = safeJsonParse<number[]>(row.embedding_json as string, []);
      if (expVec.length === queryEmbedding.length && expVec.length > 0) {
        const semantic = Math.max(0, cosineSimilarity(queryEmbedding, expVec));
        score = Math.min(0.99, semantic * 0.45 + score * 0.65);
        method = 'semantic_hybrid';
      }
    }

    if (score >= 0.35 || ruleBonus > 0) {
      matches.push({
        experience: exp,
        score: Math.round(score * 100) / 100,
        method,
        matchedTerms: matchedTerms.slice(0, 6),
        applied: ruleBonus > 0 || exp.category === params.category,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 6);
}

export async function executeTaskPipeline(taskId: string): Promise<void> {
  const startedAtMs = Date.now();

  const taskRow = db.prepare(`SELECT * FROM analysis_tasks WHERE id = ?`).get(taskId) as
    | Record<string, unknown>
    | undefined;
  if (!taskRow) return;

  const datasetRow = db
    .prepare(`SELECT * FROM datasets WHERE id = ?`)
    .get(String(taskRow.dataset_id)) as Record<string, unknown> | undefined;

  if (!datasetRow) {
    db.prepare(`UPDATE analysis_tasks SET status = 'failed', error_message = ? WHERE id = ?`).run(
      'Associated dataset was not found.',
      taskId
    );
    emitAndSaveEvent({
      taskId,
      stage: 'dataset_validation',
      stageStatus: 'failed',
      level: 'ERROR',
      message: 'Associated dataset record could not be loaded.',
      progressPct: 10,
    });
    return;
  }

  const category = String(taskRow.category) as AnalysisCategory;
  const prompt = String(taskRow.prompt);
  const mode = (taskRow.mode === 'baseline' ? 'baseline' : 'learned') as 'learned' | 'baseline';
  const prefs = safeJsonParse<TaskPreferences>(taskRow.preferences_json as string, {
    automaticAnalysis: true,
    customAnalysis: false,
    dataQualityValidation: true,
    usePreviousLearning: true,
    saveExperience: true,
    autoCleanQuality: false,
  });

  const rawRows = safeJsonParse<Array<Record<string, unknown>>>(datasetRow.raw_rows_json as string, []);
  const columns = safeJsonParse<string[]>(datasetRow.columns_json as string, []);

  db.prepare(
    `UPDATE analysis_tasks SET status = 'running', started_at = ?, error_message = NULL WHERE id = ?`
  ).run(new Date().toISOString(), taskId);

  try {
    // STAGE 1: User Task
    emitAndSaveEvent({
      taskId,
      stage: 'user_task',
      stageStatus: 'completed',
      level: 'INFO',
      message: `Task initialized (${mode === 'baseline' ? 'Baseline Mode — memory disabled' : 'Self-Learning Mode'}) for "${datasetRow.file_name}".`,
      details: { category, mode, rows: rawRows.length, columns: columns.length },
      progressPct: 8,
    });

    // STAGE 2: Dataset Validation
    emitAndSaveEvent({
      taskId,
      stage: 'dataset_validation',
      stageStatus: 'running',
      level: 'INFO',
      message: `Inspecting schema and data quality across ${rawRows.length.toLocaleString()} row(s) and ${columns.length} column(s).`,
      progressPct: 16,
    });

    if (rawRows.length === 0 || columns.length === 0) {
      throw new Error('Uploaded dataset contains zero rows or columns.');
    }

    // Preliminary deterministic inspection (zero mutation of raw rows)
    const preCheck = runDeterministicAnalysis({
      rawRows,
      columns,
      category,
      activeLessons: [],
      autoCleanQuality: false,
      mode: 'baseline',
    });

    const highSeverityIssues = preCheck.dataQualityIssues.filter((i) => i.severity === 'high');
    emitAndSaveEvent({
      taskId,
      stage: 'dataset_validation',
      stageStatus: 'completed',
      level: preCheck.dataQualityIssues.length > 0 ? 'WARNING' : 'SUCCESS',
      message:
        preCheck.dataQualityIssues.length > 0
          ? `Detected ${preCheck.dataQualityIssues.length} data quality issue(s) (${highSeverityIssues.length} high severity). Original data preserved read-only.`
          : `Schema validated cleanly across ${rawRows.length.toLocaleString()} row(s) with no quality anomalies detected.`,
      details: {
        issueCount: preCheck.dataQualityIssues.length,
        highSeverityCount: highSeverityIssues.length,
        issues: preCheck.dataQualityIssues.map((i) => ({
          type: i.type,
          severity: i.severity,
          column: i.column,
          count: i.count,
        })),
      },
      progressPct: 26,
    });

    // STAGE 3: Experience Retrieval Agent
    let retrievedMatches: RetrievedExperienceMatch[] = [];
    if (mode === 'learned' && prefs.usePreviousLearning) {
      emitAndSaveEvent({
        taskId,
        stage: 'experience_retrieval',
        stageStatus: 'running',
        level: 'LEARNING',
        message: 'Searching persistent Experience Memory for relevant lessons and prevention rules.',
        progressPct: 34,
      });

      retrievedMatches = await retrieveRelevantExperiences({
        category,
        prompt,
        detectedIssues: preCheck.dataQualityIssues,
        columns,
      });

      if (retrievedMatches.length > 0) {
        emitAndSaveEvent({
          taskId,
          stage: 'experience_retrieval',
          stageStatus: 'completed',
          level: 'LEARNING',
          message: `Retrieved ${retrievedMatches.length} relevant lesson(s) via ${
            retrievedMatches[0].method === 'semantic_hybrid'
              ? 'hybrid semantic embedding + keyword matching'
              : 'keyword & category rule matching'
          }.`,
          details: {
            retrieved: retrievedMatches.map((m) => ({
              id: m.experience.id,
              ruleKey: m.experience.ruleKey,
              score: m.score,
              lesson: m.experience.learnedLesson,
            })),
          },
          progressPct: 42,
        });
      } else {
        emitAndSaveEvent({
          taskId,
          stage: 'experience_retrieval',
          stageStatus: 'completed',
          level: 'INFO',
          message: 'No prior matching lessons found in Experience Memory for this dataset pattern.',
          progressPct: 42,
        });
      }
    } else {
      emitAndSaveEvent({
        taskId,
        stage: 'experience_retrieval',
        stageStatus: 'skipped',
        level: 'INFO',
        message:
          mode === 'baseline'
            ? 'Baseline control mode active: Experience retrieval skipped to measure unassisted performance.'
            : 'Experience retrieval disabled by user preferences.',
        progressPct: 42,
      });
    }

    // STAGE 4: Data Analysis Agent (deterministic math + learned transformations)
    emitAndSaveEvent({
      taskId,
      stage: 'data_analysis',
      stageStatus: 'running',
      level: 'INFO',
      message: `Executing deterministic ${category.replaceAll('_', ' ')} calculations on working copy.`,
      progressPct: 52,
    });

    const activeLessons = retrievedMatches
      .filter((m) => m.applied)
      .map((m) => m.experience);

    const analysisResult = runDeterministicAnalysis({
      rawRows,
      columns,
      category,
      activeLessons,
      autoCleanQuality: Boolean(prefs.autoCleanQuality),
      mode,
    });

    if (analysisResult.appliedTransformations.length > 0) {
      for (const tx of analysisResult.appliedTransformations) {
        emitAndSaveEvent({
          taskId,
          stage: 'data_analysis',
          stageStatus: 'running',
          level: 'LEARNING',
          message: `Applied transformation: ${tx.action} (${tx.affectedRows} row(s) adjusted).`,
          details: { ...tx },
          progressPct: 58,
        });
      }
    }

    // Call server-side Gemini API for narrative interpretation (never math)
    const aiInsights = await generateAnalysisInsights({
      category,
      prompt,
      analysis: analysisResult,
      retrievedExperiences: activeLessons,
      mode,
    });

    if (!aiInsights.available && aiInsights.error) {
      emitAndSaveEvent({
        taskId,
        stage: 'data_analysis',
        stageStatus: 'running',
        level: 'WARNING',
        message: `AI narrative step unavailable: ${aiInsights.error}. Continuing with verified deterministic results.`,
        progressPct: 62,
      });
    }

    emitAndSaveEvent({
      taskId,
      stage: 'data_analysis',
      stageStatus: 'completed',
      level: 'SUCCESS',
      message: `Deterministic analysis completed: ${analysisResult.metrics
        .slice(0, 2)
        .map((m) => `${m.label}: ${m.formatted}`)
        .join(' · ')}.`,
      details: {
        rowsAnalyzed: analysisResult.rowCountAnalyzed,
        transformationsApplied: analysisResult.appliedTransformations.length,
        aiAvailable: aiInsights.available,
      },
      progressPct: 66,
    });

    // STAGE 5: Result Evaluation Agent
    emitAndSaveEvent({
      taskId,
      stage: 'result_evaluation',
      stageStatus: 'running',
      level: 'INFO',
      message: 'Running deterministic validation rules against computed metrics and data integrity.',
      progressPct: 72,
    });

    const dupIssueRaw = analysisResult.dataQualityIssues.find((i) => i.type === 'duplicate_records');
    const dupResolved = Boolean(
      dupIssueRaw &&
        analysisResult.appliedTransformations.some((t) =>
          t.action.toLowerCase().includes('deduplicated')
        )
    );
    const numIssueRaw = analysisResult.dataQualityIssues.find(
      (i) => i.type === 'invalid_numeric'
    );
    const numResolved = Boolean(
      numIssueRaw &&
        analysisResult.appliedTransformations.some((t) =>
          t.action.toLowerCase().includes('standardized numeric')
        )
    );
    const negIssueRaw = analysisResult.dataQualityIssues.find(
      (i) => i.type === 'negative_values'
    );
    const negResolved = Boolean(
      negIssueRaw &&
        analysisResult.appliedTransformations.some((t) =>
          t.action.toLowerCase().includes('negative')
        )
    );
    const calcIssueRaw = analysisResult.dataQualityIssues.find(
      (i) => i.type === 'calculation_risk'
    );

    const checks: Array<{ name: string; passed: boolean; detail: string; ruleKey?: string }> = [
      {
        name: 'Non-empty dataset verified',
        passed: analysisResult.rowCountAnalyzed > 0,
        detail: `${analysisResult.rowCountAnalyzed} row(s) evaluated cleanly.`,
      },
      {
        name: 'Unique identifier integrity',
        passed: !dupIssueRaw || dupResolved,
        detail: !dupIssueRaw
          ? 'No duplicate record IDs detected.'
          : dupResolved
            ? `Prevented duplicate inflation by removing ${
                analysisResult.appliedTransformations.find((t) =>
                  t.action.toLowerCase().includes('deduplicated')
                )?.affectedRows ?? dupIssueRaw.count
              } repeated record(s) before aggregation.`
            : `${dupIssueRaw.count} duplicate record(s) remained inside the calculation.`,
        ruleKey: dupIssueRaw ? mapIssueToRuleKey(dupIssueRaw, category) : undefined,
      },
      {
        name: 'Numeric format hygiene',
        passed: !numIssueRaw || numResolved,
        detail: !numIssueRaw
          ? 'All expected numeric columns parsed cleanly.'
          : numResolved
            ? `Sanitized formatted numeric strings in "${numIssueRaw.column}".`
            : `Detected ${numIssueRaw.count} formatted or invalid numeric value(s) in "${numIssueRaw.column}".`,
        ruleKey: numIssueRaw ? 'sanitize_numeric_format' : undefined,
      },
      {
        name: 'Prohibited negative value check',
        passed: !negIssueRaw || negResolved,
        detail: !negIssueRaw
          ? 'No prohibited negative metrics detected.'
          : negResolved
            ? `Isolated ${negIssueRaw.count} negative entry/entries prior to summation.`
            : `${negIssueRaw.count} negative value(s) present in "${negIssueRaw.column}".`,
        ruleKey: negIssueRaw ? 'exclude_negative_values' : undefined,
      },
      {
        name: 'Line-item calculation integrity',
        passed: !calcIssueRaw,
        detail: !calcIssueRaw
          ? 'All line-item totals match Quantity × Unit Price (where applicable).'
          : calcIssueRaw.message,
        ruleKey: calcIssueRaw ? 'verify_line_item_totals' : undefined,
      },
    ];

    const passedChecks = checks.filter((c) => c.passed).length;
    const totalChecks = checks.length;
    const scorePct = Math.round((passedChecks / totalChecks) * 1000) / 10;

    const repeatedMistakePrevented =
      mode === 'learned' &&
      analysisResult.appliedTransformations.some((t) => t.source === 'experience_lesson');

    const evalStatus = passedChecks === totalChecks ? 'passed' : passedChecks >= totalChecks - 1 ? 'needs_review' : 'failed';

    const improvementMeasured = analysisResult.baselineComparison
      ? Math.abs(analysisResult.baselineComparison.difference)
      : null;
    const improvementUnit = analysisResult.baselineComparison
      ? analysisResult.baselineComparison.metricLabel
      : null;

    const evalSummary = repeatedMistakePrevented
      ? `Validated ${passedChecks}/${totalChecks} checks (${scorePct}%). Retrieved experience prevented repeated data errors${
          analysisResult.baselineComparison
            ? ` — adjusted ${analysisResult.baselineComparison.metricLabel} by ${formatCurrency(
                Math.abs(analysisResult.baselineComparison.difference)
              )}.`
            : '.'
        }`
      : `Evaluated ${passedChecks}/${totalChecks} deterministic checks (${scorePct}%). ${
          passedChecks === totalChecks
            ? 'All validation constraints passed.'
            : `${totalChecks - passedChecks} check(s) require attention or learned mitigation.`
        }`;

    db.prepare(
      `INSERT INTO evaluations (
        id, task_id, status, passed_checks, total_checks, score_pct, issues_detected_count,
        repeated_mistake_prevented, checks_json, summary, improvement_measured, improvement_unit, evaluated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      makeId('eval'),
      taskId,
      evalStatus,
      passedChecks,
      totalChecks,
      scorePct,
      analysisResult.dataQualityIssues.length,
      repeatedMistakePrevented ? 1 : 0,
      JSON.stringify(checks),
      evalSummary,
      improvementMeasured,
      improvementUnit,
      new Date().toISOString()
    );

    emitAndSaveEvent({
      taskId,
      stage: 'result_evaluation',
      stageStatus: 'completed',
      level: evalStatus === 'passed' ? 'SUCCESS' : 'WARNING',
      message: evalSummary,
      details: { evalStatus, passedChecks, totalChecks, scorePct, repeatedMistakePrevented },
      progressPct: 78,
    });

    // Update experience_usage metrics for retrieved experiences
    const nowIso = new Date().toISOString();
    for (const match of retrievedMatches) {
      const preventedThis = analysisResult.appliedTransformations.some(
        (tx) => tx.experienceId === match.experience.id
      );
      const outcomeText = preventedThis
        ? analysisResult.baselineComparison
          ? `Prevented issue and corrected ${analysisResult.baselineComparison.metricLabel} from ${formatCurrency(
              analysisResult.baselineComparison.baselineValue
            )} to ${formatCurrency(analysisResult.baselineComparison.learnedValue)}.`
          : `Successfully applied preventive rule during analysis.`
        : 'Retrieved for context; no matching error triggered in this dataset.';

      db.prepare(
        `INSERT INTO experience_usage (
          id, experience_id, task_id, similarity_score, retrieval_method, matched_terms_json,
          applied, prevented_issue, outcome_after_reuse, used_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        makeId('use'),
        match.experience.id,
        taskId,
        match.score,
        match.method,
        JSON.stringify(match.matchedTerms),
        match.applied ? 1 : 0,
        preventedThis ? 1 : 0,
        outcomeText,
        nowIso
      );

      if (preventedThis || match.applied) {
        db.prepare(
          `UPDATE experiences
           SET times_reused = times_reused + 1,
               last_used_at = ?,
               outcome_summary = ?,
               validation_status = CASE WHEN ? = 1 THEN 'validated' ELSE validation_status END,
               confidence_score = CASE WHEN ? = 1 THEN MIN(0.99, confidence_score + 0.05) ELSE confidence_score END
           WHERE id = ?`
        ).run(nowIso, outcomeText, preventedThis ? 1 : 0, preventedThis ? 1 : 0, match.experience.id);
      }
    }

    // STAGE 6 & 7 & 8: Reflection, Learning, and Experience Memory
    const unmitigatedIssues = analysisResult.dataQualityIssues.filter((issue) => {
      if (issue.type === 'duplicate_records' && dupResolved) return false;
      if (issue.type === 'invalid_numeric' && numResolved) return false;
      if (issue.type === 'negative_values' && negResolved) return false;
      return issue.severity === 'high' || issue.severity === 'medium';
    });

    const newLessonsSaved: string[] = [];

    if (unmitigatedIssues.length > 0 && prefs.saveExperience) {
      emitAndSaveEvent({
        taskId,
        stage: 'reflection',
        stageStatus: 'running',
        level: 'LEARNING',
        message: `Reflecting on ${unmitigatedIssues.length} unresolved issue(s) to identify root causes.`,
        progressPct: 84,
      });

      const severityRank: Record<string, number> = { high: 0, medium: 1, low: 2 };
      const sortedUnmitigated = [...unmitigatedIssues].sort(
        (a, b) => (severityRank[a.severity] ?? 3) - (severityRank[b.severity] ?? 3)
      );
      const seenRules = new Set<string>();
      const primaryIssues: DataQualityIssue[] = [];
      for (const iss of sortedUnmitigated) {
        const rk = mapIssueToRuleKey(iss, category);
        if (seenRules.has(rk)) continue;
        seenRules.add(rk);
        primaryIssues.push(iss);
        if (primaryIssues.length >= 4) break;
      }
      const aiTimedOut =
        !aiInsights.available &&
        Boolean(aiInsights.error?.toLowerCase().includes('timed out'));

      const reflections = await Promise.all(
        primaryIssues.map(async (issue) => {
          const ruleKey = mapIssueToRuleKey(issue, category);
          if (aiTimedOut) {
            const fallbackKeywords = Array.from(
              new Set(
                [
                  category,
                  issue.type.replaceAll('_', ' '),
                  issue.column ?? '',
                  ruleKey.replaceAll('_', ' '),
                  ...issue.message.toLowerCase().split(/[^a-z0-9]+/),
                ].filter((w) => w.length > 2)
              )
            ).slice(0, 12);
            return {
              issue,
              reflection: {
                available: false,
                model: aiInsights.model,
                error: 'Skipped upstream reflection after analysis call timed out; extracted deterministically.',
                problemDetected: issue.message,
                rootCause: `Detected ${issue.count} occurrence(s) of ${issue.type.replaceAll('_', ' ')}${
                  issue.column ? ` in column "${issue.column}"` : ''
                } during dataset validation.`,
                learnedLesson: issue.proposedFix,
                recommendedAction: issue.proposedFix,
                applicableCategories: [category],
                keywords: fallbackKeywords,
                ruleKey,
                severity: issue.severity,
              },
            };
          }
          const reflection = await generateReflectionLesson({
            category,
            issue,
            ruleKey,
            taskPrompt: prompt,
            baselineContext:
              mode === 'baseline'
                ? 'Baseline unassisted run where no memory rules were applied.'
                : 'Self-learning run discovering a new pattern not yet prevented by stored lessons.',
          });
          return { issue, reflection };
        })
      );

      emitAndSaveEvent({
        taskId,
        stage: 'reflection',
        stageStatus: 'completed',
        level: 'LEARNING',
        message: `Root cause analysis completed for ${reflections.length} finding(s).`,
        progressPct: 88,
      });

      emitAndSaveEvent({
        taskId,
        stage: 'learning',
        stageStatus: 'running',
        level: 'LEARNING',
        message: 'Synthesizing reusable prevention lessons and validating rule eligibility.',
        progressPct: 91,
      });

      for (const item of reflections) {
        const { issue, reflection } = item;
        // Deduplicate memory entries by category + rule_key
        const existing = db
          .prepare(`SELECT id FROM experiences WHERE category = ? AND rule_key = ? LIMIT 1`)
          .get(category, reflection.ruleKey) as { id: string } | undefined;

        const validationStatus =
          issue.type === 'duplicate_records' ||
          issue.type === 'invalid_numeric' ||
          issue.type === 'negative_values' ||
          issue.type === 'calculation_risk'
            ? 'validated'
            : 'pending';

        if (existing) {
          db.prepare(
            `UPDATE experiences
             SET problem_detected = ?, root_cause = ?, learned_lesson = ?, recommended_action = ?,
                 validation_status = CASE WHEN validation_status = 'archived' THEN 'pending' ELSE ? END,
                 confidence_score = MIN(0.98, confidence_score + 0.04)
             WHERE id = ?`
          ).run(
            reflection.problemDetected,
            reflection.rootCause,
            reflection.learnedLesson,
            reflection.recommendedAction,
            validationStatus,
            existing.id
          );
          newLessonsSaved.push(existing.id);
        } else {
          const expId = makeId('exp');
          const embText = `${category} ${reflection.problemDetected} ${reflection.rootCause} ${reflection.learnedLesson} ${reflection.keywords.join(' ')}`;
          const embedding = await generateEmbedding(embText);

          db.prepare(
            `INSERT INTO experiences (
              id, task_id, category, problem_detected, root_cause, learned_lesson, recommended_action,
              validation_status, confidence_score, keywords_json, rule_key, embedding_json,
              times_reused, outcome_summary, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          ).run(
            expId,
            taskId,
            category,
            reflection.problemDetected,
            reflection.rootCause,
            reflection.learnedLesson,
            reflection.recommendedAction,
            validationStatus,
            validationStatus === 'validated' ? 0.86 : 0.68,
            JSON.stringify(reflection.keywords),
            reflection.ruleKey,
            embedding ? JSON.stringify(embedding) : null,
            validationStatus === 'validated'
              ? 'Verified by deterministic data quality check rule; ready for reuse.'
              : 'Pending user confirmation before marking fully trusted.',
            new Date().toISOString()
          );
          newLessonsSaved.push(expId);
        }
      }

      emitAndSaveEvent({
        taskId,
        stage: 'learning',
        stageStatus: 'completed',
        level: 'LEARNING',
        message: `Generated ${newLessonsSaved.length} reusable lesson(s) for Experience Memory.`,
        progressPct: 94,
      });

      emitAndSaveEvent({
        taskId,
        stage: 'experience_memory',
        stageStatus: 'completed',
        level: 'SUCCESS',
        message: `Persisted ${newLessonsSaved.length} experience record(s) in database memory for future task retrieval.`,
        details: { experienceIds: newLessonsSaved },
        progressPct: 97,
      });
    } else if (repeatedMistakePrevented) {
      emitAndSaveEvent({
        taskId,
        stage: 'reflection',
        stageStatus: 'completed',
        level: 'SUCCESS',
        message: 'Verified that previously learned prevention rules successfully eliminated known errors.',
        progressPct: 88,
      });
      emitAndSaveEvent({
        taskId,
        stage: 'learning',
        stageStatus: 'completed',
        level: 'LEARNING',
        message: 'Confirmed lesson effectiveness and incremented reuse confidence score.',
        progressPct: 94,
      });
      emitAndSaveEvent({
        taskId,
        stage: 'experience_memory',
        stageStatus: 'completed',
        level: 'SUCCESS',
        message: 'Updated Experience Memory usage history and verified outcome metrics.',
        progressPct: 97,
      });
    } else {
      emitAndSaveEvent({
        taskId,
        stage: 'reflection',
        stageStatus: 'skipped',
        level: 'INFO',
        message: 'No unmitigated anomalies required new corrective reflection.',
        progressPct: 88,
      });
      emitAndSaveEvent({
        taskId,
        stage: 'learning',
        stageStatus: 'skipped',
        level: 'INFO',
        message: prefs.saveExperience
          ? 'No new failure lesson needed; existing clean analysis pattern recorded.'
          : 'Saving new experiences was disabled for this run.',
        progressPct: 94,
      });
      emitAndSaveEvent({
        taskId,
        stage: 'experience_memory',
        stageStatus: 'skipped',
        level: 'INFO',
        message: 'Experience Memory unchanged.',
        progressPct: 97,
      });
    }

    // Save task_results (never overwriting datasets.raw_rows_json)
    db.prepare(
      `INSERT INTO task_results (
        id, task_id, metrics_json, charts_json, summary_table_json, summary_columns_json,
        data_quality_issues_json, applied_transformations_json, cleaned_rows_json,
        baseline_comparison_json, ai_insights_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      makeId('res'),
      taskId,
      JSON.stringify(analysisResult.metrics),
      JSON.stringify(analysisResult.charts),
      JSON.stringify(analysisResult.summaryTable),
      JSON.stringify(analysisResult.summaryTableColumns),
      JSON.stringify(analysisResult.dataQualityIssues),
      JSON.stringify(analysisResult.appliedTransformations),
      JSON.stringify(analysisResult.cleanedRows),
      analysisResult.baselineComparison ? JSON.stringify(analysisResult.baselineComparison) : null,
      JSON.stringify(aiInsights),
      new Date().toISOString()
    );

    const executionMs = Date.now() - startedAtMs;
    const completedAt = new Date().toISOString();

    db.prepare(
      `UPDATE analysis_tasks
       SET status = 'completed', current_stage = 'final_result', progress_pct = 100,
           execution_ms = ?, completed_at = ?
       WHERE id = ?`
    ).run(executionMs, completedAt, taskId);

    emitAndSaveEvent({
      taskId,
      stage: 'final_result',
      stageStatus: 'completed',
      level: 'SUCCESS',
      message: `Analysis complete in ${(executionMs / 1000).toFixed(2)}s (${evalStatus.replaceAll('_', ' ')}).`,
      details: { executionMs, evalStatus, scorePct, lessonsApplied: retrievedMatches.length, newLessonsSaved: newLessonsSaved.length },
      progressPct: 100,
    });
  } catch (err) {
    const executionMs = Date.now() - startedAtMs;
    const message = err instanceof Error ? err.message : 'Unexpected analysis pipeline failure';
    db.prepare(
      `UPDATE analysis_tasks
       SET status = 'failed', error_message = ?, execution_ms = ?, completed_at = ?
       WHERE id = ?`
    ).run(message, executionMs, new Date().toISOString(), taskId);

    emitAndSaveEvent({
      taskId,
      stage: 'final_result',
      stageStatus: 'failed',
      level: 'ERROR',
      message: `Pipeline failed: ${message}`,
      progressPct: 100,
    });
  }
}
