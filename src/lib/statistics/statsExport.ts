import { formatMonthLabel } from './statsPeriod';
import type { StatsPeriod } from './types';

export interface ExportFilterLabels {
  guides: string[];
  drivers: string[];
  months: string[];
}

export interface PdfImageLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExportCardOptions {
  title: string;
  subtitle: string;
  filename: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildStatsExportFilename(
  title: string,
  startMonth: string,
  endMonth: string,
  extension: string,
): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'estadisticas';

  const cleanExtension = extension.replace(/^\./, '').toLowerCase();
  return `tourfile-estadisticas-${slug}-${startMonth}-${endMonth}.${cleanExtension}`;
}

export function buildStatsExportSubtitle(
  period: Pick<StatsPeriod, 'startMonth' | 'endMonth'>,
  filters: ExportFilterLabels,
): string {
  const parts = [
    `${formatMonthLabel(period.startMonth)} — ${formatMonthLabel(period.endMonth)}`,
  ];

  if (filters.guides.length > 0) parts.push(`Guías: ${filters.guides.join(', ')}`);
  if (filters.drivers.length > 0) parts.push(`Choferes: ${filters.drivers.join(', ')}`);
  if (filters.months.length > 0) parts.push(`Meses: ${filters.months.join(', ')}`);

  return parts.join(' · ');
}

export function formatExportTimestamp(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export function calculatePdfImageLayout(
  imageWidth: number,
  imageHeight: number,
  pageWidth: number,
  pageHeight: number,
  margin = 12,
  headerHeight = 16,
  footerHeight = 8,
): PdfImageLayout {
  if (imageWidth <= 0 || imageHeight <= 0) {
    return { x: margin, y: margin + headerHeight, width: 0, height: 0 };
  }

  const maxWidth = pageWidth - margin * 2;
  const maxHeight = pageHeight - margin * 2 - headerHeight - footerHeight;
  const ratio = Math.min(maxWidth / imageWidth, maxHeight / imageHeight);
  const width = imageWidth * ratio;
  const height = imageHeight * ratio;

  return {
    x: round2((pageWidth - width) / 2),
    y: margin + headerHeight,
    width: round2(width),
    height: round2(height),
  };
}

async function captureCard(node: HTMLElement): Promise<HTMLCanvasElement> {
  const { domToCanvas } = await import('modern-screenshot');
  const computedBackground = typeof window !== 'undefined'
    ? window.getComputedStyle(node).backgroundColor
    : '';
  const backgroundColor = computedBackground && computedBackground !== 'rgba(0, 0, 0, 0)'
    ? computedBackground
    : '#ffffff';

  return domToCanvas(node, {
    scale: 2,
    backgroundColor,
    filter: (element) => !(
      element instanceof HTMLElement && element.dataset.exportIgnore === 'true'
    ),
  });
}

function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function exportStatsCardToPng(
  node: HTMLElement,
  options: ExportCardOptions,
): Promise<void> {
  const canvas = await captureCard(node);
  downloadDataUrl(canvas.toDataURL('image/png'), options.filename);
}

export async function exportStatsCardToPdf(
  node: HTMLElement,
  options: ExportCardOptions,
): Promise<void> {
  const canvas = await captureCard(node);
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  const layout = calculatePdfImageLayout(
    canvas.width,
    canvas.height,
    pageWidth,
    pageHeight,
    margin,
    0,
    10,
  );
  doc.addImage(
    canvas.toDataURL('image/png'),
    'PNG',
    layout.x,
    layout.y,
    layout.width,
    layout.height,
  );

  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generado por TourFile · ${formatExportTimestamp(new Date())}`,
    margin,
    pageHeight - 6,
  );

  doc.save(options.filename);
}

export type StatsCaptureResult = 'copied' | 'shared' | 'downloaded' | 'failed';

function isCoarsePointer(): boolean {
  return window.matchMedia?.('(pointer: coarse)').matches
    || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Copies the card as a PNG image so the user can paste it, mirroring the order
 * preview flow: clipboard on desktop, native share on mobile, and a download
 * as the last resort.
 */
export async function copyStatsCardImage(node: HTMLElement): Promise<StatsCaptureResult> {
  try {
    const { domToBlob } = await import('modern-screenshot');
    await document.fonts?.ready;

    const computedBackground = window.getComputedStyle(node).backgroundColor;
    const backgroundColor = computedBackground && computedBackground !== 'rgba(0, 0, 0, 0)'
      ? computedBackground
      : '#ffffff';

    const blob = await domToBlob(node, {
      scale: 2,
      backgroundColor,
      width: node.scrollWidth || node.offsetWidth,
      height: node.scrollHeight || node.offsetHeight,
      filter: (element) => !(
        element instanceof HTMLElement && element.dataset.exportIgnore === 'true'
      ),
    });

    if (!blob) return 'failed';

    const file = new File([blob], 'captura-estadisticas.png', { type: 'image/png' });

    if (isCoarsePointer() && navigator.share) {
      const shareData: ShareData = { title: 'Estadísticas de OP', files: [file] };
      if (!navigator.canShare || navigator.canShare(shareData)) {
        try {
          await navigator.share(shareData);
          return 'shared';
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return 'failed';
        }
      }
    }

    const ClipboardItemClass = window.ClipboardItem;
    if (ClipboardItemClass && navigator.clipboard?.write && document.hasFocus()) {
      await navigator.clipboard.write([new ClipboardItemClass({ 'image/png': blob })]);
      return 'copied';
    }

    downloadBlob(blob, 'captura-estadisticas.png');
    return 'downloaded';
  } catch (error) {
    console.error('No se pudo copiar la captura de estadísticas:', error);
    return 'failed';
  }
}
