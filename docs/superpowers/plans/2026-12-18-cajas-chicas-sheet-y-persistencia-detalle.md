# Cajas Chicas — hoja flexible y persistencia de detalle/monto Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aceptar archivos de programa con hojas renombradas y guardar en `generatedReports` el detalle de gastos, el monto total y la fecha de inicio de cada reporte descargado, ligado al número de file.

**Architecture:** Un helper puro en `report-generator.ts` resuelve la hoja; el generador lo usa al leer el Excel. Un helper puro en `reportService.ts` arma el documento de `generatedReports` a partir del reporte en memoria; las descargas individual y ZIP lo usan para persistir `expenseItems`, `totalAmount` y `startDate`.

**Tech Stack:** Next.js 15 (App Router), React 18, TypeScript, Firebase Firestore v10, xlsx 0.18, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-cajas-chicas-sheet-y-persistencia-detalle-design.md`

## Global Constraints

- No cambiar `firestore.rules`, nombres de colecciones ni campos existentes; `generatedReports` sigue append-only (create por usuario autenticado, lectura solo admin).
- Los campos nuevos de `ReportInfo` son opcionales para tolerar documentos históricos sin ellos (`expenseItems?: ExpenseItem[]`, `totalAmount?: number`, `startDate?: string`).
- No cambiar el momento del guardado (sigue en la descarga individual/ZIP) ni los contadores (`generatedReportsCount`).
- No tocar el flujo automatizado de órdenes, `serviceOrderProcessor` ni componentes compartidos.
- No agregar pantalla de estadísticas en este cambio.
- El working tree actual tiene cambios sin commitear de Estadísticas: **no stagear ni commitear esos archivos**; preparar solo los archivos listados en cada tarea (para `CHANGELOG.md`/`docs/FLOWS.md`, que ya tienen ediciones previas, usar staging selectivo de nuestros hunks o un worktree aislado desde `develop`).
- Versión propuesta: patch `3.7.5 → 3.7.6`.

## Review Focus

- Libro con `Hoja1` y otras hojas: debe elegir `Hoja1`, no la primera.
- Libro con una sola hoja renombrada (`Programa`, `Sheet1`, `Hoja 1`): debe cargar usando esa hoja.
- Archivo sin hojas o inválido: debe lanzar error controlado y limpiar el campo, sin romper la página.
- Documentos históricos de `generatedReports` sin `expenseItems`/`totalAmount`/`startDate`: deben seguir leyéndose y mostrándose sin error.
- Reporte con `expenseItems: []`: debe guardar `expenseItems: []` y `totalAmount: 0` sin fallar.

---

### Task 1: Resolución flexible de hoja del Excel de programa

**Files:**
- Modify: `src/lib/report-generator.ts` (agregar `resolveProgramSheetName` antes de `resolveQuantity`)
- Modify: `src/app/(main)/generator/page.tsx` (import, uso en `handleFileChange` y mensaje de error)
- Test: `src/__tests__/unit/report-generator.test.ts`

**Interfaces:**
- Produces: `resolveProgramSheetName(sheetNames: string[]): string | null`

- [ ] **Step 1: Escribir el test que falla**

En `src/__tests__/unit/report-generator.test.ts`, importar `resolveProgramSheetName` desde `@/lib/report-generator` y agregar:

```ts
it('resolveProgramSheetName prefers Hoja1/Sheet1 and falls back to the first sheet', () => {
  expect(resolveProgramSheetName(['Hoja1', 'Resumen'])).toBe('Hoja1');
  expect(resolveProgramSheetName(['Resumen', 'HOJA1'])).toBe('HOJA1');
  expect(resolveProgramSheetName(['Hoja 1'])).toBe('Hoja 1');
  expect(resolveProgramSheetName(['Datos', 'Sheet1'])).toBe('Sheet1');
  expect(resolveProgramSheetName(['Programa'])).toBe('Programa');
  expect(resolveProgramSheetName(['Resumen', 'Programa'])).toBe('Resumen');
  expect(resolveProgramSheetName([])).toBeNull();
});
```

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `npx vitest run src/__tests__/unit/report-generator.test.ts`
Expected: FAIL por `resolveProgramSheetName` no exportado / no es función.

- [ ] **Step 3: Implementar el helper y usarlo en el generador**

En `src/lib/report-generator.ts`:

```ts
export function resolveProgramSheetName(sheetNames: string[]): string | null
```

Regla: si `sheetNames` está vacío → `null`. Buscar primero `hoja1` y luego `sheet1` comparando `trim().toLowerCase()`; si no aparece, repetir comparando sin espacios internos (`replace(/\s+/g, '')`). Si no hay coincidencia, devolver `sheetNames[0]`.

En `src/app/(main)/generator/page.tsx` importar el helper y reemplazar `const sheetName = "Hoja1";` por:

```ts
const sheetName = resolveProgramSheetName(workbook.SheetNames);
if (!sheetName) {
  throw new Error("El archivo no contiene hojas de cálculo.");
}
const worksheet = workbook.Sheets[sheetName];
```

Cambiar el fallback del toast de procesamiento a `"No se pudo procesar el archivo Excel. Asegúrate de que sea un formato válido (.xlsx o .xls)."`.

- [ ] **Step 4: Verificar que pasa el test y typecheck**

Run: `npx vitest run src/__tests__/unit/report-generator.test.ts && npm.cmd run typecheck`
Expected: PASS y typecheck sin errores.

- [ ] **Step 5: Commit**

```bash
git add src/lib/report-generator.ts "src/app/(main)/generator/page.tsx" src/__tests__/unit/report-generator.test.ts
git commit -m "fix(cajas): aceptar archivos con hoja renombrada"
```

---

### Task 2: Guardar detalle, monto total y fecha de inicio en `generatedReports`

**Files:**
- Modify: `src/lib/reportService.ts`
- Modify: `src/app/(main)/generator/page.tsx` (descarga individual y ZIP)
- Modify: `src/__tests__/unit/reportService.test.ts`
- Modify: `CHANGELOG.md` y `docs/FLOWS.md` (solo hunks de Cajas Chicas)

**Interfaces:**
- Consumes: `GeneratedReportInfo` y `ExpenseItem` (exportados por `@/lib/report-generator`).
- Produces:
  - `ReportInfo` gana campos opcionales `expenseItems?: ExpenseItem[]`, `totalAmount?: number`, `startDate?: string`.
  - `buildReportPersistenceData(report: GeneratedReportInfo, generatedBy: string): Omit<ReportInfo, 'id' | 'generationDate'>`

- [ ] **Step 1: Escribir los tests que fallan**

En `src/__tests__/unit/reportService.test.ts` importar `buildReportPersistenceData` y agregar tests:

```ts
it('buildReportPersistenceData includes expenseItems, summed totalAmount and startDate', () => {
  const data = buildReportPersistenceData({
    id: 'r1',
    fileNumber: 'CTFI111685',
    guideName: 'INT',
    originalProgramFileName: '11 NOVIEMBRE 2026.xlsx',
    groupName: 'GUERINI LUCA MR x2 Ref. 2177864',
    paxCount: '2',
    generationDate: new Date(),
    occurrenceCount: 1,
    isDuplicateInstance: false,
    startDate: '13/11/26',
    expenseItems: [
      { date: '13/11/26', quantity: '1', detail: 'TAXI', unitPrice: 30, total: 30 },
      { date: '15/11/26', quantity: '2', detail: 'TIWANAKU', unitPrice: 100, total: 200 },
    ],
  }, 'user@example.com');

  expect(data).toMatchObject({
    fileNumber: 'CTFI111685',
    guideName: 'INT',
    generatedBy: 'user@example.com',
    totalAmount: 230,
    startDate: '13/11/26',
  });
  expect(data.expenseItems).toHaveLength(2);
});

it('buildReportPersistenceData stores empty detail with totalAmount 0', () => {
  const data = buildReportPersistenceData({
    id: 'r2', fileNumber: 'CTFI110498', guideName: 'INT', originalProgramFileName: 'x.xlsx',
    groupName: 'GRUPO', paxCount: '16', generationDate: new Date(), occurrenceCount: 1,
    isDuplicateInstance: false, startDate: '01/11/26', expenseItems: [],
  }, 'u1');
  expect(data.expenseItems).toEqual([]);
  expect(data.totalAmount).toBe(0);
});

it('saveReportInfoToFirestore persists expense detail and legacy docs remain readable', async () => {
  setCollectionDocs('generatedReports', [
    { id: 'legacy', data: { fileNumber: 'OLD', guideName: 'TATIANA', groupName: 'G', paxCount: '1', generatedBy: 'u', generationDate: new Date() } },
  ]);
  const report = buildReportPersistenceData({
    id: 'r3', fileNumber: 'CTFI111685', guideName: 'INT', originalProgramFileName: 'x.xlsx',
    groupName: 'G', paxCount: '2', generationDate: new Date(), occurrenceCount: 1,
    isDuplicateInstance: false, startDate: '13/11/26',
    expenseItems: [{ date: '13/11/26', quantity: '1', detail: 'TAXI', unitPrice: 30, total: 30 }],
  }, 'u1');
  await saveReportInfoToFirestore(report);
  const reports = await getAllReportsFromFirestore();
  const saved = reports.find(r => r.fileNumber === 'CTFI111685');
  expect(saved?.expenseItems?.[0].detail).toBe('TAXI');
  expect(saved?.totalAmount).toBe(30);
  expect(saved?.startDate).toBe('13/11/26');
  const legacy = reports.find(r => r.fileNumber === 'OLD');
  expect(legacy?.expenseItems).toBeUndefined();
  expect(legacy?.totalAmount).toBeUndefined();
});
```

- [ ] **Step 2: Correr los tests para verificar que fallan**

Run: `npx vitest run src/__tests__/unit/reportService.test.ts`
Expected: FAIL porque `buildReportPersistenceData` no existe.

- [ ] **Step 3: Implementar los tipos y el helper en `reportService.ts`**

- Importar `import type { ExpenseItem, GeneratedReportInfo } from '@/lib/report-generator';`
- Agregar a `ReportInfo`: `expenseItems?: ExpenseItem[]; totalAmount?: number; startDate?: string;`
- Exportar:

```ts
export function buildReportPersistenceData(
  report: GeneratedReportInfo,
  generatedBy: string
): Omit<ReportInfo, 'id' | 'generationDate'> {
  return {
    fileNumber: report.fileNumber,
    guideName: report.guideName,
    groupName: report.groupName,
    paxCount: report.paxCount,
    generatedBy,
    expenseItems: report.expenseItems,
    totalAmount: report.expenseItems.reduce((sum, item) => sum + item.total, 0),
    startDate: report.startDate,
  };
}
```

- [ ] **Step 4: Usar el helper en las dos descargas del generador**

En `src/app/(main)/generator/page.tsx` importar `buildReportPersistenceData`.

- Descarga individual (`handleApiExcelDownload`): reemplazar el objeto pasado a `saveReportInfoToFirestore` por `buildReportPersistenceData(report, currentUser.email || currentUser.uid)`.
- Descarga ZIP (`handleDownloadAll`): reemplazar el objeto agregado a `successfulReportInfos` por `buildReportPersistenceData(report, currentUser.email || currentUser.uid)`.

Mantener los guards `if (currentUser?.uid)` existentes y los mismos momentos de guardado/contadores.

- [ ] **Step 5: Verificar tests y typecheck**

Run: `npx vitest run src/__tests__/unit/reportService.test.ts src/__tests__/unit/report-generator.test.ts && npm.cmd run typecheck`
Expected: PASS y typecheck sin errores.

- [ ] **Step 6: Documentar y verificar todo**

- `CHANGELOG.md` en `[Unreleased]`: agregar sección «Cajas Chicas — archivo y estadísticas» con (1) acepta hojas renombradas usando `Hoja1`/`Sheet1` o la primera hoja; (2) `generatedReports` guarda `expenseItems`, `totalAmount` y `startDate` al descargar, asociado a `fileNumber`.
- `docs/FLOWS.md` sección 3: actualizar Firestore (`generatedReports` con detalle/monto/fecha de inicio), invariantes (se guarda al descargar, documentos históricos sin campos nuevos se toleran) y Tests si aplica.
- Correr:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test:unit
npm.cmd run build
```

Expected: typecheck y build OK, lint 0 errores nuevos, `reportService.test.ts` y `report-generator.test.ts` verdes. Nota: `serviceOrderMonth.test.ts` tiene 4 fallos preexistentes por `localStorage.clear()` no definido; no tocarlos en este cambio.
- Verificación local en navegador (Chromium/WebKit o local con sesión simulada): subir `11 NOVIEMBRE 2026.xlsx` (hoja `Hoja1`) y una copia con la hoja renombrada a `Sheet1`; confirmar que ambas muestran el archivo seleccionado y buscan un file (p. ej. `CTFI111685`).

- [ ] **Step 7: Commit**

```bash
git add src/lib/reportService.ts "src/app/(main)/generator/page.tsx" src/__tests__/unit/reportService.test.ts CHANGELOG.md docs/FLOWS.md
git commit -m "feat(cajas): guardar detalle y monto por file en generatedReports"
```

(Recordar staging selectivo en `CHANGELOG.md` y `docs/FLOWS.md` para no incluir cambios previos de Estadísticas.)
