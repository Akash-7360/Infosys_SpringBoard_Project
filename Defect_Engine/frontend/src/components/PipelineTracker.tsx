'use client';

import React from 'react';
import { CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react';

export interface PipelineStepState {
  key: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  source?: 'llm' | 'rules';
  summary?: string;
  error?: string;
}

export const INITIAL_PIPELINE_STEPS: PipelineStepState[] = [
  { key: 'log_analysis', label: '1. Log Analysis', status: 'pending' },
  { key: 'triage', label: '2. Triage', status: 'pending' },
  { key: 'duplicate_detection', label: '3. Duplicate Detection', status: 'pending' },
  { key: 'root_cause', label: '4. Root Cause', status: 'pending' },
  { key: 'remediation', label: '5. Remediation', status: 'pending' },
];

interface PipelineTrackerProps {
  steps: PipelineStepState[];
}

export const PipelineTracker: React.FC<PipelineTrackerProps> = ({ steps }) => {
  return (
    <section
      aria-label="Live analysis pipeline"
      className="max-w-2xl mx-auto rounded-lg border border-border bg-surface p-6 space-y-5"
    >
      <div>
        <h1 className="text-lg font-semibold text-text">Analyzing defect</h1>
        <p className="text-sm text-muted mt-1">
          Running the 5-step diagnostic pipeline. You will be redirected to the report when complete.
        </p>
      </div>

      <ol className="space-y-3">
        {steps.map((step) => {
          return (
            <li
              key={step.key}
              className="flex items-start gap-3 p-3 rounded-md border border-border bg-surface-subtle transition-colors duration-150"
            >
              <div className="mt-0.5 shrink-0">
                {step.status === 'completed' && (
                  <CheckCircle2 className="w-5 h-5" style={{ color: 'var(--status-success-text)' }} />
                )}
                {step.status === 'running' && (
                  <Loader2 className="w-5 h-5 text-accent animate-spin" />
                )}
                {step.status === 'failed' && (
                  <XCircle className="w-5 h-5" style={{ color: 'var(--status-error-text)' }} />
                )}
                {step.status === 'pending' && (
                  <Circle className="w-5 h-5 text-muted" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-text">{step.label}</span>
                  {step.source && (
                    <span className="text-xs font-mono text-muted">
                      {step.source === 'llm' ? 'LLM' : 'Rules'}
                    </span>
                  )}
                </div>
                {step.summary && (
                  <p className="text-xs text-muted mt-1 break-words">{step.summary}</p>
                )}
                {step.error && (
                  <p className="text-xs mt-1 break-words" style={{ color: 'var(--status-error-text)' }}>
                    {step.error}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
