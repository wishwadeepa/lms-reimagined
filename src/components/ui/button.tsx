import * as React from 'react';
import {Slot} from '@radix-ui/react-slot';
import {cva, type VariantProps} from 'class-variance-authority';
import {cn} from '@/src/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-full text-sm font-semibold tracking-[-0.01em] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 active:scale-[0.96] cursor-pointer [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_4px_14px_-4px_color-mix(in_srgb,var(--primary)_45%,transparent)] hover:brightness-105',
        glass:
          'glass-surface-subtle text-foreground hover:bg-white/65 dark:hover:bg-white/18',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-slate-900/10 dark:hover:bg-white/16',
        outline:
          'border border-slate-900/12 bg-white text-foreground hover:bg-slate-50 dark:border-white/16 dark:bg-[#1c2738] dark:hover:bg-[#233146]',
        ghost:
          'text-muted-foreground hover:bg-slate-900/6 hover:text-foreground dark:hover:bg-white/12 dark:hover:text-white',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm hover:brightness-105',
        link: 'text-[var(--accent-foreground)] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-5 py-2',
        sm: 'h-8.5 rounded-full px-3.5 text-xs',
        lg: 'h-11 rounded-full px-7 text-sm',
        icon: 'h-9.5 w-9.5 rounded-full p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({className, variant, size, asChild = false, ...props}, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({variant, size, className}))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export {Button, buttonVariants};
