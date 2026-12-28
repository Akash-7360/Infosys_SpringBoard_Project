'use client';

import React from 'react';

export interface PipelineStepState {
  key: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  source?: 'llm' | 'rules';
  summary?: string;
  error?: string;
}

export const INITIAL_PIPELINE_STEPS: PipelineStepState[] = [
  { key: 'log_analysis', label: 'Log analysis', status: 'pending' },
  { key: 'triage', label: 'Triage', status: 'pending' },
  { key: 'duplicate_detection', label: 'Duplicate detection', status: 'pending' },
  { key: 'root_cause', label: 'Root cause', status: 'pending' },
  { key: 'remediation', label: 'Remediation', status: 'pending' },
];

interface PipelineTrackerProps {
  title: string;
  steps: PipelineStepState[];
}

export const PipelineTracker: React.FC<PipelineTrackerProps> = ({ title, steps }) => {
  const doneCount = steps.filter((s) => s.status === 'completed').length;
  const pct = Math.round((doneCount / steps.length) * 100);

  return (
    <main className="dm-rise max-w-[640px] mx-auto px-4 sm:px-6 py-12 sm:py-14">
      <h1 className="font-heading font-bold text-[30px] leading-tight text-text mb-1">
        Analyzing your defect
      </h1>
      <p className="text-muted mb-7 break-words">{title}</p>

      {/* Gradient Progress Bar */}
      <div
        role="progressbar"
        aria-label={`${doneCount} of ${steps.length} agents done`}
        aria-valuenow={doneCount}
        aria-valuemin={0}
        aria-valuemax={steps.length}
        className="h-1.5 rounded-full bg-surface-subtle mb-7 overflow-hidden"
      >
        <div
          className="grad-bar h-full rounded-full transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Vertical Rail of 5 Numbered Circles */}
      <ol className="list-none m-0 p-0">
        {steps.map((step, idx) => {
          const isDone = step.status === 'completed';
          const isRunning = step.status === 'running';
          const isFailed = step.status === 'failed';
          const isLast = idx === steps.length - 1;

          const stateWord = isDone
            ? 'Done'
            : isRunning
            ? 'Running'
            : isFailed
            ? 'Failed'
            : 'Waiting';

          const ringColor = isDone
            ? 'var(--status-success-text)'
            : isRunning
            ? 'var(--accent)'
            : isFailed
            ? 'var(--status-error-text)'
            : 'var(--border)';

          const fillColor = isDone
            ? 'var(--status-success-bg)'
            : isFailed
            ? 'var(--status-error-bg)'
            : 'transparent';

          const inkColor = isDone
            ? 'var(--status-success-text)'
            : isRunning
            ? 'var(--accent)'
            : isFailed
            ? 'var(--status-error-text)'
            : 'var(--muted)';

          const lineColor = isLast
            ? 'transparent'
            : isDone
            ? 'var(--status-success-text)'
            : 'var(--border)';

          return (
            <li key={step.key} className="flex gap-4">
              <div className="flex flex-col items-center shrink-0">
                <div
                  className={`w-10 h-10 rounded-full border-2 flex items-center justify-center font-semibold text-sm ${
                    isRunning ? 'dm-pulse' : ''
                  }`}
                  style={{
                    borderColor: ringColor,
                    backgroundColor: fillColor,
                    color: inkColor,
                  }}
                >
                  {idx + 1}
                </div>
                <div
                  className="w-0.5 h-12"
                  style={{ backgroundColor: lineColor }}
                />
              </div>

              <div className="flex-1 pt-2 pb-4 min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <strong className="font-semibold text-text">{step.label}</strong>
                  <span className="text-sm font-medium shrink-0" style={{ color: inkColor }}>
                    {stateWord}
                  </span>
                </div>
                {step.summary && (
                  <p className="text-sm text-muted mt-0.5 break-words">{step.summary}</p>
                )}
                {step.error && (
                  <p
                    className="text-sm mt-0.5 break-words"
                    style={{ color: 'var(--status-error-text)' }}
                  >
                    {step.error}
                  </p>
                )}
                {!step.summary && !step.error && (
                  <p className="text-sm text-muted mt-0.5">
                    {isRunning ? 'Processing…' : 'Queued'}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </main>
  );
};
