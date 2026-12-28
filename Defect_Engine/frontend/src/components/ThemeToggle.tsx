'use client';

import React from 'react';
import { useTheme } from '@/context/ThemeContext';

export const ThemeToggle: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
      className="min-h-[44px] px-4 rounded-full border border-border bg-surface text-sm font-medium text-text hover:bg-surface-subtle transition-colors duration-150 shrink-0"
    >
      {isDark ? 'Light theme' : 'Dark theme'}
    </button>
  );
};
