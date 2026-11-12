import { utils } from 'xlsx';

export type ExcelFillMatrix = boolean[][];

interface CellStyleLike {
  s?: {
    patternType?: string;
    fgColor?: { rgb?: string; theme?: number; tint?: number };
  };
}

/**
 * Detecta el verde claro que el archivo madre usa para programas de campers
 * o de Uyuni. Se exige que el verde domine sobre rojo y azul y que el color
 * sea claro, para no confundirlo con verdes oscuros.
 */
export function isLightGreenCell(cell: unknown): boolean {
  const style = (cell as CellStyleLike)?.s;
  if (!style || style.patternType !== 'solid') return false;

  const rgb = style.fgColor?.rgb;
  if (!rgb) return false;

  const hex = String(rgb).replace(/^#/, '').slice(-6);
  if (!/^[0-9A-F]{6}$/i.test(hex)) return false;

  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;

  return luminance >= 140 && green >= red + 10 && green >= blue + 10;
}

/**
 * Construye una matriz booleana alineada con el `excelData` que devuelve
 * `sheet_to_json` (misma fila/columna relativa al rango usado).
 */
export function buildLightGreenMatrix(worksheet: unknown): ExcelFillMatrix {
  const ws = worksheet as { '!ref'?: string; [address: string]: unknown };
  if (!ws?.['!ref']) return [];

  const range = utils.decode_range(ws['!ref']);
  const matrix: ExcelFillMatrix = [];

  for (let row = 0; row <= range.e.r - range.s.r; row++) {
    const rowValues: boolean[] = [];
    for (let col = 0; col <= range.e.c - range.s.c; col++) {
      const address = utils.encode_cell({ r: range.s.r + row, c: range.s.c + col });
      rowValues[col] = isLightGreenCell(ws[address]);
    }
    matrix[row] = rowValues;
  }

  return matrix;
}
