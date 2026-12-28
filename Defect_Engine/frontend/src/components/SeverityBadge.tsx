'use client';

import React from 'react';

interface SeverityBadgeProps {
  severity?: string | null;
}

export const SeverityBadge: React.FC<SeverityBadgeProps> = ({ severity }) => {
  const norm = (severity || 'Medium').toLowerCase();
  let styleVars: React.CSSProperties;
  let label = severity || 'Medium';

  if (norm === 'critical') {
    styleVars = {
      backgroundColor: 'var(--sev-critical-bg)',
      color: 'var(--sev-critical-text)',
      borderColor: 'var(--sev-critical-border)',
    };
    label = 'Critical';
  } else if (norm === 'high') {
    styleVars = {
      backgroundColor: 'var(--sev-high-bg)',
      color: 'var(--sev-high-text)',
      borderColor: 'var(--sev-high-border)',
    };
    label = 'High';
  } else if (norm === 'low') {
    styleVars = {
      backgroundColor: 'var(--sev-low-bg)',
      color: 'var(--sev-low-text)',
      borderColor: 'var(--sev-low-border)',
    };
    label = 'Low';
  } else {
    styleVars = {
      backgroundColor: 'var(--sev-medium-bg)',
      color: 'var(--sev-medium-text)',
      borderColor: 'var(--sev-medium-border)',
    };
    label = 'Medium';
  }

  return (
    <span
      style={styleVars}
      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border"
    >
      {label}
    </span>
  );
};
