/**
 * Catálogo base y utilidades puras para el idioma de una orden de servicio.
 *
 * Este módulo NO debe confundirse con `guideLiquidationCriteriaService`, que
 * maneja los 5 idiomas de la liquidación de guías. La orden de servicio usa
 * sus propios 7 idiomas y admite idiomas personalizados.
 *
 * Es puro (sin "use client") para poder usarlo también desde el parser de Excel.
 */

export const SERVICE_ORDER_IDIOMAS = [
  'ESPAÑOL',
  'INGLÉS',
  'ITALIANO',
  'FRANCÉS',
  'ALEMÁN',
  'JAPONÉS',
  'CHINO',
] as const;

export type ServiceOrderIdioma = (typeof SERVICE_ORDER_IDIOMAS)[number];

/** Valor explícito para "sin idioma". */
export const IDIOMA_NONE = '--';

export const SERVICE_ORDER_IDIOMA_LABELS: Record<ServiceOrderIdioma, string> = {
  'ESPAÑOL': 'Español',
  'INGLÉS': 'Inglés',
  'ITALIANO': 'Italiano',
  'FRANCÉS': 'Francés',
  'ALEMÁN': 'Alemán',
  'JAPONÉS': 'Japonés',
  'CHINO': 'Chino',
};

export const SERVICE_ORDER_IDIOMA_COLORS: Record<ServiceOrderIdioma, string> = {
  'ESPAÑOL': '#eab308',
  'INGLÉS': '#0991ea',
  'ITALIANO': '#16a34a',
  'FRANCÉS': '#db2777',
  'ALEMÁN': '#7c3aed',
  'JAPONÉS': '#ef4444',
  'CHINO': '#475569',
};

/** Paleta estable para idiomas personalizados (se elige por hash del nombre). */
const CUSTOM_IDIOMA_COLORS = [
  '#0f766e',
  '#b45309',
  '#be123c',
  '#4338ca',
  '#0e7490',
  '#4d7c0f',
  '#9f1239',
  '#1d4ed8',
];

const IDIOMA_COLOR_NONE = '#94a3b8';

export interface IdiomaBadgeColors {
  text: string;
  background: string;
  border: string;
  dot: string;
}

/** Paleta del tag con texto oscuro sobre fondo pastel (contraste AA). */
const SERVICE_ORDER_IDIOMA_BADGE_COLORS: Record<ServiceOrderIdioma, IdiomaBadgeColors> = {
  'ESPAÑOL': { text: '#a16207', background: '#fef9c3', border: '#fde68a', dot: '#eab308' },
  'INGLÉS': { text: '#0369a1', background: '#e0f2fe', border: '#bae6fd', dot: '#0991ea' },
  'ITALIANO': { text: '#15803d', background: '#dcfce7', border: '#bbf7d0', dot: '#16a34a' },
  'FRANCÉS': { text: '#be185d', background: '#fce7f3', border: '#fbcfe8', dot: '#db2777' },
  'ALEMÁN': { text: '#6d28d9', background: '#ede9fe', border: '#ddd6fe', dot: '#7c3aed' },
  'JAPONÉS': { text: '#b91c1c', background: '#fee2e2', border: '#fecaca', dot: '#ef4444' },
  'CHINO': { text: '#334155', background: '#e2e8f0', border: '#cbd5e1', dot: '#475569' },
};

const SERVICE_ORDER_IDIOMA_BADGE_COLORS_DARK: Record<ServiceOrderIdioma, IdiomaBadgeColors> = {
  'ESPAÑOL': { text: '#fde68a', background: 'rgba(234,179,8,0.16)', border: 'rgba(234,179,8,0.38)', dot: '#facc15' },
  'INGLÉS': { text: '#bae6fd', background: 'rgba(9,145,234,0.20)', border: 'rgba(9,145,234,0.45)', dot: '#38bdf8' },
  'ITALIANO': { text: '#bbf7d0', background: 'rgba(22,163,74,0.20)', border: 'rgba(22,163,74,0.45)', dot: '#4ade80' },
  'FRANCÉS': { text: '#fbcfe8', background: 'rgba(219,39,119,0.20)', border: 'rgba(219,39,119,0.45)', dot: '#f472b6' },
  'ALEMÁN': { text: '#ddd6fe', background: 'rgba(124,58,237,0.22)', border: 'rgba(124,58,237,0.45)', dot: '#a78bfa' },
  'JAPONÉS': { text: '#fecaca', background: 'rgba(239,68,68,0.20)', border: 'rgba(239,68,68,0.45)', dot: '#f87171' },
  'CHINO': { text: '#e2e8f0', background: 'rgba(71,85,105,0.35)', border: 'rgba(148,163,184,0.35)', dot: '#cbd5e1' },
};

const CUSTOM_IDIOMA_BADGE_COLORS: IdiomaBadgeColors[] = [
  { text: '#0f766e', background: '#ccfbf1', border: '#99f6e4', dot: '#0f766e' },
  { text: '#b45309', background: '#fef3c7', border: '#fde68a', dot: '#d97706' },
  { text: '#be123c', background: '#ffe4e6', border: '#fecdd3', dot: '#e11d48' },
  { text: '#4338ca', background: '#e0e7ff', border: '#c7d2fe', dot: '#4f46e5' },
  { text: '#0e7490', background: '#cffafe', border: '#a5f3fc', dot: '#0891b2' },
  { text: '#4d7c0f', background: '#ecfccb', border: '#d9f99d', dot: '#65a30d' },
  { text: '#9f1239', background: '#ffe4e6', border: '#fecdd3', dot: '#be123c' },
  { text: '#1d4ed8', background: '#dbeafe', border: '#bfdbfe', dot: '#2563eb' },
];

const CUSTOM_IDIOMA_BADGE_COLORS_DARK: IdiomaBadgeColors[] = [
  { text: '#99f6e4', background: 'rgba(13,148,136,0.22)', border: 'rgba(45,212,191,0.40)', dot: '#2dd4bf' },
  { text: '#fde68a', background: 'rgba(217,119,6,0.22)', border: 'rgba(251,191,36,0.40)', dot: '#fbbf24' },
  { text: '#fecdd3', background: 'rgba(225,29,72,0.22)', border: 'rgba(251,113,133,0.40)', dot: '#fb7185' },
  { text: '#c7d2fe', background: 'rgba(79,70,229,0.24)', border: 'rgba(129,140,248,0.42)', dot: '#818cf8' },
  { text: '#a5f3fc', background: 'rgba(8,145,178,0.22)', border: 'rgba(34,211,238,0.40)', dot: '#22d3ee' },
  { text: '#d9f99d', background: 'rgba(101,163,13,0.22)', border: 'rgba(163,230,53,0.40)', dot: '#a3e635' },
  { text: '#fecdd3', background: 'rgba(190,18,60,0.22)', border: 'rgba(251,113,133,0.40)', dot: '#fb7185' },
  { text: '#bfdbfe', background: 'rgba(37,99,235,0.22)', border: 'rgba(96,165,250,0.40)', dot: '#60a5fa' },
];

const NONE_IDIOMA_BADGE_COLORS: IdiomaBadgeColors = {
  text: '#475569',
  background: '#f1f5f9',
  border: '#e2e8f0',
  dot: '#94a3b8',
};

const NONE_IDIOMA_BADGE_COLORS_DARK: IdiomaBadgeColors = {
  text: '#cbd5e1',
  background: 'rgba(100,116,139,0.22)',
  border: 'rgba(148,163,184,0.35)',
  dot: '#94a3b8',
};

function hashIdioma(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Clave de comparación: mayúsculas, sin acentos y con espacios colapsados.
 * No elimina signos para no perder información al mostrar; para buscar alias
 * se usa `aliasKey`.
 */
export function normalizeIdioma(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function aliasKey(raw: string): string {
  return normalizeIdioma(raw).replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trim();
}

const IDIOMA_ALIASES: Record<string, ServiceOrderIdioma> = {
  ESPANOL: 'ESPAÑOL',
  SPANISH: 'ESPAÑOL',
  CASTELLANO: 'ESPAÑOL',
  INGLES: 'INGLÉS',
  ENGLISH: 'INGLÉS',
  ITALIANO: 'ITALIANO',
  ITALIAN: 'ITALIANO',
  FRANCES: 'FRANCÉS',
  FRENCH: 'FRANCÉS',
  ALEMAN: 'ALEMÁN',
  GERMAN: 'ALEMÁN',
  DEUTSCH: 'ALEMÁN',
  JAPONES: 'JAPONÉS',
  JAPANESE: 'JAPONÉS',
  CHINO: 'CHINO',
  CHINESE: 'CHINO',
  MANDARIN: 'CHINO',
};

/** Devuelve el valor canónico (con acentos) de un idioma de la base, o null. */
export function canonicalIdioma(raw: string): ServiceOrderIdioma | null {
  return IDIOMA_ALIASES[aliasKey(raw)] ?? null;
}

export function isKnownIdioma(raw: string | null | undefined): boolean {
  return canonicalIdioma(raw ?? '') !== null;
}

/** Valor a guardar cuando el Excel trae un idioma: canónico si existe, raw si no. */
export function detectedIdiomaValue(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return canonicalIdioma(trimmed) ?? trimmed;
}

/** Texto para la app: etiqueta con acentos o el nombre personalizado tal cual. */
export function idiomaLabel(value: string | null | undefined): string {
  const trimmed = (value || '').trim();
  if (!trimmed || trimmed === IDIOMA_NONE) return '—';
  const canonical = canonicalIdioma(trimmed);
  if (canonical) return SERVICE_ORDER_IDIOMA_LABELS[canonical];
  return titleCaseIdioma(trimmed);
}

function titleCaseIdioma(value: string): string {
  return value
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_match, separator: string, letter: string) => separator + letter.toUpperCase());
}

/** Texto para la orden impresa: MAYÚSCULAS, sin tag ni color. */
export function idiomaPlain(value: string | null | undefined): string {
  return idiomaLabel(value).toUpperCase();
}

/** Color hexadecimal del punto (base) para el tag. */
export function idiomaColor(value: string | null | undefined): string {
  const trimmed = (value || '').trim();
  if (!trimmed || trimmed === IDIOMA_NONE) return IDIOMA_COLOR_NONE;

  const canonical = canonicalIdioma(trimmed);
  if (canonical) return SERVICE_ORDER_IDIOMA_COLORS[canonical];

  return CUSTOM_IDIOMA_COLORS[hashIdioma(trimmed) % CUSTOM_IDIOMA_COLORS.length];
}

/** Par texto/fondo/borde/punto del tag, con contraste AA en claro y oscuro. */
export function idiomaBadgeColors(
  value: string | null | undefined,
  dark = false
): IdiomaBadgeColors {
  const trimmed = (value || '').trim();
  if (!trimmed || trimmed === IDIOMA_NONE) {
    return dark ? NONE_IDIOMA_BADGE_COLORS_DARK : NONE_IDIOMA_BADGE_COLORS;
  }

  const canonical = canonicalIdioma(trimmed);
  if (canonical) {
    return (dark ? SERVICE_ORDER_IDIOMA_BADGE_COLORS_DARK : SERVICE_ORDER_IDIOMA_BADGE_COLORS)[canonical];
  }

  const index = hashIdioma(trimmed) % CUSTOM_IDIOMA_BADGE_COLORS.length;
  return (dark ? CUSTOM_IDIOMA_BADGE_COLORS_DARK : CUSTOM_IDIOMA_BADGE_COLORS)[index];
}

/** Detecta la etiqueta "IDIOMA" del archivo madre, tolerando "IDIOMA:". */
export function isIdiomaLabel(raw: string): boolean {
  return aliasKey(raw) === 'IDIOMA';
}

/** Opciones del selector para los 7 idiomas base. */
export function getBuiltinIdiomaOptions(): Array<{
  value: string;
  label: string;
  color: string;
}> {
  return SERVICE_ORDER_IDIOMAS.map((value) => ({
    value,
    label: SERVICE_ORDER_IDIOMA_LABELS[value],
    color: SERVICE_ORDER_IDIOMA_COLORS[value],
  }));
}
