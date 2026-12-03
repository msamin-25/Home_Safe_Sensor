import * as RSlider from '@radix-ui/react-slider';
import { useId } from 'react';
import { cn } from './cn';

export interface SliderProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  hint?: string;
  className?: string;
  hideLabel?: boolean;
}

export function Slider({ label, value, onChange, min, max, step = 1, format, hint, className, hideLabel }: SliderProps) {
  const id = useId();
  const text = format ? format(value) : String(value);
  return (
    <div className={cn('w-full', className)}>
      <div className={cn('mb-1 flex items-baseline justify-between gap-3', hideLabel && 'sr-only')}>
        <span id={id} className="font-bold">
          {label}
        </span>
        <output className="tabular font-bold text-primary" aria-hidden>
          {text}
        </output>
      </div>
      <RSlider.Root
        className="relative flex h-12 w-full touch-none select-none items-center"
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => onChange(v[0])}
        aria-labelledby={id}
      >
        <RSlider.Track className="relative h-2.5 grow overflow-hidden rounded-full bg-surface-3">
          <RSlider.Range className="absolute h-full rounded-full bg-primary" />
        </RSlider.Track>
        <RSlider.Thumb
          aria-valuetext={text}
          aria-labelledby={id}
          className="block h-7 w-7 cursor-grab rounded-full border-[3px] border-primary bg-surface shadow-1 transition-[transform,box-shadow] duration-[var(--motion-fast)] hover:scale-110 hover:shadow-[var(--glow-primary)] active:scale-110 active:cursor-grabbing"
        />
      </RSlider.Root>
      {hint ? <p className="text-[0.85rem] text-muted">{hint}</p> : null}
    </div>
  );
}
