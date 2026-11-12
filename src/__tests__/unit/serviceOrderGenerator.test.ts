import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { generateServiceOrderExcel, type ServiceOrderData } from '@/lib/serviceOrderGenerator';

const data: ServiceOrderData = {
  guia: 'ANA',
  file: 'CTFI1',
  ref: 'GRUPO',
  nPax: '2',
  hotel: 'ATIX',
  idioma: 'INGLÉS',
  services: [
    {
      fecha: '12/11/2026',
      hora: '09:30',
      servicio: 'TRF IN',
      vuelo: 'OB 307',
      guia: 'ANA',
      bus: 'CONT.',
      chofer: 'NESTOR',
      tarifa: '10',
      observaciones: '',
    },
  ],
  observations: '',
  nota: '',
};

describe('generateServiceOrderExcel', () => {
  it('ubica IDIOMA en la fila de FILE y mantiene el encabezado de servicios en la fila 7', async () => {
    const buffer = await generateServiceOrderExcel(data);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const worksheet = workbook.getWorksheet('Orden de Servicios');
    expect(worksheet).toBeTruthy();

    // Fila 2 = GUIA, fila 3 = FILE + IDIOMA.
    expect(worksheet!.getCell('B3').value).toBe('FILE:');
    expect(worksheet!.getCell('C3').value).toBe('CTFI1');
    expect(worksheet!.getCell('H3').value).toBe('IDIOMA:');
    expect(worksheet!.getCell('I3').value).toBe('INGLÉS');

    // 5 filas de info (2–6); el encabezado de la tabla sigue en la fila 7.
    expect(worksheet!.getCell('B7').value).toBe('FECHA');
    expect(worksheet!.getCell('C7').value).toBe('HORA');
  });

  it('muestra "—" cuando la orden antigua no tiene idioma', async () => {
    const buffer = await generateServiceOrderExcel({ ...data, idioma: undefined });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const worksheet = workbook.getWorksheet('Orden de Servicios');
    expect(worksheet!.getCell('I3').value).toBe('—');
  });
});
