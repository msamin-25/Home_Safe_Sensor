import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'section' | 'article' | 'div' | 'aside';
  padded?: boolean;
  tone?: 'default' | 'sunken';
  /** Lifts on hover; use when the whole card is a link or button. */
  interactive?: boolean;
}

export function Card({ as: Tag = 'section', padded = true, tone = 'default', interactive, className, ...rest }: CardProps) {
  return (
    <Tag
      className={cn(
        'rounded-lg border border-border',
        tone === 'default' ? 'bg-surface shadow-1' : 'bg-surface-2',
        padded && 'p-5 sm:p-6',
        interactive && 'card-hover',
        className,
      )}
      {...rest}
    />
  );
}

export function CardHeader({ title, subtitle, action, id }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id={id} className="text-[1.2rem]">
          {title}
        </h2>
        {subtitle ? <p className="mt-1 text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}
