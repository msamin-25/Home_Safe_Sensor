import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cn } from './cn';

const control =
  'min-h-12 w-full rounded-md border-2 border-border-strong bg-surface px-3.5 text-text placeholder:text-muted/80 focus-visible:border-primary';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
}

export const TextField = forwardRef<HTMLInputElement, InputProps>(function TextField({ label, hint, error, className, id, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  const hid = `${fid}-hint`;
  const eid = `${fid}-err`;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={fid} className="font-bold">
        {label}
      </label>
      <input
        ref={ref}
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hint ? hid : '', error ? eid : ''].filter(Boolean).join(' ') || undefined}
        className={cn(control, error && 'border-heat-3')}
        {...rest}
      />
      {hint ? (
        <p id={hid} className="text-[0.9rem] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={eid} className="text-[0.9rem] font-bold text-heat-3" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: string;
  hideLabel?: boolean;
}

export function SelectField({ label, hint, className, id, children, hideLabel, ...rest }: SelectProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={fid} className={cn('font-bold', hideLabel && 'sr-only')}>
        {label}
      </label>
      <select id={fid} className={cn(control, 'pr-8')} aria-describedby={hint ? `${fid}-hint` : undefined} {...rest}>
        {children}
      </select>
      {hint ? (
        <p id={`${fid}-hint`} className="text-[0.9rem] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
