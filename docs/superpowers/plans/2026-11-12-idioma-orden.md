# Campo IDIOMA en Órdenes de Servicio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [x]`) syntax.

**Goal:** Leer el idioma del archivo madre, autoseleccionarlo, permitir corregirlo y mostrarlo en la orden impresa y en la tabla general, sin romper órdenes antiguas.

**Architecture:** Un módulo puro `idioma.ts` define los 7 idiomas, alias, normalización, etiquetas y colores. `idiomaService.ts` carga/agrega idiomas personalizados y recuerda los rechazados. El parser de Excel extrae el idioma de las primeras filas del archivo madre. La UI usa `IdiomaBadge` (tag con punto y color) en formularios/tabla/móvil y texto plano en mayúsculas en la orden impresa.

**Tech Stack:** Next.js 15, React, TypeScript, Tailwind, Radix (Combobox/Popover/Dialog/AlertDialog), Firebase Firestore, ExcelJS, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-12-idioma-orden-design.md`

## Global Constraints

- No tocar `IDIOMAS` de `guideLiquidationCriteriaService.ts`.
- `ServiceOrderData.idioma?: string` en `serviceOrderGenerator.ts` y `serviceOrderMasterData.ts`.
- `--` es un valor válido explícito; ausente/`undefined` = orden antigua.
- Tag con color y punto solo en la app; en preview/impresión, texto plano en MAYÚSCULAS.
- No push a `develop` ni `master`.
- Todo el código nuevo en español para textos de UI, inglés para nombres técnicos.

## Review Focus

- Un Excel sin etiqueta IDIOMA no debe romper la búsqueda del file.
- Un idioma con acentos/minúsculas (`Ingles`, `INGLÉS`, `English`) debe normalizar.
- Un idioma desconocido no debe bloquear la orden: debe ofrecer agregarlo o dejarlo en `--`.
- Una orden vieja sin `idioma` debe abrir, editarse y guardarse sin errores.
- Split/duplicado deben conservar el idioma.

---

### Task 1: Fundamentos (modelo, catálogo, validación)

**Files:**
- Create: `src/lib/idioma.ts`
- Create: `src/lib/idiomaService.ts`
- Create: `src/__tests__/unit/idioma.test.ts`
- Modify: `src/lib/serviceOrderGenerator.ts`
- Modify: `src/lib/serviceOrderMasterData.ts`
- Modify: `src/lib/serviceOrderDraftValidation.ts`
- Modify: `src/__tests__/unit/serviceOrderDraftValidation.test.ts`

**Interfaces:**
- `SERVICE_ORDER_IDIOMAS: readonly string[]`
- `IDIOMA_NONE = '--'`
- `normalizeIdioma(raw: string): string`
- `canonicalIdioma(raw: string): string | null`
- `detectedIdiomaValue(raw: string): string`
- `idiomaLabel(value: string): string`
- `idiomaPlain(value: string): string`
- `idiomaColor(value: string): string`
- `getIdiomaOptions(): Promise<IdiomaOption[]>`
- `resolveDetectedIdioma(raw: string): Promise<{ value: string; unknown: boolean; ignored: boolean }>`
- `addServiceOrderIdioma(raw: string): Promise<string>`
- `ignoreServiceOrderIdioma(raw: string): Promise<void>`

- [x] Implementar `idioma.ts` con 7 idiomas, alias y colores.
- [x] Implementar `idiomaService.ts` con Firestore + fallback localStorage y cache de sesión.
- [x] Agregar `idioma?: string` a las dos interfaces `ServiceOrderData`.
- [x] Exigir idioma en `getServiceOrderDraftError`.
- [x] Tests de normalización, alias, desconocidos y validación.
- [x] `npm run test:unit -- --run src/lib/idioma.test.ts src/__tests__/unit/serviceOrderDraftValidation.test.ts`

### Task 2: Extracción desde el Excel madre

**Files:**
- Modify: `src/lib/serviceOrderGeneratorHelpers.ts`
- Modify: `src/__tests__/unit/serviceOrderGeneratorHelpers.test.ts`

**Interfaces:**
- `extractIdiomaFromExcelData(excelData: ExcelMatrix, fileColumnIndex: number): string`
- `FileSearchResult` found variant incluye `idioma: string`.

- [x] Implementar `extractIdiomaFromExcelData` (etiqueta IDIOMA en primeras 30 filas; valor a la derecha, debajo o en la columna del file; fallback a valor de idioma conocido).
- [x] Integrarlo en `findFileInExcelData`.
- [x] Tests: etiqueta con valor a la derecha, valor en columna del file, desconocido, ausente.
- [x] `npm run test:unit -- --run src/__tests__/unit/serviceOrderGeneratorHelpers.test.ts`

### Task 3: Primitivas de UI

**Files:**
- Modify: `src/components/ui/combobox.tsx`
- Create: `src/components/ui/idioma-badge.tsx`
- Create: `src/components/ui/idioma-selector.tsx`

- [x] Agregar `renderOption?: (option: ComboboxOption) => React.ReactNode` a `Combobox`.
- [x] Crear `IdiomaBadge` (tag con punto y color; `—` para vacío/`--`).
- [x] Crear `IdiomaSelector` (7 idiomas + `--` + “Otro idioma…”, carga catálogo, diálogo de texto libre).
- [x] `npm run typecheck`

### Task 4: Formularios

**Files:**
- Modify: `src/components/service-order/ServiceOrderGeneratorSheet.tsx`
- Modify: `src/components/service-order/ServiceOrderEditModal.tsx`

- [x] Agregar `idioma` al estado inicial y al `clearFile`.
- [x] Insertar `IdiomaSelector` después de Hotel en nueva orden/automatizada.
- [x] Autocompletar desde `result.idioma` y mostrar `AlertDialog` de idioma desconocido (agregar / `--`).
- [x] Insertar `IdiomaSelector` en editar orden (5º campo).
- [x] Validar en edición: si la orden ya tenía idioma, no permitir dejarlo vacío; legacy puede guardar.
- [x] `npm run typecheck`

### Task 5: Salidas y tabla

**Files:**
- Modify: `src/components/service-order/ServiceOrderPreviewModal.tsx`
- Modify: `src/lib/simplePreviewModal.ts`
- Modify: `src/lib/serviceOrderGenerator.ts`
- Modify: `src/app/(main)/service-order/page.tsx`
- Modify: `src/components/service-order/ServiceOrderMobileCard.tsx`
- Modify: `src/app/(main)/service-order/page.tsx` (estado inicial)

- [x] Preview: fila FILE + IDIOMA como texto plano en mayúsculas; otras filas con `colSpan`.
- [x] Simple preview: mismo layout y CSS.
- [x] Excel: fila FILE + IDIOMA compartida; `headerRowIdx` dinámico.
- [x] Tabla: columna “Idioma” con `IdiomaBadge`, ordenable; ajustar `colSpan`.
- [x] Móvil: badge en la línea de responsables.
- [x] `npm run typecheck`

### Task 6: QA y verificación visual

- [x] `npm run typecheck`
- [x] `npm run lint`
- [x] `npm run test:unit`
- [x] Revisión visual con Playwright a 1366 px y 390 px.
- [x] Revisión de diff por un agente QA.
- [x] Reportar cambios y dejar todo sin commit de push.
