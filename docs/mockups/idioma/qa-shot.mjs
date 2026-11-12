import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const base = 'http://localhost:9003';

const order = {
  id: 'qa-idioma',
  orderName: 'QA IDIOMA 12-11 NOV',
  orderMonthKey: '2026-11',
  createdBy: 'qa@tourfile.com',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  status: 'creado',
  data: {
    guia: 'BLADIMIR PORTUGAL',
    file: 'CTFI108057',
    ref: 'GAZE/JUSTIN MR X 02',
    nPax: '2',
    hotel: 'ATIX',
    idioma: 'INGLÉS',
    services: [
      {
        fecha: '12/11/2026',
        hora: '09:30',
        servicio: 'TRF IN',
        vuelo: 'OB 307',
        guia: 'BLADIMIR',
        bus: 'CONT.',
        chofer: 'NESTOR',
        observaciones: 'VUELO LLEGA 10:40 UYU/LPB - BAJAN DIRECTO A HOTEL. TIENEN EARLY CHECK',
      },
      {
        fecha: '12/11/2026',
        hora: '14:00',
        servicio: 'HD CITY+TELEFERICO+VALLE',
        vuelo: '—',
        guia: 'BLADIMIR',
        bus: 'CONT.',
        chofer: 'NESTOR',
        observaciones: 'PM',
      },
      {
        fecha: '13/11/2026',
        hora: '08:30',
        servicio: 'FD TIAWANAKU',
        vuelo: '—',
        guia: 'BLADIMIR',
        bus: 'CONT.',
        chofer: 'NESTOR',
        observaciones: '',
      },
    ],
    observations: '',
    nota: '',
  },
};

const browser = await chromium.launch();

async function shot(url, file, { width = 1366, height = 950, theme = 'light', fullPage = true } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: theme === 'dark' ? 'dark' : 'light',
  });
  const page = await context.newPage();
  await page.addInitScript((value) => {
    window.localStorage.setItem('theme', value);
  }, theme);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(dir, file), fullPage, animations: 'disabled' });
  await context.close();
}

await shot(`${base}/dev/idioma-mock`, 'qa-form-light.png', { theme: 'light' });
await shot(`${base}/dev/idioma-mock`, 'qa-form-dark.png', { theme: 'dark' });

// Dropdown abierto: debe mostrar los 7 idiomas + "-- (Sin idioma)" + "Otro idioma…".
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 950 }, colorScheme: 'light' });
  const page = await context.newPage();
  await page.addInitScript(() => window.localStorage.setItem('theme', 'light'));
  await page.goto(`${base}/dev/idioma-mock`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(600);
  await page.getByRole('combobox', { name: 'Idioma' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(dir, 'qa-dropdown.png'), fullPage: false });
  await context.close();
}

const orderUrl = `${base}/service-order-print?order=${encodeURIComponent(JSON.stringify(order))}&copy=true`;
await shot(orderUrl, 'qa-preview-print.png', { width: 1320, height: 1000, theme: 'light', fullPage: true });

await browser.close();
console.log('ok');
