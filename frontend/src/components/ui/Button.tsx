import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'quiet' | 'attention';
export type ButtonSize = 'md' | 'lg' | 'sm';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  children?: ReactNode;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover shadow-1 hover:shadow-2',
  secondary: 'bg-surface text-text border-2 border-border-strong hover:border-primary/60 hover:bg-surface-2',
  ghost: 'bg-transparent text-text hover:bg-surface-2',
  quiet: 'bg-surface-2 text-text hover:bg-surface-3',
  attention: 'bg-heat-3 text-white hover:brightness-110 shadow-1',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-12 px-3.5 text-[0.95rem] gap-1.5', // still ≥ 48px tall
  md: 'min-h-12 px-5 gap-2',
  lg: 'min-h-14 px-6 text-[1.1rem] gap-2.5',
};

/** All buttons are at least 48 px tall (WCAG 2.2 target size, senior-friendly). */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon, iconRight, loading, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center rounded-md font-bold',
        'transition-[background-color,border-color,transform,filter,box-shadow] duration-[var(--motion-fast)] active:scale-[0.97]',
        'disabled:cursor-not-allowed disabled:opacity-55',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="inline-block h-5 w-5 animate-spin rounded-full border-[3px] border-current border-r-transparent" aria-hidden />
      ) : icon ? (
        <Icon name={icon} />
      ) : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} /> : null}
    </button>
  );
});
