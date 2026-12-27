import React, { useId } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@/utils/format';

interface BaseFieldProps {
  label: string;
  helperText?: string;
  error?: string;
  required?: boolean;
  className?: string;
}

const inputBaseClass =
  'w-full min-h-11 rounded-[12px] border border-outline-soft bg-surface-card px-3.5 py-2 text-sm text-charcoal placeholder:text-outline-base transition-colors focus:border-deep-espresso focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-espresso/20 disabled:bg-warm-cream/60 disabled:cursor-not-allowed';

export interface TextFieldProps
  extends BaseFieldProps,
    Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'> {}

export function TextField({
  label,
  helperText,
  error,
  required,
  className,
  id,
  ...props
}: TextFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const descId = `${fieldId}-desc`;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={fieldId} className="text-xs font-semibold text-deep-espresso">
        {label}
        {required && <span className="text-error ml-0.5" aria-hidden="true">*</span>}
      </label>
      <input
        id={fieldId}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={helperText || error ? descId : undefined}
        className={cn(inputBaseClass, error && 'border-error focus:border-error')}
        {...props}
      />
      {(error || helperText) && (
        <p id={descId} className={cn('text-xs', error ? 'text-error' : 'text-text-muted')}>
          {error || helperText}
        </p>
      )}
    </div>
  );
}

export interface TextAreaFieldProps
  extends BaseFieldProps,
    Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> {}

export function TextAreaField({
  label,
  helperText,
  error,
  required,
  className,
  id,
  rows = 3,
  ...props
}: TextAreaFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const descId = `${fieldId}-desc`;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={fieldId} className="text-xs font-semibold text-deep-espresso">
        {label}
        {required && <span className="text-error ml-0.5" aria-hidden="true">*</span>}
      </label>
      <textarea
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={helperText || error ? descId : undefined}
        className={cn(inputBaseClass, 'py-2.5 resize-y', error && 'border-error focus:border-error')}
        {...props}
      />
      {(error || helperText) && (
        <p id={descId} className={cn('text-xs', error ? 'text-error' : 'text-text-muted')}>
          {error || helperText}
        </p>
      )}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps
  extends BaseFieldProps,
    Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'className'> {
  options: SelectOption[];
}

export function SelectField({
  label,
  helperText,
  error,
  required,
  options,
  className,
  id,
  ...props
}: SelectFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const descId = `${fieldId}-desc`;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={fieldId} className="text-xs font-semibold text-deep-espresso">
        {label}
        {required && <span className="text-error ml-0.5" aria-hidden="true">*</span>}
      </label>
      <select
        id={fieldId}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={helperText || error ? descId : undefined}
        className={cn(inputBaseClass, error && 'border-error focus:border-error')}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {(error || helperText) && (
        <p id={descId} className={cn('text-xs', error ? 'text-error' : 'text-text-muted')}>
          {error || helperText}
        </p>
      )}
    </div>
  );
}

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  submitLabel?: string;
  className?: string;
  ariaLabel?: string;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder = 'Search cafés, localities, or vibes...',
  submitLabel = 'Search',
  className,
  ariaLabel = 'Search Jaipur cafés',
}: SearchBarProps) {
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className={cn(
        'flex flex-col sm:flex-row sm:items-center gap-2 bg-surface-card border border-outline-soft rounded-[16px] p-2 focus-within:border-deep-espresso transition-colors shadow-[var(--shadow-card)]',
        className
      )}
    >
      <div className="flex items-center flex-1 gap-2.5 px-2">
        <Search className="h-4 w-4 text-sage-deep shrink-0" aria-hidden="true" />
        <input
          type="search"
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 bg-transparent border-0 text-sm text-charcoal placeholder:text-text-muted/80 focus:outline-none py-2"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Clear search"
            className="p-1 text-text-muted hover:text-deep-espresso cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {onSubmit && (
        <button
          type="submit"
          className="min-h-10 px-5 py-2 rounded-[10px] bg-deep-espresso text-ivory text-sm font-semibold hover:bg-espresso-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {submitLabel}
        </button>
      )}
    </form>
  );
}
