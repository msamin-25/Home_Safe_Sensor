import type { ReactNode } from 'react';
import { cn } from './cn';

/** Horizontally scrollable area (wide tables on small screens) that keyboard users can reach and scroll. */
export function ScrollRegion({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scroll containers must be focusable (WCAG 2.1.1)
    <div role="region" aria-label={label} tabIndex={0} className={cn('overflow-x-auto rounded-sm', className)}>
      {children}
    </div>
  );
}
