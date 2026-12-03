import * as RTabs from '@radix-ui/react-tabs';
import { motion } from 'framer-motion';
import { useId, useState, type ReactNode } from 'react';
import { cn } from './cn';

export interface TabItem {
  value: string;
  label: ReactNode;
  content: ReactNode;
}

/** Segmented tabs. The active "pill" glides between tabs (static for reduced-motion users via MotionConfig). */
export function Tabs({ items, value, onValueChange, label, className }: { items: TabItem[]; value?: string; onValueChange?: (v: string) => void; label: string; className?: string }) {
  const id = useId();
  const [inner, setInner] = useState(items[0]?.value);
  const current = value ?? inner;
  const change = (v: string) => {
    setInner(v);
    onValueChange?.(v);
  };
  return (
    <RTabs.Root value={current} onValueChange={change} className={className}>
      <RTabs.List aria-label={label} className="grid grid-cols-2 gap-1 rounded-lg border border-border/70 bg-surface-2 p-1 sm:flex sm:flex-wrap">
        {items.map((it) => (
          <RTabs.Trigger
            key={it.value}
            value={it.value}
            className={cn(
              'relative min-h-12 rounded-md px-3 font-bold leading-tight text-muted sm:px-4 transition-colors duration-[var(--motion-fast)]',
              'hover:text-text data-[state=active]:text-text',
            )}
          >
            {current === it.value ? (
              <motion.span layoutId={`tab-pill-${id}`} className="absolute inset-0 rounded-md bg-surface shadow-1" transition={{ type: 'spring', stiffness: 520, damping: 40 }} aria-hidden />
            ) : null}
            <span className="relative">{it.label}</span>
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {items.map((it) => (
        <RTabs.Content key={it.value} value={it.value} className="page-enter mt-4 focus-visible:outline-offset-4">
          {it.content}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  );
}
