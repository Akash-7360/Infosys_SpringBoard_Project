'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import {
  BugSubmissionResponse,
  extractApiErrorMessage,
  getSubmissionsList,
} from '@/lib/api';
import { SeverityBadge } from '@/components/SeverityBadge';

const PAGE_SIZE = 10;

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
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-text">Defect history</h1>
        <p className="text-sm text-muted mt-1">
          Search and filter analyzed defects. Select any row to open its report.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search defects"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, title, component…"
            className="w-full pl-9 pr-3 py-2 rounded-md border border-border bg-surface text-sm text-text placeholder:text-muted"
          />
        </div>

        <select
          aria-label="Filter by severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="px-3 py-2 rounded-md border border-border bg-surface text-sm text-text"
        >
          <option value="ALL">All severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>

        <select
          aria-label="Filter by component"
          value={componentFilter}
          onChange={(e) => setComponentFilter(e.target.value)}
          className="px-3 py-2 rounded-md border border-border bg-surface text-sm text-text"
        >
          <option value="ALL">All components</option>
          {components.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-md border border-border bg-surface text-sm text-text"
        >
          <option value="ALL">All statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="RESOLVED">Resolved</option>
        </select>
      </div>

      {/* States */}
      {loading && (
        <div className="rounded-lg border border-border bg-surface p-8 text-center text-sm text-muted">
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
          className="rounded-lg border p-4 flex items-center justify-between gap-4 text-sm"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadHistory}
            className="px-3 py-1.5 rounded-md border border-current text-xs font-medium shrink-0 hover:opacity-80"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className="rounded-lg border border-border bg-surface p-8 text-center space-y-2">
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
        <div className="rounded-lg border border-border bg-surface overflow-hidden">
          <ul className="divide-y divide-border">
            {pageItems.map((bug) => (
              <li key={bug.id}>
                <Link
                  href={`/reports/${encodeURIComponent(bug.id)}`}
                  className="block px-4 py-3.5 hover:bg-surface-subtle transition-colors duration-150"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted mb-1">
                        <span className="font-mono">{bug.id}</span>
                        <span>•</span>
                        <span>{bug.component || 'General'}</span>
                        <span>•</span>
                        <span>{new Date(bug.created_at).toLocaleDateString()}</span>
                      </div>
                      <p className="text-sm font-medium text-text truncate">{bug.title}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <SeverityBadge severity={bug.severity} />
                      <span className="text-xs font-mono px-2 py-0.5 rounded border border-border bg-surface-subtle text-muted">
                        {bug.priority || 'P2'}
                      </span>
                      <span
                        style={
                          bug.status === 'RESOLVED'
                            ? {
                                backgroundColor: 'var(--status-success-bg)',
                                color: 'var(--status-success-text)',
                                borderColor: 'var(--status-success-border)',
                              }
                            : undefined
                        }
                        className={`text-xs px-2 py-0.5 rounded border ${
                          bug.status === 'RESOLVED'
                            ? 'font-medium'
                            : 'border-border bg-surface-subtle text-muted'
                        }`}
                      >
                        {bug.status === 'RESOLVED' ? 'Resolved' : 'Completed'}
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-border bg-surface-subtle flex items-center justify-between text-xs text-muted">
              <span>
                Page {safePage} of {totalPages} ({filtered.length} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-surface text-text disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-surface text-text disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
