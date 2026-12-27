import {useEffect, useState} from 'react';
import {BookOpen} from 'lucide-react';

interface CourseImageProps {
  src: string;
  alt: string;
  label?: string;
  className?: string;
}

export function CourseImage({src, alt, label, className = ''}: CourseImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-sky-500/20 via-slate-400/10 to-teal-500/20 text-slate-600 dark:text-slate-300 ${className}`}
        aria-label={alt}
      >
        <BookOpen className="h-7 w-7 opacity-70" />
        {label ? <span className="mt-2 text-xs font-medium opacity-80">{label}</span> : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
