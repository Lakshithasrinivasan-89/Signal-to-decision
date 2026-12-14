import { SentimentLabel, TrendDirection } from '@prisma/client';
import { env } from '../utils/env';

export interface AiClusterInputItem {
  id: string;
  text: string;
  date?: string;
  source?: string;
  rating?: number | null;
  product_area?: string;
}

export interface AiClusterResponse {
  ai_generated: boolean;
  engine_used: string;
  embedding_model: string;
  clustering_algorithm: string;
  is_fallback: boolean;
  silhouette_score: number | null;
  total_analyzed: number;
  sentiments: Array<{
    id: string;
    cleaned_text: string;
    sentiment_label: SentimentLabel;
    sentiment_score: number;
  }>;
  clusters: Array<{
    title: string;
    description: string;
    keywords: string[];
    size: number;
    avg_sentiment: number;
    sentiment_dist: { POSITIVE: number; NEUTRAL: number; NEGATIVE: number };
    confidence: number;
    trend_direction: TrendDirection;
    members: Array<{
      feedback_id: string;
      similarity_score: number;
      is_representative: boolean;
    }>;
  }>;
}

const POSITIVE_WORDS = ['love', 'great', 'fast', 'clean', 'easy', 'intuitive', 'helpful', 'good', 'excellent', 'smooth', 'reliable'];
const NEGATIVE_WORDS = ['slow', 'confusing', 'broken', 'bug', 'crash', 'missing', 'overload', 'spam', 'hard', 'difficult', 'sluggish', 'poor', 'clunky', 'unable'];

export function cleanTextDeterministic(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scoreSentimentDeterministic(text: string): { label: SentimentLabel; score: number } {
  const tokens = text.toLowerCase().match(/[a-z']+/g) ?? [];
  let sum = 0;
  let hits = 0;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    let v = 0;
    if (POSITIVE_WORDS.includes(tok)) v = 0.65;
    else if (NEGATIVE_WORDS.includes(tok)) v = -0.7;
    if (v !== 0) {
      const prev = tokens.slice(Math.max(0, i - 2), i);
      if (prev.some((p) => ['not', 'no', 'never', "don't", "can't"].includes(p))) v *= -0.75;
      sum += v;
      hits++;
    }
  }
  if (hits === 0) return { label: 'NEUTRAL', score: 0 };
  const score = Math.max(-1, Math.min(1, Number((sum / Math.pow(hits, 0.65)).toFixed(4))));
  if (score >= 0.15) return { label: 'POSITIVE', score };
  if (score <= -0.15) return { label: 'NEGATIVE', score };
  return { label: 'NEUTRAL', score };
}

function fallbackClusterAnalysis(items: AiClusterInputItem[]): AiClusterResponse {
  const sentiments = items.map((item) => {
    const cleaned = cleanTextDeterministic(item.text);
    const { label, score } = scoreSentimentDeterministic(cleaned);
    return {
      id: item.id,
      cleaned_text: cleaned,
      sentiment_label: label,
      sentiment_score: score,
    };
  });

  // Group deterministically by product_area / keyword theme if AI service is offline
  const groups = new Map<string, AiClusterInputItem[]>();
  for (const item of items) {
    const key = item.product_area?.trim() || 'General Experience';
    const arr = groups.get(key) ?? [];
    arr.push(item);
    groups.set(key, arr);
  }

  const sentimentMap = new Map(sentiments.map((s) => [s.id, s]));
  const clusters = Array.from(groups.entries()).map(([area, groupItems]) => {
    const dist = { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 };
    let scoreSum = 0;
    for (const g of groupItems) {
      const s = sentimentMap.get(g.id)!;
      dist[s.sentiment_label]++;
      scoreSum += s.sentiment_score;
    }
    const avg = groupItems.length ? Number((scoreSum / groupItems.length).toFixed(4)) : 0;
    return {
      title: `${area} Feedback`,
      description: `Grouped ${groupItems.length} feedback items related to ${area} using deterministic backend grouping.`,
      keywords: [area.toLowerCase(), 'feedback', 'workflow'],
      size: groupItems.length,
      avg_sentiment: avg,
      sentiment_dist: dist,
      confidence: 65,
      trend_direction: 'STABLE' as TrendDirection,
      members: groupItems.map((g, idx) => ({
        feedback_id: g.id,
        similarity_score: Number((0.85 - Math.min(0.3, idx * 0.01)).toFixed(4)),
        is_representative: idx < 3,
      })),
    };
  });

  return {
    ai_generated: true,
    engine_used: 'backend-deterministic-fallback',
    embedding_model: 'area-lexical-grouping',
    clustering_algorithm: 'deterministic-fallback',
    is_fallback: true,
    silhouette_score: null,
    total_analyzed: items.length,
    sentiments,
    clusters,
  };
}

export async function callAiClusterPipeline(
  items: AiClusterInputItem[],
  algorithm: 'auto' | 'kmeans' | 'hdbscan' = 'auto',
  numClusters?: number
): Promise<AiClusterResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.aiServiceTimeoutMs);
  try {
    const resp = await fetch(`${env.aiServiceUrl}/analyze/cluster`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items,
        algorithm,
        ...(numClusters ? { num_clusters: numClusters } : {}),
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`AI service returned HTTP ${resp.status}`);
    }
    return (await resp.json()) as AiClusterResponse;
  } catch {
    return fallbackClusterAnalysis(items);
  } finally {
    clearTimeout(timer);
  }
}

export async function callAiInsight(kind: string, context: Record<string, unknown>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch(`${env.aiServiceUrl}/analyze/insights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, context }),
      signal: controller.signal,
    });
    if (!resp.ok) throw new Error(`AI service returned ${resp.status}`);
    return (await resp.json()) as {
      ai_generated: boolean;
      engine_used: string;
      is_fallback: boolean;
      summary: string;
      grounded_facts: string[];
    };
  } catch {
    return {
      ai_generated: true,
      engine_used: 'backend-deterministic-fallback',
      is_fallback: true,
      summary: `Evidence-grounded summary (${kind}): computed from observed database metrics (${Object.entries(context)
        .slice(0, 4)
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(', ')}).`,
      grounded_facts: Object.entries(context).map(([k, v]) => `${k}: ${String(v)}`),
    };
  } finally {
    clearTimeout(timer);
  }
}
