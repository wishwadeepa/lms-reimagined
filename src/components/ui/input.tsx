import * as React from 'react';
import {cn} from '@/src/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({className, type, ...props}, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-11 w-full rounded-[18px] border border-slate-900/10 bg-[#f2f5f9] px-4 py-2 text-sm text-foreground placeholder:text-slate-500 transition-colors focus-visible:border-[var(--primary)] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:bg-[#1c2738] dark:placeholder:text-white/45 dark:focus-visible:border-[var(--primary)] dark:focus-visible:bg-[#1c2738] dark:focus-visible:ring-[var(--ring)]',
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
