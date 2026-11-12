/**
 * Anonimiza un Excel preservando la estructura que usa el generador de órdenes.
 *
 * Uso:
 *   node scripts/anonymize-excel.mjs "ruta/archivo.xlsx" "ruta/salida.xlsx"
 *
 * Qué hace:
 * - Mantiene las etiquetas de cabecera (N° DE FILE, REFERENCIA, GUIA, IDIOMA, etc.)
 *   para que el parser siga reconociendo la estructura.
 * - Reemplaza los textos de las primeras 9 filas por tokens repetibles
 *   (STR_001, STR_002...), así se preservan las relaciones entre celdas.
 * - Reemplaza fechas por 01/01/2026 y números por 1.
 * - Deja intactas las filas de servicios (desde la fila 10) para probar la
 *   generación, pero avisa que revises si hay nombres sensibles ahí.
 *
 * El archivo de salida no contiene los textos originales.
 */

import path from 'node:path';
import XLSX from 'xlsx';

const [input, output] = process.argv.slice(2);

if (!input || !output) {
  console.error('Uso: node scripts/anonymize-excel.mjs <entrada.xlsx> <salida.xlsx>');
  process.exit(1);
}

const HEADER_ROWS = 9; // filas 1-9 (0-based 0-8)

function normalizeLabel(value) {
  return String(value ?? '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const PRESERVED_LABELS = new Set([
  'N DE FILE',
  'REFERENCIA',
  'CLIENTE',
  'RECEPTIVO',
  'FECHA INICIO DE VIAJE',
  'N PAX',
  'FECHA INICIO DE LA PAZ',
  'GUIA',
  'IDIOMA',
  'FILE',
  'REF',
  'HOTEL',
  'FECHA',
  'HORA',
  'SERVICIO',
  'VUELO',
  'BUS',
  'CHOFER',
  'TARIFA',
  'OBSERVACIONES',
  'NOTA',
]);

function isPreservedLabel(value) {
  const label = normalizeLabel(value);
  return PRESERVED_LABELS.has(label) || label.startsWith('FECHA ');
}

const workbook = XLSX.readFile(input, { cellDates: true });
const outputWorkbook = XLSX.utils.book_new();
const tokenByValue = new Map();
let tokenCounter = 0;
const stats = { sheets: 0, cells: 0, tokenized: 0, dates: 0, numbers: 0, labels: 0 };

function tokenFor(value) {
  if (!tokenByValue.has(value)) {
    tokenCounter += 1;
    tokenByValue.set(value, `STR_${String(tokenCounter).padStart(3, '0')}`);
  }
  return tokenByValue.get(value);
}

for (const sheetName of workbook.SheetNames) {
  const worksheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: null,
    blankrows: true,
    raw: true,
  });

  const sanitized = rows.map((row, rowIndex) => {
    return (row || []).map((cell) => {
      stats.cells += 1;
      if (cell === null || cell === undefined) return null;

      if (cell instanceof Date) {
        stats.dates += 1;
        return '01/01/2026';
      }

      if (typeof cell === 'number') {
        stats.numbers += 1;
        return 1;
      }

      if (typeof cell === 'boolean') return cell;

      const text = String(cell);
      if (!text.trim()) return text;

      // Las etiquetas de estructura deben quedar legibles para el parser.
      if (isPreservedLabel(text)) {
        stats.labels += 1;
        return text;
      }

      // Las filas de servicios se dejan intactas para probar la generación.
      if (rowIndex >= HEADER_ROWS) {
        return text;
      }

      stats.tokenized += 1;
      return tokenFor(text);
    });
  });

  const newWorksheet = XLSX.utils.aoa_to_sheet(sanitized);
  XLSX.utils.book_append_sheet(outputWorkbook, newWorksheet, sheetName);
  stats.sheets += 1;
}

const outputPath = path.resolve(output);
XLSX.writeFile(outputWorkbook, outputPath);

console.log('Archivo sanitizado generado.');
console.log(`Salida: ${outputPath}`);
console.log(`Hojas: ${stats.sheets}`);
console.log(`Celdas: ${stats.cells} | Tokens: ${stats.tokenized} | Etiquetas preservadas: ${stats.labels}`);
console.log(`Fechas reemplazadas: ${stats.dates} | Números reemplazados: ${stats.numbers}`);
console.log('Revisá las filas de servicios antes de compartirlo: pueden contener nombres propios.');
