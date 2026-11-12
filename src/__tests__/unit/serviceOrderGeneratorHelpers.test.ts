import { describe, it, expect } from 'vitest';
import { extractIdiomaFromExcelData, findFileInExcelData, sortServiceItems, type ExcelCell, type ExcelMatrix } from '@/lib/serviceOrderGeneratorHelpers';
import type { Hotel } from '@/lib/serviceOrderService';
import type { ServiceItem } from '@/lib/serviceOrderService';

describe('findFileInExcelData', () => {
  const hotels: Hotel[] = [
    { id: '1', name: 'POSADA' },
    { id: '2', name: 'HOTEL LAS OLAS' },
  ];

  it('finds an exact file number match and extracts group/pax/hotel', () => {
    const excelData: ExcelMatrix = [
      ['CTFI109860'],
      ['GRUPO PEREZ'],
      ['10'],
      ['HOTEL LAS OLAS'],
    ];
    const result = findFileInExcelData(excelData, 'CTFI109860', hotels);
    expect(result.found).toBe(true);
    if (result.found) {
      expect(result.ambiguous).toBe(false);
      expect(result.realFileNumber).toBeNull();
      expect(result.groupName).toBe('GRUPO PEREZ');
      expect(result.pax).toBe('10');
      expect(result.hotelName).toBe('HOTEL LAS OLAS');
    }
  });

  it('returns not-found when the file number does not exist', () => {
    const excelData: ExcelMatrix = [['CTFI999999'], ['GRUPO X']];
    const result = findFileInExcelData(excelData, 'CTFI000000', hotels);
    expect(result.found).toBe(false);
    expect(result.ambiguous).toBe(false);
  });

  it('resolves a digits-only search by unique numeric suffix', () => {
    const excelData: ExcelMatrix = [
      ['CTFI109860'],
      ['GRUPO SUFIJO'],
      ['5'],
    ];
    const result = findFileInExcelData(excelData, '109860', hotels);
    expect(result.found).toBe(true);
    if (result.found) {
      expect(result.realFileNumber).toBe('CTFI109860');
      expect(result.groupName).toBe('GRUPO SUFIJO');
    }
  });

  it('flags an ambiguous digits-only search matching multiple prefixes', () => {
    const excelData: ExcelMatrix = [
      ['CTFI109860', 'CTFO109860'],
      ['GRUPO A', 'GRUPO B'],
    ];
    const result = findFileInExcelData(excelData, '109860', hotels);
    expect(result.found).toBe(false);
    expect(result.ambiguous).toBe(true);
    if (result.ambiguous) {
      expect(result.distinctValues.sort()).toEqual(['CTFI109860', 'CTFO109860']);
    }
  });

  it('extracts PAX with the "N + M" format', () => {
    const excelData: ExcelMatrix = [
      ['CTFI1'],
      ['GRUPO'],
      ['10 + 2'],
    ];
    const result = findFileInExcelData(excelData, 'CTFI1', hotels);
    expect(result.found).toBe(true);
    if (result.found) expect(result.pax).toBe('10 + 2');
  });

  it('defaults PAX to "N/A" when no valid pax cell is found within the search window', () => {
    const excelData: ExcelMatrix = [
      ['CTFI1'],
      ['GRUPO'],
      ['not a number'],
    ];
    const result = findFileInExcelData(excelData, 'CTFI1', hotels);
    expect(result.found).toBe(true);
    if (result.found) expect(result.pax).toBe('N/A');
  });

  it('prefers a non-POSADA hotel when both appear in the same column', () => {
    const excelData: ExcelMatrix = [
      ['CTFI1'],
      ['POSADA / HOTEL LAS OLAS'],
    ];
    const result = findFileInExcelData(excelData, 'CTFI1', hotels);
    expect(result.found).toBe(true);
    if (result.found) expect(result.hotelName).toBe('HOTEL LAS OLAS');
  });

  it('falls back to POSADA when it is the only hotel match', () => {
    const excelData: ExcelMatrix = [
      ['CTFI1'],
      ['ESTADIA EN POSADA'],
    ];
    const result = findFileInExcelData(excelData, 'CTFI1', hotels);
    expect(result.found).toBe(true);
    if (result.found) expect(result.hotelName).toBe('POSADA');
  });

  it('leaves hotelName empty when no known hotel appears in the column', () => {
    const excelData: ExcelMatrix = [['CTFI1'], ['SIN HOTEL AQUI']];
    const result = findFileInExcelData(excelData, 'CTFI1', hotels);
    expect(result.found).toBe(true);
    if (result.found) expect(result.hotelName).toBe('');
  });
});

describe('extractIdiomaFromExcelData', () => {
  it('lee IDIOMA de la cabecera y lo normaliza a su valor canónico', () => {
    const excelData: ExcelMatrix = [
      [null, 'N° DE FILE', 'CTFI1'],
      [null, 'REFERENCIA', 'GRUPO'],
      [null, 'GUIA', 'ANA'],
      [null, 'IDIOMA', 'Ingles'],
    ];
    expect(extractIdiomaFromExcelData(excelData, 2)).toBe('INGLÉS');
  });

  it('acepta la etiqueta con dos puntos y el valor debajo', () => {
    const excelData: ExcelMatrix = [
      ['CTFI1'],
      ['IDIOMA:'],
      ['Alemán'],
    ];
    expect(extractIdiomaFromExcelData(excelData, 0)).toBe('ALEMÁN');
  });

  it('devuelve el texto crudo cuando el idioma no está en la base', () => {
    const excelData: ExcelMatrix = [
      ['CTFI1'],
      ['IDIOMA', 'Portugués'],
    ];
    expect(extractIdiomaFromExcelData(excelData, 0)).toBe('Portugués');
  });

  it('encuentra un idioma conocido en la columna del file aunque no haya etiqueta', () => {
    const excelData: ExcelMatrix = [
      ['CTFI1'],
      ['GRUPO'],
      ['Ingles'],
    ];
    expect(extractIdiomaFromExcelData(excelData, 0)).toBe('INGLÉS');
  });

  it('elige el idioma de la columna del file cuando hay varios files en el mismo bloque', () => {
    const excelData: ExcelMatrix = [
      ['N° DE FILE', null, 'CTFI1', 'CTFI2'],
      ['REFERENCIA', null, 'GRUPO 1', 'GRUPO 2'],
      ['GUIA', null, 'ANA', 'LUIS'],
      ['IDIOMA', null, 'Inglés', 'Alemán'],
    ];
    expect(extractIdiomaFromExcelData(excelData, 2)).toBe('INGLÉS');
    expect(extractIdiomaFromExcelData(excelData, 3)).toBe('ALEMÁN');
  });

  it('prioriza un idioma personalizado del propio file sobre el de otro file', () => {
    const excelData: ExcelMatrix = [
      ['N° DE FILE', null, 'CTFI1', 'CTFI2'],
      ['REFERENCIA', null, 'GRUPO 1', 'GRUPO 2'],
      ['IDIOMA', null, 'Inglés', 'Portugués'],
    ];
    expect(extractIdiomaFromExcelData(excelData, 3)).toBe('Portugués');
  });

  it('no hereda el idioma de otro file cuando la celda propia está vacía', () => {
    const excelData: ExcelMatrix = [
      ['N° DE FILE', null, 'CTFI1', 'CTFI2'],
      ['REFERENCIA', null, 'GRUPO 1', 'GRUPO 2'],
      ['IDIOMA', null, 'Inglés', ''],
    ];
    expect(extractIdiomaFromExcelData(excelData, 3)).toBe('');
  });

  it('no confunde una fecha ni otra etiqueta con el idioma', () => {
    const excelData: ExcelMatrix = [
      ['CTFI1'],
      ['IDIOMA', '03/11/2026'],
      ['GUIA', 'ANA'],
    ];
    expect(extractIdiomaFromExcelData(excelData, 0)).toBe('');
  });

  it('devuelve vacío cuando no hay ningún dato de idioma', () => {
    const excelData: ExcelMatrix = [['CTFI1'], ['GRUPO'], ['10']];
    expect(extractIdiomaFromExcelData(excelData, 0)).toBe('');
  });
});

describe('findFileInExcelData con idioma', () => {
  const hotels: Hotel[] = [{ id: '1', name: 'ATIX' }];

  it('incluye el idioma detectado en el resultado de la búsqueda', () => {
    const excelData: ExcelMatrix = [
      ['N° DE FILE', 'CTFI1'],
      ['REFERENCIA', 'GRUPO'],
      ['GUIA', 'ANA'],
      ['IDIOMA', 'Inglés'],
    ];
    const result = findFileInExcelData(excelData, 'CTFI1', hotels);
    expect(result.found).toBe(true);
    if (result.found) expect(result.idioma).toBe('INGLÉS');
  });

  it('no asigna a un file el idioma de otro file del mismo bloque', () => {
    const excelData: ExcelMatrix = [
      ['N° DE FILE', null, 'CTFI1', 'CTFI2'],
      ['REFERENCIA', null, 'GRUPO 1', 'GRUPO 2'],
      ['IDIOMA', null, 'Inglés', 'Portugués'],
    ];
    const result = findFileInExcelData(excelData, 'CTFI2', hotels);
    expect(result.found).toBe(true);
    if (result.found) expect(result.idioma).toBe('Portugués');
  });

  it('lee el idioma de un file ubicado lejos de la columna de etiquetas', () => {
    const columns = 64;
    const excelData: ExcelMatrix = Array.from({ length: 9 }, (_, row) => {
      const rowData: ExcelCell[] = new Array(columns).fill(null);
      if (row === 0) rowData[0] = 'N° DE FILE';
      if (row === 1) rowData[0] = 'REFERENCIA';
      if (row === 5) rowData[0] = 'N° PAX';
      if (row === 7) rowData[0] = 'GUIA';
      if (row === 8) rowData[0] = 'IDIOMA';
      return rowData;
    });

    // File buscado en una columna lejana (como en el archivo madre real).
    excelData[0][62] = 'CTFI105793';
    excelData[1][62] = 'GRUPO';
    excelData[5][62] = 2;
    excelData[8][62] = 'Ingles';

    // Otro file en la columna 1 con un idioma distinto: no debe ganar.
    excelData[0][1] = 'OTRO';
    excelData[8][1] = 'Alemán';

    const result = findFileInExcelData(excelData, 'CTFI105793', []);
    expect(result.found).toBe(true);
    if (result.found) {
      expect(result.idioma).toBe('INGLÉS');
      expect(result.groupName).toBe('GRUPO');
      expect(result.pax).toBe('2');
    }
  });
});

describe('sortServiceItems', () => {
  const item = (overrides: Partial<ServiceItem>): ServiceItem => ({
    fecha: '', hora: '', servicio: '', vuelo: '', guia: '', bus: '', chofer: '', observaciones: '',
    ...overrides,
  });

  it('sorts by date ascending', () => {
    const items = [
      item({ fecha: '20/01/2025', servicio: 'B' }),
      item({ fecha: '10/01/2025', servicio: 'A' }),
    ];
    const sorted = sortServiceItems(items);
    expect(sorted.map(s => s.servicio)).toEqual(['A', 'B']);
  });

  it('sorts same-date items by time ascending', () => {
    const items = [
      item({ fecha: '10/01/2025', hora: '14:00', servicio: 'PM' }),
      item({ fecha: '10/01/2025', hora: '08:00', servicio: 'AM' }),
    ];
    const sorted = sortServiceItems(items);
    expect(sorted.map(s => s.servicio)).toEqual(['AM', 'PM']);
  });

  it('places items without a time after items with a time, same date', () => {
    const items = [
      item({ fecha: '10/01/2025', hora: '', servicio: 'NO_TIME' }),
      item({ fecha: '10/01/2025', hora: '08:00', servicio: 'WITH_TIME' }),
    ];
    const sorted = sortServiceItems(items);
    expect(sorted.map(s => s.servicio)).toEqual(['WITH_TIME', 'NO_TIME']);
  });

  it('does not mutate the original array', () => {
    const items = [item({ fecha: '20/01/2025' }), item({ fecha: '10/01/2025' })];
    const original = [...items];
    sortServiceItems(items);
    expect(items).toEqual(original);
  });

  it('does not throw when given an unparsable date string (current behavior: NaN comparisons keep original relative order)', () => {
    const items = [
      item({ fecha: '10/01/2025', servicio: 'VALID' }),
      item({ fecha: 'not-a-date', servicio: 'INVALID' }),
    ];
    expect(() => sortServiceItems(items)).not.toThrow();
  });
});
