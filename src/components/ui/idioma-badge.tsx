"use client";

import type { CSSProperties } from 'react';
import { idiomaBadgeColors, idiomaLabel } from '@/lib/idioma';
import { cn } from '@/lib/utils';
import styles from './idioma-badge.module.css';

type BadgeStyle = CSSProperties & {
  [key: `--idioma-${string}`]: string;
};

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
  const light = idiomaBadgeColors(value);
  const dark = idiomaBadgeColors(value, true);
  const badgeStyle: BadgeStyle = {
    '--idioma-text': light.text,
    '--idioma-bg': light.background,
    '--idioma-border': light.border,
    '--idioma-dot': light.dot,
    '--idioma-dark-text': dark.text,
    '--idioma-dark-bg': dark.background,
    '--idioma-dark-border': dark.border,
    '--idioma-dark-dot': dark.dot,
  };

  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 truncate rounded-full border px-2 py-0.5 text-[11px] font-bold leading-tight',
        styles.badge,
        className
      )}
      style={badgeStyle}
    >
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', styles.dot)} />
      <span className="truncate">{label}</span>
    </span>
  );
}
