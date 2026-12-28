'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Check, Copy, Download } from 'lucide-react';
import {
  BugSubmissionResponse,
  extractApiErrorMessage,
  getSubmissionById,
  resolveAndIngestBug,
} from '@/lib/api';

type ReportTab = 'diagnosis' | 'fix' | 'similar';

function getSeverityColor(sev?: string | null): string {
  const s = (sev || 'Medium').toLowerCase();
  if (s === 'critical') return 'var(--sev-critical-text)';
  if (s === 'high') return 'var(--sev-high-text)';
  if (s === 'low') return 'var(--sev-low-text)';
  return 'var(--sev-medium-text)';
}

export default function ReportPage() {
  const params = useParams();
  const bugId = decodeURIComponent(String(params?.id || ''));

  const [report, setReport] = useState<BugSubmissionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ReportTab>('diagnosis');

  const [copiedPatch, setCopiedPatch] = useState(false);

  const [showResolveForm, setShowResolveForm] = useState(false);
  const [verifiedRootCause, setVerifiedRootCause] = useState('');
  const [confirmedResolution, setConfirmedResolution] = useState('');
  const [isResolving, setIsResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolveMessage, setResolveMessage] = useState<string | null>(null);

  const loadReport = async () => {
    if (!bugId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getSubmissionById(bugId);
      setReport(data);
      setVerifiedRootCause(
        data.root_cause_info?.primary_hypothesis || data.root_cause || ''
      );
      setConfirmedResolution(
        data.verified_resolution ||
          data.remediation_info?.recommended_fixes?.[0]?.description ||
          ''
      );
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bugId]);

  const handleCopyPatch = async () => {
    const diff = report?.remediation_info?.suggested_patch_diff || report?.suggested_fix;
    if (!diff) return;
    await navigator.clipboard.writeText(diff);
    setCopiedPatch(true);
    setTimeout(() => setCopiedPatch(false), 2000);
  };

  const handleExportMarkdown = () => {
    if (!report) return;
    const rc = report.root_cause_info;
    const rem = report.remediation_info;
    const dup = report.duplicate_info;
    const lines = [
      `# Defect Report: ${report.id}`,
      ``,
      `**Title:** ${report.title}`,
      `**Severity:** ${report.severity || 'N/A'} | **Priority:** ${report.priority || 'N/A'} | **Component:** ${report.component || 'General'}`,
      `**Duplicate Status:** ${dup?.duplicate_status || (report.is_duplicate ? 'Duplicate' : 'New / Unmatched Issue')}`,
      `**Confidence:** ${Math.round((report.confidence_score || 0) * 100)}%`,
      ``,
      `## Root Cause`,
      rc?.primary_hypothesis || report.root_cause || 'N/A',
      ``,
      `## Mitigation Steps`,
      ...(rem?.step_by_step_mitigation || []).map((s, i) => `${i + 1}. ${s}`),
      ``,
      ...(rem?.suggested_patch_diff
        ? [`## Suggested Patch`, rem.patch_label ? `> ${rem.patch_label}` : '', '```diff', rem.suggested_patch_diff, '```']
        : []),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report) return;
    setResolveError(null);
    if (!verifiedRootCause.trim() || !confirmedResolution.trim()) {
      setResolveError('Please provide both the verified root cause and confirmed resolution.');
      return;
    }

    setIsResolving(true);
    try {
      const res = await resolveAndIngestBug(report.id, {
        verified_root_cause: verifiedRootCause.trim(),
        confirmed_resolution: confirmedResolution.trim(),
      });
      setResolveMessage(res.message);
      setShowResolveForm(false);
      await loadReport();
    } catch (err) {
      setResolveError(extractApiErrorMessage(err));
    } finally {
      setIsResolving(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-[960px] mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-[14px] border border-border bg-surface p-8 text-center text-sm text-muted">
          Loading report {bugId}…
        </div>
      </main>
    );
  }

  if (error || !report) {
    return (
      <main className="max-w-[960px] mx-auto px-4 sm:px-6 py-8 space-y-4">
        <Link href="/history" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-text">
          <ArrowLeft className="w-4 h-4" />
          Back to history
        </Link>
        <div
          role="alert"
          style={{
            backgroundColor: 'var(--status-error-bg)',
            color: 'var(--status-error-text)',
            borderColor: 'var(--status-error-border)',
          }}
          className="rounded-[14px] border p-4 flex items-center justify-between gap-4 text-sm"
        >
          <span>{error || 'Report not found.'}</span>
          <button
            type="button"
            onClick={loadReport}
            className="min-h-[44px] px-4 rounded-[10px] border border-current text-xs font-semibold shrink-0 hover:opacity-80"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  const rc = report.root_cause_info;
  const dup = report.duplicate_info;
  const rem = report.remediation_info;
  const parsed = report.parsed_log;
  const patchDiff = rem?.suggested_patch_diff ?? report.suggested_fix;
  const confidencePct = Math.round((rc?.confidence_score ?? report.confidence_score ?? 0) * 100);
  const dupStatus = dup?.duplicate_status || (report.is_duplicate ? 'Duplicate' : 'New / Unmatched Issue');
  const similarList = dup?.potential_matches || [];
  const sevColor = getSeverityColor(report.severity);

  const facts = [
    { k: 'Severity', v: report.severity || 'Medium', color: sevColor },
    { k: 'Priority', v: report.priority || 'P2', color: 'var(--text)' },
    { k: 'Component', v: report.component || 'General', color: 'var(--text)' },
    {
      k: 'Duplicate',
      v: dup?.duplicate_bug_id ? `${dupStatus} (${dup.duplicate_bug_id})` : dupStatus,
      color: dupStatus === 'Duplicate' ? 'var(--sev-critical-text)' : dupStatus === 'Related Issue' ? 'var(--sev-medium-text)' : 'var(--text)',
    },
    { k: 'Confidence', v: `${confidencePct}%`, color: 'var(--text)' },
  ];

  return (
    <main className="dm-rise max-w-[960px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap gap-4 items-start justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-mono text-xs text-muted">
            <Link href="/history" className="hover:text-text">
              History
            </Link>
            <span>/</span>
            <span>{report.id}</span>
          </div>
          <h1 className="mt-1 font-heading font-bold text-[26px] sm:text-[30px] leading-[1.2] text-text break-words">
            {report.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-[10px] border border-border bg-surface text-sm font-medium text-text hover:bg-surface-subtle transition-colors duration-150"
          >
            <Download className="w-4 h-4" />
            Export
          </button>

          {!report.is_ingested_to_kb && (
            <button
              type="button"
              onClick={() => setShowResolveForm((v) => !v)}
              className="cta-btn min-h-[44px] px-5 rounded-[10px] text-sm font-semibold"
            >
              Mark resolved
            </button>
          )}
        </div>
      </div>

      {/* Resolved Confirmation Banner */}
      {(report.is_ingested_to_kb || resolveMessage) && (
        <div
          role="status"
          style={{
            backgroundColor: 'var(--status-success-bg)',
            color: 'var(--status-success-text)',
          }}
          className="rounded-[10px] px-4 py-3 font-medium text-sm"
        >
          {resolveMessage || 'Resolved and added to the knowledge base.'}
        </div>
      )}

      {/* Resolve Form */}
      {showResolveForm && !report.is_ingested_to_kb && (
        <form
          onSubmit={handleResolveSubmit}
          className="card-glow rounded-[14px] border border-border bg-surface p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-text">
            Confirm resolution &amp; add to knowledge base
          </h2>

          {resolveError && (
            <p className="text-xs" style={{ color: 'var(--status-error-text)' }}>
              {resolveError}
            </p>
          )}

          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Verified root cause
            <textarea
              rows={2}
              value={verifiedRootCause}
              onChange={(e) => setVerifiedRootCause(e.target.value)}
              className="w-full rounded-[10px] border border-border bg-bg px-3.5 py-2.5 text-sm text-text"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Confirmed resolution
            <textarea
              rows={3}
              value={confirmedResolution}
              onChange={(e) => setConfirmedResolution(e.target.value)}
              className="w-full rounded-[10px] border border-border bg-bg px-3.5 py-2.5 text-sm text-text"
            />
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowResolveForm(false)}
              className="min-h-[44px] px-4 rounded-[10px] border border-border bg-surface text-sm text-muted hover:text-text"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isResolving}
              className="cta-btn min-h-[44px] px-5 rounded-[10px] text-sm font-semibold disabled:opacity-50"
            >
              {isResolving ? 'Saving…' : 'Confirm & index fix'}
            </button>
          </div>
        </form>
      )}

      {/* One Facts Strip */}
      <section
        aria-label="Report summary"
        style={{ borderTopColor: sevColor }}
        className="card-glow flex flex-wrap bg-surface border border-border border-t-2 rounded-[14px]"
      >
        {facts.map((f) => (
          <div key={f.k} className="flex-[1_1_150px] px-4 py-3.5">
            <div className="text-xs text-muted">{f.k}</div>
            <div className="font-semibold text-[17px] mt-0.5 break-words" style={{ color: f.color }}>
              {f.v}
            </div>
          </div>
        ))}
      </section>

      {/* Underline Tabs */}
      <div className="flex gap-1 border-b border-border" role="tablist">
        {(
          [
            { id: 'diagnosis', label: 'Diagnosis' },
            { id: 'fix', label: 'Fix' },
            { id: 'similar', label: `Similar bugs (${similarList.length})` },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              style={{
                borderBottomColor: selected ? 'var(--accent)' : 'transparent',
              }}
              className={`min-h-[44px] px-4.5 px-4 font-semibold text-sm border-b-2 transition-colors duration-150 ${
                selected ? 'text-text' : 'text-muted hover:text-text'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Diagnosis */}
      {activeTab === 'diagnosis' && (
        <div className="space-y-4">
          <section className="bg-surface border border-border rounded-[14px] p-6 space-y-4">
            <h2 className="text-base font-semibold text-text">Root cause</h2>
            <p className="text-sm text-text leading-relaxed">
              {rc?.primary_hypothesis || report.root_cause || 'No root cause hypothesis recorded.'}
            </p>

            {parsed?.failure_point && (
              <div className="p-3.5 rounded-[10px] bg-surface-subtle font-mono text-xs text-text">
                {parsed.failure_point.file_name || 'Unknown'}:
                {parsed.failure_point.line_number || '?'} → {parsed.failure_point.method_name || 'N/A'}()
              </div>
            )}

            {rc?.secondary_hypotheses && rc.secondary_hypotheses.length > 0 && (
              <ul className="list-disc pl-5 text-sm text-muted space-y-1">
                {rc.secondary_hypotheses.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            )}

            <p className="text-xs text-muted">
              Source: {rc?.source === 'llm' ? 'LLM' : 'rule-based analysis'} · Evidence:{' '}
              {rc?.evidence_status || 'Evaluated'}
            </p>
          </section>

          <details className="bg-surface border border-border rounded-[14px] p-4">
            <summary className="cursor-pointer text-sm font-medium text-text select-none">
              Agent reasoning &amp; pipeline provenance
            </summary>
            <div className="mt-3 space-y-2.5 text-sm text-muted">
              {report.triage_reasoning && (
                <p>
                  <strong className="text-text">Triage ({report.agent_sources?.triage || 'rules'}):</strong>{' '}
                  {report.triage_reasoning}
                </p>
              )}
              {rc?.agent_reasoning && (
                <p>
                  <strong className="text-text">Root Cause ({rc.source || 'rules'}):</strong>{' '}
                  {rc.agent_reasoning}
                </p>
              )}
              {report.workflow_steps && report.workflow_steps.length > 0 && (
                <ul className="space-y-1 text-xs font-mono border-t border-border pt-3">
                  {report.workflow_steps.map((s, i) => (
                    <li key={i}>
                      [{s.agent} · {s.source || 'rules'}
                      {s.status === 'failed' ? ' · FAILED' : ''}] {s.summary}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>

          <details className="bg-surface border border-border rounded-[14px] p-4">
            <summary className="cursor-pointer text-sm font-medium text-text select-none">
              Raw &amp; parsed log trace
            </summary>
            <pre className="mt-3 p-3.5 rounded-[10px] border border-border bg-bg font-mono text-xs text-text overflow-x-auto whitespace-pre-wrap">
              {parsed?.sanitized_trace || report.stack_trace || 'No stack trace provided.'}
            </pre>
          </details>
        </div>
      )}

      {/* Tab 2: Fix */}
      {activeTab === 'fix' && (
        <div className="space-y-4">
          {patchDiff ? (
            <section className="bg-surface border border-border rounded-[14px] p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  {rem?.is_template_patch ? (
                    <p
                      className="font-semibold text-sm"
                      style={{ color: 'var(--sev-medium-text)' }}
                    >
                      {rem.patch_label || 'Example pattern, not generated from your code'}
                    </p>
                  ) : (
                    <p className="font-semibold text-sm text-text">
                      Suggested patch ({rem?.source === 'llm' ? 'LLM' : 'Rules'})
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleCopyPatch}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 rounded-[10px] border border-border bg-surface-subtle text-xs font-medium text-text hover:bg-bg transition-colors duration-150"
                >
                  {copiedPatch ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPatch ? 'Copied' : 'Copy patch'}
                </button>
              </div>

              <div className="font-mono text-[13px] rounded-[10px] overflow-x-auto border border-border">
                {patchDiff.split('\n').map((line, idx) => {
                  let bg = 'transparent';
                  let fg = 'var(--text)';
                  if (line.startsWith('+') && !line.startsWith('+++')) {
                    bg = 'var(--diff-add-bg)';
                    fg = 'var(--diff-add-text)';
                  } else if (line.startsWith('-') && !line.startsWith('---')) {
                    bg = 'var(--diff-del-bg)';
                    fg = 'var(--diff-del-text)';
                  } else if (line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++')) {
                    bg = 'var(--diff-hunk-bg)';
                    fg = 'var(--diff-hunk-text)';
                  }
                  return (
                    <div
                      key={idx}
                      style={{ backgroundColor: bg, color: fg }}
                      className="px-3.5 py-1.5 whitespace-pre"
                    >
                      {line || ' '}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            <section className="bg-surface border border-border rounded-[14px] p-6 space-y-1.5">
              <h2 className="text-base font-semibold text-text">Mitigation guidance</h2>
              <p className="text-sm text-muted">
                No code patch was generated because the submission lacked sufficient stack trace frames. Follow the mitigation steps below.
              </p>
            </section>
          )}

          {rem?.step_by_step_mitigation && rem.step_by_step_mitigation.length > 0 && (
            <section className="bg-surface border border-border rounded-[14px] p-6 space-y-3">
              <h3 className="text-base font-semibold text-text">Mitigation steps</h3>
              <ol className="list-decimal pl-5 space-y-1.5 text-sm text-muted">
                {rem.step_by_step_mitigation.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}

      {/* Tab 3: Similar bugs */}
      {activeTab === 'similar' && (
        <section className="bg-surface border border-border rounded-[14px] px-6 py-2">
          {similarList.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">
              No similar historical bugs found in the knowledge base.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {similarList.map((m, i) => (
                <div key={i} className="py-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <span className="font-medium text-text">{m.title}</span>
                    <b className="font-mono text-sm text-text shrink-0">
                      {m.similarity_score.toFixed(2)} · {m.similarity_category}
                    </b>
                  </div>
                  <p className="text-xs text-muted">
                    <span className="font-mono">{m.bug_id}</span> · {m.repository} · {m.component}
                  </p>
                  <p className="text-xs text-muted">{m.match_reason}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
