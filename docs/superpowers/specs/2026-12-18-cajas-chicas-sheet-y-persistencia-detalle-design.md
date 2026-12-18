# Cajas Chicas — hoja flexible y persistencia de detalle/monto por file

Fecha: 2026-12-18
Flujo: Generador de reportes / Cajas Chicas (`/generator`, `generatedReports`)

## Intención y porqué

1. El generador rechaza cualquier `.xlsx` cuya hoja no se llame exactamente `Hoja1`. Un archivo válido con hoja renombrada (`Sheet1`, `Hoja 1`, etc.) se limpia y muestra error de procesamiento.
2. Hoy `generatedReports` guarda solo metadatos del reporte (`fileNumber`, `guideName`, `groupName`, `paxCount`, `generatedBy`, `generationDate`). No guarda el detalle de gastos ni el monto generado.
3. Se quiere empezar a guardar **detalle** y **monto total** ligados al **número de file** para futuras estadísticas. `guideName` suele ser la coordinadora (Tatiana), así que el `fileNumber` es la clave estable; no se cambia el comportamiento del campo guía.

## Decisiones tomadas con el usuario

- **Dónde:** extender los documentos existentes de `generatedReports`. Sin colección nueva ni cambios en `firestore.rules`.
- **Cuándo:** al descargar el Excel (individual o ZIP), igual que hoy. No cambia el momento de registro ni los contadores (`generatedReportsCount`).
- **Alcance:** solo guardar los datos ahora; sin pantalla de estadísticas en este cambio.
- **Hoja:** aplicar el fallback de nombre de hoja (preferir `Hoja1`/`Sheet1` sin distinguir mayúsculas/espacios; si no, primera hoja del libro).

## Enfoque elegido

Extender `generatedReports` (Opción A). Alternativas descartadas:
- Nueva colección `cajasChicas` con ID = `fileNumber`: requiere cambiar reglas y definir sobrescritura vs historial; más trabajo y aprobación de reglas.
- Guardar al pulsar «Generar»: altera el momento de los registros/contadores actuales.

## Diseño

### 1. Resolución de hoja

- `resolveProgramSheetName(sheetNames)` en `src/lib/report-generator.ts`:
  1. Coincidencia sin distinguir mayúsculas ni espacios con `Hoja1` o `Sheet1`.
  2. Si no, primera hoja del libro.
  3. `null` solo si el libro no tiene hojas.
- `/generator` usa el helper y ajusta el mensaje de error de formato.
- No se toca el flujo automatizado de órdenes ni componentes compartidos.

### 2. Campos nuevos en `generatedReports`

Cada documento creado al descargar agrega:

- `expenseItems`: array con `{ date, quantity, detail, unitPrice, total, vobOps? }` (el mismo `ExpenseItem` generado).
- `totalAmount`: número, suma de `total` de `expenseItems` (Bs.).
- `startDate`: string `dd/mm/yy` del inicio del tour (el mismo `startDate` del reporte).

Se conservan todos los campos actuales (`fileNumber`, `guideName`, `groupName`, `paxCount`, `generatedBy`, `generationDate`).

- `ReportInfo` en `src/lib/reportService.ts`: los campos nuevos son **opcionales** (los documentos históricos no los tienen).
- El guardado se hace en un solo helper local del generador usado por la descarga individual y por el ZIP, sin duplicar lógica.
- `generatedReports` sigue siendo append-only (create por autenticado, lectura solo admin). No se cambia `firestore.rules` ni el esquema de `userProfiles`.
- Las estadísticas futuras deberán agrupar por `fileNumber` y tratar los documentos viejos sin los campos nuevos como monto 0 / sin detalle.

## No hacer

- Cambiar `firestore.rules`, colecciones o nombres de campos existentes.
- Tocar `serviceOrderProcessor`, órdenes de servicio ni componentes compartidos.
- Escribir migraciones o backfill de documentos históricos.
- Cambiar el momento de guardado ni los contadores actuales.
- Construir pantalla de estadísticas en este cambio.

## Verificación

- `report-generator.test.ts`: resolución de hoja (`Hoja1`, `HOJA1`, `Hoja 1`, `Sheet1`, hoja renombrada, sin hojas).
- `reportService.test.ts`: round-trip de `expenseItems`, `totalAmount` y `startDate`; compatibilidad con documentos viejos sin campos.
- Prueba local en navegador con `11 NOVIEMBRE 2026.xlsx`: subir con `Hoja1` y archivo con hoja renombrada.
- `npm.cmd run typecheck`, `lint`, `test:unit`, `build`.
- Actualizar `CHANGELOG.md` y `docs/FLOWS.md`.

## Versión propuesta

Patch `3.7.5 → 3.7.6` (corrección de carga + persistencia de datos sin pantalla nueva visible).
