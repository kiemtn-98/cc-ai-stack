import { cn } from 'cn';
import type { ComponentProps } from 'react';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'border-input focus-visible:outline-ring aria-invalid:border-destructive h-9 w-full min-w-0 rounded-md border bg-transparent px-3 text-base focus-visible:outline-2 disabled:opacity-50 sm:text-sm',
        className,
      )}
      {...props}
    />
  );
}
