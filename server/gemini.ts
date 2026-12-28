import { GoogleGenAI } from '@google/genai';
import type {
  AiInsightsPayload,
  AnalysisCategory,
  DataQualityIssue,
  DeterministicAnalysisResult,
  ExperienceRecord,
  ReflectionPayload,
} from './types.ts';

const DEFAULT_MODEL = 'gemini-helium';
const EMBEDDING_MODEL = 'gemini-embedding-2';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export function getGeminiModelName(): string {
  return DEFAULT_MODEL;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function generateEmbedding(text: string): Promise<number[] | null> {
  const ai = getClient();
  if (!ai) return null;
  try {
    const res = await withTimeout(
      ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: text.slice(0, 4000),
      }),
      8000,
      'Gemini embedding request'
    );
    const values = res.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length > 0) {
      return values;
    }
    return null;
  } catch {
    return null;
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export async function generateAnalysisInsights(params: {
  category: AnalysisCategory;
  prompt: string;
  analysis: DeterministicAnalysisResult;
  retrievedExperiences: ExperienceRecord[];
  mode: 'learned' | 'baseline';
}): Promise<AiInsightsPayload> {
  const ai = getClient();
  if (!ai) {
    return {
      available: false,
      model: DEFAULT_MODEL,
      error:
        'Gemini API key is not configured on the server. Deterministic analytics completed successfully using verified dataset calculations.',
      executiveSummary:
        'Deterministic numerical analysis completed without LLM narrative generation. Configure GEMINI_API_KEY in Settings > Secrets to enable AI-authored summaries, reflection, and semantic memory embeddings.',
      insights: [],
      recommendations: [],
      planSteps: [],
    };
  }

  const compactContext = {
    category: params.category,
    mode: params.mode,
    userTask: params.prompt,
    rowsRaw: params.analysis.rowCountRaw,
    rowsAnalyzed: params.analysis.rowCountAnalyzed,
    columnCount: params.analysis.columnCount,
    metrics: params.analysis.metrics.map((m) => ({
      label: m.label,
      value: m.formatted,
      note: m.note,
    })),
    qualityIssues: params.analysis.dataQualityIssues.slice(0, 8).map((i) => ({
      type: i.type,
      severity: i.severity,
      column: i.column,
      count: i.count,
      message: i.message,
    })),
    appliedTransformations: params.analysis.appliedTransformations.slice(0, 8),
    baselineComparison: params.analysis.baselineComparison ?? null,
    retrievedLessons: params.retrievedExperiences.slice(0, 5).map((e) => ({
      problem: e.problemDetected,
      lesson: e.learnedLesson,
    })),
    deterministicFindings: params.analysis.findings.slice(0, 8),
  };

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: DEFAULT_MODEL,
        system_instruction:
          'You are EVOLearn AI, a senior autonomous data analyst. Interpret ONLY the verified deterministic metrics provided in the JSON input. Never invent, alter, or guess any numbers. Return concise, executive-grade JSON insights.',
        input: `Analyze this verified dataset analysis output and provide an executive summary, key insights, actionable recommendations, and execution plan steps.\n\n${JSON.stringify(
          compactContext
        )}`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              executiveSummary: { type: 'string' },
              insights: { type: 'array', items: { type: 'string' } },
              recommendations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    impact: { type: 'string' },
                    confidence: { type: 'number' },
                  },
                  required: ['title', 'detail', 'impact', 'confidence'],
                },
              },
              planSteps: { type: 'array', items: { type: 'string' } },
            },
            required: ['executiveSummary', 'insights', 'recommendations', 'planSteps'],
          },
        },
      }),
      15000,
      'Gemini analysis request'
    );

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Empty response received from Gemini API.');
    }
    const parsed = JSON.parse(raw) as {
      executiveSummary: string;
      insights: string[];
      recommendations: Array<{
        title: string;
        detail: string;
        impact: string;
        confidence: number;
      }>;
      planSteps: string[];
    };

    return {
      available: true,
      model: DEFAULT_MODEL,
      executiveSummary: parsed.executiveSummary || '',
      insights: Array.isArray(parsed.insights) ? parsed.insights.slice(0, 6) : [],
      recommendations: Array.isArray(parsed.recommendations)
        ? parsed.recommendations.slice(0, 4).map((r) => ({
            title: String(r.title ?? ''),
            detail: String(r.detail ?? ''),
            impact: String(r.impact ?? ''),
            confidence: Math.min(99, Math.max(40, Math.round(Number(r.confidence) || 75))),
          }))
        : [],
      planSteps: Array.isArray(parsed.planSteps) ? parsed.planSteps.slice(0, 6) : [],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
    return {
      available: false,
      model: DEFAULT_MODEL,
      error: message,
      executiveSummary:
        'AI narrative generation failed upstream. All deterministic metrics, charts, and data quality findings below are calculated directly from your uploaded dataset.',
      insights: [],
      recommendations: [],
      planSteps: [],
    };
  }
}

export async function generateReflectionLesson(params: {
  category: AnalysisCategory;
  issue: DataQualityIssue;
  ruleKey: string;
  taskPrompt: string;
  baselineContext?: string;
}): Promise<ReflectionPayload> {
  const ai = getClient();
  const fallbackKeywords = Array.from(
    new Set(
      [
        params.category,
        params.issue.type.replaceAll('_', ' '),
        params.issue.column ?? '',
        params.ruleKey.replaceAll('_', ' '),
        ...params.issue.message.toLowerCase().split(/[^a-z0-9]+/),
      ].filter((w) => w.length > 2)
    )
  ).slice(0, 12);

  if (!ai) {
    return {
      available: false,
      model: DEFAULT_MODEL,
      error: 'Gemini API key unavailable; lesson extracted by deterministic rule analyzer.',
      problemDetected: params.issue.message,
      rootCause: `Detected ${params.issue.count} occurrence(s) of ${params.issue.type.replaceAll('_', ' ')}${
        params.issue.column ? ` in column "${params.issue.column}"` : ''
      } during dataset validation.`,
      learnedLesson: params.issue.proposedFix,
      recommendedAction: params.issue.proposedFix,
      applicableCategories: [params.category],
      keywords: fallbackKeywords,
      ruleKey: params.ruleKey,
      severity: params.issue.severity,
    };
  }

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: DEFAULT_MODEL,
        system_instruction:
          'You are the Reflection Agent of EVOLearn AI. Produce a concise, reusable engineering lesson strictly grounded in the detected data quality issue. Do not invent facts or claim model retraining — this is memory-based adaptive learning.',
        input: JSON.stringify({
          category: params.category,
          taskPrompt: params.taskPrompt,
          issue: params.issue,
          ruleKey: params.ruleKey,
          baselineContext: params.baselineContext ?? null,
        }),
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              problemDetected: { type: 'string' },
              rootCause: { type: 'string' },
              learnedLesson: { type: 'string' },
              recommendedAction: { type: 'string' },
              keywords: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'problemDetected',
              'rootCause',
              'learnedLesson',
              'recommendedAction',
              'keywords',
            ],
          },
        },
      }),
      12000,
      'Gemini reflection request'
    );

    const raw = interaction.output_text?.trim();
    if (!raw) throw new Error('Empty reflection response from Gemini.');
    const parsed = JSON.parse(raw) as {
      problemDetected: string;
      rootCause: string;
      learnedLesson: string;
      recommendedAction: string;
      keywords: string[];
    };

    return {
      available: true,
      model: DEFAULT_MODEL,
      problemDetected: parsed.problemDetected || params.issue.message,
      rootCause: parsed.rootCause,
      learnedLesson: parsed.learnedLesson,
      recommendedAction: parsed.recommendedAction,
      applicableCategories: [params.category],
      keywords: Array.from(
        new Set([...(parsed.keywords ?? []).map((k) => k.toLowerCase()), ...fallbackKeywords])
      ).slice(0, 14),
      ruleKey: params.ruleKey,
      severity: params.issue.severity,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini reflection error';
    return {
      available: false,
      model: DEFAULT_MODEL,
      error: message,
      problemDetected: params.issue.message,
      rootCause: `Detected ${params.issue.count} occurrence(s) of ${params.issue.type.replaceAll('_', ' ')}${
        params.issue.column ? ` in column "${params.issue.column}"` : ''
      }.`,
      learnedLesson: params.issue.proposedFix,
      recommendedAction: params.issue.proposedFix,
      applicableCategories: [params.category],
      keywords: fallbackKeywords,
      ruleKey: params.ruleKey,
      severity: params.issue.severity,
    };
  }
}
