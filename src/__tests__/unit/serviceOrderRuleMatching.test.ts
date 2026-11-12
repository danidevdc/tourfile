import { describe, expect, it } from 'vitest';
import type { ServiceOrderRule } from '@/lib/serviceOrderRuleService';
import {
  findNearRuleMatch,
  findRuleMatches,
  getRuleKeywords,
  looksLikeServiceLine,
  normalizeRuleText,
  suggestKeywordFromLine,
} from '@/lib/serviceOrderRuleMatching';

const rule = (keyword: string, id = 'rule'): ServiceOrderRule => ({
  id,
  keyword,
  activity: 'ACTIVIDAD',
  isActive: true,
  order: 1,
});

describe('normalizeRuleText', () => {
  it('ignora acentos, prefijo numérico, guiones y signos', () => {
    expect(normalizeRuleText('30-CT-City Tour and Cable Car - PM-')).toBe(
      'CT CITY TOUR AND CABLE CAR PM'
    );
    expect(normalizeRuleText('Hito Cajón / Uyuni')).toBe('HITO CAJON / UYUNI');
  });
});

describe('getRuleKeywords', () => {
  it('separa variantes con |', () => {
    expect(getRuleKeywords(rule('A|B | C'))).toEqual(['A', 'B', 'C']);
  });
});

describe('findRuleMatches', () => {
  it('no matchea una línea PM con una regla AM', () => {
    expect(
      findRuleMatches('30-CT-City Tour and Cable Car - PM-', [
        rule('CT-City Tour and Cable Car - AM-'),
      ])
    ).toHaveLength(0);
  });

  it('matchea cuando la regla incluye la variante PM', () => {
    const matches = findRuleMatches('30-CT-City Tour and Cable Car - PM-', [
      rule('CT-City Tour and Cable Car - AM-|CT-City Tour and Cable Car - PM-'),
    ]);
    expect(matches).toHaveLength(1);
    expect(matches[0].keyword).toBe('CT-City Tour and Cable Car - PM-');
  });

  it('prefiere la palabra clave más larga y específica', () => {
    const matches = findRuleMatches('10-CT-City Tour and Cable Car', [
      rule('CITY TOUR', 'generic'),
      rule('CT-City Tour and Cable Car', 'specific'),
    ]);
    expect(matches.map((match) => match.rule.id)).toEqual(['specific', 'generic']);
  });

  it('ignora reglas inactivas', () => {
    const inactive = { ...rule('CITY TOUR'), isActive: false };
    expect(findRuleMatches('10-CT-City Tour', [inactive])).toHaveLength(0);
  });
});

describe('findNearRuleMatch', () => {
  it('detecta una regla AM como casi coincidencia de una línea PM', () => {
    const near = findNearRuleMatch('30-CT-City Tour and Cable Car - PM-', [
      rule('CT-City Tour and Cable Car - AM-'),
    ]);
    expect(near).not.toBeNull();
    expect(near?.keyword).toBe('CT-City Tour and Cable Car - AM-');
    expect(near?.difference).toContain('AM');
    expect(near?.difference).toContain('PM');
    expect(near?.variantSafe).toBe(true);
  });

  it('no inventa una casi coincidencia con un servicio distinto', () => {
    expect(
      findNearRuleMatch('10-Crillon Tours Campers-4D/3N', [
        rule('CT-City Tour and Cable Car - AM-'),
      ])
    ).toBeNull();
  });

  it('detecta una regla parecida con pocas letras de diferencia', () => {
    const near = findNearRuleMatch('10-CT-City Tour and Cable Car - PN-', [
      rule('CT-City Tour and Cable Car - PM-'),
    ]);
    expect(near).not.toBeNull();
    expect(near?.variantSafe).toBe(true);
  });

  it('no confunde un destino distinto con una variante menor', () => {
    const near = findNearRuleMatch('12-Arcobaleno-Private transfer Puno/Kasani-', [
      rule('Arcobaleno-Private transfer Puno/Desaguadero-'),
    ]);
    expect(near).toBeNull();
  });
});

describe('looksLikeServiceLine', () => {
  it('reconoce líneas con prefijo numérico', () => {
    expect(looksLikeServiceLine('30-CT-City Tour and Cable Car - PM-')).toBe(true);
    expect(looksLikeServiceLine('10-Crillon Tours Campers')).toBe(true);
  });

  it('no trata las notas como servicios', () => {
    expect(looksLikeServiceLine('TIENE LETRERO')).toBe(false);
    expect(looksLikeServiceLine('PAX VIP')).toBe(false);
  });
});

describe('suggestKeywordFromLine', () => {
  it('corta en el guion separado por espacios', () => {
    expect(suggestKeywordFromLine('30-CT-City Tour and Cable Car - PM-')).toBe(
      'CT-City Tour and Cable Car'
    );
  });

  it('quita el código de producto del final de la primera frase', () => {
    expect(
      suggestKeywordFromLine('10-Crillon Tours Campers-4D/3N (ADV-375N) Camper Program')
    ).toBe('Crillon Tours Campers');
  });

  it('no corta en un guion lejano cuando la línea es larga', () => {
    const line =
      '10-Crillon Tours Campers-4D/3N (ADV-375N) Camper Program Hito Cajon/Uyuni OPERADOR CHILENO CONTACTO EN HITO CAJON - PAX MUY IMPORTANTES';
    expect(suggestKeywordFromLine(line)).toBe('Crillon Tours Campers');
  });

  it('corta el detalle después del nombre del servicio', () => {
    expect(suggestKeywordFromLine('30-Crillon Tours Campers-Hito Cajón/L.Mayores/A.Piedra-')).toBe(
      'Crillon Tours Campers'
    );
    expect(suggestKeywordFromLine('25-Casa Grande Hotel-King Deluxe Room-')).toBe(
      'Casa Grande Hotel'
    );
  });

  it('devuelve el texto limpio cuando no hay prefijo numérico', () => {
    expect(suggestKeywordFromLine('TIENE LETRERO')).toBe('TIENE LETRERO');
  });
});
