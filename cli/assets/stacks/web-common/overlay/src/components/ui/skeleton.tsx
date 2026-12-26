import { cn } from 'cn';
import type { ComponentProps } from 'react';

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('bg-muted rounded-md motion-safe:animate-pulse', className)} {...props} />;
}
