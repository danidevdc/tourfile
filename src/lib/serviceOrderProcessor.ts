
"use client";

import type { ServiceOrderRule } from './serviceOrderRuleService';
import type { Activity, PredefinedFlight, ServiceItem } from './serviceOrderService';
import { agency } from '@/config/agency';
import { getValidDateFromExcelCell } from './validators';
import { formatDateDDMMYYYY, parseDateDDMMYYYY } from './formatters';
import {
  findNearRuleMatch,
  findRuleMatches,
  looksLikeServiceLine,
  normalizeRuleText,
  suggestKeywordFromLine,
  type NearRuleMatch,
} from './serviceOrderRuleMatching';

export type SkippedTransferReason =
  | 'NO_FLIGHT_CODE'
  | 'FLIGHT_NOT_IN_DATABASE'
  | 'DIRECTION_MISMATCH';

export interface SkippedTransfer {
  rowNumber: number;
  activity: string;
  activityText: string;
  detectedFlightNumbers: string[];
  reason: SkippedTransferReason;
}

export interface ServiceGenerationResult {
  services: ServiceItem[];
  skippedTransfers: SkippedTransfer[];
  diagnostics: ServiceGenerationDiagnostics;
}

export interface UnmatchedServiceLine {
  rowNumber: number;
  fecha: string;
  text: string;
  suggestedKeyword: string;
  kind: 'service' | 'note' | 'hotel' | 'ignored';
  /** Regla existente que casi coincide (ej. solo cambia AM/PM). */
  nearMatch?: NearRuleMatch | null;
}

export interface ServiceGapWarning {
  message: string;
  startDate: string | null;
  endDate: string | null;
  /** Si falta un traslado concreto (TRF IN / TRF OUT). */
  missingActivity?: string;
}

export interface ManualReviewWarning {
  rowNumber: number;
  fecha: string;
  activity: string;
  message: string;
}

export interface ServiceGenerationDiagnostics {
  totalNonEmptyLines: number;
  serviceLines: number;
  noteLines: number;
  hotelLines: number;
  matchedLines: number;
  generatedServices: number;
  unmatchedLines: UnmatchedServiceLine[];
  /** Huecos lógicos: entre traslados o entre Kasani y traslado. */
  gapWarnings: ServiceGapWarning[];
  /** Servicios agregados que OP debe completar a mano (ej. TRF sin vuelo). */
  manualReviewWarnings: ManualReviewWarning[];
}

type AirportTransferType = 'TRF IN' | 'TRF OUT';

const FLIGHT_PREFIX_ALIASES: Record<string, string> = {
  AVA: 'AV',
  AV: 'AV',
  BOV: 'OB',
  BO: 'OB',
  OB: 'OB',
  LAN: 'LA',
  LA: 'LA',
  ECO: 'ECO',
  '8J': '8J',
};

const FLIGHT_CODE_PATTERN = /(?:^|[^A-Z0-9])(AVA|BOV|LAN|ECO|AV|BO|OB|LA|8J)\s*(\d{1,4})(?:\s*\/\s*(\d{1,4}))?/gi;

const normalizeFlightCode = (value: string): string => {
  const compact = value.replace(/[\s/-]/g, '').toUpperCase();
  const match = compact.match(/^([A-Z0-9]{2,3})(\d{1,4})$/);
  if (!match) return compact;
  return `${FLIGHT_PREFIX_ALIASES[match[1]] || match[1]}${match[2]}`;
};

/**
 * Extracts explicit airline flight codes without treating times, dates or PNR
 * digits as flights. Shorthand such as OB777/685 becomes OB777 + OB685.
 */
export function extractFlightCodes(activityText: string): string[] {
  const detected: string[] = [];
  const seen = new Set<string>();
  const matcher = new RegExp(FLIGHT_CODE_PATTERN.source, FLIGHT_CODE_PATTERN.flags);
  let match: RegExpExecArray | null;

  while ((match = matcher.exec(activityText)) !== null) {
    const prefix = FLIGHT_PREFIX_ALIASES[match[1].toUpperCase()] || match[1].toUpperCase();
    const codes = [`${prefix}${match[2]}`];
    if (match[3]) codes.push(`${prefix}${match[3]}`);

    for (const code of codes) {
      if (!seen.has(code)) {
        seen.add(code);
        detected.push(code);
      }
    }
  }

  return detected;
}

const getAirportTransferType = (activity: string): AirportTransferType | null => {
  const normalized = activity.trim().toUpperCase();
  if (normalized === 'TRF IN') return 'TRF IN';
  if (normalized === 'TRF OUT') return 'TRF OUT';
  return null;
};

const isFlightDirectionCompatible = (
  flight: PredefinedFlight,
  transferType: AirportTransferType
): boolean => {
  const observations = (flight.observations || '').toUpperCase();
  return transferType === 'TRF IN'
    ? observations.includes('LLEGA')
    : observations.includes('SALE');
};

const hasLpbConnection = (activityText: string): boolean => {
  return /\bLPB\b/i.test(activityText);
};

const EXCLUDED_SERVICE_LINE_KEYWORDS = agency.excludedServiceLineKeywords.map(normalizeRuleText);

/**
 * Líneas de proveedores/sectores que no pertenecen a La Paz y que el motor
 * automatizado debe ignorar por completo. Se comparan sin acentos, mayúsculas
 * ni puntuación para que "100-Anavin-..." también quede excluida.
 */
function isExcludedServiceLine(text: string): boolean {
  const normalized = normalizeRuleText(text);
  if (!normalized) return false;
  return EXCLUDED_SERVICE_LINE_KEYWORDS.some((keyword) => normalized.includes(keyword));
}

/**
 * Checks if a value from an Excel cell is a valid date (either a Date object or an Excel serial number).
 * @param cellValue The value from the cell.
 * @returns The Date object if it's a valid date, otherwise null.
 */
const getValidDateFromCell = (cellValue: any): Date | null => {
    return getValidDateFromExcelCell(cellValue);
};


/**
 * Generates a list of services by processing a specific column from Excel data against a set of rules.
 * This version iterates through each row of the specified column and checks ALL active rules against each cell
 * to find multiple potential activities within a single cell. It now also extracts the date from Column A.
 * @param excelData The full 2D array of data from the Excel sheet.
 * @param fileColumnIndex The index of the column where the File Number was found.
 * @param rules An array of active service order rules to apply.
 * @param activities The list of all activities from the database, used to find suggested times.
 * @param flights The list of all predefined flights from the database, used for automatic detection.
 * @returns An array of generated ServiceItem objects, in the order they were found.
 */
export function generateServicesFromExcelColumn(
  excelData: any[][] | null,
  fileColumnIndex: number,
  rules: ServiceOrderRule[],
  activities: Activity[],
  flights: PredefinedFlight[],
  options?: { headerRows?: number }
): ServiceItem[] {
  return generateServicesFromExcelColumnWithDiagnostics(
    excelData,
    fileColumnIndex,
    rules,
    activities,
    flights,
    options
  ).services;
}

/**
 * Detailed variant used by the generator UI. Airport transfers are emitted only
 * when the Tourplan row contains a flight present in the LPB master-data list
 * and its observation agrees with the transfer direction.
 */
export function generateServicesFromExcelColumnWithDiagnostics(
  excelData: any[][] | null,
  fileColumnIndex: number,
  rules: ServiceOrderRule[],
  activities: Activity[],
  flights: PredefinedFlight[],
  options: { headerRows?: number; hotels?: Array<{ name: string }>; greenCells?: boolean[][] } = {}
): ServiceGenerationResult {
  const emptyDiagnostics: ServiceGenerationDiagnostics = {
    totalNonEmptyLines: 0,
    serviceLines: 0,
    noteLines: 0,
    hotelLines: 0,
    matchedLines: 0,
    generatedServices: 0,
    unmatchedLines: [],
    gapWarnings: [],
    manualReviewWarnings: [],
  };

  if (!excelData || fileColumnIndex === -1) {
    return { services: [], skippedTransfers: [], diagnostics: emptyDiagnostics };
  }

  const headerRows = Math.max(0, options.headerRows ?? 0);
  const hotelNames = (options.hotels ?? []).map((hotel) => hotel.name).filter(Boolean);
  const activityTimeByName = new Map<string, string>();
  for (const activity of activities) {
    const name = activity.name?.trim().toUpperCase();
    const suggestedTime = activity.suggestedTime?.trim();
    if (name && suggestedTime) activityTimeByName.set(name, suggestedTime);
  }
  const diagnostics: ServiceGenerationDiagnostics = {
    ...emptyDiagnostics,
    unmatchedLines: [],
    gapWarnings: [],
    manualReviewWarnings: [],
  };
  const generatedServices: ServiceItem[] = [];
  const skippedTransfers: SkippedTransfer[] = [];
  const activeRules = rules.filter(r => r.isActive);
  const flightsByCode = new Map<string, PredefinedFlight[]>();

  for (const flight of flights) {
    // Database flight numbers may combine legs ("OB 603/572"); index every
    // leg individually so Excel shorthand like OB603/572 can match.
    const codes = extractFlightCodes(flight.flightNumber);
    const keys = codes.length > 0 ? codes : [normalizeFlightCode(flight.flightNumber)];
    for (const key of keys) {
      const existing = flightsByCode.get(key) || [];
      existing.push(flight);
      flightsByCode.set(key, existing);
    }
  }
  
  let currentDate: string = ''; // Variable to hold the last seen date

  // Iterate over each row of the excel data
  for (let i = 0; i < excelData.length; i++) {
    const row = excelData[i];
    if (!row) continue;

    // --- Step 1: Check for and update the current date from Column A (index 0) ---
    const dateCell = row[0];
    const validDate = getValidDateFromCell(dateCell);
    if (validDate) {
        currentDate = formatDateDDMMYYYY(validDate);
    }

    // --- Step 2: Check for activities in the file's column ---
    const rawActivityText = row[fileColumnIndex] ? String(row[fileColumnIndex]).trim() : '';
    const activityText = rawActivityText.toUpperCase();

    // Las celdas verdes claras son programas de campers/Uyuni: se ignoran
    // por completo para que un "CT" interno no dispare un City Tour falso.
    if (i >= headerRows && options.greenCells?.[i]?.[fileColumnIndex]) {
      continue;
    }

    if (activityText) {
      // Proveedores del interior (p. ej. ANAVIN): no generan servicio,
      // sugerencia ni advertencia. La lista vive en src/config/agency.ts.
      if (i >= headerRows && isExcludedServiceLine(rawActivityText)) {
        continue;
      }

      const diagnosticText = rawActivityText.replace(/\s+/g, ' ').trim();
      const matches = findRuleMatches(rawActivityText, activeRules);
      const isHotelLine = isHotelServiceLine(rawActivityText, hotelNames);
      const isServiceLine = !isHotelLine && looksLikeServiceLine(rawActivityText);
      const isCampersLine = normalizeRuleText(rawActivityText).includes('CAMPERS');

      if (i >= headerRows && !isCampersLine) {
        diagnostics.totalNonEmptyLines += 1;
        if (isHotelLine) diagnostics.hotelLines += 1;
        else if (isServiceLine) diagnostics.serviceLines += 1;
        else diagnostics.noteLines += 1;

        if (matches.length > 0) {
          diagnostics.matchedLines += 1;
        } else {
          diagnostics.unmatchedLines.push({
            rowNumber: i + 1,
            fecha: currentDate,
            text: diagnosticText,
            suggestedKeyword: isServiceLine ? suggestKeywordFromLine(diagnosticText) : '',
            kind: isHotelLine ? 'hotel' : isServiceLine ? 'service' : 'note',
            nearMatch: isServiceLine ? findNearRuleMatch(diagnosticText, activeRules) : null,
          });
        }
      }

      for (const match of matches) {
        const rule = match.rule;
        let suggestedTime = '';
        let detectedFlight: PredefinedFlight | null = null;

        const transferType = getAirportTransferType(rule.activity);
        const detectedFlightNumbers = extractFlightCodes(activityText);

        if (transferType && detectedFlightNumbers.length === 0) {
          // Sin código de vuelo: se agrega igual para que OP complete el vuelo
          // y la hora a mano, en vez de perder el traslado.
          generatedServices.push({
            fecha: currentDate,
            hora: activityTimeByName.get(rule.activity.trim().toUpperCase()) || '',
            servicio: rule.activity,
            vuelo: '',
            guia: '',
            bus: '',
            chofer: '',
            observaciones: '',
          });
          diagnostics.manualReviewWarnings.push({
            rowNumber: i + 1,
            fecha: currentDate,
            activity: rule.activity,
            message: `Se registró el servicio ${rule.activity} sin código de vuelo. Complete el número de vuelo.`,
          });
          continue;
        }

        if (transferType) {
          const databaseMatches = detectedFlightNumbers.flatMap(
            code => flightsByCode.get(normalizeFlightCode(code)) || []
          );
          const unknownFlightNumbers = detectedFlightNumbers.filter(
            code => !flightsByCode.has(normalizeFlightCode(code))
          );

          // The last leg normally arrives at LPB; the first normally leaves it.
          const orderedCodes = transferType === 'TRF IN'
            ? [...detectedFlightNumbers].reverse()
            : detectedFlightNumbers;

          for (const code of orderedCodes) {
            const compatibleFlight = (flightsByCode.get(normalizeFlightCode(code)) || [])
              .find(flight => isFlightDirectionCompatible(flight, transferType));
            if (compatibleFlight) {
              detectedFlight = compatibleFlight;
              break;
            }
          }

          if (!detectedFlight) {
            // Interior flights are intentionally ignored when they are not
            // in the LPB flight master data. Warn only when the route itself
            // indicates a La Paz connection and an explicit flight code is
            // missing from the database.
            const shouldReport = detectedFlightNumbers.length > 0 && hasLpbConnection(activityText);
            if (shouldReport) {
              const reason: SkippedTransferReason = unknownFlightNumbers.length > 0
                ? 'FLIGHT_NOT_IN_DATABASE'
                : databaseMatches.length > 0
                  ? 'DIRECTION_MISMATCH'
                  : 'FLIGHT_NOT_IN_DATABASE';

              skippedTransfers.push({
                rowNumber: i + 1,
                activity: rule.activity,
                activityText,
                detectedFlightNumbers,
                reason,
              });
            }
            continue;
          }
        }

        if (detectedFlight) {
          suggestedTime = detectedFlight.time;
        }
        if (!suggestedTime) {
          suggestedTime = activityTimeByName.get(rule.activity.trim().toUpperCase()) || '';
        }

        generatedServices.push({
          fecha: currentDate, // Assign the last seen date
          hora: suggestedTime,
          servicio: rule.activity,
          vuelo: detectedFlight?.flightNumber || '',
          guia: '',
          bus: '',
          chofer: '',
          observaciones: detectedFlight?.observations || '',
        });
      }
    }
  }

  const services = deduplicateServices(generatedServices);
  diagnostics.generatedServices = services.length;
  diagnostics.gapWarnings = buildGapWarnings(services, skippedTransfers);

  return {
    services,
    skippedTransfers,
    diagnostics,
  };
}

const HOTEL_ROOM_KEYWORDS = [
  'ROOM', 'SUITE', 'STANDARD', 'DELUXE', 'SUPERIOR', 'JUNIOR',
  'KING', 'QUEEN', 'TWIN', 'SINGLE', 'DOUBLE', 'CHECK IN', 'CHECK OUT',
  'NIGHT', 'NIGHTS', 'HABITACION', 'ALOJAMIENTO',
];

const SERVICE_KEYWORDS = [
  'TRANSFER', 'TOUR', 'DINNER', 'LUNCH', 'SHOW', 'FLIGHT', 'TKT', 'INSPECCION',
];

/**
 * Las líneas de alojamiento (hotel + tipo de habitación) sirven solo para el
 * selector de hotel, no para sugerir reglas de servicios. No dependemos solo
 * del nombre exacto del hotel: también detectamos "Standard Room", "Suite
 * Junior", etc., salvo que la línea sea claramente un servicio.
 */
function isHotelServiceLine(text: string, hotelNames: string[]): boolean {
  const normalized = normalizeRuleText(text);
  if (!normalized) return false;

  const hasRoomKeyword = HOTEL_ROOM_KEYWORDS.some((keyword) => normalized.includes(keyword));
  if (!hasRoomKeyword) return false;

  const looksLikeService = SERVICE_KEYWORDS.some((keyword) => normalized.includes(keyword));
  if (looksLikeService) return false;

  const mentionsHotel = hotelNames.some((name) => {
    const normalizedName = normalizeRuleText(name);
    return normalizedName.length > 0 && normalized.includes(normalizedName);
  });

  return mentionsHotel || normalized.split(' ').length >= 2;
}

/**
 * Huecos lógicos basados en servicios ancla:
 * - TRF IN / TRF OUT sin su contraparte.
 * - Días sin servicios generados entre dos anclas (TRF o Kasani).
 */
function buildGapWarnings(
  services: ServiceItem[],
  skippedTransfers: SkippedTransfer[]
): ServiceGapWarning[] {
  const warnings: ServiceGapWarning[] = [];
  const transferIn = services.find((service) => service.servicio === 'TRF IN' && service.fecha?.trim());
  const transferOut = services.find((service) => service.servicio === 'TRF OUT' && service.fecha?.trim());
  const skippedIn = skippedTransfers.some((transfer) => transfer.activity === 'TRF IN');
  const skippedOut = skippedTransfers.some((transfer) => transfer.activity === 'TRF OUT');

  if (transferIn && !transferOut && !skippedOut) {
    warnings.push({
      message: 'Se detectó un TRF IN sin TRF OUT. Verifique si falta el traslado de salida o su regla.',
      startDate: null,
      endDate: null,
      missingActivity: 'TRF OUT',
    });
  }
  if (transferOut && !transferIn && !skippedIn) {
    warnings.push({
      message: 'Se detectó un TRF OUT sin TRF IN. Verifique si falta el traslado de llegada o su regla.',
      startDate: null,
      endDate: null,
      missingActivity: 'TRF IN',
    });
  }

  const anchors: Array<{ label: string; dateText: string; date: Date }> = [];
  for (const service of services) {
    const label = service.servicio || '';
    const isTransfer = label === 'TRF IN' || label === 'TRF OUT';
    const isKasani = normalizeRuleText(label).includes('KASANI');
    if (!isTransfer && !isKasani) continue;

    const dateText = service.fecha?.trim();
    if (!dateText) continue;
    const date = parseDateDDMMYYYY(dateText);
    if (!date) continue;

    anchors.push({ label, dateText, date });
  }

  anchors.sort((a, b) => a.date.getTime() - b.date.getTime());

  for (let i = 0; i < anchors.length - 1; i++) {
    const start = anchors[i];
    const end = anchors[i + 1];
    const days = Math.round((end.date.getTime() - start.date.getTime()) / 86400000);
    if (days <= 0) continue;

    const hasServiceBetween = services.some((service) => {
      const date = parseDateDDMMYYYY(service.fecha);
      return date !== null && date.getTime() > start.date.getTime() && date.getTime() < end.date.getTime();
    });
    if (hasServiceBetween) continue;

    warnings.push({
      message: `Se detectó un intervalo entre «${start.label}» (${start.dateText}) y «${end.label}» (${end.dateText}) de ${days} ${days === 1 ? 'día' : 'días'} sin servicios generados. Verifique si falta una regla o un dato.`,
      startDate: start.dateText,
      endDate: end.dateText,
    });
  }

  return warnings;
}

/**
 * Elimina servicios duplicados generados a partir de una misma línea del
 * programa repetida en el Excel (ej. "FD LAGO" listado dos veces el mismo
 * día). Dos servicios se consideran duplicados solo si coinciden en fecha,
 * nombre de servicio, vuelo Y observaciones — así dos TRF OUT el mismo día
 * con vuelos distintos se mantienen como filas separadas.
 */
function deduplicateServices(services: ServiceItem[]): ServiceItem[] {
  const seen = new Set<string>();
  const deduped: ServiceItem[] = [];
  for (const service of services) {
    const key = [service.fecha, service.servicio, service.vuelo, service.observaciones].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(service);
  }
  return deduped;
}
