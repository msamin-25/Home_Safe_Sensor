import type { ReactNode } from 'react';
import { cn } from './cn';

/**
 * A generic, original phone mockup (not any real device or OS). Used for the
 * fictional family phone in the simulator, journeys and setup previews.
 */
export function PhoneFrame({ children, label, time = '5:20', className, size = 'md' }: { children: ReactNode; label: string; time?: string; className?: string; size?: 'md' | 'sm' }) {
  return (
    <figure aria-label={label} className={cn('mx-auto w-full max-w-[22rem]', className)}>
      <div className="rounded-[2.4rem] border-[10px] border-[#2a241d] bg-[#2a241d] shadow-2 dark:border-[#3a3129] dark:bg-[#3a3129]">
        <div className="relative overflow-hidden rounded-[1.7rem] bg-surface-2">
          <div className="flex items-center justify-between px-5 pb-1 pt-2.5 text-[0.8rem] font-bold text-text" aria-hidden>
            <span className="tabular">{time}</span>
            <span className="mx-auto h-5 w-20 rounded-full bg-[#2a241d] dark:bg-[#3a3129]" />
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-4 rounded-sm border border-current" />
            </span>
          </div>
          <div className={size === 'sm' ? 'min-h-[13rem] px-3 pb-4 pt-2' : 'min-h-[28rem] px-3 pb-5 pt-2'}>{children}</div>
        </div>
      </div>
    </figure>
  );
}
