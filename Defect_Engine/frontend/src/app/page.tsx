'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BugSubmissionForm, DefectFormValues } from '@/components/BugSubmissionForm';
import { INITIAL_PIPELINE_STEPS, PipelineStepState, PipelineTracker } from '@/components/PipelineTracker';
import { submitBugReportStream } from '@/lib/api';

const INITIAL_VALUES: DefectFormValues = {
  title: '',
  description: '',
  stackTrace: '',
  repository: 'General',
  component: 'General',
  environmentDetails: '',
  file: null,
};

export default function TriagePage() {
  const router = useRouter();
  const [values, setValues] = useState<DefectFormValues>(INITIAL_VALUES);
  const [isStreaming, setIsStreaming] = useState(false);
  const [steps, setSteps] = useState<PipelineStepState[]>(INITIAL_PIPELINE_STEPS);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAnalyze = async () => {
    setErrorMsg(null);
    if (!values.title.trim()) {
      setErrorMsg('Please enter a defect title before submitting.');
      return;
    }

    const formData = new FormData();
    formData.append('title', values.title);
    if (values.description.trim()) formData.append('description', values.description);
    if (values.stackTrace.trim()) formData.append('stack_trace', values.stackTrace);
    if (values.repository.trim()) formData.append('repository', values.repository);
    if (values.component.trim()) formData.append('component', values.component);
    if (values.environmentDetails.trim()) formData.append('environment_details', values.environmentDetails);
    if (values.file) formData.append('log_file', values.file);

    setSteps(INITIAL_PIPELINE_STEPS.map((s) => ({ ...s, status: 'pending', summary: undefined, error: undefined })));
    setIsStreaming(true);

    try {
      const report = await submitBugReportStream(formData, (ev) => {
        if (ev.event === 'agent_start' && ev.agent) {
          setSteps((prev) =>
            prev.map((s) => (s.key === ev.agent ? { ...s, status: 'running' } : s))
          );
        } else if (ev.event === 'agent_complete' && ev.agent) {
          setSteps((prev) =>
            prev.map((s) =>
              s.key === ev.agent
                ? { ...s, status: 'completed', source: ev.source, summary: ev.summary }
                : s
            )
          );
        } else if (ev.event === 'agent_error' && ev.agent) {
          setSteps((prev) =>
            prev.map((s) =>
              s.key === ev.agent
                ? { ...s, status: 'failed', error: ev.error }
                : s
            )
          );
        }
      });
      router.push(`/reports/${encodeURIComponent(report.id)}`);
    } catch (err) {
      setIsStreaming(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to analyze defect.');
    }
  };

  if (isStreaming) {
    return <PipelineTracker title={values.title} steps={steps} />;
  }

  return (
    <BugSubmissionForm
      values={values}
      onChange={setValues}
      onSubmit={handleAnalyze}
      isSubmitting={isStreaming}
      errorMsg={errorMsg}
      onRetry={errorMsg ? handleAnalyze : undefined}
    />
  );
}
