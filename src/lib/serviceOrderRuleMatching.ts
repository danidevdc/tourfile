import type { ServiceOrderRule } from './serviceOrderRuleService';

export interface ServiceOrderRuleMatch {
  rule: ServiceOrderRule;
  /** La variante concreta de la regla que coincidió. */
  keyword: string;
}

export interface NearRuleMatch {
  rule: ServiceOrderRule;
  /** La variante de la regla que casi coincide. */
  keyword: string;
  /** Diferencia legible, ej. "la regla dice «AM» y la línea dice «PM»". */
  difference: string;
  /** true si agregar la línea como variante es seguro (solo cambia AM/PM). */
  variantSafe: boolean;
}

/**
 * Normaliza un texto del Excel o una palabra clave para compararlos:
 * mayúsculas, sin acentos, sin puntuación y sin el prefijo numérico ("30-").
 * Mantiene números y "/" porque forman parte de códigos como "4D/3N" o "LPB/CBB".
 */
export function normalizeRuleText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\d{1,3}\s+/, '')
    .trim();
}

/**
 * Una regla puede tener varias variantes separadas por "|".
 * Ej: "CT-City Tour and Cable Car - AM-|CT-City Tour and Cable Car - PM-"
 */
export function getRuleKeywords(rule: ServiceOrderRule): string[] {
  return (rule.keyword || '')
    .split('|')
    .map((keyword) => keyword.trim())
    .filter((keyword) => keyword.length > 0);
}

/** Devuelve las reglas activas que coinciden, ordenadas por especificidad. */
export function findRuleMatches(
  text: string,
  rules: ServiceOrderRule[]
): ServiceOrderRuleMatch[] {
  const normalizedText = normalizeRuleText(text);
  if (!normalizedText) return [];

  const matches = new Map<string, ServiceOrderRuleMatch>();

  for (const rule of rules) {
    if (!rule.isActive) continue;

    for (const keyword of getRuleKeywords(rule)) {
      const normalizedKeyword = normalizeRuleText(keyword);
      if (!normalizedKeyword || !normalizedText.includes(normalizedKeyword)) continue;

      const existing = matches.get(rule.id);
      const existingLength = existing ? normalizeRuleText(existing.keyword).length : -1;
      if (!existing || normalizedKeyword.length > existingLength) {
        matches.set(rule.id, { rule, keyword });
      }
    }
  }

  return Array.from(matches.values()).sort(
    (a, b) => normalizeRuleText(b.keyword).length - normalizeRuleText(a.keyword).length
  );
}

/**
 * Busca la regla existente más parecida a una línea que no coincidió.
 * Sirve para detectar casos como "la regla dice AM y la línea dice PM".
 * No devuelve coincidencias exactas (esas ya las resuelve findRuleMatches).
 */
export function findNearRuleMatch(
  text: string,
  rules: ServiceOrderRule[]
): NearRuleMatch | null {
  const lineNormalized = normalizeRuleText(text);
  if (!lineNormalized) return null;

  const lineTokens = lineNormalized.split(' ').filter(Boolean);
  if (lineTokens.length < 4) return null;

  let best: { match: NearRuleMatch; score: number } | null = null;

  for (const rule of rules) {
    if (!rule.isActive) continue;

    for (const keyword of getRuleKeywords(rule)) {
      const keywordNormalized = normalizeRuleText(keyword);
      if (!keywordNormalized || keywordNormalized === lineNormalized) continue;

      const keywordTokens = keywordNormalized.split(' ').filter(Boolean);
      let common = 0;
      while (
        common < lineTokens.length &&
        common < keywordTokens.length &&
        lineTokens[common] === keywordTokens[common]
      ) {
        common += 1;
      }

      // Muy poco en común: no es una "casi coincidencia".
      if (common < 3) continue;

      const lineDiff = lineTokens.slice(common);
      const keywordDiff = keywordTokens.slice(common);
      if (!isMinorDifference(lineDiff, keywordDiff)) continue;

      const score = common;
      if (!best || score > best.score) {
        best = {
          match: {
            rule,
            keyword,
            difference: describeDifference(lineDiff, keywordDiff),
            variantSafe: true,
          },
          score,
        };
      }
    }
  }

  return best?.match ?? null;
}

const MODALITY_TOKENS = new Set(['AM', 'PM']);

/**
 * Solo acepta diferencias menores: AM/PM o pocas letras (typos). Un cambio de
 * destino como Puno/Kasani vs Puno/Desaguadero NO es una variante menor.
 */
function isMinorDifference(lineDiff: string[], keywordDiff: string[]): boolean {
  if (lineDiff.length === 0 && keywordDiff.length === 0) return true;

  if (lineDiff.length !== keywordDiff.length) {
    const extra = lineDiff.length > keywordDiff.length ? lineDiff : keywordDiff;
    return extra.every((token) => MODALITY_TOKENS.has(token));
  }

  return lineDiff.every((token, index) => areMinorTokens(token, keywordDiff[index]));
}

function areMinorTokens(a: string, b: string): boolean {
  const left = a.replace(/[^A-Z0-9/]/g, '');
  const right = b.replace(/[^A-Z0-9/]/g, '');
  if (left === right) return true;
  if (MODALITY_TOKENS.has(left) && MODALITY_TOKENS.has(right)) return true;
  return levenshtein(left, right) <= 2;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  const current = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    current[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j++) previous[j] = current[j];
  }

  return previous[b.length];
}

function describeDifference(lineDiff: string[], keywordDiff: string[]): string {
  if (lineDiff.length === 0 && keywordDiff.length > 0) {
    return `la regla incluye «${keywordDiff.join(' ')}»`;
  }
  if (keywordDiff.length === 0 && lineDiff.length > 0) {
    return `el archivo incluye «${lineDiff.join(' ')}»`;
  }
  if (lineDiff.length > 0 && keywordDiff.length > 0) {
    return `la regla indica «${keywordDiff.join(' ')}» y el archivo indica «${lineDiff.join(' ')}»`;
  }
  return 'diferencia mínima';
}

/** Las líneas de servicio del archivo madre empiezan con un prefijo numérico ("10-", "20-"). */
export function looksLikeServiceLine(line: string): boolean {
  return /^\d{1,3}\s*[-.)]\s*\S/.test((line || '').trim());
}

/**
 * Sugiere una palabra clave corta para una línea sin regla.
 * Es una ayuda para el editor, no una verdad absoluta: el admin puede ajustarla.
 */
export function suggestKeywordFromLine(line: string): string {
  const withoutPrefix = (line || '')
    .trim()
    .replace(/^\d{1,3}\s*[-.)]\s*/, '')
    .trim();

  if (!withoutPrefix) return '';

  // "CT-City Tour and Cable Car - PM-" -> "CT-City Tour and Cable Car"
  const spacedDash = withoutPrefix.split(/\s+-\s+/)[0]?.trim();
  if (spacedDash && spacedDash !== withoutPrefix) {
    // Solo sirve si el tramo antes del guion es corto. En líneas largas con
    // una nota al final ("... - PAX MUY IMPORTANTES") no queremos toda la frase.
    const wordsBeforeDash = spacedDash.split(/\s+/).length;
    if (wordsBeforeDash <= 8) return cleanupSuggestion(spacedDash);
  }

  // "Crillon Tours Campers-4D/3N (...)" -> "Crillon Tours Campers"
  const words = withoutPrefix
    .split(/\s+/)
    .filter((word) => !/^[^A-Za-z0-9]+$/.test(word));

  const picked: string[] = [];
  for (const word of words) {
    if (picked.length >= 5) break;

    // "Crillon Tours Campers-Hito..." -> "Crillon Tours Campers"
    // "Casa Grande Hotel-King..." -> "Casa Grande Hotel"
    if (picked.length >= 2 && word.includes('-')) {
      const head = word.split('-')[0].trim();
      if (head && !/\d/.test(head) && !head.startsWith('(')) {
        picked.push(head);
        break;
      }
    }

    if (picked.length >= 2 && /\d/.test(word)) {
      const cleaned = word.replace(/-\d.*$/, '').replace(/[.,;:]+$/g, '').trim();
      if (cleaned && !/\d/.test(cleaned) && !cleaned.startsWith('(')) picked.push(cleaned);
      break;
    }

    const cleaned = word.replace(/[.,;:]+$/g, '').trim();
    if (cleaned) picked.push(cleaned);
  }

  return cleanupSuggestion(picked.join(' '));
}

function cleanupSuggestion(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/[\s,;:]+$/g, '').trim();
}
