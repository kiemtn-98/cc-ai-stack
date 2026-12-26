import { cn } from 'cn';
import type { ComponentProps } from 'react';

export function Alert({ className, variant = 'default', ...props }: ComponentProps<'div'> & { variant?: 'default' | 'destructive' }) {
  return (
    <div
      role="alert"
      className={cn('bg-card rounded-lg border px-3 py-2 text-sm', variant === 'destructive' && 'text-destructive', className)}
      {...props}
    />
  );
}

export function AlertTitle({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('font-medium', className)} {...props} />;
}

export function AlertDescription(props: ComponentProps<'div'>) {
  return <div {...props} />;
}
