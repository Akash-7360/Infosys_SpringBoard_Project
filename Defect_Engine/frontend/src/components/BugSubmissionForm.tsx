'use client';

import React, { useRef, useState } from 'react';
import { ChevronDown, ChevronRight, FileText, X } from 'lucide-react';

export interface DefectPreset {
  id: string;
  label: string;
  title: string;
  description: string;
  stackTrace: string;
  repository: string;
  component: string;
  environmentDetails: string;
}

export const PRESET_SAMPLE_CRASHES: DefectPreset[] = [
  {
    id: 'kafka',
    label: 'Kafka OOM buffer',
    title: 'NullPointerException in RecordAccumulator drain during high memory pressure batch flush',
    description:
      'Producer application crashed under heavy load when batch size exceeded buffer memory threshold. The drain loop attempted to reference a recycled ProducerBatch.',
    stackTrace:
      'java.lang.NullPointerException: Cannot invoke "org.apache.kafka.clients.producer.internals.ProducerBatch.drain()" because "batch" is null\n' +
      '\tat org.apache.kafka.clients.producer.internals.RecordAccumulator.drain(RecordAccumulator.java:248)\n' +
      '\tat org.apache.kafka.clients.producer.internals.Sender.sendProducerData(Sender.java:335)\n' +
      '\tat org.apache.kafka.clients.producer.internals.Sender.run(Sender.java:240)',
    repository: 'Apache',
    component: 'Messaging/Queue',
    environmentDetails: 'Linux 5.15 x86_64, OpenJDK 17.0.2, Kafka 3.4.0',
  },
  {
    id: 'gecko',
    label: 'Gecko segfault',
    title: 'Access violation SIGSEGV in nsCSSFrameConstructor::ConstructFrame layout tree',
    description:
      'Firefox rendering engine crashed with access violation while reconstructing frame tree for dynamic nested CSS flexbox layout.',
    stackTrace:
      'CRASH INFO: Crash Type: EXCEPTION_ACCESS_VIOLATION_READ (SIGSEGV)\n' +
      '#0  0x00007fff8912ba40 in nsCSSFrameConstructor::ConstructFrame(nsFrameConstructorState&, nsIContent*, nsContainerFrame*, nsFrameList&) at layout/base/nsCSSFrameConstructor.cpp:6421\n' +
      '#1  0x00007fff8912cb10 in nsCSSFrameConstructor::ContentAppended(nsIContent*, nsIContent*) at layout/base/nsCSSFrameConstructor.cpp:6800\n' +
      '#2  0x00007fff8901aa20 in PresShell::ContentAppended(nsIContent*, nsIContent*) at layout/base/PresShell.cpp:4210',
    repository: 'Mozilla',
    component: 'Core',
    environmentDetails: 'Ubuntu 22.04 LTS x86_64, Clang 15.0, Firefox Gecko',
  },
  {
    id: 'asyncio',
    label: 'AsyncIO deadlock',
    title: 'TimeoutError and connection deadlock in async database pool acquire',
    description:
      'FastAPI microservice hung during peak traffic spike due to unreleased connection semaphore in SQLAlchemy async pool under high concurrent queries.',
    stackTrace:
      'Traceback (most recent call last):\n' +
      '  File "/app/services/query_executor.py", line 142, in execute_transaction\n' +
      '    async with pool.acquire(timeout=5.0) as conn:\n' +
      '  File "/usr/local/lib/python3.11/site-packages/asyncpg/pool.py", line 748, in acquire\n' +
      '    return await asyncio.wait_for(self._acquire(timeout), timeout)\n' +
      '  File "/usr/local/lib/python3.11/asyncio/tasks.py", line 479, in wait_for\n' +
      '    raise exceptions.TimeoutError()\n' +
      'asyncio.exceptions.TimeoutError: Connection semaphore acquisition timed out after 5.0s',
    repository: 'Microservices',
    component: 'Database/Storage',
    environmentDetails: 'Debian 12, Python 3.11.4, asyncpg 0.28.0',
  },
  {
    id: 'go',
    label: 'Go channel panic',
    title: 'panic: send on closed channel in message distributor worker',
    description:
      'Go high-throughput telemetry agent panicked when upstream broadcaster closed the response channel while consumer workers were still writing diagnostics.',
    stackTrace:
      'panic: send on closed channel\n\n' +
      'goroutine 64 [running]:\n' +
      'main.(*MessageDistributor).Dispatch(0xc00010c000, 0xc00028a000)\n' +
      '\t/go/src/collector/distributor.go:128 +0x3a4\n' +
      'main.worker(0xc00010c000, 0x1)\n' +
      '\t/go/src/collector/worker.go:45 +0x88\n' +
      'created by main.StartCollector\n' +
      '\t/go/src/collector/main.go:92 +0x1b0',
    repository: 'Microservices',
    component: 'Networking',
    environmentDetails: 'Alpine Linux, Go 1.21.3 amd64, Kubernetes Pod',
  },
  {
    id: 'cassandra',
    label: 'SSTable checksum',
    title: 'CorruptSSTableException when reading compressed SSTable chunk index',
    description:
      'Node failed to complete compaction due to CRC32 checksum mismatch in CompressedRandomAccessReader while decompressing chunk 42.',
    stackTrace:
      'org.apache.cassandra.io.sstable.CorruptSSTableException: org.apache.cassandra.io.compress.CorruptBlockException: checksum mismatch in /var/lib/cassandra/data/keyspace1/standard1-ca1-Data.db at chunk 42\n' +
      '\tat org.apache.cassandra.io.compress.CompressedRandomAccessReader.decompressChunk(CompressedRandomAccessReader.java:112)\n' +
      '\tat org.apache.cassandra.io.compress.CompressedRandomAccessReader.reBuffer(CompressedRandomAccessReader.java:88)\n' +
      '\tat org.apache.cassandra.io.util.RandomAccessReader.read(RandomAccessReader.java:142)\n' +
      '\tat org.apache.cassandra.db.compaction.CompactionTask.execute(CompactionTask.java:234)',
    repository: 'Apache',
    component: 'Database/Storage',
    environmentDetails: 'Red Hat Enterprise Linux 8.8, OpenJDK 11, Cassandra 4.1.2',
  },
];

export interface DefectFormValues {
  title: string;
  description: string;
  stackTrace: string;
  repository: string;
  component: string;
  environmentDetails: string;
  file: File | null;
}

interface BugSubmissionFormProps {
  values: DefectFormValues;
  onChange: (next: DefectFormValues) => void;
  onSubmit: () => void;
  isSubmitting: boolean;
  errorMsg: string | null;
  onRetry?: () => void;
}

const PIPELINE_PILLS = [
  '01 logs',
  '02 triage',
  '03 duplicates',
  '04 cause',
  '05 fix',
];

export const BugSubmissionForm: React.FC<BugSubmissionFormProps> = ({
  values,
  onChange,
  onSubmit,
  isSubmitting,
  errorMsg,
  onRetry,
}) => {
  const [showOptional, setShowOptional] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSampleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const preset = PRESET_SAMPLE_CRASHES.find((p) => p.id === e.target.value);
    if (!preset) return;
    onChange({
      ...values,
      title: preset.title,
      description: preset.description,
      stackTrace: preset.stackTrace,
      repository: preset.repository,
      component: preset.component,
      environmentDetails: preset.environmentDetails,
      file: null,
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0] || null;
    if (dropped) onChange({ ...values, file: dropped });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <main className="dm-rise max-w-[760px] mx-auto px-4 sm:px-6 py-10 sm:py-12 flex flex-col gap-6">
      {/* Hero */}
      <div className="text-center space-y-3">
        <h1 className="font-heading font-bold text-[clamp(38px,7vw,68px)] leading-[1.04] tracking-[-0.035em] text-text">
          Paste the crash.
          <br />
          <span className="grad-text">Get the cause.</span>
        </h1>
        <p className="text-muted text-base">
          Five agents read your log, rank it, check for duplicates and suggest a fix.
        </p>
      </div>

      {/* 5-step pipeline preview */}
      <div
        aria-hidden="true"
        className="flex flex-wrap justify-center items-center gap-2 font-mono text-xs text-muted"
      >
        {PIPELINE_PILLS.map((pill, idx) => (
          <React.Fragment key={pill}>
            <span className="px-3 py-1 border border-border rounded-full bg-surface">
              {pill}
            </span>
            {idx < PIPELINE_PILLS.length - 1 && (
              <span className="text-a2">→</span>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Triage Card */}
      <form
        onSubmit={handleFormSubmit}
        className="card-glow bg-surface border border-border rounded-[18px] p-5 sm:p-6 flex flex-col gap-4"
      >
        {errorMsg && (
          <div
            role="alert"
            style={{
              backgroundColor: 'var(--status-error-bg)',
              color: 'var(--status-error-text)',
              borderColor: 'var(--status-error-border)',
            }}
            className="rounded-[10px] border px-4 py-3 text-sm flex items-center justify-between gap-3"
          >
            <span>{errorMsg}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="min-h-[36px] px-3 rounded-[10px] border border-current text-xs font-semibold shrink-0 hover:opacity-80"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <label className="flex flex-col gap-1.5 font-semibold text-text">
          <span>Title</span>
          <input
            type="text"
            required
            value={values.title}
            onChange={(e) => onChange({ ...values, title: e.target.value })}
            placeholder="e.g., Kafka consumer crashes with OutOfMemoryError"
            className="min-h-[44px] w-full rounded-[10px] border border-border bg-bg px-3.5 py-2.5 text-sm font-normal text-text placeholder:text-muted"
          />
        </label>

        <label className="flex flex-col gap-1.5 font-semibold text-text">
          <span>Description</span>
          <input
            type="text"
            value={values.description}
            onChange={(e) => onChange({ ...values, description: e.target.value })}
            placeholder="What were you doing when it failed?"
            className="min-h-[44px] w-full rounded-[10px] border border-border bg-bg px-3.5 py-2.5 text-sm font-normal text-text placeholder:text-muted"
          />
        </label>

        {/* Terminal-style log box */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border rounded-[12px] overflow-hidden transition-colors duration-150 ${
            isDragging ? 'border-accent' : 'border-border'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-surface-subtle font-mono text-xs text-muted">
            <span>&gt;_ stack trace</span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hover:text-text transition-colors duration-150"
            >
              drop .log .txt .json
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".log,.txt,.json"
              onChange={(e) => onChange({ ...values, file: e.target.files?.[0] || null })}
              className="hidden"
            />
          </div>

          <textarea
            aria-label="Log or stack trace"
            rows={6}
            value={values.stackTrace}
            onChange={(e) => onChange({ ...values, stackTrace: e.target.value })}
            placeholder="Paste here, or drop a .log, .txt or .json file"
            className="w-full bg-bg px-3.5 py-3 font-mono text-xs text-text placeholder:text-muted border-0 rounded-none focus:outline-none"
          />

          {values.file && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-t border-border bg-surface-subtle text-xs">
              <span className="inline-flex items-center gap-1.5 text-text truncate">
                <FileText className="w-3.5 h-3.5 text-muted shrink-0" />
                <span className="truncate">{values.file.name}</span>
                <span className="text-muted shrink-0">
                  ({(values.file.size / 1024).toFixed(1)} KB)
                </span>
              </span>
              <button
                type="button"
                aria-label="Remove attached file"
                onClick={() => {
                  onChange({ ...values, file: null });
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="text-muted hover:text-text p-1 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Collapsible optional details */}
        <div>
          <button
            type="button"
            onClick={() => setShowOptional(!showOptional)}
            aria-expanded={showOptional}
            className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text transition-colors duration-150"
          >
            {showOptional ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            Optional details (repository, component, environment)
          </button>

          {showOptional && (
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
              <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                Repository
                <input
                  type="text"
                  value={values.repository}
                  onChange={(e) => onChange({ ...values, repository: e.target.value })}
                  placeholder="Apache, Mozilla, Microservices"
                  className="min-h-[44px] rounded-[10px] border border-border bg-bg px-3 py-2 text-sm text-text"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                Component
                <select
                  value={values.component}
                  onChange={(e) => onChange({ ...values, component: e.target.value })}
                  className="min-h-[44px] rounded-[10px] border border-border bg-bg px-3 py-2 text-sm text-text"
                >
                  <option value="General">Auto-detect (General)</option>
                  <option value="Core">Core</option>
                  <option value="Messaging/Queue">Messaging/Queue</option>
                  <option value="Database/Storage">Database/Storage</option>
                  <option value="Networking">Networking</option>
                  <option value="Security/Auth">Security/Auth</option>
                  <option value="Frontend/UI">Frontend/UI</option>
                </select>
              </label>

              <label className="sm:col-span-2 flex flex-col gap-1 text-xs font-medium text-muted">
                Environment details
                <input
                  type="text"
                  value={values.environmentDetails}
                  onChange={(e) => onChange({ ...values, environmentDetails: e.target.value })}
                  placeholder="Ubuntu 22.04, OpenJDK 17, Python 3.11"
                  className="min-h-[44px] rounded-[10px] border border-border bg-bg px-3 py-2 text-sm text-text"
                />
              </label>
            </div>
          )}
        </div>

        {/* Bottom action row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <select
            aria-label="Try a sample"
            value=""
            onChange={handleSampleChange}
            className="min-h-[44px] w-full sm:w-auto rounded-[10px] border border-border bg-bg px-3.5 py-2 text-sm text-text"
          >
            <option value="" disabled>
              Try a sample…
            </option>
            {PRESET_SAMPLE_CRASHES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={isSubmitting}
            className="cta-btn min-h-[52px] w-full sm:w-auto px-8 rounded-[12px] text-base font-semibold disabled:opacity-50"
          >
            {isSubmitting ? 'Analyzing…' : 'Analyze defect'}
          </button>
        </div>
      </form>
    </main>
  );
};
