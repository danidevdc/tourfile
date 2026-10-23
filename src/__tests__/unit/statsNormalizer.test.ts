import { describe, expect, it } from 'vitest';
import {
  cleanName,
  nameKey,
  normalizeOrderEvents,
  parsePax,
  SIN_ASIGNAR_KEY,
  SIN_SERVICIO_KEY,
} from '@/lib/statistics/statsNormalizer';
import { makeOrder, makeService } from './statisticsFixtures';

describe('statsNormalizer', () => {
  it('normalizes each service using its real date and the order fallbacks', () => {
    const order = makeOrder({
      data: {
        guia: '  Maria   Lopez ',
        nPax: '12 PAX',
        responsible: { chofer: 'Pedro  Quispe' },
        services: [
          makeService({
            fecha: '02/06/2026',
            servicio: '  CITY  TOUR ',
            guia: '',
            chofer: '',
          }),
        ],
      },
    });

    const [event] = normalizeOrderEvents(order);

    expect(event).toMatchObject({
      orderId: 'order-1',
      orderName: 'ODS_15_MAYO_2026_CTFI110489',
      file: 'CTFI110489',
      ref: 'REF-1',
      guide: 'Maria Lopez',
      guideKey: 'MARIA LOPEZ',
      driver: 'Pedro Quispe',
      driverKey: 'PEDRO QUISPE',
      service: 'CITY TOUR',
      serviceKey: 'CITY TOUR',
      monthKey: '2026-06',
      pax: 12,
    });
    expect(event.date.getFullYear()).toBe(2026);
    expect(event.date.getMonth()).toBe(5);
    expect(event.date.getDate()).toBe(2);
  });

  it('ignores services without a valid date', () => {
    const order = makeOrder({
      data: {
        services: [
          makeService({ fecha: 'fecha pendiente' }),
          makeService({ fecha: '16/05/2026' }),
        ],
      },
    });

    const events = normalizeOrderEvents(order);
    expect(events).toHaveLength(1);
    expect(events[0].date.getDate()).toBe(16);
    expect(events[0].monthKey).toBe('2026-05');
  });

  it('uses explicit fallback labels for missing guide, driver and service', () => {
    const order = makeOrder({
      data: {
        guia: '',
        responsible: {},
        services: [makeService({ guia: '', chofer: '', servicio: '' })],
      },
    });

    const [event] = normalizeOrderEvents(order);

    expect(event.guide).toBe('Sin asignar');
    expect(event.guideKey).toBe(SIN_ASIGNAR_KEY);
    expect(event.driver).toBe('Sin asignar');
    expect(event.driverKey).toBe(SIN_ASIGNAR_KEY);
    expect(event.service).toBe('Sin servicio');
    expect(event.serviceKey).toBe(SIN_SERVICIO_KEY);
  });

  it('groups accents and casing with the same key while keeping a clean display label', () => {
    expect(cleanName('  JOSÉ   DE   LA  CRUZ ')).toBe('JOSÉ DE LA CRUZ');
    expect(nameKey('José de la Cruz')).toBe('JOSE DE LA CRUZ');
    expect(nameKey('JOSÉ DE LA CRUZ')).toBe('JOSE DE LA CRUZ');
  });

  it('parses pax leniently', () => {
    expect(parsePax('10')).toBe(10);
    expect(parsePax('12 PAX')).toBe(12);
    expect(parsePax('')).toBe(0);
    expect(parsePax('sin dato')).toBe(0);
  });
});
