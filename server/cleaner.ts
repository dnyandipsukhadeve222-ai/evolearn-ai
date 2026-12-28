import { findColumn, isMissingValue, normalizeHeader, parseDateToMonth, parseNumeric } from './analyzer.ts';

export type DiffRowStatus = 'unchanged' | 'modified' | 'removed' | 'flagged';

export interface CellDiff {
  column: string;
  before: string;
  after: string;
  kind: 'fixed' | 'flagged';
  reason: string;
}

export interface DiffRow {
  rowIndex: number; // 1-based original spreadsheet row number
  recordId: string;
  status: DiffRowStatus;
  reasons: string[];
  original: Record<string, unknown>;
  cleaned: Record<string, unknown> | null;
  cellDiffs: CellDiff[];
}

export interface DiffChangeLogItem {
  rowIndex: number;
  recordId: string;
  status: DiffRowStatus;
  column: string;
  originalValue: string;
  cleanedValue: string;
  reason: string;
}

export interface DatasetDiffResult {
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
  cleanedRows: Array<Record<string, unknown>>;
  rows: DiffRow[];
  changeLog: DiffChangeLogItem[];
}

/**
 * Neutralize spreadsheet formula injection for string values on CSV/XLSX export
 * while leaving valid negative numbers untouched.
 */
export function neutralizeSpreadsheetFormula(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return value;
  const firstChar = trimmed[0];
  if (firstChar === '=' || firstChar === '+' || firstChar === '@' || firstChar === '\t' || firstChar === '\r') {
    return `'${value}`;
  }
  if (firstChar === '-' && !/^-\d+(\.\d+)?$/.test(trimmed.replace(/[$€£¥,%\s]/g, ''))) {
    return `'${value}`;
  }
  return value;
}

function toIsoDateIfValid(raw: unknown): { iso: string | null; changed: boolean } {
  if (isMissingValue(raw)) return { iso: null, changed: false };
  const str = String(raw).trim();
  // Already ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = new Date(`${str}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return { iso: null, changed: false };
    // Catch rollover dates like 2025-13-45 or 2025-02-30
    const [y, m, day] = str.split('-').map(Number);
    if (d.getUTCFullYear() !== y || d.getUTCMonth() + 1 !== m || d.getUTCDate() !== day) {
      return { iso: null, changed: false };
    }
    return { iso: str, changed: false };
  }
  // Excel serial number
  if (/^\d{5}$/.test(str)) {
    const serial = Number(str);
    const utcMs = (serial - 25569) * 86400 * 1000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 1970 && d.getUTCFullYear() <= 2100) {
      const iso = d.toISOString().slice(0, 10);
      return { iso, changed: iso !== str };
    }
    return { iso: null, changed: false };
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 1970 || d.getFullYear() > 2100) {
    return { iso: null, changed: false };
  }
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { iso, changed: iso !== str };
}

function isValidCalendarDate(raw: unknown): boolean {
  if (isMissingValue(raw)) return true;
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return toIsoDateIfValid(str).iso !== null;
  }
  return parseDateToMonth(raw) !== null && toIsoDateIfValid(str).iso !== null;
}

function buildCanonicalCasingMap(
  rows: Array<Record<string, unknown>>,
  columns: string[],
  numericCols: Set<string>,
  dateCols: Set<string>,
  idCol?: string
): Map<string, Map<string, string>> {
  const result = new Map<string, Map<string, string>>();
  for (const col of columns) {
    if (numericCols.has(col) || dateCols.has(col) || col === idCol) continue;
    const norm = normalizeHeader(col);
    if (/comment|review|feedback|note|desc|message|email|url|address/.test(norm)) continue;

    const counts = new Map<string, Map<string, number>>();
    for (const row of rows) {
      const val = row[col];
      if (isMissingValue(val)) continue;
      const trimmed = String(val).trim();
      const lower = trimmed.toLowerCase();
      const variantCounts = counts.get(lower) ?? new Map<string, number>();
      variantCounts.set(trimmed, (variantCounts.get(trimmed) ?? 0) + 1);
      counts.set(lower, variantCounts);
    }

    const colMap = new Map<string, string>();
    for (const [lower, variantCounts] of counts.entries()) {
      if (variantCounts.size <= 1) continue;
      // Pick the most frequent spelling; tie-break by preferring Title Case over ALL CAPS / lowercase
      const candidates = [...variantCounts.entries()].sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        const aIsTitle = /^[A-Z][a-z]/.test(a[0]) ? 1 : 0;
        const bIsTitle = /^[A-Z][a-z]/.test(b[0]) ? 1 : 0;
        return bIsTitle - aIsTitle;
      });
      if (candidates[0]) {
        colMap.set(lower, candidates[0][0]);
      }
    }
    if (colMap.size > 0) {
      result.set(col, colMap);
    }
  }
  return result;
}

export function buildDatasetDiff(
  rawRows: Array<Record<string, unknown>>,
  columns: string[]
): DatasetDiffResult {
  const cleanColumns = columns.map((c) => c.trim()).filter(Boolean);
  const colMapping = new Map<string, string>();
  for (const col of columns) {
    colMapping.set(col, col.trim());
  }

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
  const qtyCol = findColumn(columns, ['quantity', 'qty', 'units']);
  const unitPriceCol = findColumn(columns, ['unit_price', 'unit_cost', 'price']);
  const totalCol = findColumn(columns, ['total_amount', 'total', 'revenue', 'line_total', 'amount']);
  const hasLineItemCheck = Boolean(
    qtyCol && unitPriceCol && totalCol && unitPriceCol !== totalCol && qtyCol !== totalCol
  );

  const numericCols = new Set<string>();
  const prohibitNegativeCols = new Set<string>();
  const dateCols = new Set<string>();

  for (const col of columns) {
    const norm = normalizeHeader(col);
    if (
      /revenue|sales|amount|price|total|cost|expense|budget|qty|quantity|stock|mark|score|grade|rating|value|discount|profit|unit/.test(
        norm
      )
    ) {
      numericCols.add(col);
    }
    if (
      /revenue|sales|amount|price|total|cost|expense|budget|qty|quantity|stock|mark|score|rating|value|unit_price/.test(
        norm
      )
    ) {
      prohibitNegativeCols.add(col);
    }
    if (/date|month|time|day|created|order_dt|timestamp/.test(norm)) {
      dateCols.add(col);
    }
  }

  const casingMaps = buildCanonicalCasingMap(rawRows, columns, numericCols, dateCols, idCol);

  const seenIds = new Set<string>();
  const seenFullRows = new Set<string>();

  const rows: DiffRow[] = [];
  const cleanedRows: Array<Record<string, unknown>> = [];
  const changeLog: DiffChangeLogItem[] = [];

  let removedCount = 0;
  let modifiedCount = 0;
  let flaggedCount = 0;
  let unchangedCount = 0;
  let cellsFixedCount = 0;
  let cellsFlaggedCount = 0;
  let duplicateRowsRemoved = 0;
  let negativeRowsRemoved = 0;
  let casingFixes = 0;
  let numericFormatFixes = 0;
  let calculationFixes = 0;
  let dateFixes = 0;

  rawRows.forEach((rawRow, idx) => {
    const rowIndex = idx + 1;
    const recordId = idCol ? String(rawRow[idCol] ?? '').trim() || `Row ${rowIndex}` : `Row ${rowIndex}`;
    const originalCopy: Record<string, unknown> = {};
    const cleanedRow: Record<string, unknown> = {};
    const cellDiffs: CellDiff[] = [];
    const reasons: string[] = [];

    for (const col of columns) {
      const targetCol = colMapping.get(col) ?? col;
      originalCopy[targetCol] = rawRow[col];
      cleanedRow[targetCol] = rawRow[col];
    }

    // 1. Duplicate check (remove repeated IDs or exact duplicate rows)
    let isDuplicate = false;
    let dupReason = '';
    if (idCol) {
      const idVal = String(rawRow[idCol] ?? '').trim();
      if (idVal) {
        if (seenIds.has(idVal)) {
          isDuplicate = true;
          dupReason = `Duplicate "${idCol}" value (${idVal})`;
        } else {
          seenIds.add(idVal);
        }
      }
    } else {
      const sig = JSON.stringify(rawRow);
      if (seenFullRows.has(sig)) {
        isDuplicate = true;
        dupReason = 'Exact duplicate row';
      } else {
        seenFullRows.add(sig);
      }
    }

    if (isDuplicate) {
      removedCount += 1;
      duplicateRowsRemoved += 1;
      reasons.push(dupReason);
      rows.push({
        rowIndex,
        recordId,
        status: 'removed',
        reasons,
        original: originalCopy,
        cleaned: null,
        cellDiffs: [],
      });
      changeLog.push({
        rowIndex,
        recordId,
        status: 'removed',
        column: idCol ? colMapping.get(idCol) ?? idCol : '(row)',
        originalValue: idCol ? String(rawRow[idCol] ?? '') : 'Full row',
        cleanedValue: 'REMOVED',
        reason: dupReason,
      });
      return;
    }

    // 2. Check for prohibited negative values (isolate/remove row from cleaned dataset)
    let negativeColHit: { col: string; val: string } | null = null;
    for (const col of prohibitNegativeCols) {
      const parsed = parseNumeric(rawRow[col]);
      if (parsed.num !== null && parsed.num < 0) {
        negativeColHit = { col: colMapping.get(col) ?? col, val: String(rawRow[col] ?? '') };
        break;
      }
    }
    if (negativeColHit) {
      const negReason = `Negative value (${negativeColHit.val}) in non-negative column "${negativeColHit.col}"`;
      removedCount += 1;
      negativeRowsRemoved += 1;
      reasons.push(negReason);
      rows.push({
        rowIndex,
        recordId,
        status: 'removed',
        reasons,
        original: originalCopy,
        cleaned: null,
        cellDiffs: [],
      });
      changeLog.push({
        rowIndex,
        recordId,
        status: 'removed',
        column: negativeColHit.col,
        originalValue: negativeColHit.val,
        cleanedValue: 'REMOVED',
        reason: negReason,
      });
      return;
    }

    // 3. Column-level deterministic cleaning and flagging
    for (const col of columns) {
      const targetCol = colMapping.get(col) ?? col;
      const rawVal = rawRow[col];

      if (isMissingValue(rawVal)) {
        const msg = `Missing value in "${targetCol}" (needs review)`;
        cellDiffs.push({
          column: targetCol,
          before: rawVal === '' || rawVal === null || rawVal === undefined ? '(empty)' : String(rawVal),
          after: '(empty)',
          kind: 'flagged',
          reason: msg,
        });
        reasons.push(msg);
        cellsFlaggedCount += 1;
        continue;
      }

      const rawStr = String(rawVal);
      const trimmedStr = rawStr.trim();

      // Numeric columns: sanitize formatting ($ / ,) or flag invalid non-numeric text
      if (numericCols.has(col)) {
        const parsed = parseNumeric(rawVal);
        if (parsed.num === null) {
          const msg = `Non-numeric value "${trimmedStr}" in "${targetCol}"`;
          cellDiffs.push({
            column: targetCol,
            before: trimmedStr,
            after: trimmedStr,
            kind: 'flagged',
            reason: msg,
          });
          reasons.push(msg);
          cellsFlaggedCount += 1;
        } else if (parsed.wasFormatted) {
          cleanedRow[targetCol] = parsed.num;
          const msg = `Standardized formatted numeric string in "${targetCol}"`;
          cellDiffs.push({
            column: targetCol,
            before: rawStr,
            after: String(parsed.num),
            kind: 'fixed',
            reason: msg,
          });
          reasons.push(msg);
          numericFormatFixes += 1;
          cellsFixedCount += 1;
        } else if (trimmedStr !== rawStr) {
          cleanedRow[targetCol] = trimmedStr;
          const msg = `Trimmed whitespace in "${targetCol}"`;
          cellDiffs.push({
            column: targetCol,
            before: rawStr,
            after: trimmedStr,
            kind: 'fixed',
            reason: msg,
          });
          reasons.push(msg);
          cellsFixedCount += 1;
        }
        continue;
      }

      // Date columns: normalize valid dates to YYYY-MM-DD or flag invalid dates
      if (dateCols.has(col)) {
        if (!isValidCalendarDate(rawVal)) {
          const msg = `Invalid date "${trimmedStr}" in "${targetCol}"`;
          cellDiffs.push({
            column: targetCol,
            before: trimmedStr,
            after: trimmedStr,
            kind: 'flagged',
            reason: msg,
          });
          reasons.push(msg);
          cellsFlaggedCount += 1;
        } else {
          const normDate = toIsoDateIfValid(rawVal);
          if (normDate.iso && normDate.changed) {
            cleanedRow[targetCol] = normDate.iso;
            const msg = `Standardized date format to YYYY-MM-DD in "${targetCol}"`;
            cellDiffs.push({
              column: targetCol,
              before: rawStr,
              after: normDate.iso,
              kind: 'fixed',
              reason: msg,
            });
            reasons.push(msg);
            dateFixes += 1;
            cellsFixedCount += 1;
          }
        }
        continue;
      }

      // Categorical casing normalization (e.g. NORTH -> North)
      const colCasingMap = casingMaps.get(col);
      if (colCasingMap) {
        const canonical = colCasingMap.get(trimmedStr.toLowerCase());
        if (canonical && canonical !== rawStr) {
          cleanedRow[targetCol] = canonical;
          const msg = `Normalized capitalization in "${targetCol}"`;
          cellDiffs.push({
            column: targetCol,
            before: rawStr,
            after: canonical,
            kind: 'fixed',
            reason: msg,
          });
          reasons.push(msg);
          casingFixes += 1;
          cellsFixedCount += 1;
          continue;
        }
      }

      // Whitespace trim on general text
      if (trimmedStr !== rawStr) {
        cleanedRow[targetCol] = trimmedStr;
        const msg = `Trimmed whitespace in "${targetCol}"`;
        cellDiffs.push({
          column: targetCol,
          before: rawStr,
          after: trimmedStr,
          kind: 'fixed',
          reason: msg,
        });
        reasons.push(msg);
        cellsFixedCount += 1;
      }
    }

    // 4. Cross-column arithmetic fix: Quantity * Unit_Price => Total_Amount
    if (hasLineItemCheck && qtyCol && unitPriceCol && totalCol) {
      const targetQtyCol = colMapping.get(qtyCol) ?? qtyCol;
      const targetUnitCol = colMapping.get(unitPriceCol) ?? unitPriceCol;
      const targetTotalCol = colMapping.get(totalCol) ?? totalCol;
      const qty = parseNumeric(cleanedRow[targetQtyCol]).num;
      const unitPrice = parseNumeric(cleanedRow[targetUnitCol]).num;
      const total = parseNumeric(cleanedRow[targetTotalCol]).num;
      if (qty !== null && unitPrice !== null && total !== null && qty >= 0 && unitPrice >= 0) {
        const expected = Math.round(qty * unitPrice * 100) / 100;
        if (Math.abs(expected - total) > 0.01) {
          const prevDisplay = String(cleanedRow[targetTotalCol]);
          cleanedRow[targetTotalCol] = expected;
          const msg = `Recalculated "${targetTotalCol}" (${qty} × ${unitPrice} = ${expected}, was ${total})`;
          cellDiffs.push({
            column: targetTotalCol,
            before: prevDisplay,
            after: String(expected),
            kind: 'fixed',
            reason: msg,
          });
          reasons.push(msg);
          calculationFixes += 1;
          cellsFixedCount += 1;
        }
      }
    }

    const hasFixed = cellDiffs.some((d) => d.kind === 'fixed');
    const hasFlagged = cellDiffs.some((d) => d.kind === 'flagged');
    const status: DiffRowStatus = hasFixed ? 'modified' : hasFlagged ? 'flagged' : 'unchanged';

    if (status === 'modified') modifiedCount += 1;
    else if (status === 'flagged') flaggedCount += 1;
    else unchangedCount += 1;

    cleanedRows.push(cleanedRow);
    rows.push({
      rowIndex,
      recordId,
      status,
      reasons,
      original: originalCopy,
      cleaned: cleanedRow,
      cellDiffs,
    });

    for (const d of cellDiffs) {
      changeLog.push({
        rowIndex,
        recordId,
        status: d.kind === 'fixed' ? 'modified' : 'flagged',
        column: d.column,
        originalValue: d.before,
        cleanedValue: d.kind === 'fixed' ? d.after : `FLAGGED (${d.after})`,
        reason: d.reason,
      });
    }
  });

  return {
    columns: cleanColumns,
    summary: {
      originalRowCount: rawRows.length,
      cleanedRowCount: cleanedRows.length,
      removedCount,
      modifiedCount,
      flaggedCount,
      unchangedCount,
      cellsFixedCount,
      cellsFlaggedCount,
      duplicateRowsRemoved,
      negativeRowsRemoved,
      casingFixes,
      numericFormatFixes,
      calculationFixes,
      dateFixes,
    },
    cleanedRows,
    rows,
    changeLog,
  };
}
