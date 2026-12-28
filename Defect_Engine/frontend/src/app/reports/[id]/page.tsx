'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Check, CheckCircle2, Copy, Download } from 'lucide-react';
import {
  BugSubmissionResponse,
  extractApiErrorMessage,
  getSubmissionById,
  resolveAndIngestBug,
} from '@/lib/api';
import { SeverityBadge } from '@/components/SeverityBadge';

type ReportTab = 'diagnosis' | 'fix' | 'similar';

export default function ReportPage() {
  const params = useParams();
  const bugId = decodeURIComponent(String(params?.id || ''));

  const [report, setReport] = useState<BugSubmissionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ReportTab>('diagnosis');

  const [copiedPatch, setCopiedPatch] = useState(false);

  // Resolution state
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
      <div className="rounded-lg border border-border bg-surface p-8 text-center text-sm text-muted">
        Loading report {bugId}…
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="space-y-4">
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
          className="rounded-lg border p-4 flex items-center justify-between gap-4 text-sm"
        >
          <span>{error || 'Report not found.'}</span>
          <button
            type="button"
            onClick={loadReport}
            className="px-3 py-1.5 rounded-md border border-current text-xs font-medium shrink-0 hover:opacity-80"
          >
            Retry
          </button>
        </div>
      </div>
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

  return (
    <div className="space-y-6">
      {/* Header + Actions */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted">
            <Link href="/history" className="inline-flex items-center gap-1 hover:text-text">
              <ArrowLeft className="w-3.5 h-3.5" />
              History
            </Link>
            <span>/</span>
            <span className="font-mono">{report.id}</span>
          </div>
          <h1 className="text-xl font-semibold text-text break-words">{report.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-surface text-sm text-text hover:bg-surface-subtle transition-colors duration-150"
          >
            <Download className="w-4 h-4" />
            Export Markdown
          </button>

          {!report.is_ingested_to_kb && (
            <button
              type="button"
              onClick={() => setShowResolveForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-sm font-medium transition-colors duration-150"
            >
              Mark resolved
            </button>
          )}
        </div>
      </div>

      {/* Knowledge Base Confirmation Banner */}
      {(report.is_ingested_to_kb || resolveMessage) && (
        <div
          style={{
            backgroundColor: 'var(--status-success-bg)',
            color: 'var(--status-success-text)',
            borderColor: 'var(--status-success-border)',
          }}
          className="rounded-lg border px-4 py-3 text-sm flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">
              {resolveMessage || 'Marked resolved and added to the Knowledge Base.'}
            </p>
            {report.verified_resolution && (
              <p className="text-xs mt-0.5 opacity-90">
                Verified fix: {report.verified_resolution}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Resolve Modal / Inline Form */}
      {showResolveForm && !report.is_ingested_to_kb && (
        <form
          onSubmit={handleResolveSubmit}
          className="rounded-lg border border-border bg-surface p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-text">
            Confirm resolution &amp; add to Knowledge Base
          </h2>

          {resolveError && (
            <p className="text-xs" style={{ color: 'var(--status-error-text)' }}>
              {resolveError}
            </p>
          )}

          <div className="space-y-1.5">
            <label htmlFor="verified-rc" className="block text-xs font-medium text-muted">
              Verified root cause
            </label>
            <textarea
              id="verified-rc"
              rows={2}
              value={verifiedRootCause}
              onChange={(e) => setVerifiedRootCause(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm text-text"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="confirmed-fix" className="block text-xs font-medium text-muted">
              Confirmed fix / resolution
            </label>
            <textarea
              id="confirmed-fix"
              rows={3}
              value={confirmedResolution}
              onChange={(e) => setConfirmedResolution(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-border bg-bg text-sm text-text"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowResolveForm(false)}
              className="px-3 py-1.5 rounded-md border border-border bg-surface text-sm text-muted hover:text-text"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isResolving}
              className="px-3.5 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent text-sm font-medium disabled:opacity-50"
            >
              {isResolving ? 'Saving…' : 'Confirm & index fix'}
            </button>
          </div>
        </form>
      )}

      {/* Top Summary Strip */}
      <section
        aria-label="Report summary"
        className="rounded-lg border border-border bg-surface p-4 grid grid-cols-2 sm:grid-cols-5 gap-4"
      >
        <div>
          <p className="text-xs text-muted mb-1">Severity</p>
          <SeverityBadge severity={report.severity} />
        </div>
        <div>
          <p className="text-xs text-muted mb-1">Priority</p>
          <p className="text-sm font-semibold font-mono text-text">{report.priority || 'P2'}</p>
        </div>
        <div>
          <p className="text-xs text-muted mb-1">Component</p>
          <p className="text-sm font-medium text-text">{report.component || 'General'}</p>
        </div>
        <div>
          <p className="text-xs text-muted mb-1">Duplicate status</p>
          <p className="text-sm font-medium text-text">
            {dupStatus}
            {dup?.duplicate_bug_id ? ` (${dup.duplicate_bug_id})` : ''}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted mb-1">Confidence</p>
          <p className="text-sm font-semibold font-mono text-text">{confidencePct}%</p>
        </div>
      </section>

      {/* Three Tabs */}
      <div className="border-b border-border flex items-center gap-6" role="tablist">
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
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors duration-150 ${
                selected
                  ? 'border-accent text-text'
                  : 'border-transparent text-muted hover:text-text'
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
          <section className="rounded-lg border border-border bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text">Root cause hypothesis</h2>
              <span className="text-xs font-mono px-2 py-0.5 rounded border border-border bg-surface-subtle text-muted">
                Source: {rc?.source === 'llm' ? 'LLM' : 'Rules'} • {rc?.evidence_status || 'Evaluated'}
              </span>
            </div>

            <p className="text-sm text-text leading-relaxed">
              {rc?.primary_hypothesis || report.root_cause || 'No root cause hypothesis recorded.'}
            </p>

            {rc?.primary_failure_mechanism && (
              <div className="text-xs text-muted">
                <strong className="text-text">Failure mechanism:</strong> {rc.primary_failure_mechanism}
              </div>
            )}

            {parsed?.failure_point && (
              <div className="text-xs font-mono text-muted">
                Location: {parsed.failure_point.file_name || 'Unknown'}:
                {parsed.failure_point.line_number || '?'} ({parsed.failure_point.method_name || 'N/A'})
              </div>
            )}

            {rc?.secondary_hypotheses && rc.secondary_hypotheses.length > 0 && (
              <div className="pt-2 border-t border-border space-y-1.5">
                <p className="text-xs font-medium text-muted">Secondary hypotheses</p>
                <ul className="list-disc pl-5 text-sm text-muted space-y-1">
                  {rc.secondary_hypotheses.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Collapsed by default: Agent reasoning & provenance */}
          <details className="rounded-lg border border-border bg-surface p-4">
            <summary className="cursor-pointer text-sm font-medium text-text select-none">
              Agent reasoning &amp; pipeline provenance
            </summary>
            <div className="mt-3 space-y-3 text-sm text-muted">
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
                <ul className="space-y-1.5 text-xs font-mono border-t border-border pt-3">
                  {report.workflow_steps.map((s, i) => (
                    <li key={i}>
                      [{s.agent} • {s.source || 'rules'}
                      {s.status === 'failed' ? ' • FAILED' : ''}] {s.summary}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>

          {/* Collapsed by default: Raw & sanitized logs */}
          <details className="rounded-lg border border-border bg-surface p-4">
            <summary className="cursor-pointer text-sm font-medium text-text select-none">
              Raw &amp; parsed log trace
            </summary>
            <div className="mt-3 space-y-3">
              <pre className="p-3 rounded-md border border-border bg-bg font-mono text-xs text-text overflow-x-auto whitespace-pre-wrap">
                {parsed?.sanitized_trace || report.stack_trace || 'No stack trace provided.'}
              </pre>
            </div>
          </details>
        </div>
      )}

      {/* Tab 2: Fix */}
      {activeTab === 'fix' && (
        <div className="space-y-4">
          {patchDiff ? (
            <section className="rounded-lg border border-border bg-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-text">Suggested patch</h2>
                    <span className="text-xs font-mono text-muted">
                      ({rem?.source === 'llm' ? 'LLM' : 'Rules'})
                    </span>
                  </div>
                  {rem?.is_template_patch && (
                    <p className="text-xs text-muted">
                      {rem.patch_label || 'Example pattern, not generated from your code'}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleCopyPatch}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border bg-surface-subtle text-xs font-medium text-text hover:bg-bg transition-colors duration-150"
                >
                  {copiedPatch ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPatch ? 'Copied' : 'Copy patch'}
                </button>
              </div>

              <div className="p-3 overflow-x-auto bg-bg font-mono text-xs">
                {patchDiff.split('\n').map((line, idx) => {
                  let style: React.CSSProperties | undefined;
                  if (line.startsWith('+') && !line.startsWith('+++')) {
                    style = { backgroundColor: 'var(--diff-add-bg)', color: 'var(--diff-add-text)' };
                  } else if (line.startsWith('-') && !line.startsWith('---')) {
                    style = { backgroundColor: 'var(--diff-del-bg)', color: 'var(--diff-del-text)' };
                  } else if (line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++')) {
                    style = { backgroundColor: 'var(--diff-hunk-bg)', color: 'var(--diff-hunk-text)' };
                  }
                  return (
                    <div key={idx} style={style} className="px-2 py-0.5 whitespace-pre">
                      {line || ' '}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            <section className="rounded-lg border border-border bg-surface p-5 space-y-2">
              <h2 className="text-sm font-semibold text-text">Mitigation guidance</h2>
              <p className="text-xs text-muted">
                No code patch was generated because the submission lacked sufficient stack trace frames. Follow the mitigation steps below.
              </p>
            </section>
          )}

          {rem?.step_by_step_mitigation && rem.step_by_step_mitigation.length > 0 && (
            <section className="rounded-lg border border-border bg-surface p-5 space-y-3">
              <h3 className="text-sm font-semibold text-text">Mitigation steps</h3>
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
        <div className="space-y-3">
          {similarList.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-6 text-center text-sm text-muted">
              No similar historical bugs found in the knowledge base.
            </div>
          ) : (
            similarList.map((m, i) => (
              <div key={i} className="rounded-lg border border-border bg-surface p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono px-2 py-0.5 rounded border border-border bg-surface-subtle text-text">
                      {m.bug_id}
                    </span>
                    <span className="text-xs text-muted">
                      {m.repository} • {m.component}
                    </span>
                  </div>
                  <span className="text-xs font-mono font-semibold text-text">
                    {Math.round(m.similarity_score * 100)}% ({m.similarity_category})
                  </span>
                </div>

                <p className="text-sm font-medium text-text">{m.title}</p>
                <p className="text-xs text-muted">{m.match_reason}</p>

                {m.resolution && (
                  <p className="text-xs text-muted border-t border-border pt-2">
                    <strong className="text-text">Verified fix:</strong> {m.resolution}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
