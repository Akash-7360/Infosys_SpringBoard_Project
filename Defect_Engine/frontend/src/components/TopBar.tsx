'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
    if (href === '/history') return pathname.startsWith('/history') || pathname.startsWith('/reports');
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center gap-3 sm:gap-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 font-heading font-bold text-[18px] text-text shrink-0"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 26 26"
            aria-hidden="true"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
          >
            <path d="M13 2 23 7.5v11L13 24 3 18.5v-11z" />
            <circle cx="13" cy="13" r="3.5" fill="var(--accent)" />
          </svg>
          <span>DefectMind</span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1 flex-1">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] px-3.5 sm:px-4 inline-flex items-center rounded-[10px] font-medium text-sm transition-colors duration-150 ${
                  active
                    ? 'bg-surface-subtle text-text'
                    : 'text-muted hover:text-text'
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
