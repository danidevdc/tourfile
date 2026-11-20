import { describe, expect, it } from 'vitest';
import type { ServiceOrderRule } from '@/lib/serviceOrderRuleService';
import type { PredefinedFlight } from '@/lib/serviceOrderService';
import {
  extractFlightCodes,
  generateServicesFromExcelColumnWithDiagnostics,
} from '@/lib/serviceOrderProcessor';

const transferRule = (
  activity: 'TRF IN' | 'TRF OUT' = 'TRF IN'
): ServiceOrderRule => ({
  id: `rule-${activity}`,
  keyword: activity === 'TRF IN'
    ? 'PRIVATE TRANSFER FROM AIRPORT TO HOTEL'
    : 'PRIVATE TRANSFER FROM HOTEL TO AIRPORT',
  activity,
  isActive: true,
  order: 1,
});

const flight = (
  flightNumber: string,
  observations: string,
  time = '10:30'
): PredefinedFlight => ({
  id: `${flightNumber}-${observations}`,
  flightNumber,
  observations,
  time,
});

describe('extractFlightCodes', () => {
  it('normalizes aliases and expands a shared-prefix multi-leg code', () => {
    expect(extractFlightCodes('OB777/685 MAD/VVI/LPB')).toEqual(['OB777', 'OB685']);
    expect(extractFlightCodes('AVA 105 CUZ/LPB')).toEqual(['AV105']);
  });

  it('does not treat times, dates or PNR digits as flight codes', () => {
    expect(extractFlightCodes('AV 105 CUZ/LPB 12:30 14:45 PNR 7MLSMS')).toEqual(['AV105']);
  });
});

describe('generateServicesFromExcelColumnWithDiagnostics', () => {
  it('generates TRF IN only for a database flight marked as arriving', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [
        [null, '10-CT-Private transfer from airport to hotel - AV 105 CUZ/LPB'],
        [null, '10-Anavin-Private transfer from airport to hotel - OB735 GRU/VVI'],
      ],
      1,
      [transferRule('TRF IN')],
      [],
      [flight('AV105', 'LLEGA A LA PAZ', '14:45')]
    );

    expect(result.services).toHaveLength(1);
    expect(result.services[0]).toMatchObject({
      servicio: 'TRF IN',
      vuelo: 'AV105',
      hora: '14:45',
      observaciones: 'LLEGA A LA PAZ',
    });
    expect(result.skippedTransfers.map(item => item.reason)).toEqual([]);
  });

  it('does not warn for an unknown interior flight without an LPB connection', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, 'Private transfer from airport to hotel - OB735 GRU/VVI']],
      1,
      [transferRule('TRF IN')],
      [],
      []
    );

    expect(result.services).toEqual([]);
    expect(result.skippedTransfers).toEqual([]);
  });

  it('warns when an unknown flight is explicitly connected to LPB', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, 'Private transfer from airport to hotel - OB735 GRU/LPB']],
      1,
      [transferRule('TRF IN')],
      [],
      []
    );

    expect(result.services).toEqual([]);
    expect(result.skippedTransfers[0]).toMatchObject({
      detectedFlightNumbers: ['OB735'],
      reason: 'FLIGHT_NOT_IN_DATABASE',
    });
  });

  it('rejects a known flight when its direction conflicts with the transfer', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, 'Private transfer from airport to hotel - OB735 GRU/LPB']],
      1,
      [transferRule('TRF IN')],
      [],
      [flight('OB735', 'SALE DE LA PAZ')]
    );

    expect(result.services).toEqual([]);
    expect(result.skippedTransfers[0].reason).toBe('DIRECTION_MISMATCH');
  });

  it('uses the last compatible leg for TRF IN shorthand', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, 'Private transfer from airport to hotel - OB777/685 MAD/VVI/LPB']],
      1,
      [transferRule('TRF IN')],
      [],
      [
        flight('OB777', 'SALE DE LA PAZ', '08:00'),
        flight('OB685', 'LLEGA A LA PAZ', '11:20'),
      ]
    );

    expect(result.services[0]).toMatchObject({ vuelo: 'OB685', hora: '11:20' });
    expect(result.skippedTransfers).toEqual([]);
  });

  it('uses the first compatible leg for TRF OUT', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, 'Private transfer from hotel to airport - OB685/777 LPB/VVI/MAD']],
      1,
      [transferRule('TRF OUT')],
      [],
      [
        flight('OB685', 'SALE DE LA PAZ', '09:15'),
        flight('OB777', 'LLEGA A LA PAZ', '13:00'),
      ]
    );

    expect(result.services[0]).toMatchObject({ vuelo: 'OB685', hora: '09:15' });
    expect(result.skippedTransfers).toEqual([]);
  });

  it('matches database flights stored with a combined multi-leg number (OB 603/572)', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, '10-CT-Private transfer from hotel to airport - Night time-OB603/572 LPB/CBB/SRE PNR: CBN4Z8']],
      1,
      [transferRule('TRF OUT')],
      [],
      [flight('OB 603/572', 'VUELO SALE 07:35 LPB/CBB/SRE', '05:30')]
    );

    expect(result.services).toHaveLength(1);
    expect(result.services[0]).toMatchObject({
      servicio: 'TRF OUT',
      vuelo: 'OB 603/572',
      hora: '05:30',
      observaciones: 'VUELO SALE 07:35 LPB/CBB/SRE',
    });
    expect(result.skippedTransfers).toEqual([]);
  });

  it('matches database flights stored with a combined multi-leg number without spaces (OB603/572)', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, '10-CT-Private transfer from hotel to airport - Night time-OB603/572 LPB/CBB/SRE PNR: CBN4Z8']],
      1,
      [transferRule('TRF OUT')],
      [],
      [flight('OB603/572', 'VUELO SALE 06:10 LPB/CBB/SRE', '04:00')]
    );

    expect(result.services).toHaveLength(1);
    expect(result.services[0]).toMatchObject({
      servicio: 'TRF OUT',
      vuelo: 'OB603/572',
      hora: '04:00',
    });
    expect(result.skippedTransfers).toEqual([]);
  });

  it('keeps non-transfer rules independent from the flight database', () => {
    const cityTourRule: ServiceOrderRule = {
      id: 'city-tour',
      keyword: 'CITY TOUR',
      activity: 'CITY TOUR LA PAZ',
      isActive: true,
      order: 10,
    };

    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, '10-CT-City Tour, Moon Valley and Cable Car']],
      1,
      [cityTourRule],
      [],
      []
    );

    expect(result.services).toHaveLength(1);
    expect(result.services[0].servicio).toBe('CITY TOUR LA PAZ');
    expect(result.skippedTransfers).toEqual([]);
  });

  it('matchea la variante PM cuando la regla la incluye con |', () => {
    const cityTourRule: ServiceOrderRule = {
      id: 'city-tour-pm',
      keyword: 'CT-City Tour and Cable Car - AM-|CT-City Tour and Cable Car - PM-',
      activity: 'HD CITY+TELEFERICO',
      isActive: true,
      order: 10,
    };

    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, '30-CT-City Tour and Cable Car - PM-']],
      1,
      [cityTourRule],
      [],
      []
    );

    expect(result.services).toHaveLength(1);
    expect(result.services[0].servicio).toBe('HD CITY+TELEFERICO');
  });

  it('diagnostica líneas de servicio sin regla y separa las notas', () => {
    const rule: ServiceOrderRule = {
      id: 'city-tour',
      keyword: 'CT-City Tour and Cable Car',
      activity: 'CITY TOUR',
      isActive: true,
      order: 10,
    };

    const excelData: any[][] = Array.from({ length: 13 }, () => [null, null]);
    excelData[0] = [null, 'CTFI1']; // cabecera
    excelData[9] = [null, '10-CT-City Tour and Cable Car - PM-'];
    excelData[10] = [null, '10-Flamencos-Dinner'];
    excelData[11] = [null, 'TIENE LETRERO'];

    const result = generateServicesFromExcelColumnWithDiagnostics(
      excelData,
      1,
      [rule],
      [],
      [],
      { headerRows: 9 }
    );

    expect(result.services).toHaveLength(1);
    expect(result.diagnostics).toMatchObject({
      totalNonEmptyLines: 3,
      serviceLines: 2,
      noteLines: 1,
      matchedLines: 1,
      generatedServices: 1,
    });
    expect(result.diagnostics.unmatchedLines).toHaveLength(2);
    expect(result.diagnostics.unmatchedLines[0]).toMatchObject({
      rowNumber: 11,
      kind: 'service',
      suggestedKeyword: 'Flamencos-Dinner',
    });
    expect(result.diagnostics.unmatchedLines[1]).toMatchObject({
      rowNumber: 12,
      kind: 'note',
      suggestedKeyword: '',
    });
  });

  it('sospecha un hueco entre TRF IN y TRF OUT sin servicios en el medio', () => {
    const excelData: any[][] = Array.from({ length: 13 }, () => [null, null]);
    excelData[9] = [new Date(2026, 10, 9), '10-Private transfer from airport to hotel - AV 105 CUZ/LPB'];
    excelData[12] = [new Date(2026, 10, 12), '10-Private transfer from hotel to airport - LA 2401 LPB/LIM'];

    const result = generateServicesFromExcelColumnWithDiagnostics(
      excelData,
      1,
      [transferRule('TRF IN'), transferRule('TRF OUT')],
      [],
      [flight('AV105', 'LLEGA A LA PAZ', '14:45'), flight('LA2401', 'SALE DE LA PAZ', '02:30')],
      { headerRows: 9 }
    );

    expect(result.services).toHaveLength(2);
    expect(result.diagnostics.gapWarnings).toHaveLength(1);
    expect(result.diagnostics.gapWarnings[0].message).toContain('TRF IN');
    expect(result.diagnostics.gapWarnings[0].message).toContain('TRF OUT');
    expect(result.diagnostics.gapWarnings[0].message).toContain('3 días');
  });

  it('no sospecha un hueco si hay un servicio entre los traslados', () => {
    const cityTourRule: ServiceOrderRule = {
      id: 'city-tour',
      keyword: 'CITY TOUR',
      activity: 'CITY TOUR LA PAZ',
      isActive: true,
      order: 10,
    };

    const excelData: any[][] = Array.from({ length: 13 }, () => [null, null]);
    excelData[9] = [new Date(2026, 10, 9), '10-Private transfer from airport to hotel - AV 105 CUZ/LPB'];
    excelData[10] = [new Date(2026, 10, 10), '10-City Tour'];
    excelData[12] = [new Date(2026, 10, 12), '10-Private transfer from hotel to airport - LA 2401 LPB/LIM'];

    const result = generateServicesFromExcelColumnWithDiagnostics(
      excelData,
      1,
      [transferRule('TRF IN'), transferRule('TRF OUT'), cityTourRule],
      [],
      [flight('AV105', 'LLEGA A LA PAZ', '14:45'), flight('LA2401', 'SALE DE LA PAZ', '02:30')],
      { headerRows: 9 }
    );

    expect(result.services).toHaveLength(3);
    expect(result.diagnostics.gapWarnings).toHaveLength(0);
  });

  it('no sugiere reglas para líneas de hotel', () => {
    const excelData: any[][] = Array.from({ length: 13 }, () => [null, null]);
    excelData[9] = [null, '70-Inca Utama-Standard Room'];
    excelData[10] = [null, '140-Presidente Hotel-Standard Room'];
    excelData[11] = [null, '10-Flamencos-Dinner'];

    const result = generateServicesFromExcelColumnWithDiagnostics(
      excelData,
      1,
      [],
      [],
      [],
      { headerRows: 9, hotels: [{ name: 'INCA UTAMA' }, { name: 'PRESIDENTE' }] }
    );

    expect(result.diagnostics.hotelLines).toBe(2);
    expect(result.diagnostics.serviceLines).toBe(1);
    expect(result.diagnostics.unmatchedLines.filter((line) => line.kind === 'service')).toHaveLength(1);
    const hotelLines = result.diagnostics.unmatchedLines.filter((line) => line.kind === 'hotel');
    expect(hotelLines).toHaveLength(2);
    hotelLines.forEach((line) => expect(line.suggestedKeyword).toBe(''));
  });

  it('usa la hora sugerida de la actividad cuando no hay vuelo', () => {
    const cityTourRule: ServiceOrderRule = {
      id: 'city-tour',
      keyword: 'CITY TOUR',
      activity: 'CITY TOUR LA PAZ',
      isActive: true,
      order: 10,
    };

    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, '10-City Tour']],
      1,
      [cityTourRule],
      [{ id: 'activity-1', name: 'CITY TOUR LA PAZ', suggestedTime: '14:00' }],
      []
    );

    expect(result.services).toHaveLength(1);
    expect(result.services[0].hora).toBe('14:00');
  });

  it('prioriza la hora del vuelo sobre la hora sugerida de la actividad', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, '10-Private transfer from airport to hotel - AV 105 CUZ/LPB']],
      1,
      [transferRule('TRF IN')],
      [{ id: 'activity-2', name: 'TRF IN', suggestedTime: '09:00' }],
      [flight('AV105', 'LLEGA A LA PAZ', '14:45')]
    );

    expect(result.services).toHaveLength(1);
    expect(result.services[0].hora).toBe('14:45');
  });

  it('no sugiere líneas de campers', () => {
    const excelData: any[][] = Array.from({ length: 11 }, () => [null, null]);
    excelData[9] = [null, '10-Crillon Tours Campers-4D/3N'];

    const result = generateServicesFromExcelColumnWithDiagnostics(
      excelData,
      1,
      [],
      [],
      [],
      { headerRows: 9 }
    );

    expect(result.diagnostics.serviceLines).toBe(0);
    expect(result.diagnostics.unmatchedLines.filter((line) => line.kind === 'service')).toHaveLength(0);
  });

  it('ignora por completo las celdas verdes claras (campers/Uyuni)', () => {
    const campersRule: ServiceOrderRule = {
      id: 'campers-rule',
      keyword: 'CAMPERS',
      activity: 'CAMPERS',
      isActive: true,
      order: 1,
    };
    const excelData: any[][] = Array.from({ length: 11 }, () => [null, null]);
    excelData[9] = [null, '10-Crillon Tours Campers-4D/3N'];
    const greenCells = Array.from({ length: 11 }, () => [false, false]);
    greenCells[9][1] = true;

    const result = generateServicesFromExcelColumnWithDiagnostics(
      excelData,
      1,
      [campersRule],
      [],
      [],
      { headerRows: 9, greenCells }
    );

    expect(result.services).toHaveLength(0);
    expect(result.diagnostics.unmatchedLines).toHaveLength(0);
    expect(result.diagnostics.serviceLines).toBe(0);
  });

  it('agrega un TRF sin código de vuelo y avisa para completarlo', () => {
    const result = generateServicesFromExcelColumnWithDiagnostics(
      [[null, '10-Private transfer from airport to hotel - Day time']],
      1,
      [transferRule('TRF IN')],
      [],
      []
    );

    expect(result.services).toHaveLength(1);
    expect(result.services[0]).toMatchObject({ servicio: 'TRF IN', vuelo: '', hora: '' });
    expect(result.diagnostics.manualReviewWarnings).toHaveLength(1);
    expect(result.diagnostics.manualReviewWarnings[0].activity).toBe('TRF IN');
    expect(result.skippedTransfers).toEqual([]);
  });

  it('ignora por completo las líneas de proveedores excluidos como ANAVIN', () => {
    const excelData: any[][] = Array.from({ length: 11 }, () => [null, null]);
    excelData[9] = [null, '100-Anavin-Private transfer from airport to hotel - Day time-'];
    excelData[10] = [null, '100-ANAVIN-Private transfer from airport to hotel - AV 105 CUZ/LPB'];

    const result = generateServicesFromExcelColumnWithDiagnostics(
      excelData,
      1,
      [transferRule('TRF IN')],
      [],
      [flight('AV105', 'LLEGA A LA PAZ', '14:45')],
      { headerRows: 9 }
    );

    expect(result.services).toEqual([]);
    expect(result.diagnostics.manualReviewWarnings).toEqual([]);
    expect(result.diagnostics.unmatchedLines).toEqual([]);
    expect(result.skippedTransfers).toEqual([]);
    expect(result.diagnostics.serviceLines).toBe(0);
  });
});
