import crypto from 'node:crypto';
import type {
  AnalysisCategory,
  AnalysisMetric,
  ChartSeries,
  DataQualityIssue,
  DeterministicAnalysisResult,
  ExperienceRecord,
  TransformationRecord,
} from './types.ts';

const ORANGE = '#FF6B35';
const PURPLE = '#8B5CF6';
const GREEN = '#22C55E';
const AMBER = '#F59E0B';
const RED = '#EF4444';
const SLATE = '#94A3B8';

const POSITIVE_WORDS = [
  'great', 'excellent', 'amazing', 'love', 'fast', 'good', 'helpful', 'smooth',
  'awesome', 'best', 'satisfied', 'perfect', 'easy', 'friendly', 'reliable',
  'quality', 'recommend', 'happy', 'quick', 'value', 'impressive',
];
const NEGATIVE_WORDS = [
  'bad', 'slow', 'terrible', 'worst', 'hate', 'broken', 'late', 'delay', 'delayed',
  'damaged', 'refund', 'poor', 'rude', 'expensive', 'bug', 'error', 'issue',
  'problem', 'missing', 'wrong', 'disappointed', 'unhappy', 'fail', 'failed',
  'defective', 'cancel', 'cancelled', 'support', 'wait',
];

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

export function normalizeHeader(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function findColumn(columns: string[], candidates: string[]): string | undefined {
  const normalizedMap = new Map<string, string>();
  for (const col of columns) {
    normalizedMap.set(normalizeHeader(col), col);
  }
  for (const candidate of candidates) {
    const exact = normalizedMap.get(candidate);
    if (exact) return exact;
  }
  for (const col of columns) {
    const norm = normalizeHeader(col);
    for (const candidate of candidates) {
      if (norm.includes(candidate)) return col;
    }
  }
  return undefined;
}

export function parseNumeric(value: unknown): { num: number | null; wasFormatted: boolean } {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { num: value, wasFormatted: false } : { num: null, wasFormatted: false };
  }
  if (value === null || value === undefined) return { num: null, wasFormatted: false };
  const str = String(value).trim();
  if (!str || ['na', 'n/a', 'null', 'none', '-', '--'].includes(str.toLowerCase())) {
    return { num: null, wasFormatted: false };
  }
  const hasFormatting = /[$€£¥,%\s]/.test(str);
  const cleaned = str.replace(/[$€£¥,%\s]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { num: null, wasFormatted: false };
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? { num, wasFormatted: hasFormatting } : { num: null, wasFormatted: false };
}

export function parseDateToMonth(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (!str) return null;
  // Support Excel serial numbers
  if (/^\d{5}$/.test(str)) {
    const serial = Number(str);
    const utcMs = (serial - 25569) * 86400 * 1000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    }
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getFullYear() < 1970 || d.getFullYear() > 2100) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function isMissingValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    return s === '' || s === 'null' || s === 'n/a' || s === 'na' || s === 'none' || s === 'undefined';
  }
  return false;
}

export function formatCurrency(num: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: Math.abs(num) >= 100 ? 0 : 2,
  }).format(num);
}

export function formatNumber(num: number, decimals = 0): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(num);
}

export function formatPct(num: number): string {
  return `${num.toFixed(1)}%`;
}

export function mapIssueToRuleKey(issue: DataQualityIssue, category: AnalysisCategory): string {
  switch (issue.type) {
    case 'duplicate_records':
      if (category === 'sales') return 'dedupe_transaction_id';
      if (category === 'ecommerce') return 'dedupe_order_id';
      if (category === 'attendance') return 'dedupe_attendance_record';
      if (category === 'student_marks') return 'dedupe_student_subject';
      return 'dedupe_record_id';
    case 'invalid_numeric':
      return 'sanitize_numeric_format';
    case 'negative_values':
      return 'exclude_negative_values';
    case 'missing_values':
      return 'handle_missing_values';
    case 'invalid_dates':
      return 'flag_invalid_dates';
    case 'inconsistent_columns':
      return 'normalize_column_names';
    case 'outliers':
      return 'inspect_numeric_outliers';
    case 'calculation_risk':
      return 'verify_line_item_totals';
    default:
      return `${issue.type}_${category}`;
  }
}

export function inferColumnStats(
  rows: Array<Record<string, unknown>>,
  columns: string[]
): Array<{ name: string; inferredType: string; missingCount: number; uniqueCount: number }> {
  return columns.map((name) => {
    let missingCount = 0;
    let numCount = 0;
    let dateCount = 0;
    const unique = new Set<string>();

    for (const row of rows) {
      const val = row[name];
      if (isMissingValue(val)) {
        missingCount += 1;
        continue;
      }
      unique.add(String(val).trim());
      if (parseNumeric(val).num !== null) numCount += 1;
      else if (parseDateToMonth(val) !== null) dateCount += 1;
    }

    const nonMissing = Math.max(1, rows.length - missingCount);
    let inferredType = 'text';
    if (numCount / nonMissing >= 0.75) inferredType = 'numeric';
    else if (dateCount / nonMissing >= 0.75) inferredType = 'date';
    else if (unique.size <= Math.min(20, nonMissing * 0.4)) inferredType = 'category';

    return {
      name,
      inferredType,
      missingCount,
      uniqueCount: unique.size,
    };
  });
}

export function detectDataQualityIssues(
  rows: Array<Record<string, unknown>>,
  columns: string[],
  category: AnalysisCategory
): DataQualityIssue[] {
  const issues: DataQualityIssue[] = [];
  if (!rows.length || !columns.length) return issues;

  // 1. Inconsistent column names
  const messyColumns = columns.filter(
    (c) => c !== c.trim() || /\s{2,}/.test(c) || normalizeHeader(c) === ''
  );
  const normCounts = new Map<string, string[]>();
  for (const col of columns) {
    const n = normalizeHeader(col);
    normCounts.set(n, [...(normCounts.get(n) ?? []), col]);
  }
  const dupHeaders = [...normCounts.values()].filter((g) => g.length > 1);
  if (messyColumns.length > 0 || dupHeaders.length > 0) {
    issues.push({
      id: makeId('dq'),
      type: 'inconsistent_columns',
      severity: 'low',
      count: messyColumns.length + dupHeaders.length,
      message: `Detected inconsistent or duplicate column headers (${[
        ...messyColumns,
        ...dupHeaders.flat(),
      ]
        .slice(0, 4)
        .join(', ')}).`,
      proposedFix: 'Trim whitespace and standardize column headers using consistent snake_case aliases.',
      requiresConfirmation: false,
    });
  }

  // 2. Duplicate IDs (transaction/order/record level)
  const idCol = findColumn(columns, [
    'transaction_id',
    'txn_id',
    'order_id',
    'invoice_id',
    'record_id',
    'expense_id',
    'feedback_id',
    'review_id',
    'sku',
  ]);
  if (idCol) {
    const seen = new Map<string, number>();
    const dupValues: string[] = [];
    let dupCount = 0;
    for (const row of rows) {
      const val = String(row[idCol] ?? '').trim();
      if (!val) continue;
      const prev = seen.get(val) ?? 0;
      if (prev > 0) {
        dupCount += 1;
        if (dupValues.length < 4 && !dupValues.includes(val)) dupValues.push(val);
      }
      seen.set(val, prev + 1);
    }
    if (dupCount > 0) {
      issues.push({
        id: makeId('dq'),
        type: 'duplicate_records',
        severity: 'high',
        column: idCol,
        count: dupCount,
        message: `Found ${dupCount} duplicate record(s) sharing repeated "${idCol}" values (${dupValues.join(', ')}).`,
        sampleValues: dupValues,
        proposedFix: `Validate uniqueness of "${idCol}" and deduplicate repeated IDs before calculating totals and averages.`,
        requiresConfirmation: true,
        businessImpact:
          category === 'sales' || category === 'ecommerce'
            ? 'Repeated transaction/order IDs inflate total revenue and distort product demand metrics.'
            : 'Duplicate IDs skew aggregated counts and averages.',
      });
    }
  } else {
    // Fallback: exact full-row duplicates
    const seenRows = new Set<string>();
    let exactDups = 0;
    for (const row of rows) {
      const sig = JSON.stringify(row);
      if (seenRows.has(sig)) exactDups += 1;
      else seenRows.add(sig);
    }
    if (exactDups > 0) {
      issues.push({
        id: makeId('dq'),
        type: 'duplicate_records',
        severity: 'high',
        count: exactDups,
        message: `Found ${exactDups} exact duplicate row(s) with no unique identifier column.`,
        proposedFix:
          'Verify whether identical rows represent distinct real-world events before removing duplicates.',
        requiresConfirmation: true,
        businessImpact:
          'Identical rows may represent valid separate events if no unique ID column exists.',
      });
    }
  }

  // 3. Column-level missing, numeric format, negative, outlier, date checks
  const colStats = inferColumnStats(rows, columns);
  for (const stat of colStats) {
    const col = stat.name;
    const norm = normalizeHeader(col);

    if (stat.missingCount > 0) {
      const severity = stat.missingCount / rows.length >= 0.1 ? 'high' : 'medium';
      issues.push({
        id: makeId('dq'),
        type: 'missing_values',
        severity,
        column: col,
        count: stat.missingCount,
        message: `Column "${col}" contains ${stat.missingCount} missing value(s) (${(
          (stat.missingCount / rows.length) *
          100
        ).toFixed(1)}% of rows).`,
        proposedFix:
          stat.inferredType === 'numeric'
            ? `Exclude rows with missing "${col}" values from metric totals while preserving them in raw storage.`
            : `Label missing "${col}" values as "Unknown" during grouped breakdowns.`,
        requiresConfirmation: false,
      });
    }

    const isLikelyNumeric =
      /revenue|sales|amount|price|total|cost|expense|budget|qty|quantity|stock|mark|score|grade|rating|value|discount|profit|unit/.test(
        norm
      );
    const prohibitNegative =
      /revenue|sales|amount|price|total|cost|expense|budget|qty|quantity|stock|mark|score|rating|value|unit_price/.test(
        norm
      );
    const isLikelyDate = /date|month|time|day|created|order_dt|timestamp/.test(norm);

    if (isLikelyNumeric) {
      let invalidCount = 0;
      let formattedCount = 0;
      let negativeCount = 0;
      const numericVals: number[] = [];
      const badSamples: string[] = [];

      for (const row of rows) {
        const val = row[col];
        if (isMissingValue(val)) continue;
        const parsed = parseNumeric(val);
        if (parsed.num === null) {
          invalidCount += 1;
          if (badSamples.length < 3) badSamples.push(String(val));
        } else {
          if (parsed.wasFormatted) formattedCount += 1;
          numericVals.push(parsed.num);
          if (prohibitNegative && parsed.num < 0) {
            negativeCount += 1;
          }
        }
      }

      if (invalidCount > 0 || formattedCount > 0) {
        issues.push({
          id: makeId('dq'),
          type: 'invalid_numeric',
          severity: invalidCount > 0 ? 'high' : 'low',
          column: col,
          count: invalidCount + formattedCount,
          message:
            invalidCount > 0
              ? `Column "${col}" has ${invalidCount} non-numeric value(s) (${badSamples.join(', ')}) and ${formattedCount} formatted string(s).`
              : `Column "${col}" contains ${formattedCount} currency/formatted numeric string(s) requiring coercion.`,
          sampleValues: badSamples,
          proposedFix: `Strip currency/comma formatting and validate numeric coercion on "${col}" before aggregation.`,
          requiresConfirmation: invalidCount > 0,
        });
      }

      if (negativeCount > 0) {
        issues.push({
          id: makeId('dq'),
          type: 'negative_values',
          severity: 'high',
          column: col,
          count: negativeCount,
          message: `Column "${col}" contains ${negativeCount} negative value(s) where non-negative numbers are expected.`,
          proposedFix: `Filter out or separately audit negative "${col}" values (e.g., refunds/corrections) before summing positive metrics.`,
          requiresConfirmation: true,
          businessImpact:
            'Negative entries may represent valid refunds or data-entry sign errors.',
        });
      }

      // IQR outlier check when sufficient data points
      if (numericVals.length >= 8) {
        const sorted = [...numericVals].sort((a, b) => a - b);
        const q1 = sorted[Math.floor(sorted.length * 0.25)];
        const q3 = sorted[Math.floor(sorted.length * 0.75)];
        const iqr = q3 - q1;
        if (iqr > 0) {
          const upper = q3 + 2.5 * iqr;
          const lower = q1 - 2.5 * iqr;
          const outliers = numericVals.filter((v) => v > upper || v < lower);
          if (outliers.length > 0) {
            issues.push({
              id: makeId('dq'),
              type: 'outliers',
              severity: 'medium',
              column: col,
              count: outliers.length,
              message: `Detected ${outliers.length} statistical outlier(s) in "${col}" outside [${formatNumber(
                lower,
                1
              )}, ${formatNumber(upper, 1)}].`,
              sampleValues: outliers.slice(0, 3).map((n) => formatNumber(n, 2)),
              proposedFix: `Inspect extreme "${col}" values separately without silently discarding legitimate high-value records.`,
              requiresConfirmation: true,
            });
          }
        }
      }
    }

    if (isLikelyDate) {
      let invalidDates = 0;
      const badDateSamples: string[] = [];
      for (const row of rows) {
        const val = row[col];
        if (isMissingValue(val)) continue;
        if (parseDateToMonth(val) === null) {
          invalidDates += 1;
          if (badDateSamples.length < 3) badDateSamples.push(String(val));
        }
      }
      if (invalidDates > 0) {
        issues.push({
          id: makeId('dq'),
          type: 'invalid_dates',
          severity: 'medium',
          column: col,
          count: invalidDates,
          message: `Column "${col}" contains ${invalidDates} unparseable date value(s) (${badDateSamples.join(', ')}).`,
          sampleValues: badDateSamples,
          proposedFix: `Standardize date formatting on "${col}" and isolate invalid date rows from monthly trend charts.`,
          requiresConfirmation: false,
        });
      }
    }

    // Inconsistent casing in categorical columns (e.g. "NORTH" vs "North")
    if (stat.inferredType === 'category' && !isLikelyDate && !isLikelyNumeric) {
      const variants = new Map<string, Set<string>>();
      for (const row of rows) {
        const val = row[col];
        if (isMissingValue(val)) continue;
        const trimmed = String(val).trim();
        const lower = trimmed.toLowerCase();
        const set = variants.get(lower) ?? new Set<string>();
        set.add(trimmed);
        variants.set(lower, set);
      }
      const casingGroups = [...variants.values()].filter((s) => s.size > 1);
      if (casingGroups.length > 0) {
        const samples = casingGroups.flatMap((g) => [...g]).slice(0, 6);
        issues.push({
          id: makeId('dq'),
          type: 'invalid_types',
          severity: 'low',
          column: col,
          count: casingGroups.length,
          message: `Column "${col}" has inconsistent capitalization across matching labels (${samples.join(', ')}).`,
          sampleValues: samples,
          proposedFix: `Normalize capitalization in "${col}" before grouping metrics to prevent split categories.`,
          requiresConfirmation: false,
        });
      }
    }
  }

  // 4. Cross-column arithmetic validation: Quantity * Unit_Price vs Total_Amount
  const qtyColCheck = findColumn(columns, ['quantity', 'qty', 'units']);
  const unitPriceColCheck = findColumn(columns, ['unit_price', 'unit_cost', 'price']);
  const totalColCheck = findColumn(columns, ['total_amount', 'total', 'revenue', 'line_total', 'amount']);
  if (
    qtyColCheck &&
    unitPriceColCheck &&
    totalColCheck &&
    unitPriceColCheck !== totalColCheck &&
    qtyColCheck !== totalColCheck
  ) {
    const mismatches: string[] = [];
    for (const row of rows) {
      const qty = parseNumeric(row[qtyColCheck]).num;
      const unitPrice = parseNumeric(row[unitPriceColCheck]).num;
      const total = parseNumeric(row[totalColCheck]).num;
      if (qty === null || unitPrice === null || total === null) continue;
      const expected = qty * unitPrice;
      if (Math.abs(expected - total) > 0.01) {
        const rowId = idCol ? String(row[idCol] ?? '').trim() : '';
        mismatches.push(
          `${rowId ? `${rowId}: ` : ''}${qty} × ${unitPrice} = ${formatNumber(expected, 0)} vs ${formatNumber(total, 0)}`
        );
      }
    }
    if (mismatches.length > 0) {
      issues.push({
        id: makeId('dq'),
        type: 'calculation_risk',
        severity: 'high',
        column: totalColCheck,
        count: mismatches.length,
        message: `Detected ${mismatches.length} calculation mismatch(es) where "${qtyColCheck}" × "${unitPriceColCheck}" ≠ "${totalColCheck}" (${mismatches.slice(0, 3).join('; ')}).`,
        sampleValues: mismatches.slice(0, 4),
        proposedFix: `Cross-check "${totalColCheck}" against "${qtyColCheck} × ${unitPriceColCheck}" and flag mismatched line items before reporting revenue.`,
        requiresConfirmation: true,
        businessImpact: 'Mismatched line-item totals distort revenue unless verified as discounts, taxes, or data-entry errors.',
      });
    }
  }

  return issues;
}

function getNumericSum(rows: Array<Record<string, unknown>>, col?: string): number {
  if (!col) return 0;
  let sum = 0;
  for (const row of rows) {
    const p = parseNumeric(row[col]);
    if (p.num !== null) sum += p.num;
  }
  return sum;
}

function computePrimaryMetricValue(
  rows: Array<Record<string, unknown>>,
  columns: string[],
  category: AnalysisCategory
): { label: string; value: number } {
  if (category === 'sales' || category === 'ecommerce') {
    const revCol = findColumn(columns, ['revenue', 'total', 'amount', 'sales', 'order_value', 'price']);
    const qtyCol = findColumn(columns, ['quantity', 'qty', 'units']);
    if (revCol) {
      const isUnitPriceOnly = normalizeHeader(revCol).includes('unit_price') || normalizeHeader(revCol) === 'price';
      if (isUnitPriceOnly && qtyCol) {
        let sum = 0;
        for (const r of rows) {
          const p = parseNumeric(r[revCol]).num ?? 0;
          const q = parseNumeric(r[qtyCol]).num ?? 1;
          sum += p * q;
        }
        return { label: 'Total Revenue', value: sum };
      }
      return { label: category === 'sales' ? 'Total Revenue' : 'Total Order Value', value: getNumericSum(rows, revCol) };
    }
  }
  if (category === 'expenses') {
    const expCol = findColumn(columns, ['amount', 'expense', 'cost', 'spend', 'total']);
    return { label: 'Total Expenses', value: getNumericSum(rows, expCol) };
  }
  if (category === 'inventory') {
    const stockCol = findColumn(columns, ['stock', 'quantity', 'qty', 'available_stock', 'units']);
    return { label: 'Available Stock', value: getNumericSum(rows, stockCol) };
  }
  return { label: 'Analyzed Records', value: rows.length };
}

export function applyLearnedTransformations(params: {
  rawRows: Array<Record<string, unknown>>;
  columns: string[];
  category: AnalysisCategory;
  issues: DataQualityIssue[];
  activeLessons: ExperienceRecord[];
  autoCleanQuality: boolean;
  mode: 'learned' | 'baseline';
}): { workingRows: Array<Record<string, unknown>>; transformations: TransformationRecord[] } {
  // Always work on a shallow copy so original uploaded rows remain untouched
  let workingRows = params.rawRows.map((row) => ({ ...row }));
  const transformations: TransformationRecord[] = [];

  if (params.mode === 'baseline') {
    // Baseline mode intentionally skips experience-based corrections so true before/after comparisons can be measured
    return { workingRows, transformations };
  }

  const lessonByRuleKey = new Map<string, ExperienceRecord>();
  for (const exp of params.activeLessons) {
    lessonByRuleKey.set(exp.ruleKey, exp);
  }

  // 1. Apply duplicate ID validation lesson
  const dupIssue = params.issues.find((i) => i.type === 'duplicate_records');
  if (dupIssue) {
    const dupRuleKey = mapIssueToRuleKey(dupIssue, params.category);
    const matchingLesson =
      lessonByRuleKey.get(dupRuleKey) ??
      params.activeLessons.find((e) => e.ruleKey.startsWith('dedupe_'));

    if (matchingLesson || params.autoCleanQuality) {
      // Only automatically deduplicate when a validated lesson or explicit auto-clean preference exists AND a unique ID column exists
      if (dupIssue.column && (matchingLesson?.validationStatus === 'validated' || matchingLesson)) {
        const beforeCount = workingRows.length;
        const beforeMetric = computePrimaryMetricValue(workingRows, params.columns, params.category);
        const seen = new Set<string>();
        workingRows = workingRows.filter((row) => {
          const id = String(row[dupIssue.column!] ?? '').trim();
          if (!id) return true;
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        const removed = beforeCount - workingRows.length;
        if (removed > 0) {
          const afterMetric = computePrimaryMetricValue(workingRows, params.columns, params.category);
          transformations.push({
            id: makeId('tx'),
            action: `Deduplicated repeated "${dupIssue.column}" records`,
            column: dupIssue.column,
            affectedRows: removed,
            reason: matchingLesson
              ? `Applied retrieved lesson: ${matchingLesson.learnedLesson}`
              : 'Removed duplicate unique identifier rows before aggregation.',
            source: matchingLesson ? 'experience_lesson' : 'validation',
            experienceId: matchingLesson?.id,
            beforeValue: Math.round(beforeMetric.value * 100) / 100,
            afterValue: Math.round(afterMetric.value * 100) / 100,
          });
        }
      }
    }
  }

  // 2. Apply numeric sanitization when formatting/invalid numeric issues exist
  const numIssues = params.issues.filter((i) => i.type === 'invalid_numeric' && i.column);
  const sanitizeLesson = lessonByRuleKey.get('sanitize_numeric_format');
  if (numIssues.length > 0 && (sanitizeLesson || params.autoCleanQuality)) {
    for (const issue of numIssues) {
      const col = issue.column!;
      let touched = 0;
      for (const row of workingRows) {
        const val = row[col];
        if (isMissingValue(val) || typeof val === 'number') continue;
        const parsed = parseNumeric(val);
        if (parsed.num !== null && parsed.wasFormatted) {
          row[col] = parsed.num;
          touched += 1;
        }
      }
      if (touched > 0) {
        transformations.push({
          id: makeId('tx'),
          action: `Standardized numeric formatting in "${col}"`,
          column: col,
          affectedRows: touched,
          reason: sanitizeLesson
            ? `Applied retrieved lesson: ${sanitizeLesson.learnedLesson}`
            : 'Normalized currency/comma formatted strings to numeric values.',
          source: sanitizeLesson ? 'experience_lesson' : 'validation',
          experienceId: sanitizeLesson?.id,
        });
      }
    }
  }

  // 3. Apply negative value filtering if a matching learned lesson exists
  const negIssues = params.issues.filter((i) => i.type === 'negative_values' && i.column);
  const negLesson = lessonByRuleKey.get('exclude_negative_values');
  if (negIssues.length > 0 && negLesson) {
    for (const issue of negIssues) {
      const col = issue.column!;
      const before = workingRows.length;
      workingRows = workingRows.filter((row) => {
        const p = parseNumeric(row[col]);
        return p.num === null || p.num >= 0;
      });
      const removed = before - workingRows.length;
      if (removed > 0) {
        transformations.push({
          id: makeId('tx'),
          action: `Isolated negative values in "${col}"`,
          column: col,
          affectedRows: removed,
          reason: `Applied retrieved lesson: ${negLesson.learnedLesson}`,
          source: 'experience_lesson',
          experienceId: negLesson.id,
        });
      }
    }
  }

  return { workingRows, transformations };
}

export function runDeterministicAnalysis(params: {
  rawRows: Array<Record<string, unknown>>;
  columns: string[];
  category: AnalysisCategory;
  activeLessons: ExperienceRecord[];
  autoCleanQuality: boolean;
  mode: 'learned' | 'baseline';
}): DeterministicAnalysisResult {
  const { rawRows, columns, category, activeLessons, autoCleanQuality, mode } = params;
  const colStats = inferColumnStats(rawRows, columns);
  const dataQualityIssues = detectDataQualityIssues(rawRows, columns, category);

  const { workingRows, transformations } = applyLearnedTransformations({
    rawRows,
    columns,
    category,
    issues: dataQualityIssues,
    activeLessons,
    autoCleanQuality,
    mode,
  });

  const rawPrimary = computePrimaryMetricValue(rawRows, columns, category);
  const analyzedPrimary = computePrimaryMetricValue(workingRows, columns, category);

  const hasDiff = Math.abs(rawPrimary.value - analyzedPrimary.value) > 0.01 && transformations.length > 0;
  const baselineComparison = hasDiff
    ? {
        metricLabel: rawPrimary.label,
        baselineValue: Math.round(rawPrimary.value * 100) / 100,
        learnedValue: Math.round(analyzedPrimary.value * 100) / 100,
        difference: Math.round((analyzedPrimary.value - rawPrimary.value) * 100) / 100,
        percentDifference:
          rawPrimary.value !== 0
            ? Math.round(((analyzedPrimary.value - rawPrimary.value) / Math.abs(rawPrimary.value)) * 1000) / 10
            : 0,
        explanation: `Applying ${transformations.length} verified transformation(s) corrected ${rawPrimary.label} from ${
          rawPrimary.label.includes('Revenue') || rawPrimary.label.includes('Value') || rawPrimary.label.includes('Expenses')
            ? formatCurrency(rawPrimary.value)
            : formatNumber(rawPrimary.value)
        } to ${
          analyzedPrimary.label.includes('Revenue') ||
          analyzedPrimary.label.includes('Value') ||
          analyzedPrimary.label.includes('Expenses')
            ? formatCurrency(analyzedPrimary.value)
            : formatNumber(analyzedPrimary.value)
        }.`,
      }
    : undefined;

  const metrics: AnalysisMetric[] = [];
  const charts: ChartSeries[] = [];
  let summaryTable: Array<Record<string, string | number>> = [];
  let summaryTableColumns: string[] = [];
  const findings: string[] = [];
  const categorySpecificNotes: string[] = [];

  if (category === 'sales') {
    const revCol = findColumn(columns, ['revenue', 'total', 'sales', 'amount', 'order_value', 'price']);
    const qtyCol = findColumn(columns, ['quantity', 'qty', 'units']);
    const prodCol = findColumn(columns, ['product', 'item', 'product_name', 'sku']);
    const dateCol = findColumn(columns, ['date', 'order_date', 'month', 'sale_date']);

    const rowRevenue = (r: Record<string, unknown>): number => {
      if (!revCol) return 0;
      const isUnitPrice = normalizeHeader(revCol).includes('unit_price') || normalizeHeader(revCol) === 'price';
      const val = parseNumeric(r[revCol]).num ?? 0;
      if (isUnitPrice && qtyCol) return val * (parseNumeric(r[qtyCol]).num ?? 1);
      return val;
    };

    const totalRev = workingRows.reduce((acc, r) => acc + rowRevenue(r), 0);
    const totalUnits = qtyCol ? workingRows.reduce((acc, r) => acc + (parseNumeric(r[qtyCol]).num ?? 0), 0) : workingRows.length;
    const avgTxn = workingRows.length > 0 ? totalRev / workingRows.length : 0;

    const prodMap = new Map<string, { revenue: number; units: number; txns: number }>();
    const monthMap = new Map<string, number>();

    for (const r of workingRows) {
      const rev = rowRevenue(r);
      const qty = qtyCol ? parseNumeric(r[qtyCol]).num ?? 1 : 1;
      const prod = prodCol ? String(r[prodCol] ?? 'Unknown').trim() || 'Unknown' : 'All Products';
      const cur = prodMap.get(prod) ?? { revenue: 0, units: 0, txns: 0 };
      prodMap.set(prod, { revenue: cur.revenue + rev, units: cur.units + qty, txns: cur.txns + 1 });

      if (dateCol) {
        const m = parseDateToMonth(r[dateCol]);
        if (m) monthMap.set(m, (monthMap.get(m) ?? 0) + rev);
      }
    }

    const sortedProducts = [...prodMap.entries()]
      .map(([product, stats]) => ({ product, ...stats }))
      .sort((a, b) => b.revenue - a.revenue);

    const bestProduct = sortedProducts[0];

    metrics.push(
      { key: 'total_revenue', label: 'Total Revenue', value: totalRev, formatted: formatCurrency(totalRev), baselineValue: baselineComparison?.baselineValue },
      { key: 'transactions', label: 'Valid Transactions', value: workingRows.length, formatted: formatNumber(workingRows.length) },
      { key: 'avg_txn', label: 'Avg. Transaction Value', value: avgTxn, formatted: formatCurrency(avgTxn) },
      { key: 'units_sold', label: 'Total Units Sold', value: totalUnits, formatted: formatNumber(totalUnits) }
    );

    if (bestProduct) {
      findings.push(
        `Top-performing product is ${bestProduct.product} generating ${formatCurrency(bestProduct.revenue)} across ${bestProduct.txns} transaction(s).`
      );
    }

    if (monthMap.size > 0) {
      const monthly = [...monthMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, revenue]) => ({ month, revenue: Math.round(revenue * 100) / 100 }));

      // Simple linear forecast if >= 3 months exist
      if (monthly.length >= 3) {
        const n = monthly.length;
        const sumX = monthly.reduce((a, _, i) => a + i, 0);
        const sumY = monthly.reduce((a, m) => a + m.revenue, 0);
        const sumXY = monthly.reduce((a, m, i) => a + i * m.revenue, 0);
        const sumX2 = monthly.reduce((a, _, i) => a + i * i, 0);
        const denom = n * sumX2 - sumX * sumX;
        const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
        const intercept = (sumY - slope * sumX) / n;
        const forecast = Math.max(0, Math.round((intercept + slope * n) * 100) / 100);
        categorySpecificNotes.push(
          `Linear trend projection for next period based on ${n} historical months: ${formatCurrency(forecast)}.`
        );
      }

      charts.push({
        id: 'monthly_sales',
        title: 'Monthly Revenue Trend',
        type: 'area',
        xKey: 'month',
        yKeys: [{ key: 'revenue', label: 'Revenue ($)', color: ORANGE }],
        data: monthly,
      });
    }

    charts.push({
      id: 'product_performance',
      title: 'Top Products by Revenue',
      type: 'bar',
      xKey: 'product',
      yKeys: [{ key: 'revenue', label: 'Revenue ($)', color: PURPLE }],
      data: sortedProducts.slice(0, 8).map((p) => ({
        product: p.product.slice(0, 20),
        revenue: Math.round(p.revenue * 100) / 100,
      })),
    });

    summaryTableColumns = ['Product', 'Revenue', 'Units', 'Transactions'];
    summaryTable = sortedProducts.slice(0, 12).map((p) => ({
      Product: p.product,
      Revenue: formatCurrency(p.revenue),
      Units: formatNumber(p.units),
      Transactions: formatNumber(p.txns),
    }));
  } else if (category === 'student_marks') {
    const nameCol = findColumn(columns, ['student', 'name', 'student_name', 'learner']);
    const subjCol = findColumn(columns, ['subject', 'course', 'module']);
    const scoreCol = findColumn(columns, ['marks', 'score', 'grade', 'percentage', 'points']);
    const passThreshold = 40;

    if (scoreCol) {
      const scores = workingRows
        .map((r) => parseNumeric(r[scoreCol]).num)
        .filter((v): v is number => v !== null);
      const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
      const passed = scores.filter((s) => s >= passThreshold).length;
      const passPct = scores.length ? (passed / scores.length) * 100 : 0;
      const highest = scores.length ? Math.max(...scores) : 0;

      metrics.push(
        { key: 'avg_score', label: 'Average Score', value: avgScore, formatted: formatNumber(avgScore, 1) },
        { key: 'pass_pct', label: 'Pass Rate (≥40)', value: passPct, formatted: formatPct(passPct) },
        { key: 'highest_score', label: 'Top Score', value: highest, formatted: formatNumber(highest, 1) },
        { key: 'records', label: 'Evaluated Entries', value: scores.length, formatted: formatNumber(scores.length) }
      );

      const subjMap = new Map<string, number[]>();
      const studMap = new Map<string, number[]>();
      for (const r of workingRows) {
        const s = parseNumeric(r[scoreCol]).num;
        if (s === null) continue;
        const subj = subjCol ? String(r[subjCol] ?? 'General') : 'General';
        const stud = nameCol ? String(r[nameCol] ?? 'Student') : 'Student';
        subjMap.set(subj, [...(subjMap.get(subj) ?? []), s]);
        studMap.set(stud, [...(studMap.get(stud) ?? []), s]);
      }

      const subjStats = [...subjMap.entries()]
        .map(([subject, vals]) => ({
          subject,
          avg: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
          passRate: Math.round((vals.filter((v) => v >= passThreshold).length / vals.length) * 1000) / 10,
        }))
        .sort((a, b) => a.avg - b.avg);

      if (subjStats.length > 0) {
        findings.push(
          `Weakest subject is ${subjStats[0].subject} (${subjStats[0].avg} avg, ${subjStats[0].passRate}% pass rate).`
        );
      }

      const studStats = [...studMap.entries()]
        .map(([student, vals]) => ({
          student,
          avg: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
          exams: vals.length,
        }))
        .sort((a, b) => b.avg - a.avg);

      charts.push({
        id: 'subject_avg',
        title: 'Subject-Wise Averages',
        type: 'bar',
        xKey: 'subject',
        yKeys: [{ key: 'avg', label: 'Avg Score', color: ORANGE }],
        data: subjStats.slice(0, 10),
      });
      charts.push({
        id: 'top_students',
        title: 'Top Student Averages',
        type: 'bar',
        xKey: 'student',
        yKeys: [{ key: 'avg', label: 'Avg Score', color: PURPLE }],
        data: studStats.slice(0, 8),
      });

      summaryTableColumns = ['Student', 'Average Score', 'Exams Count'];
      summaryTable = studStats.slice(0, 12).map((s) => ({
        Student: s.student,
        'Average Score': s.avg,
        'Exams Count': s.exams,
      }));
    } else {
      metrics.push({ key: 'records', label: 'Student Records', value: workingRows.length, formatted: formatNumber(workingRows.length) });
    }
  } else if (category === 'expenses') {
    const amtCol = findColumn(columns, ['amount', 'expense', 'cost', 'spend', 'total']);
    const catCol = findColumn(columns, ['category', 'department', 'type', 'expense_category']);
    const budgetCol = findColumn(columns, ['budget', 'planned', 'limit']);
    const dateCol = findColumn(columns, ['date', 'month', 'expense_date']);

    const totalExp = getNumericSum(workingRows, amtCol);
    const totalBudget = budgetCol ? getNumericSum(workingRows, budgetCol) : 0;
    const avgExp = workingRows.length ? totalExp / workingRows.length : 0;

    metrics.push(
      { key: 'total_expense', label: 'Total Expenses', value: totalExp, formatted: formatCurrency(totalExp), baselineValue: baselineComparison?.baselineValue },
      { key: 'avg_expense', label: 'Avg. Expense Item', value: avgExp, formatted: formatCurrency(avgExp) },
      { key: 'expense_count', label: 'Expense Entries', value: workingRows.length, formatted: formatNumber(workingRows.length) }
    );
    if (budgetCol && totalBudget > 0) {
      const variance = totalBudget - totalExp;
      metrics.push({
        key: 'budget_variance',
        label: 'Budget Remaining',
        value: variance,
        formatted: formatCurrency(variance),
      });
      findings.push(
        variance >= 0
          ? `Spending is within budget by ${formatCurrency(variance)}.`
          : `Spending exceeded total budget by ${formatCurrency(Math.abs(variance))}.`
      );
    }

    const catMap = new Map<string, number>();
    const monthMap = new Map<string, number>();
    for (const r of workingRows) {
      const val = parseNumeric(amtCol ? r[amtCol] : 0).num ?? 0;
      const cat = catCol ? String(r[catCol] ?? 'Uncategorized') : 'General';
      catMap.set(cat, (catMap.get(cat) ?? 0) + val);
      if (dateCol) {
        const m = parseDateToMonth(r[dateCol]);
        if (m) monthMap.set(m, (monthMap.get(m) ?? 0) + val);
      }
    }

    const catList = [...catMap.entries()]
      .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
      .sort((a, b) => b.value - a.value);

    if (catList[0]) {
      findings.push(`Largest spending category is ${catList[0].name} at ${formatCurrency(catList[0].value)}.`);
    }

    charts.push({
      id: 'expense_by_category',
      title: 'Spending by Category',
      type: 'bar',
      xKey: 'name',
      yKeys: [{ key: 'value', label: 'Spend ($)', color: ORANGE }],
      data: catList.slice(0, 8),
    });

    if (monthMap.size > 0) {
      charts.push({
        id: 'monthly_expense',
        title: 'Monthly Expenditure Trend',
        type: 'area',
        xKey: 'month',
        yKeys: [{ key: 'value', label: 'Spend ($)', color: PURPLE }],
        data: [...monthMap.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, value]) => ({ month, value: Math.round(value * 100) / 100 })),
      });
    }

    summaryTableColumns = ['Category', 'Total Spend', 'Share'];
    summaryTable = catList.slice(0, 12).map((c) => ({
      Category: c.name,
      'Total Spend': formatCurrency(c.value),
      Share: totalExp > 0 ? formatPct((c.value / totalExp) * 100) : '0.0%',
    }));
  } else if (category === 'ecommerce') {
    const amtCol = findColumn(columns, ['order_value', 'total', 'amount', 'revenue', 'price']);
    const statusCol = findColumn(columns, ['status', 'order_status', 'state']);
    const prodCol = findColumn(columns, ['product', 'item', 'product_name']);
    const dateCol = findColumn(columns, ['date', 'order_date', 'created_at']);

    const totalVal = getNumericSum(workingRows, amtCol);
    const aov = workingRows.length ? totalVal / workingRows.length : 0;

    const statusMap = new Map<string, number>();
    const prodMap = new Map<string, number>();
    const monthMap = new Map<string, number>();

    for (const r of workingRows) {
      const st = statusCol ? String(r[statusCol] ?? 'Unknown') : 'Completed';
      statusMap.set(st, (statusMap.get(st) ?? 0) + 1);
      const pr = prodCol ? String(r[prodCol] ?? 'Unknown') : 'Product';
      prodMap.set(pr, (prodMap.get(pr) ?? 0) + 1);
      if (dateCol) {
        const m = parseDateToMonth(r[dateCol]);
        if (m) monthMap.set(m, (monthMap.get(m) ?? 0) + (parseNumeric(amtCol ? r[amtCol] : 0).num ?? 0));
      }
    }

    metrics.push(
      { key: 'total_orders', label: 'Valid Orders', value: workingRows.length, formatted: formatNumber(workingRows.length) },
      { key: 'order_value', label: 'Total Order Value', value: totalVal, formatted: formatCurrency(totalVal), baselineValue: baselineComparison?.baselineValue },
      { key: 'aov', label: 'Average Order Value', value: aov, formatted: formatCurrency(aov) },
      { key: 'status_types', label: 'Order States', value: statusMap.size, formatted: formatNumber(statusMap.size) }
    );

    charts.push({
      id: 'order_status',
      title: 'Order Status Distribution',
      type: 'pie',
      xKey: 'name',
      yKeys: [{ key: 'value', label: 'Orders', color: ORANGE }],
      data: [...statusMap.entries()].map(([name, value]) => ({ name, value })),
    });

    if (monthMap.size > 0) {
      charts.push({
        id: 'ecommerce_trend',
        title: 'Monthly Order Value',
        type: 'area',
        xKey: 'month',
        yKeys: [{ key: 'value', label: 'Order Value ($)', color: PURPLE }],
        data: [...monthMap.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, value]) => ({ month, value: Math.round(value * 100) / 100 })),
      });
    } else {
      charts.push({
        id: 'product_demand',
        title: 'Product Demand (Orders)',
        type: 'bar',
        xKey: 'product',
        yKeys: [{ key: 'orders', label: 'Orders', color: PURPLE }],
        data: [...prodMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([product, orders]) => ({ product: product.slice(0, 18), orders })),
      });
    }

    summaryTableColumns = ['Order Status', 'Orders', 'Share'];
    summaryTable = [...statusMap.entries()].map(([status, count]) => ({
      'Order Status': status,
      Orders: count,
      Share: workingRows.length ? formatPct((count / workingRows.length) * 100) : '0.0%',
    }));
  } else if (category === 'inventory') {
    const prodCol = findColumn(columns, ['product', 'item', 'sku', 'product_name', 'name']);
    const stockCol = findColumn(columns, ['stock', 'available_stock', 'quantity', 'qty', 'on_hand']);
    const reorderCol = findColumn(columns, ['reorder_level', 'min_stock', 'threshold']);
    const costCol = findColumn(columns, ['unit_cost', 'unit_price', 'cost', 'price', 'value']);

    let totalStock = 0;
    let totalValuation = 0;
    const lowStock: Array<{ item: string; stock: number; reorder: number }> = [];

    for (const r of workingRows) {
      const item = prodCol ? String(r[prodCol] ?? 'Item') : 'Item';
      const stock = stockCol ? parseNumeric(r[stockCol]).num ?? 0 : 0;
      const reorder = reorderCol ? parseNumeric(r[reorderCol]).num ?? 15 : 15;
      const unitCost = costCol ? parseNumeric(r[costCol]).num ?? 0 : 0;
      totalStock += stock;
      totalValuation += stock * unitCost;
      if (stock <= reorder) lowStock.push({ item, stock, reorder });
    }

    metrics.push(
      { key: 'sku_count', label: 'Tracked SKUs', value: workingRows.length, formatted: formatNumber(workingRows.length) },
      { key: 'total_stock', label: 'Available Stock', value: totalStock, formatted: formatNumber(totalStock) },
      { key: 'low_stock', label: 'Low-Stock Items', value: lowStock.length, formatted: formatNumber(lowStock.length) },
      { key: 'valuation', label: 'Inventory Valuation', value: totalValuation, formatted: formatCurrency(totalValuation) }
    );

    if (lowStock.length > 0) {
      findings.push(
        `${lowStock.length} product(s) are at or below reorder thresholds: ${lowStock
          .slice(0, 3)
          .map((x) => `${x.item} (${x.stock})`)
          .join(', ')}.`
      );
    }

    const stockChartData = workingRows
      .map((r) => ({
        item: (prodCol ? String(r[prodCol] ?? 'SKU') : 'SKU').slice(0, 18),
        stock: stockCol ? parseNumeric(r[stockCol]).num ?? 0 : 0,
      }))
      .sort((a, b) => a.stock - b.stock)
      .slice(0, 10);

    charts.push({
      id: 'stock_levels',
      title: 'Lowest Stock Products',
      type: 'bar',
      xKey: 'item',
      yKeys: [{ key: 'stock', label: 'Units on Hand', color: ORANGE }],
      data: stockChartData,
    });

    summaryTableColumns = ['Item', 'Stock', 'Reorder Level', 'Status'];
    summaryTable = workingRows.slice(0, 12).map((r) => {
      const stock = stockCol ? parseNumeric(r[stockCol]).num ?? 0 : 0;
      const reorder = reorderCol ? parseNumeric(r[reorderCol]).num ?? 15 : 15;
      return {
        Item: prodCol ? String(r[prodCol] ?? 'Item') : 'Item',
        Stock: formatNumber(stock),
        'Reorder Level': formatNumber(reorder),
        Status: stock <= reorder ? 'Low Stock' : 'Healthy',
      };
    });
  } else if (category === 'attendance') {
    const personCol = findColumn(columns, ['name', 'student', 'employee', 'person', 'id']);
    const statusCol = findColumn(columns, ['status', 'attendance', 'present', 'state']);
    const dateCol = findColumn(columns, ['date', 'month', 'day']);

    let presentCount = 0;
    let absentCount = 0;
    const personStats = new Map<string, { present: number; total: number }>();
    const monthStats = new Map<string, { present: number; total: number }>();

    for (const r of workingRows) {
      const rawStatus = statusCol ? String(r[statusCol] ?? '').trim().toLowerCase() : '';
      const isPresent = ['present', 'p', '1', 'yes', 'true', 'attended'].includes(rawStatus);
      const isAbsent = ['absent', 'a', '0', 'no', 'false', 'missed'].includes(rawStatus);
      if (isPresent) presentCount += 1;
      else if (isAbsent) absentCount += 1;

      const person = personCol ? String(r[personCol] ?? 'Member') : 'Member';
      const cur = personStats.get(person) ?? { present: 0, total: 0 };
      personStats.set(person, { present: cur.present + (isPresent ? 1 : 0), total: cur.total + 1 });

      if (dateCol) {
        const m = parseDateToMonth(r[dateCol]);
        if (m) {
          const mc = monthStats.get(m) ?? { present: 0, total: 0 };
          monthStats.set(m, { present: mc.present + (isPresent ? 1 : 0), total: mc.total + 1 });
        }
      }
    }

    const totalMarked = presentCount + absentCount || workingRows.length;
    const attendancePct = totalMarked ? (presentCount / totalMarked) * 100 : 0;
    const lowAttendance = [...personStats.entries()]
      .map(([name, s]) => ({
        name,
        pct: s.total ? (s.present / s.total) * 100 : 0,
        present: s.present,
        total: s.total,
      }))
      .filter((x) => x.pct < 75)
      .sort((a, b) => a.pct - b.pct);

    metrics.push(
      { key: 'attendance_pct', label: 'Attendance Rate', value: attendancePct, formatted: formatPct(attendancePct) },
      { key: 'present_count', label: 'Present Records', value: presentCount, formatted: formatNumber(presentCount) },
      { key: 'absent_count', label: 'Absent Records', value: absentCount, formatted: formatNumber(absentCount) },
      { key: 'low_attendance', label: 'Below 75%', value: lowAttendance.length, formatted: formatNumber(lowAttendance.length) }
    );

    charts.push({
      id: 'attendance_dist',
      title: 'Present vs Absent',
      type: 'pie',
      xKey: 'name',
      yKeys: [{ key: 'value', label: 'Records', color: GREEN }],
      data: [
        { name: 'Present', value: presentCount },
        { name: 'Absent', value: absentCount },
      ],
    });

    if (monthStats.size > 0) {
      charts.push({
        id: 'monthly_attendance',
        title: 'Monthly Attendance Rate (%)',
        type: 'line',
        xKey: 'month',
        yKeys: [{ key: 'rate', label: 'Attendance %', color: ORANGE }],
        data: [...monthStats.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, s]) => ({ month, rate: Math.round((s.present / s.total) * 1000) / 10 })),
      });
    }

    summaryTableColumns = ['Name', 'Present', 'Total', 'Rate'];
    summaryTable = [...personStats.entries()]
      .map(([name, s]) => ({
        Name: name,
        Present: s.present,
        Total: s.total,
        Rate: formatPct((s.present / s.total) * 100),
      }))
      .slice(0, 12);
  } else {
    // customer_feedback
    const textCol = findColumn(columns, ['feedback', 'comment', 'review', 'text', 'message', 'notes']);
    const ratingCol = findColumn(columns, ['rating', 'score', 'stars']);

    let positive = 0;
    let negative = 0;
    let neutral = 0;
    let ratingSum = 0;
    let ratingCount = 0;
    const complaintCounts = new Map<string, number>();

    for (const r of workingRows) {
      const text = textCol ? String(r[textCol] ?? '').toLowerCase() : '';
      const words = text.split(/[^a-z]+/).filter(Boolean);
      let posHits = 0;
      let negHits = 0;
      for (const w of words) {
        if (POSITIVE_WORDS.includes(w)) posHits += 1;
        if (NEGATIVE_WORDS.includes(w)) {
          negHits += 1;
          complaintCounts.set(w, (complaintCounts.get(w) ?? 0) + 1);
        }
      }
      const rating = ratingCol ? parseNumeric(r[ratingCol]).num : null;
      if (rating !== null) {
        ratingSum += rating;
        ratingCount += 1;
      }

      if (rating !== null) {
        if (rating >= 4) positive += 1;
        else if (rating <= 2) negative += 1;
        else neutral += 1;
      } else if (posHits > negHits) positive += 1;
      else if (negHits > posHits) negative += 1;
      else neutral += 1;
    }

    const total = Math.max(1, positive + negative + neutral);
    metrics.push(
      { key: 'total_feedback', label: 'Total Feedback', value: workingRows.length, formatted: formatNumber(workingRows.length) },
      { key: 'positive_pct', label: 'Positive Share', value: (positive / total) * 100, formatted: formatPct((positive / total) * 100) },
      { key: 'negative_pct', label: 'Negative Share', value: (negative / total) * 100, formatted: formatPct((negative / total) * 100) },
      {
        key: 'avg_rating',
        label: 'Avg. Rating',
        value: ratingCount ? ratingSum / ratingCount : 0,
        formatted: ratingCount ? formatNumber(ratingSum / ratingCount, 2) : 'N/A',
      }
    );

    charts.push({
      id: 'sentiment_dist',
      title: 'Sentiment Distribution',
      type: 'pie',
      xKey: 'name',
      yKeys: [{ key: 'value', label: 'Responses', color: GREEN }],
      data: [
        { name: 'Positive', value: positive },
        { name: 'Neutral', value: neutral },
        { name: 'Negative', value: negative },
      ],
    });

    const topComplaints = [...complaintCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([term, count]) => ({ term, count }));

    if (topComplaints.length > 0) {
      findings.push(`Most frequent negative keywords: ${topComplaints.slice(0, 3).map((c) => c.term).join(', ')}.`);
      charts.push({
        id: 'complaint_terms',
        title: 'Common Complaint Keywords',
        type: 'bar',
        xKey: 'term',
        yKeys: [{ key: 'count', label: 'Mentions', color: RED }],
        data: topComplaints,
      });
    }

    summaryTableColumns = ['Sentiment', 'Count', 'Share'];
    summaryTable = [
      { Sentiment: 'Positive', Count: positive, Share: formatPct((positive / total) * 100) },
      { Sentiment: 'Neutral', Count: neutral, Share: formatPct((neutral / total) * 100) },
      { Sentiment: 'Negative', Count: negative, Share: formatPct((negative / total) * 100) },
    ];
  }

  // Fallback color usage check
  void AMBER;
  void SLATE;

  if (baselineComparison) {
    findings.unshift(baselineComparison.explanation);
  }
  if (dataQualityIssues.length > 0 && findings.length < 4) {
    findings.push(
      `Detected ${dataQualityIssues.length} data quality finding(s) across ${columns.length} columns (${
        dataQualityIssues.filter((i) => i.severity === 'high').length
      } high severity).`
    );
  }

  return {
    category,
    rowCountRaw: rawRows.length,
    rowCountAnalyzed: workingRows.length,
    columnCount: columns.length,
    columns: colStats,
    metrics,
    charts,
    summaryTable,
    summaryTableColumns,
    dataQualityIssues,
    appliedTransformations: transformations,
    baselineComparison,
    cleanedRows: workingRows,
    rawSampleRows: rawRows.slice(0, 25),
    cleanedSampleRows: workingRows.slice(0, 25),
    findings,
    categorySpecificNotes,
  };
}
