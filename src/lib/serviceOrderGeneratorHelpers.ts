import { parse } from 'date-fns';
import type { Hotel, ServiceItem } from '@/lib/serviceOrderService';
import { canonicalIdioma, detectedIdiomaValue, isIdiomaLabel } from '@/lib/idioma';

export type ExcelCell = string | number | boolean | null | undefined;
export type ExcelMatrix = ExcelCell[][];

export type FileSearchResult =
  | {
      found: true;
      ambiguous: false;
      /** Real file number from the Excel, only set when matched by numeric suffix. */
      realFileNumber: string | null;
      fileColumnIndex: number;
      groupName: string;
      pax: string;
      hotelName: string;
      /** Idioma detectado en la cabecera del archivo madre ('' si no hay). */
      idioma: string;
    }
  | {
      found: false;
      ambiguous: true;
      distinctValues: string[];
    }
  | {
      found: false;
      ambiguous: false;
    };

/** Descarta valores que claramente no son un idioma (números, fechas, etc.). */
function isPlausibleIdioma(value: string): boolean {
  const text = value.trim();
  if (!text) return false;
  if (/^\d+([.,]\d+)?$/.test(text)) return false;
  if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(text)) return false;
  return /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s'-]{1,30}$/.test(text);
}

/** Etiquetas de la cabecera del archivo madre que no son un idioma. */
function isHeaderLike(value: string): boolean {
  const key = value
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (key === 'IDIOMA' || key === 'GUIA' || key === 'FILE' || key === 'REF' ||
      key === 'PAX' || key === 'HOTEL' || key === 'CLIENTE' ||
      key === 'RECEPTIVO' || key === 'N PAX' || key === 'N DE FILE') {
    return true;
  }
  return key.startsWith('FECHA ');
}

/**
 * Busca el idioma en la cabecera del archivo madre.
 *
 * Estrategia, de más a menos específica:
 * 1. Localizar la etiqueta "IDIOMA" en las primeras 30 filas y leer el valor a
 *    su derecha, dos columnas a la derecha, debajo, o en la columna del file.
 * 2. Si no hay etiqueta, buscar en la columna del file un valor que sea un
 *    idioma conocido.
 *
 * Devuelve el valor canónico (ej. "INGLÉS") para idiomas de la base, o el texto
 * crudo (ej. "Portugués") para idiomas desconocidos.
 */
export function extractIdiomaFromExcelData(
  excelData: ExcelMatrix,
  fileColumnIndex: number
): string {
  if (!excelData?.length || fileColumnIndex < 0) return '';

  const maxRows = Math.min(excelData.length, 30);

  for (let i = 0; i < maxRows; i++) {
    const row = excelData[i];
    if (!row) continue;

    for (let j = 0; j < row.length; j++) {
      const cell = row[j];
      if (cell === null || cell === undefined) continue;
      if (!isIdiomaLabel(String(cell))) continue;

      // La columna del propio file es la fuente segura. En un bloque con varios
      // files, las celdas a la derecha de "IDIOMA" pueden pertenecer a otro file.
      const candidates = [
        row[fileColumnIndex],
        excelData[i + 1]?.[fileColumnIndex],
      ];

      // Si la etiqueta está en la misma columna que el file (cabecera de un
      // solo file), el valor suele estar a su derecha. No se usa este atajo
      // cuando la etiqueta y el file están en columnas distintas.
      if (fileColumnIndex === j) {
        candidates.push(row[j + 1], row[j + 2]);
      }

      for (const candidate of candidates) {
        if (candidate === null || candidate === undefined) continue;
        const text = String(candidate).trim();
        if (!text || isHeaderLike(text)) continue;
        if (!isPlausibleIdioma(text)) continue;
        return detectedIdiomaValue(text);
      }
    }
  }

  // Sin etiqueta: algunos archivos traen el idioma como un valor suelto en la
  // columna del file. Solo se acepta si coincide con un idioma conocido.
  for (let i = 0; i < maxRows; i++) {
    const cell = excelData[i]?.[fileColumnIndex];
    if (cell === null || cell === undefined) continue;
    const text = String(cell).trim();
    if (text && canonicalIdioma(text)) return detectedIdiomaValue(text);
  }

  return '';
}

/**
 * Searches for a file number inside a raw Excel matrix, then extracts the
 * group name, PAX count, and hotel name from the same column.
 *
 * Pure — no state, no I/O. Mirrors the logic that used to live inline in
 * ServiceOrderGeneratorSheet's handleSearchFile.
 */
export function findFileInExcelData(
  excelData: ExcelMatrix,
  fileNumberInput: string,
  hotels: Hotel[]
): FileSearchResult {
  const fileNumberToSearch = fileNumberInput.trim().toUpperCase();
  // Si el usuario escribió solo dígitos (sin el prefijo, ej. "109860" en vez de
  // "CTFI109860"), se busca por sufijo numérico. Solo se acepta si es
  // inequívoco: distintos files pueden compartir el mismo número con
  // prefijos distintos, así que un match ambiguo no se resuelve solo.
  const isDigitsOnlySearch = /^\d+$/.test(fileNumberToSearch);

  const numCols = excelData.reduce((max, row) => Math.max(max, row ? row.length : 0), 0);

  let found = false;
  let fileColumnIndex = -1;
  let rowIdxWhereFileNumberFound = -1;

  for (let j = 0; j < numCols; j++) {
    for (let i = 0; i < excelData.length; i++) {
      if (excelData[i] && excelData[i][j] && String(excelData[i][j]).trim().toUpperCase() === fileNumberToSearch) {
        found = true; fileColumnIndex = j; rowIdxWhereFileNumberFound = i; break;
      }
    }
    if (found) break;
  }

  let realFileNumber: string | null = null;

  if (!found && isDigitsOnlySearch) {
    const suffixMatches: { row: number; col: number; value: string }[] = [];
    for (let j = 0; j < numCols; j++) {
      for (let i = 0; i < excelData.length; i++) {
        const cellValue = excelData[i] && excelData[i][j];
        if (cellValue !== undefined && cellValue !== null) {
          const cellText = String(cellValue).trim().toUpperCase();
          if (cellText.endsWith(fileNumberToSearch) && /^[A-Z]*\d+$/.test(cellText)) {
            suffixMatches.push({ row: i, col: j, value: cellText });
          }
        }
      }
    }

    const distinctValues = new Set(suffixMatches.map(m => m.value));
    if (distinctValues.size === 1) {
      fileColumnIndex = suffixMatches[0].col;
      rowIdxWhereFileNumberFound = suffixMatches[0].row;
      realFileNumber = suffixMatches[0].value;
      found = true;
    } else if (distinctValues.size > 1) {
      return { found: false, ambiguous: true, distinctValues: Array.from(distinctValues) };
    }
  }

  if (!found) {
    return { found: false, ambiguous: false };
  }

  const groupName = String(excelData[rowIdxWhereFileNumberFound + 1]?.[fileColumnIndex] || "No encontrado").toUpperCase();

  let pax = "N/A";
  for (let i = rowIdxWhereFileNumberFound + 1; i < excelData.length && i < rowIdxWhereFileNumberFound + 10; i++) {
    const paxRaw = excelData[i]?.[fileColumnIndex];
    if (paxRaw !== null && paxRaw !== undefined) {
      const paxValue = String(paxRaw).trim();
      const paxRegex = /^\d{1,3}(\s*\+\s*\d{1,3})?$/;
      if (paxRegex.test(paxValue)) { pax = paxValue; break; }
    }
  }

  let hotelName = "";
  // Busca SOLO en la columna del file, acumulando todos los hoteles encontrados
  const allFoundHotels = new Set<string>();

  for (let i = 0; i < excelData.length; i++) {
    const cellText = String(excelData[i]?.[fileColumnIndex] || "").toUpperCase().trim();

    // Busca todos los hoteles de la BD en esta celda
    hotels.forEach(h => {
      if (cellText.includes(h.name.toUpperCase())) {
        allFoundHotels.add(h.name);
      }
    });
  }

  if (allFoundHotels.size > 0) {
    // Priorizar no-POSADA
    const nonPosadaHotels = Array.from(allFoundHotels).filter(h => h.toUpperCase() !== 'POSADA');
    const hotelsToPick = nonPosadaHotels.length > 0 ? nonPosadaHotels : Array.from(allFoundHotels);

    // Entre los hoteles a seleccionar, escoger el más largo (más específico)
    hotelName = hotelsToPick.sort((a, b) => b.length - a.length)[0];
  }

  return {
    found: true,
    ambiguous: false,
    realFileNumber,
    fileColumnIndex,
    groupName,
    pax,
    hotelName,
    idioma: extractIdiomaFromExcelData(excelData, fileColumnIndex),
  };
}

/**
 * Sorts service items by date, then by time (items without a time sort last).
 *
 * Pure — mirrors sortServiceItems from ServiceOrderGeneratorSheet.
 */
export function sortServiceItems(items: ServiceItem[]): ServiceItem[] {
  return [...items].sort((a, b) => {
    try {
      const dateA = a.fecha ? parse(a.fecha, "dd/MM/yyyy", new Date()).getTime() : 0;
      const dateB = b.fecha ? parse(b.fecha, "dd/MM/yyyy", new Date()).getTime() : 0;
      if (dateA !== dateB) return dateA - dateB;
    } catch { /* invalid date format, fall through to time comparison */ }

    const hasTimeA = a.hora && a.hora.trim() !== '';
    const hasTimeB = b.hora && b.hora.trim() !== '';

    if (hasTimeA && !hasTimeB) return -1;
    if (!hasTimeA && hasTimeB) return 1;
    if (hasTimeA && hasTimeB) return a.hora.localeCompare(b.hora);
    return 0;
  });
}
