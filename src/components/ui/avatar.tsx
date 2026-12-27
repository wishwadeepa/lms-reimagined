import {type ReactNode} from 'react';
import {cn} from '@/src/lib/utils';

interface UserAvatarProps {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({className, children}: {className?: string; children: ReactNode}) {
  return (
    <span
      className={cn(
        'relative inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/65 bg-gradient-to-br from-sky-500/25 via-indigo-400/15 to-teal-500/25 text-xs font-semibold text-slate-900 shadow-sm dark:border-white/20 dark:text-white',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function UserAvatar({src, name, size = 'md', className}: UserAvatarProps) {
  const sizeClass =
    size === 'sm' ? 'h-8 w-8 text-[11px]' : size === 'lg' ? 'h-12 w-12 text-sm' : 'h-10 w-10 text-xs';
  return (
    <Avatar className={cn(sizeClass, className)}>
      {src ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initialsFrom(name)}</span>
      )}
    </Avatar>
  );
}
