import { describe, expect, it } from 'vitest';
import {
  buildStatsExportFilename,
  buildStatsExportSubtitle,
  calculatePdfImageLayout,
  formatExportTimestamp,
} from '@/lib/statistics/statsExport';
import { resolveStatsPeriod } from '@/lib/statistics/statsPeriod';

describe('statsExport', () => {
  it('creates safe filenames from the card title and period', () => {
    expect(buildStatsExportFilename('Top guías & servicios', '2026-05', '2026-10', 'png'))
      .toBe('tourfile-estadisticas-top-guias-servicios-2026-05-2026-10.png');
    expect(buildStatsExportFilename('  Matriz / Guía × Mes  ', '2026-05', '2026-06', 'pdf'))
      .toBe('tourfile-estadisticas-matriz-guia-mes-2026-05-2026-06.pdf');
  });

  it('fits an image inside an A4 page while preserving its aspect ratio', () => {
    expect(calculatePdfImageLayout(1000, 500, 210, 297)).toEqual({
      x: 12,
      y: 28,
      width: 186,
      height: 93,
    });

    expect(calculatePdfImageLayout(500, 1000, 210, 297)).toEqual({
      x: 42.75,
      y: 28,
      width: 124.5,
      height: 249,
    });
  });

  it('builds an export subtitle with the period and active filters', () => {
    const period = resolveStatsPeriod('2026-05', '2026-10');

    expect(buildStatsExportSubtitle(period, {
      guides: ['JUAN PEREZ'],
      drivers: [],
      months: ['Mayo 2026'],
    })).toBe('Mayo 2026 — Octubre 2026 · Guías: JUAN PEREZ · Meses: Mayo 2026');
  });

  it('formats the export timestamp', () => {
    expect(formatExportTimestamp(new Date(2026, 9, 23, 14, 5))).toBe('23/10/2026 14:05');
  });
});
