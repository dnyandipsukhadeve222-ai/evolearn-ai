import { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FlaskConical,
  Play,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api, formatBytes } from '../api';
import { useToast } from '../components/UiPrimitives';
import { CATEGORY_LABELS } from '../types';
import type { AnalysisCategory, DemoDatasetMeta, InspectedDataset } from '../types';

const CATEGORY_HINTS: Record<AnalysisCategory, string> = {
  sales: 'Revenue, product performance, monthly trends, forecasting',
  student_marks: 'Averages, subject-wise scores, pass rate, weak subjects',
  expenses: 'Total spend, category breakdown, monthly trend, budget check',
  ecommerce: 'Order volume, AOV, product demand, status distribution',
  inventory: 'Available stock, low-stock alerts, valuation',
  attendance: 'Attendance rate, present/absent counts, low attendance',
  customer_feedback: 'Sentiment analysis, complaint keywords, ratings',
};

const DEFAULT_PROMPTS: Record<AnalysisCategory, string> = {
  sales:
    'Analyze this sales dataset, check duplicate transactions, calculate total revenue, identify best-selling products, and highlight monthly sales trends.',
  student_marks:
    'Analyze student marks, calculate subject-wise averages and pass percentage, identify top performers, and flag weak subjects.',
  expenses:
    'Summarize total expenses, break down spending by category and month, and compare actual spend against budget when provided.',
  ecommerce:
    'Analyze e-commerce orders, compute average order value, product demand, order status distribution, and check duplicate order IDs.',
  inventory:
    'Check available stock levels, identify low-stock SKUs below reorder levels, and calculate total inventory valuation.',
  attendance:
    'Calculate overall attendance percentage, present vs absent counts, monthly trends, and flag low-attendance records below 75%.',
  customer_feedback:
    'Run sentiment analysis on customer feedback, measure positive vs negative share, identify common complaints, and recommend improvements.',
};

export function NewAnalysisPage({
  onTaskStarted,
}: {
  onTaskStarted: (taskId: string) => void;
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspected, setInspected] = useState<InspectedDataset | null>(null);
  const [demoDatasetId, setDemoDatasetId] = useState<string | null>(null);
  const [loadedDatasetId, setLoadedDatasetId] = useState<string | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [inspecting, setInspecting] = useState(false);

  const [category, setCategory] = useState<AnalysisCategory>('sales');
  const [taskName, setTaskName] = useState('');
  const [prompt, setPrompt] = useState(DEFAULT_PROMPTS.sales);
  const [mode, setMode] = useState<'learned' | 'baseline'>('learned');

  const [prefs, setPrefs] = useState({
    automaticAnalysis: true,
    customAnalysis: false,
    dataQualityValidation: true,
    usePreviousLearning: true,
    saveExperience: true,
    autoCleanQuality: false,
  });

  const [demos, setDemos] = useState<DemoDatasetMeta[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .demoDatasets()
      .then((res) => setDemos(res.datasets))
      .catch(() => {});
  }, []);

  const handleFile = async (file: File, sheet?: string) => {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['csv', 'xlsx', 'xls'].includes(ext)) {
      toast.push({
        title: 'Unsupported file format',
        description: 'Please upload a CSV, XLSX, or XLS file.',
        variant: 'error',
      });
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.push({
        title: 'File too large',
        description: 'Maximum supported file size is 15 MB.',
        variant: 'error',
      });
      return;
    }

    setInspecting(true);
    try {
      const info = await api.inspectDataset(file, sheet);
      setSelectedFile(file);
      setDemoDatasetId(null);
      setLoadedDatasetId(null);
      setInspected(info);
      setSelectedSheet(info.selectedSheet);
      if (!taskName) {
        setTaskName(file.name.replace(/\.[^.]+$/, ''));
      }
      toast.push({
        title: 'Dataset parsed',
        description: `${info.rowCount.toLocaleString()} rows × ${info.columnCount} columns ready.`,
        variant: 'success',
      });
    } catch (err) {
      toast.push({
        title: 'Failed to inspect dataset',
        description: err instanceof Error ? err.message : 'Unable to parse file.',
        variant: 'error',
      });
    } finally {
      setInspecting(false);
    }
  };

  const handleSheetChange = (sheet: string) => {
    setSelectedSheet(sheet);
    if (selectedFile) {
      void handleFile(selectedFile, sheet);
    }
  };

  const handleUseDemo = async (demo: DemoDatasetMeta) => {
    setInspecting(true);
    try {
      const loaded = await api.loadDemoDataset(demo.id);
      setSelectedFile(null);
      setDemoDatasetId(demo.id);
      setLoadedDatasetId(loaded.id);
      setCategory(loaded.category);
      setTaskName(loaded.name);
      setPrompt(loaded.suggestedPrompt);
      setSelectedSheet(loaded.selectedSheet);
      setInspected({
        fileName: loaded.fileName,
        fileSize: loaded.fileSize,
        fileType: 'csv',
        sheets: loaded.sheets,
        selectedSheet: loaded.selectedSheet,
        rowCount: loaded.rowCount,
        columnCount: loaded.columnCount,
        columns: loaded.columns,
        previewRows: loaded.previewRows,
      });
      toast.push({
        title: 'Demo dataset loaded',
        description: `${loaded.fileName} is clearly marked as demo data in the database.`,
        variant: 'info',
      });
    } catch (err) {
      toast.push({
        title: 'Could not load demo dataset',
        description: err instanceof Error ? err.message : 'Request failed',
        variant: 'error',
      });
    } finally {
      setInspecting(false);
    }
  };

  const clearFile = () => {
    setSelectedFile(null);
    setInspected(null);
    setDemoDatasetId(null);
    setLoadedDatasetId(null);
    setSelectedSheet('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleCategorySelect = (next: AnalysisCategory) => {
    setCategory(next);
    if (!prefs.customAnalysis) {
      setPrompt(DEFAULT_PROMPTS[next]);
    }
  };

  const handleSubmit = async () => {
    if (!inspected) {
      toast.push({
        title: 'Upload a dataset first',
        description: 'Drag and drop a CSV/XLSX/XLS file or pick a Demo Dataset below.',
        variant: 'warning',
      });
      return;
    }
    if (prompt.trim().length < 3) {
      toast.push({
        title: 'Enter a task instruction',
        description: 'Describe what you want EVOLearn AI to analyze.',
        variant: 'warning',
      });
      return;
    }

    setSubmitting(true);
    try {
      let datasetId = loadedDatasetId;
      if (!datasetId && selectedFile) {
        const uploaded = await api.uploadDataset(
          selectedFile,
          category,
          selectedSheet || undefined,
          taskName || undefined
        );
        datasetId = uploaded.id;
      }
      if (!datasetId) {
        throw new Error('Dataset could not be saved.');
      }

      const started = await api.createTask({
        datasetId,
        taskName: taskName.trim() || inspected.fileName.replace(/\.[^.]+$/, ''),
        category,
        prompt: prompt.trim(),
        mode,
        preferences: {
          ...prefs,
          usePreviousLearning: mode === 'baseline' ? false : prefs.usePreviousLearning,
        },
      });

      toast.push({
        title: 'Agent pipeline started',
        description: 'Redirecting to Live Agent monitor.',
        variant: 'success',
      });
      onTaskStarted(started.taskId);
    } catch (err) {
      toast.push({
        title: 'Failed to start analysis',
        description: err instanceof Error ? err.message : 'Server error',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[26px] font-bold tracking-tight text-[#F8FAFC]">
          New Analysis
        </h1>
        <p className="text-sm text-[#94A3B8] mt-1">
          Upload your CSV or Excel dataset. Original raw rows are preserved read-only and never silently altered.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Upload + Preview + Category */}
        <div className="xl:col-span-8 space-y-6">
          {/* Drag and drop zone */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6">
            {!inspected ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFile(f);
                }}
                onClick={() => inputRef.current?.click()}
                className={`rounded-xl border-2 border-dashed p-10 text-center transition-colors cursor-pointer ${
                  dragOver
                    ? 'border-[#FF6B35] bg-[#FF6B35]/5'
                    : 'border-[#30343D] hover:border-[#FF6B35]/70 bg-[#111318]'
                }`}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
                <div className="w-12 h-12 rounded-xl bg-[#22262E] border border-[#30343D] flex items-center justify-center mx-auto mb-4">
                  <UploadCloud className="w-6 h-6 text-[#FF6B35]" />
                </div>
                <p className="font-display text-base font-semibold text-[#F8FAFC]">
                  {inspecting ? 'Parsing dataset...' : 'Drop your dataset here or click to browse'}
                </p>
                <p className="text-xs text-[#94A3B8] mt-1.5">
                  Supported formats: CSV, XLSX, XLS · Maximum size 15 MB
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#30343D]/70">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#22262E] border border-[#30343D] flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5 text-[#FF6B35]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F8FAFC] truncate">
                        {inspected.fileName}
                        {demoDatasetId && (
                          <span className="ml-2 text-[11px] font-medium text-[#8B5CF6]">
                            · Demo Data
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#94A3B8] tabular-nums">
                        {formatBytes(inspected.fileSize)} · {inspected.rowCount.toLocaleString()} rows ·{' '}
                        {inspected.columnCount} columns
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {inspected.sheets.length > 1 && (
                      <select
                        value={selectedSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#111318] border border-[#30343D] text-xs text-[#F8FAFC]"
                      >
                        {inspected.sheets.map((s) => (
                          <option key={s} value={s}>
                            Sheet: {s}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      onClick={clearFile}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22262E] hover:bg-[#EF4444]/15 border border-[#30343D] text-xs font-medium text-[#EF4444] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>

                {/* Dataset preview table */}
                <div>
                  <p className="text-xs font-medium text-[#94A3B8] mb-2">
                    Dataset preview (first {inspected.previewRows.length} rows)
                  </p>
                  <div className="overflow-x-auto rounded-xl border border-[#30343D]/70 bg-[#111318]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#30343D] bg-[#191C22]">
                          {inspected.columns.map((col) => (
                            <th
                              key={col}
                              className="px-3 py-2 font-mono font-medium text-[#94A3B8] whitespace-nowrap"
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#30343D]/40">
                        {inspected.previewRows.slice(0, 8).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-[#22262E]/40">
                            {inspected.columns.map((col) => (
                              <td
                                key={col}
                                className="px-3 py-2 text-[#F8FAFC] whitespace-nowrap max-w-[200px] truncate tabular-nums"
                              >
                                {String(row[col] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Analysis Category Picker */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
              Analysis Category
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(Object.keys(CATEGORY_LABELS) as AnalysisCategory[]).map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => handleCategorySelect(cat)}
                    className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FF6B35]/10 border-[#FF6B35] text-[#F8FAFC]'
                        : 'bg-[#111318] border-[#30343D]/70 hover:border-[#4b5160] text-[#F8FAFC]'
                    }`}
                  >
                    <p className="text-sm font-semibold">{CATEGORY_LABELS[cat]}</p>
                    <p className="text-[11px] text-[#94A3B8] mt-1 leading-snug">
                      {CATEGORY_HINTS[cat]}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Natural language instruction */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Task Name
              </label>
              <input
                type="text"
                value={taskName}
                onChange={(e) => setTaskName(e.target.value)}
                placeholder="e.g., Q1 Sales Revenue Audit"
                className="w-full px-3.5 py-2 rounded-lg bg-[#111318] border border-[#30343D] text-sm text-[#F8FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Natural-Language Task Instruction
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setPrefs((p) => ({ ...p, customAnalysis: true }));
                }}
                placeholder="Describe what you want EVOLearn AI to analyze..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#111318] border border-[#30343D] text-sm text-[#F8FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#FF6B35] resize-y"
              />
            </div>
          </div>
        </div>

        {/* Right: Preferences, Baseline Toggle, Demo Datasets, Launch */}
        <div className="xl:col-span-4 space-y-5">
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
              Execution Mode & Preferences
            </h2>

            {/* Self-learning vs Baseline control */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#111318] border border-[#30343D]">
              <button
                onClick={() => setMode('learned')}
                className={`py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'learned'
                    ? 'bg-[#8B5CF6] text-white'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                Self-Learning
              </button>
              <button
                onClick={() => setMode('baseline')}
                className={`py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'baseline'
                    ? 'bg-[#F8FAFC] text-[#0B0D10]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                Baseline Control
              </button>
            </div>
            <p className="text-[11px] text-[#94A3B8] leading-relaxed">
              {mode === 'learned'
                ? 'Retrieves and applies validated lessons from Experience Memory before calculation.'
                : 'Runs without experience retrieval so you can verify before-vs-after improvement.'}
            </p>

            <div className="space-y-2.5 pt-2 border-t border-[#30343D]/60">
              {[
                { key: 'automaticAnalysis', label: 'Automatic analysis' },
                { key: 'dataQualityValidation', label: 'Data quality validation' },
                { key: 'usePreviousLearning', label: 'Use previous learning', disabled: mode === 'baseline' },
                { key: 'saveExperience', label: 'Save new experience lessons' },
                { key: 'autoCleanQuality', label: 'Auto-apply safe format fixes' },
              ].map((item) => (
                <label
                  key={item.key}
                  className={`flex items-center justify-between text-xs py-1 ${
                    item.disabled ? 'opacity-45' : 'cursor-pointer'
                  }`}
                >
                  <span className="text-[#F8FAFC]">{item.label}</span>
                  <input
                    type="checkbox"
                    disabled={item.disabled}
                    checked={Boolean(prefs[item.key as keyof typeof prefs])}
                    onChange={(e) =>
                      setPrefs((prev) => ({
                        ...prev,
                        [item.key]: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#FF6B35] rounded cursor-pointer"
                  />
                </label>
              ))}
            </div>

            <button
              onClick={handleSubmit}
              disabled={submitting || !inspected}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#FF6B35] hover:bg-[#ff7a49] disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-[#0B0D10] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              {submitting ? 'Launching Agent...' : 'Run AI Analysis'}
            </button>
          </div>

          {/* Optional clearly labeled Demo Datasets */}
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6 space-y-3">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#8B5CF6]" />
              <h2 className="font-display text-sm font-semibold text-[#F8FAFC]">
                Demo Datasets (Optional)
              </h2>
            </div>
            <p className="text-[11px] text-[#94A3B8] leading-relaxed">
              Use Step 1 then Step 2 to test genuine self-learning across duplicate transaction IDs. All demo files are clearly labeled.
            </p>
            <div className="space-y-2.5 pt-1">
              {demos.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl bg-[#111318] border border-[#30343D]/70 p-3 space-y-2"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#F8FAFC]">{d.label}</p>
                    <p className="text-[11px] text-[#8B5CF6]">{d.badge} · {CATEGORY_LABELS[d.category]}</p>
                    <p className="text-[11px] text-[#94A3B8] mt-1 leading-snug">{d.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleUseDemo(d)}
                      disabled={inspecting}
                      className="flex-1 py-1.5 rounded-lg bg-[#22262E] hover:bg-[#2c313b] border border-[#30343D] text-xs font-medium text-[#F8FAFC] cursor-pointer"
                    >
                      Load Demo
                    </button>
                    <a
                      href={`/api/demo-datasets/${d.id}/download`}
                      download={d.fileName}
                      className="inline-flex items-center justify-center p-1.5 rounded-lg bg-[#22262E] hover:bg-[#2c313b] border border-[#30343D] text-[#94A3B8] hover:text-[#F8FAFC]"
                      title="Download CSV"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
