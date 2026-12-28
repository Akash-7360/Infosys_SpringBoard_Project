'use client';

import React, { useEffect, useState } from 'react';
import {
  extractApiErrorMessage,
  getKnowledgeBaseStats,
  getPatternAnalytics,
  KnowledgeBaseStatsResponse,
  SystemicPatternAnalytics,
} from '@/lib/api';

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
      <div className="rounded-lg border border-border bg-surface p-8 text-center text-sm text-muted">
        Loading systemic insights…
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        style={{
          backgroundColor: 'var(--status-error-bg)',
          color: 'var(--status-error-text)',
          borderColor: 'var(--status-error-border)',
        }}
        className="rounded-lg border p-4 flex items-center justify-between gap-4 text-sm"
      >
        <span>{error}</span>
        <button
          type="button"
          onClick={loadData}
          className="px-3 py-1.5 rounded-md border border-current text-xs font-medium shrink-0 hover:opacity-80"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!analytics || analytics.total_bugs_analyzed === 0) {
    return (
      <div className="space-y-6">
        <div className="rounded-lg border border-border bg-surface p-8 text-center space-y-2">
          <h1 className="text-lg font-semibold text-text">No user defects analyzed yet</h1>
          <p className="text-sm text-muted">
            Submit defects in Triage to build systemic health, component risk, and recurring theme insights from your own data.
          </p>
        </div>

        {kbStats && (
          <section className="rounded-lg border border-border bg-surface p-4 text-xs text-muted flex flex-wrap items-center justify-between gap-3">
            <span>
              Knowledge Base: <strong className="text-text">{kbStats.total_documents}</strong> defects ({kbStats.total_chunks} chunks)
            </span>
            <span>
              Baseline: {kbStats.baseline_defects_count} • User-resolved: {kbStats.user_resolved_defects_count}
            </span>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-text">Systemic insights</h1>
        <p className="text-sm text-muted mt-1">
          Computed from your {analytics.total_bugs_analyzed} submitted defect(s), separate from baseline reference records.
        </p>
      </div>

      {/* 1. Health Score & Grade First */}
      <section className="rounded-lg border border-border bg-surface p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Systemic Health Score
            </p>
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold text-text">
                {analytics.systemic_health_score}
                <span className="text-base font-normal text-muted">/100</span>
              </span>
              <span className="px-2.5 py-0.5 rounded border border-border bg-surface-subtle text-sm font-semibold text-text">
                Grade {analytics.health_grade}
              </span>
            </div>
            <p className="text-sm text-muted pt-1">{analytics.summary_insight}</p>
          </div>

          <div className="grid grid-cols-3 gap-4 shrink-0 text-center border-t sm:border-t-0 sm:border-l border-border pt-4 sm:pt-0 sm:pl-6">
            <div>
              <p className="text-lg font-semibold text-text">{analytics.total_bugs_analyzed}</p>
              <p className="text-xs text-muted">Submitted</p>
            </div>
            <div>
              <p className="text-lg font-semibold text-text">{analytics.total_resolved_bugs}</p>
              <p className="text-xs text-muted">Resolved</p>
            </div>
            <div>
              <p className="text-lg font-semibold text-text">{analytics.duplicate_rate_percentage}%</p>
              <p className="text-xs text-muted">Duplicates</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Component Risk */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">Component risk</h2>
        <div className="rounded-lg border border-border bg-surface divide-y divide-border">
          {analytics.component_frequencies.map((comp) => (
            <div
              key={comp.component}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <p className="text-sm font-medium text-text">{comp.component}</p>
                <p className="text-xs text-muted">
                  {comp.count} defect(s) ({comp.percentage}%) • Critical: {comp.critical_count}, High: {comp.high_count}, Medium: {comp.medium_count}, Low: {comp.low_count}
                </p>
              </div>
              <span className="text-xs font-mono px-2.5 py-1 rounded border border-border bg-surface-subtle text-text self-start sm:self-center">
                {comp.risk_level} ({comp.risk_score})
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Recurring Themes */}
      {analytics.recurring_themes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-text">Recurring themes</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {analytics.recurring_themes.map((theme) => (
              <div
                key={theme.theme_id}
                className="rounded-lg border border-border bg-surface p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-text">{theme.theme_name}</h3>
                  <span className="text-xs font-mono text-muted">
                    {theme.count} ({theme.percentage}%)
                  </span>
                </div>
                <p className="text-xs text-muted">{theme.description}</p>
                <p className="text-xs font-mono text-muted">
                  Mechanism: {theme.representative_failure_mechanism}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Architectural Recommendations */}
      {analytics.architectural_recommendations.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-text">Recommendations</h2>
          <div className="rounded-lg border border-border bg-surface divide-y divide-border">
            {analytics.architectural_recommendations.map((rec, idx) => (
              <div key={idx} className="p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-text">{rec.theme}</p>
                  <span className="text-xs font-mono px-2 py-0.5 rounded border border-border bg-surface-subtle text-muted">
                    {rec.priority}
                  </span>
                </div>
                <p className="text-sm text-muted">{rec.actionable_recommendation}</p>
                <p className="text-xs text-muted">Targets: {rec.target_components}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Knowledge Base Stats (small section at the bottom) */}
      {kbStats && (
        <section className="rounded-lg border border-border bg-surface p-4 text-xs text-muted flex flex-wrap items-center justify-between gap-3">
          <span>
            Knowledge Base: <strong className="text-text">{kbStats.total_documents}</strong> indexed defects ({kbStats.total_chunks} vector chunks)
          </span>
          <span>
            Baseline reference: {kbStats.baseline_defects_count} • User-resolved: {kbStats.user_resolved_defects_count}
          </span>
        </section>
      )}
    </div>
  );
}
