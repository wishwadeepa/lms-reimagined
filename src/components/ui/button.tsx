import * as React from 'react';
import {Slot} from '@radix-ui/react-slot';
import {cva, type VariantProps} from 'class-variance-authority';
import {cn} from '@/src/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-[16px] text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] cursor-pointer [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-sm hover:opacity-92',
        glass:
          'glass-surface-subtle text-foreground hover:bg-white/65 dark:hover:bg-white/12',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-slate-900/10 dark:hover:bg-white/14',
        outline:
          'border border-slate-900/12 bg-white/40 text-foreground hover:bg-white/70 dark:border-white/15 dark:bg-white/6 dark:hover:bg-white/12',
        ghost:
          'text-muted-foreground hover:bg-slate-900/6 hover:text-foreground dark:hover:bg-white/10 dark:hover:text-white',
        destructive:
          'bg-destructive text-destructive-foreground hover:opacity-90',
        link: 'text-sky-700 underline-offset-4 hover:underline dark:text-sky-300',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8.5 rounded-[12px] px-3 text-xs',
        lg: 'h-11 rounded-[18px] px-6 text-sm',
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
