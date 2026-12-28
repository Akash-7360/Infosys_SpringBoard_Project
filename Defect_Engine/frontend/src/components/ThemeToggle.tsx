'use client';

import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';

export const ThemeToggle: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to Paper light theme' : 'Switch to Midnight dark theme'}
      title={isDark ? 'Switch to Paper light theme' : 'Switch to Midnight dark theme'}
      className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-border bg-surface text-muted hover:text-text hover:bg-surface-subtle transition-colors duration-150 shrink-0"
    >
      {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
};
