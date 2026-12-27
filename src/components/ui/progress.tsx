import * as React from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import {cn} from '@/src/lib/utils';

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> & {
    indicatorClassName?: string;
  }
>(({className, value, indicatorClassName, ...props}, ref) => (
  <ProgressPrimitive.Root
    ref={ref}
    className={cn(
      'relative h-2 w-full overflow-hidden rounded-full bg-slate-900/8 dark:bg-white/12',
      className,
    )}
    {...props}
  >
    <ProgressPrimitive.Indicator
      className={cn(
        'h-full w-full flex-1 rounded-full bg-gradient-to-r from-sky-500 to-teal-400 transition-transform duration-300 ease-out',
        indicatorClassName,
      )}
      style={{transform: `translateX(-${100 - Math.max(0, Math.min(100, value || 0))}%)`}}
    />
  </ProgressPrimitive.Root>
));
Progress.displayName = ProgressPrimitive.Root.displayName;

export {Progress};
