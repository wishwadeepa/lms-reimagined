import * as React from 'react';
import {cn} from '@/src/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({className, type, ...props}, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-11 w-full rounded-[16px] border border-slate-900/12 bg-white/70 px-4 py-2 text-sm text-foreground placeholder:text-slate-400 backdrop-blur-md transition-colors focus-visible:border-sky-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-white/8 dark:placeholder:text-slate-500',
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';

export {Input};
