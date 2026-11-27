import * as RSwitch from '@radix-ui/react-switch';
import { useId } from 'react';
import { cn } from './cn';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onCheckedChange, label, description, disabled, className }: SwitchProps) {
  const id = useId();
  return (
    <div className={cn('flex min-h-12 items-center justify-between gap-4', className)}>
      <label htmlFor={id} className="cursor-pointer">
        <span className="font-bold">{label}</span>
        {description ? <span className="block text-[0.9rem] text-muted">{description}</span> : null}
      </label>
      <RSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className={cn(
          'relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border-2 transition-colors duration-[var(--motion)]',
          'data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=unchecked]:border-border-strong data-[state=unchecked]:bg-surface-3',
          'disabled:opacity-50',
        )}
      >
        <RSwitch.Thumb className="block h-6 w-6 translate-x-0.5 rounded-full bg-surface shadow-1 transition-transform duration-[var(--motion)] data-[state=checked]:translate-x-[1.6rem]" />
      </RSwitch.Root>
    </div>
  );
}
