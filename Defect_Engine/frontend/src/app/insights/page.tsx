'use client';

import React, { useEffect, useState } from 'react';
import {
  extractApiErrorMessage,
  getKnowledgeBaseStats,
  getPatternAnalytics,
  KnowledgeBaseStatsResponse,
  SystemicPatternAnalytics,
} from '@/lib/api';

const RING_CIRCUMFERENCE = 2 * Math.PI * 76; // ~477.52

export default function InsightsPage() {
  const [analytics, setAnalytics] = useState<SystemicPatternAnalytics | null>(null);
  const [kbStats, setKbStats] = useState<KnowledgeBaseStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [a, kb] = await Promise.all([
        getPatternAnalytics(),
        getKnowledgeBaseStats().catch(() => null),
      ]);
      setAnalytics(a);
      setKbStats(kb);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <main className="max-w-[960px] mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-[14px] border border-border bg-surface p-8 text-center text-sm text-muted">
          Loading systemic insights…
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="max-w-[960px] mx-auto px-4 sm:px-6 py-8">
        <div
          role="alert"
          style={{
            backgroundColor: 'var(--status-error-bg)',
            color: 'var(--status-error-text)',
            borderColor: 'var(--status-error-border)',
          }}
          className="rounded-[14px] border p-4 flex items-center justify-between gap-4 text-sm"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadData}
            className="min-h-[44px] px-4 rounded-[10px] border border-current text-xs font-semibold shrink-0 hover:opacity-80"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  if (!analytics || analytics.total_bugs_analyzed === 0) {
    return (
      <main className="dm-rise max-w-[960px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-5">
        <h1 className="font-heading font-bold text-[30px] text-text">Insights</h1>
        <div className="card-glow rounded-[14px] border border-border bg-surface p-8 text-center space-y-1.5">
          <p className="text-base font-medium text-text">No user defects analyzed yet</p>
          <p className="text-sm text-muted">
            Submit defects in Triage to build systemic health, component risk, and recommendations from your own data.
          </p>
        </div>
        {kbStats && (
          <p className="text-muted text-xs">
            Knowledge base: {kbStats.total_documents} defects ({kbStats.total_chunks} chunks) ·{' '}
            your {kbStats.user_resolved_defects_count} resolved bug(s) are counted separately from {kbStats.baseline_defects_count} baseline records.
          </p>
        )}
      </main>
    );
  }

  const score = Math.max(0, Math.min(100, analytics.systemic_health_score));
  const dashFilled = (score / 100) * RING_CIRCUMFERENCE;
  const maxCompCount = Math.max(1, ...analytics.component_frequencies.map((c) => c.count));

  return (
    <main className="dm-rise max-w-[960px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-5">
      <h1 className="font-heading font-bold text-[30px] text-text">Insights</h1>

      {/* Circular Health Score + Component Risk Bars */}
      <div className="flex flex-wrap gap-5">
        <section className="card-glow flex-[1_1_260px] bg-surface border border-border rounded-[14px] p-6 flex flex-col items-center justify-center">
          <svg
            width="180"
            height="180"
            viewBox="0 0 180 180"
            role="img"
            aria-label={`Health score ${score} out of 100, grade ${analytics.health_grade}`}
            style={{ filter: 'drop-shadow(0 0 14px var(--glow))' }}
          >
            <defs>
              <linearGradient id="hg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--accent)" />
                <stop offset="1" stopColor="var(--a2)" />
              </linearGradient>
            </defs>
            <circle
              cx="90"
              cy="90"
              r="76"
              fill="none"
              stroke="var(--surface-subtle)"
              strokeWidth="14"
            />
            <circle
              cx="90"
              cy="90"
              r="76"
              fill="none"
              stroke="url(#hg)"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={`${dashFilled.toFixed(1)} ${RING_CIRCUMFERENCE.toFixed(1)}`}
              transform="rotate(-90 90 90)"
            />
            <text
              x="90"
              y="102"
              textAnchor="middle"
              fontSize="44"
              fontWeight="700"
              fill="var(--text)"
              className="font-heading"
            >
              {Math.round(score)}
            </text>
          </svg>
          <strong className="text-[18px] font-heading mt-2 text-text">
            Grade {analytics.health_grade}
          </strong>
          <span className="text-muted text-sm">Systemic health</span>
        </section>

        <section className="card-glow flex-[2_1_420px] bg-surface border border-border rounded-[14px] p-6">
          <h2 className="text-base font-semibold text-text mb-4">Component risk</h2>
          <div className="space-y-4">
            {analytics.component_frequencies.map((comp) => {
              const widthPct = Math.max(8, Math.round((comp.count / maxCompCount) * 100));
              return (
                <div key={comp.component} className="flex items-center gap-3">
                  <span className="w-[130px] text-sm text-text truncate shrink-0">
                    {comp.component}
                  </span>
                  <span className="flex-1 h-2.5 rounded-full bg-surface-subtle overflow-hidden">
                    <span
                      className="grad-bar block h-2.5 rounded-full"
                      style={{ width: `${widthPct}%` }}
                    />
                  </span>
                  <strong className="w-7 text-right font-mono text-sm text-text shrink-0">
                    {comp.count}
                  </strong>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Recurring Themes */}
      {analytics.recurring_themes.length > 0 && (
        <section className="card-glow bg-surface border border-border rounded-[14px] p-6 space-y-3">
          <h2 className="text-base font-semibold text-text">Recurring themes</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {analytics.recurring_themes.map((t) => (
              <div
                key={t.theme_id}
                className="rounded-[10px] border border-border bg-bg p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-text">{t.theme_name}</strong>
                  <span className="font-mono text-xs text-muted">
                    {t.count} ({t.percentage}%)
                  </span>
                </div>
                <p className="text-xs text-muted">{t.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recommendations */}
      {analytics.architectural_recommendations.length > 0 && (
        <section className="card-glow bg-surface border border-border rounded-[14px] p-6 space-y-2">
          <h2 className="text-base font-semibold text-text">Recommendations</h2>
          <div className="space-y-2">
            {analytics.architectural_recommendations.map((rec, i) => (
              <p key={i} className="text-sm text-text">
                {rec.actionable_recommendation}
              </p>
            ))}
          </div>
        </section>
      )}

      {/* Quiet Knowledge Base Stats Footer */}
      {kbStats && (
        <p className="text-muted text-xs">
          Knowledge base: {kbStats.total_documents} defects ({kbStats.total_chunks} chunks) ·{' '}
          your {kbStats.user_resolved_defects_count} resolved bug(s) are counted separately from {kbStats.baseline_defects_count} baseline records.
        </p>
      )}
    </main>
  );
}
