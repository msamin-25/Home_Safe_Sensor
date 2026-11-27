import * as RTabs from '@radix-ui/react-tabs';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface TabItem {
  value: string;
  label: ReactNode;
  content: ReactNode;
}

export function Tabs({ items, value, onValueChange, label, className }: { items: TabItem[]; value?: string; onValueChange?: (v: string) => void; label: string; className?: string }) {
  return (
    <RTabs.Root value={value} onValueChange={onValueChange} defaultValue={items[0]?.value} className={className}>
      <RTabs.List aria-label={label} className="flex flex-wrap gap-1 rounded-lg bg-surface-2 p-1">
        {items.map((it) => (
          <RTabs.Trigger
            key={it.value}
            value={it.value}
            className={cn(
              'min-h-12 rounded-md px-4 font-bold text-muted transition-colors duration-[var(--motion-fast)]',
              'data-[state=active]:bg-surface data-[state=active]:text-text data-[state=active]:shadow-1 hover:text-text',
            )}
          >
            {it.label}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {items.map((it) => (
        <RTabs.Content key={it.value} value={it.value} className="mt-4 focus-visible:outline-offset-4">
          {it.content}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  );
}
