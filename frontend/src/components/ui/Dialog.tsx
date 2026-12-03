import * as RDialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { Icon } from './Icon';

export function Dialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: string; children: ReactNode }) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="page-enter fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <RDialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-2">
          <div className="mb-3 flex items-start justify-between gap-4">
            <RDialog.Title className="text-[1.3rem] font-bold">{title}</RDialog.Title>
            <RDialog.Close className="-m-2 inline-flex h-12 w-12 items-center justify-center rounded-md hover:bg-surface-2" aria-label="Close">
              <Icon name="x" />
            </RDialog.Close>
          </div>
          {description ? <RDialog.Description className="mb-4 text-muted">{description}</RDialog.Description> : null}
          {children}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
