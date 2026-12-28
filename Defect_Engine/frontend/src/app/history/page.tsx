'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BugSubmissionResponse,
  extractApiErrorMessage,
  getSubmissionsList,
} from '@/lib/api';

const PAGE_SIZE = 10;

function getSeverityPillStyle(sev?: string | null): React.CSSProperties {
  const s = (sev || 'Medium').toLowerCase();
  if (s === 'critical') {
    return { backgroundColor: 'var(--sev-critical-bg)', color: 'var(--sev-critical-text)' };
  }
  if (s === 'high') {
    return { backgroundColor: 'var(--sev-high-bg)', color: 'var(--sev-high-text)' };
  }
  if (s === 'low') {
    return { backgroundColor: 'var(--sev-low-bg)', color: 'var(--sev-low-text)' };
  }
  return { backgroundColor: 'var(--sev-medium-bg)', color: 'var(--sev-medium-text)' };
}

export default function HistoryPage() {
  const [items, setItems] = useState<BugSubmissionResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [componentFilter, setComponentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const loadHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getSubmissionsList();
      setItems(data);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const components = useMemo(() => {
    const set = new Set<string>();
    items.forEach((b) => {
      if (b.component) set.add(b.component);
    });
    return Array.from(set).sort();
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((b) => {
      if (q) {
        const hay = `${b.id} ${b.title} ${b.component || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (severityFilter !== 'ALL' && (b.severity || '').toLowerCase() !== severityFilter.toLowerCase()) {
        return false;
      }
      if (componentFilter !== 'ALL' && b.component !== componentFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && (b.status || '').toUpperCase() !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [items, search, severityFilter, componentFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, severityFilter, componentFilter, statusFilter]);

  return (
    <main className="dm-rise max-w-[960px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-4">
      <h1 className="font-heading font-bold text-[30px] text-text">History</h1>

      {/* Filters */}
      <div className="flex flex-wrap gap-2.5">
        <input
          type="search"
          aria-label="Search defects"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search defects"
          className="min-h-[44px] flex-[1_1_240px] rounded-[10px] border border-border bg-bg px-3.5 py-2 text-sm text-text placeholder:text-muted"
        />

        <select
          aria-label="Severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="min-h-[44px] w-full sm:w-auto rounded-[10px] border border-border bg-bg px-3.5 py-2 text-sm text-text"
        >
          <option value="ALL">All severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>

        <select
          aria-label="Component"
          value={componentFilter}
          onChange={(e) => setComponentFilter(e.target.value)}
          className="min-h-[44px] w-full sm:w-auto rounded-[10px] border border-border bg-bg px-3.5 py-2 text-sm text-text"
        >
          <option value="ALL">All components</option>
          {components.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] w-full sm:w-auto rounded-[10px] border border-border bg-bg px-3.5 py-2 text-sm text-text"
        >
          <option value="ALL">Any status</option>
          <option value="COMPLETED">Open</option>
          <option value="RESOLVED">Resolved</option>
        </select>
      </div>

      {/* States */}
      {loading && (
        <div className="rounded-[14px] border border-border bg-surface p-8 text-center text-sm text-muted">
          Loading defect history…
        </div>
      )}

      {!loading && error && (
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
            onClick={loadHistory}
            className="min-h-[44px] px-4 rounded-[10px] border border-current text-xs font-semibold shrink-0 hover:opacity-80"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className="rounded-[14px] border border-border bg-surface p-8 text-center space-y-1.5">
          <p className="text-sm font-medium text-text">
            {items.length === 0 ? 'No defects analyzed yet.' : 'No defects match your filters.'}
          </p>
          <p className="text-xs text-muted">
            {items.length === 0
              ? 'Submit a defect from the Triage tab to see it here.'
              : 'Try clearing the search box or resetting filters.'}
          </p>
        </div>
      )}

      {!loading && !error && pageItems.length > 0 && (
        <div className="bg-surface border border-border rounded-[14px] overflow-hidden">
          <div className="divide-y divide-border">
            {pageItems.map((bug) => {
              const sevLabel = bug.severity || 'Medium';
              const statusLabel = bug.status === 'RESOLVED' ? 'Resolved' : 'Open';
              return (
                <Link
                  key={bug.id}
                  href={`/reports/${encodeURIComponent(bug.id)}`}
                  className="flex flex-wrap gap-3 sm:gap-4 items-center w-full text-left px-5 py-4 hover:bg-surface-subtle transition-colors duration-150"
                >
                  <span
                    style={getSeverityPillStyle(sevLabel)}
                    className="w-[82px] text-center py-0.5 rounded-full text-xs font-semibold shrink-0"
                  >
                    {sevLabel}
                  </span>
                  <span className="flex-[1_1_240px] font-medium text-text min-w-0 truncate">
                    {bug.title}
                  </span>
                  <span className="w-[130px] text-muted text-sm shrink-0 truncate">
                    {bug.component || 'General'}
                  </span>
                  <span className="w-[70px] text-muted text-sm shrink-0">
                    {statusLabel}
                  </span>
                </Link>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-border bg-surface-subtle flex items-center justify-between text-xs text-muted">
              <span>
                Page {safePage} of {totalPages} ({filtered.length} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[44px] px-3.5 rounded-[10px] border border-border bg-surface text-text disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[44px] px-3.5 rounded-[10px] border border-border bg-surface text-text disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
