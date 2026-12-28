'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Terminal } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

const NAV_ITEMS = [
  { href: '/', label: 'Triage' },
  { href: '/history', label: 'History' },
  { href: '/insights', label: 'Insights' },
];

export const TopBar: React.FC = () => {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface transition-colors duration-150">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="flex items-center gap-2 text-text font-semibold tracking-tight shrink-0"
        >
          <span className="w-7 h-7 rounded-md bg-accent text-on-accent flex items-center justify-center">
            <Terminal className="w-4 h-4" />
          </span>
          <span className="text-base">DefectMind</span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors duration-150 ${
                  active
                    ? 'bg-accent text-on-accent'
                    : 'text-muted hover:text-text hover:bg-surface-subtle'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <ThemeToggle />
      </div>
    </header>
  );
};
