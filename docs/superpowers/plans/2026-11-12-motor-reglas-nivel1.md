# Motor de Reglas — Nivel 1 (normalización + variantes + diagnóstico)

> **For agentic workers:** Use superpowers:executing-plans. Steps use checkbox (`- [x]`) syntax.

**Goal:** Hacer que el generador automático reconozca variantes de una regla (por ejemplo AM/PM), ignore prefijos/ruido del Excel y muestre cobertura: cuántas líneas del file quedaron sin regla y qué palabra clave sugerir.

**Architecture:** Un módulo puro `serviceOrderRuleMatching.ts` normaliza textos y resuelve qué reglas aplican. `serviceOrderProcessor.ts` usa ese módulo y devuelve un diagnóstico de cobertura. El sheet muestra el diagnóstico después de generar. Las reglas existentes siguen funcionando; las variantes se escriben con `|` en el mismo campo `keyword`.

**Tech Stack:** TypeScript, React, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-12-idioma-orden-design.md` (contexto) + decisiones de esta sesión.

## Global Constraints

- No modificar reglas de Firestore ni datos del usuario.
- No romper el comportamiento actual de generación de servicios.
- Las reglas sin `|` se comportan igual que antes.
- Los tests existentes deben seguir pasando.

## Review Focus

- Una regla `AM` no debe matchear `PM` si el usuario no agregó la variante PM.
- Un texto con acentos/guiones/prefijo `30-` debe matchear igual.
- Las líneas que son notas (`TIENE LETRERO`, `PAX VIP`) no deben sugerirse como reglas de servicio.
- El diagnóstico no debe contar las 9 filas de cabecera del archivo madre.
- La generación no debe cambiar si el diagnóstico falla.

---

### Task 1: Módulo de matching

**Files:**
- Create: `src/lib/serviceOrderRuleMatching.ts`
- Create: `src/__tests__/unit/serviceOrderRuleMatching.test.ts`

**Interfaces:**
- `normalizeRuleText(value: string): string`
- `getRuleKeywords(rule: ServiceOrderRule): string[]`
- `findRuleMatches(text: string, rules: ServiceOrderRule[]): ServiceOrderRuleMatch[]`
- `suggestKeywordFromLine(line: string): string`
- `looksLikeServiceLine(line: string): boolean`

- [x] Test: normalización de acentos, prefijo `30-`, guiones y variantes `A|B`.
- [x] Test: regla AM no matchea PM; regla con variante PM sí.
- [x] Test: sugerencia `Crillon Tours Campers` y `CT-City Tour and Cable Car`.
- [x] Implementar el módulo.

### Task 2: Diagnóstico en el procesador

**Files:**
- Modify: `src/lib/serviceOrderProcessor.ts`
- Modify: `src/__tests__/unit/serviceOrderProcessor.test.ts`

**Interfaces:**
- `ServiceGenerationResult` agrega `diagnostics: ServiceGenerationDiagnostics`.
- `generateServicesFromExcelColumnWithDiagnostics(..., options?: { headerRows?: number })`.

- [x] Test: con `headerRows: 9`, contar líneas de servicio, notas, matches y faltantes.
- [x] Test: una línea sin regla sugiere palabra clave.
- [x] Implementar el diagnóstico y usar `findRuleMatches`.

### Task 3: UI del diagnóstico

**Files:**
- Modify: `src/components/service-order/ServiceOrderGeneratorSheet.tsx`

- [x] Guardar `generationResult.diagnostics` en `generationSummary`.
- [x] Mostrar resumen “X servicios generados · Y líneas sin regla”.
- [x] Lista desplegable de líneas sin coincidencia + sugerencia + link a reglas.
- [x] Mensaje de notas ignoradas.
- [x] Ajustar el toast y el aviso del diálogo de duplicados.

### Task 4: Ayuda para variantes en el editor de reglas

**Files:**
- Modify: `src/app/(main)/admin/edit-service-order-logic/page.tsx`
- Modify: `src/app/(main)/edit-service-order-logic/page.tsx`

- [x] Explicar que `|` separa variantes.
- [x] Placeholder del input con ejemplo AM/PM.

### Task 5: Verificación

- [x] `npm run test:unit`
- [x] `npm run typecheck`
- [x] `npm run lint`
- [x] Prueba con el archivo real: contar líneas y confirmar que el diagnóstico lista las faltantes.
- [x] Revisión independiente del diff.

### Task 6: Nivel 1.5 — casi coincidencias y sospechas lógicas

- [x] Detectar la regla existente más parecida cuando una línea no coincide.
- [x] Mostrar la diferencia legible (ej. “la regla dice AM y la línea dice PM”).
- [x] Sospechar un hueco entre TRF IN y TRF OUT sin servicios generados.
- [x] Sospechar un TRF IN sin TRF OUT (o viceversa).
- [x] Mostrar las sospechas en el panel y en el diálogo de duplicados.
- [x] Tests de casi coincidencia AM/PM y huecos entre traslados.
- [x] Prueba real: `CTFI105793` muestra 22 líneas sin regla, la casi coincidencia PM y 1 sospecha entre traslados.

### Task 7: Ajustes para OP

- [x] Excluir líneas de hotel de las sugerencias (solo sirven para el selector de hotel).
- [x] Mostrar cuántas líneas de hotel se ignoraron.
- [x] Botón “Agregar variante a esta regla” para diferencias seguras (solo AM/PM).
- [x] Diálogo de confirmación y guardado de la variante en la regla existente.
- [x] Generar TRF sin código de vuelo y advertir que OP debe completarlo a mano.
- [x] Tests de líneas de hotel, variante segura y TRF sin vuelo.
- [x] Prueba real: `CTSE107987` muestra 2 líneas de hotel ignoradas, 1 TRF sin vuelo y la casi coincidencia de Arcobaleno sin botón (diferencia de destino, no de modalidad).

### Task 8: Panel simplificado

- [x] Excluir al 100% las líneas que contienen “campers” de las sugerencias.
- [x] Detectar huecos entre TRF IN/OUT y también entre Kasani y TRF (o viceversa).
- [x] Mostrar el panel solo cuando hay un hueco o un servicio que completar.
- [x] Quitar del panel los conteos de filas y servicios generados.
- [x] Mostrar solo posibles faltantes que coinciden con reglas existentes.
- [x] Botón “Agregar variante” si solo cambia AM/PM; “Agregar a la base” con selector de actividad si es una regla nueva.
- [x] Prueba real: `CTFI105793` muestra solo el hueco entre TRF y la línea PM con “Agregar variante”; `CTSE107987` muestra el hueco del TRF y la línea Arcobaleno con “Agregar a la base”.

### Task 9: Filtro por color de celda

- [x] Leer los estilos del Excel con `cellStyles: true`.
- [x] Construir la matriz de celdas verdes claras alineada con las filas reales del archivo.
- [x] Ignorar por completo las celdas verdes (campers/Uyuni) en generación y diagnóstico.
- [x] Mantener el filtro por texto “campers” como respaldo.
- [x] Tests del detector de verde claro y del filtro en el procesador.
- [x] Prueba real: `CTFI105793` detecta 13 celdas verdes, no sugiere `Flamencos-Dinner` y conserva el hueco y la línea PM.

### Task 10: Casi coincidencias seguras e ignorar sugerencia

- [x] Solo considerar “casi coincide” si cambian AM/PM o hasta 2 letras (Levenshtein).
- [x] Rechazar cambios de destino (Puno/Kasani vs Puno/Desaguadero).
- [x] Mostrar en el panel **solo** líneas que realmente coinciden con una regla; no sugerir transferencias genéricas para rellenar un hueco.
- [x] Botón rojo “Descartar sugerencia” junto al botón de agregar variante.
- [x] Al descartar, la sugerencia desaparece de esa generación; si se vuelve a generar, reaparece.
- [x] El aviso de TRF sin código de vuelo queda en “Información pendiente”, separado de las sugerencias.
- [x] Prueba real: `CTSE107987` ya no muestra Arcobaleno/Puno/Kasani; solo el TRF sin vuelo. `CTFI105793` conserva la casi coincidencia AM/PM con botones azul y rojo.

### Task 11: Tono formal de los avisos

- [x] “Para completar a mano” → “Información pendiente”.
- [x] “Completalo manualmente” → “Complete el número de vuelo”.
- [x] “Posibles servicios que quedaron fuera” → “Servicios posiblemente omitidos”.
- [x] “Ignorar sugerencia” → “Descartar sugerencia”.
- [x] “Agregar variante a esta regla” → “Agregar variante a la regla”.
- [x] “Día” → “Fecha”.
- [x] Mensajes de búsqueda, generación, idioma y validación pasados a usted (“Ingrese”, “Seleccione”, “Revise”, “Complete”).
- [x] Tests de validación actualizados.
- [x] Prueba real: `CTSE107987` muestra “Información pendiente / Fecha: 16/11/2026 — Se registró el servicio TRF OUT sin código de vuelo. Complete el número de vuelo.”

### Task 12: Horas automáticas y layout estrecho

- [x] Usar `suggestedTime` de las actividades al generar servicios automáticos.
- [x] Mantener la hora del vuelo como prioridad sobre la hora sugerida.
- [x] Tests de hora sugerida y prioridad del vuelo.
- [x] Eliminar el toast verde de “servicios generados”; el panel solo aparece si hay observaciones.
- [x] Rehacer los campos superiores con grid responsive: una columna en móvil, dos columnas desde 480 px (incluye pantalla dividida de 683/960 px) y cinco columnas desde 1024 px; Ref ocupa el ancho disponible, N° Pax queda fijo en 90 px y el botón “Generar Servicios” usa el ancho completo.
- [x] Verificar a 550 px: sin scroll horizontal y botón completo.
- [x] Prueba real: `CTSE107987` llenó 7 de 9 servicios con hora; los dos restantes no tienen hora sugerida en la base.
