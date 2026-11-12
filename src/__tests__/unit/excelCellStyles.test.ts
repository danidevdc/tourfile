import { describe, expect, it } from 'vitest';
import { buildLightGreenMatrix, isLightGreenCell } from '@/lib/excelCellStyles';

describe('isLightGreenCell', () => {
  it('detecta el verde claro del archivo madre', () => {
    expect(isLightGreenCell({ s: { patternType: 'solid', fgColor: { rgb: '8ED973' } } })).toBe(true);
    expect(isLightGreenCell({ s: { patternType: 'solid', fgColor: { rgb: 'FFD9EAD3' } } })).toBe(true);
  });

  it('no confunde amarillo, sin relleno ni verde oscuro', () => {
    expect(isLightGreenCell({ s: { patternType: 'solid', fgColor: { rgb: 'FFF2CC' } } })).toBe(false);
    expect(isLightGreenCell({ s: { patternType: 'none' } })).toBe(false);
    expect(isLightGreenCell({ s: { patternType: 'solid', fgColor: { rgb: '00B050' } } })).toBe(false);
    expect(isLightGreenCell(null)).toBe(false);
  });
});

describe('buildLightGreenMatrix', () => {
  it('arma una matriz alineada al rango usado', () => {
    const worksheet = {
      '!ref': 'A1:B2',
      A1: { s: { patternType: 'solid', fgColor: { rgb: '8ED973' } } },
      B1: {},
      A2: {},
      B2: {},
    };
    expect(buildLightGreenMatrix(worksheet)).toEqual([
      [true, false],
      [false, false],
    ]);
  });
});
