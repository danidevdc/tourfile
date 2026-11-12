import { describe, expect, it } from 'vitest';
import {
  IDIOMA_NONE,
  SERVICE_ORDER_IDIOMAS,
  SERVICE_ORDER_IDIOMA_COLORS,
  SERVICE_ORDER_IDIOMA_LABELS,
  canonicalIdioma,
  detectedIdiomaValue,
  getBuiltinIdiomaOptions,
  idiomaBadgeColors,
  idiomaColor,
  idiomaLabel,
  idiomaPlain,
  isIdiomaLabel,
  isKnownIdioma,
  normalizeIdioma,
} from '@/lib/idioma';

describe('idioma helpers', () => {
  it('normaliza mayúsculas, acentos y espacios', () => {
    expect(normalizeIdioma('  inglés  ')).toBe('INGLES');
    expect(normalizeIdioma('Español')).toBe('ESPANOL');
    expect(normalizeIdioma('Alemán')).toBe('ALEMAN');
  });

  it('reconoce alias y variantes', () => {
    expect(canonicalIdioma('Ingles')).toBe('INGLÉS');
    expect(canonicalIdioma('INGLÉS')).toBe('INGLÉS');
    expect(canonicalIdioma('English')).toBe('INGLÉS');
    expect(canonicalIdioma('Español')).toBe('ESPAÑOL');
    expect(canonicalIdioma('Spanish')).toBe('ESPAÑOL');
    expect(canonicalIdioma('Francés')).toBe('FRANCÉS');
    expect(canonicalIdioma('German')).toBe('ALEMÁN');
    expect(canonicalIdioma('Japanese')).toBe('JAPONÉS');
    expect(canonicalIdioma('Mandarín')).toBe('CHINO');
  });

  it('devuelve null para idiomas desconocidos', () => {
    expect(canonicalIdioma('Portugués')).toBeNull();
    expect(isKnownIdioma('Portugués')).toBe(false);
    expect(isKnownIdioma('Inglés')).toBe(true);
  });

  it('detectedIdiomaValue conserva el valor crudo si no es conocido', () => {
    expect(detectedIdiomaValue('Ingles')).toBe('INGLÉS');
    expect(detectedIdiomaValue('Portugués')).toBe('Portugués');
    expect(detectedIdiomaValue('   ')).toBe('');
  });

  it('formatea etiquetas, texto plano y colores', () => {
    expect(idiomaLabel('INGLÉS')).toBe('Inglés');
    expect(idiomaLabel('Portugués')).toBe('Portugués');
    expect(idiomaLabel('')).toBe('—');
    expect(idiomaLabel(IDIOMA_NONE)).toBe('—');

    expect(idiomaPlain('INGLÉS')).toBe('INGLÉS');
    expect(idiomaPlain('Portugués')).toBe('PORTUGUÉS');
    expect(idiomaPlain(IDIOMA_NONE)).toBe('—');

    expect(idiomaColor('INGLÉS')).toBe(SERVICE_ORDER_IDIOMA_COLORS['INGLÉS']);
    expect(idiomaColor('Portugués')).toMatch(/^#[0-9a-f]{6}$/i);
    expect(idiomaColor(IDIOMA_NONE)).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('usa una paleta oscura para los tags en modo nocturno', () => {
    const light = idiomaBadgeColors('INGLÉS');
    const dark = idiomaBadgeColors('INGLÉS', true);
    expect(dark).not.toEqual(light);
    expect(dark.text).toBe('#bae6fd');
    expect(dark.background).toMatch(/^rgba\(/);
    expect(idiomaBadgeColors('Portugués', true).background).toMatch(/^rgba\(/);
    expect(idiomaBadgeColors(IDIOMA_NONE, true).background).toMatch(/^rgba\(/);
  });

  it('detecta la etiqueta IDIOMA con dos puntos o espacios', () => {
    expect(isIdiomaLabel('IDIOMA')).toBe(true);
    expect(isIdiomaLabel('Idioma:')).toBe(true);
    expect(isIdiomaLabel(' IDIOMA ')).toBe(true);
    expect(isIdiomaLabel('GUIA')).toBe(false);
  });

  it('expone los 7 idiomas base con etiqueta y color', () => {
    expect(SERVICE_ORDER_IDIOMAS).toHaveLength(7);
    const options = getBuiltinIdiomaOptions();
    expect(options).toHaveLength(7);
    options.forEach((option) => {
      expect(option.label).toBe(SERVICE_ORDER_IDIOMA_LABELS[option.value as keyof typeof SERVICE_ORDER_IDIOMA_LABELS]);
      expect(option.color).toBe(SERVICE_ORDER_IDIOMA_COLORS[option.value as keyof typeof SERVICE_ORDER_IDIOMA_COLORS]);
    });
  });
});
