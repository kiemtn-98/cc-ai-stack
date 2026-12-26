'use client';

import { cn } from 'cn';
import type { ComponentProps } from 'react';
import { Label } from '@/components/ui/label';

export function Field({ className, ...props }: ComponentProps<'div'>) {
  return <div role="group" className={cn('flex flex-col gap-2', className)} {...props} />;
}

export function FieldLabel(props: ComponentProps<typeof Label>) {
  return <Label {...props} />;
}

export function FieldError({ className, ...props }: ComponentProps<'div'>) {
  return <div role="alert" className={cn('text-destructive text-sm', className)} {...props} />;
}
