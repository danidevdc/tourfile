"use client";

import { idiomaBadgeColors, idiomaLabel } from '@/lib/idioma';
import { cn } from '@/lib/utils';

interface IdiomaBadgeProps {
  value?: string | null;
  className?: string;
}

/**
 * Tag con punto y color para el idioma en la app (formularios, tabla, móvil).
 * En la orden impresa NO se usa: allí el idioma va como texto plano.
 */
export function IdiomaBadge({ value, className }: IdiomaBadgeProps) {
  const label = idiomaLabel(value);
  const { text, background, border, dot } = idiomaBadgeColors(value);

  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 truncate rounded-full border px-2 py-0.5 text-[11px] font-bold leading-tight',
        className
      )}
      style={{
        color: text,
        backgroundColor: background,
        borderColor: border,
      }}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
      <span className="truncate">{label}</span>
    </span>
  );
}
