# FLOWS.md — Mapa de módulos, flujos e invariantes

Documento operativo para humanos y agentes de IA. Antes de cambiar un componente compartido, lee la sección del flujo y la tabla de consumidores.

- Reglas globales y checklists: [`AGENTS.md`](../AGENTS.md)
- Protección de ramas: [`BRANCH_PROTECTION.md`](BRANCH_PROTECTION.md)

---

## 1. Órdenes de Servicio — flujo manual ("Nueva orden")

**Entrada:** `/service-order` → botón **Nueva orden** (`handleNewOrderClick`, `isAutomatedMode=false`).

**Componentes clave**

- `src/components/service-order/ServiceOrderGeneratorSheet.tsx` — router de creación: decide manual vs automatizada según `isAutomatedMode`.
- `src/components/service-order/manual/ManualOrderForm.tsx` — formulario manual. Muestra el título "Nueva orden de servicio" y **no** renderiza nada de Excel. Sus reglas también están documentadas en el encabezado del archivo.
- `src/components/service-order/shared/ServiceOrderFormFields.tsx`, `ServiceOrderFileField.tsx`, `useServiceOrderDraft.ts` — piezas comunes a ambos flujos; el manual las usa sin uploader ni búsqueda.
- `src/components/service-order/ServiceOrderSummary.tsx` — resumen/edición de servicios dentro del formulario.
- `src/components/service-order/ServiceOrderEditModal.tsx` — edición posterior de una orden ya guardada (sirve para órdenes de cualquier origen).
- `src/components/service-order/ServiceOrderDesktopTable.tsx` y `ServiceOrderMobileCard.tsx` — listado.

**Servicios / lib**

- `src/lib/serviceOrderStorage.ts` — `saveServiceOrderWithSplit`, `saveServiceOrderInSplitMode`, `saveServiceOrderDuplicated` y lectura/escritura de órdenes.
- `src/lib/serviceOrderDraftValidation.ts` — `getServiceOrderDraftError`, validación única antes de guardar.
- `src/lib/serviceOrderService.ts` — maestros (guías, hoteles, choferes, actividades, vuelos, buses).
- `src/lib/serviceOrderSorting.ts` — ordenamiento de servicios **libre de Excel**, apto para manual.
- `src/lib/idiomaService.ts` — catálogo y detección de idioma.
- `src/lib/serviceOrderSearch.ts` — chequeo de duplicados por file.

**Firestore**

- `serviceOrders` (escritura/lectura).
- `serviceOrderIdiomas`, `serviceOrderIdiomaDecisions` (idioma).
- Lectura de `guides`, `hotels`, `drivers`, `activities`, `flights`, `buses`.

**Invariantes**

- Sin Excel: no uploader, no `input[type=file]`, no búsqueda de file, no sugerencias, no **"Generar Servicios"**.
- `ref` y `nPax` siempre editables; no se muestran lápices de bloqueo.
- **Guardar** permanece deshabilitado hasta: `file` + `idioma` + `guía` + al menos un servicio, y **todos** los servicios con `fecha` y `servicio`.
- Guardar **no** requiere `selectedFile`, `excelData` ni `fileSearchStatus`.
- La ficha de alta de servicios arranca desplegada y el botón dice **«Agregar servicio»**; el modal manual lleva borde celeste. La automatizada conserva el ícono «+», la ficha plegada y borde verde.
- El formulario manual no debe importar `xlsx`, `exceljs`, `excel-utils`, `excelCellStyles`, `serviceOrderProcessor` ni `serviceOrderGeneratorHelpers`. Para ordenar usa `serviceOrderSorting`.

**Tests**

- `src/__tests__/unit/manualOrderForm.contract.test.tsx` — contrato directo del formulario manual: sin Excel, Ref/Pax editables, guardado bloqueado/habilitado.
- `src/__tests__/unit/serviceOrderGeneratorSheet.manual.test.tsx` — router: oculta Excel, Ref/Pax editables, guarda sin Excel, bloquea orden vacía/sin servicios.
- `src/__tests__/unit/serviceOrderDraftValidation.test.ts` — reglas de completitud.
- `src/__tests__/unit/serviceOrderSummary.test.tsx` — resumen compartido.
- `e2e/service-order-summary.spec.ts` — contrato visual del resumen.

**No hacer**

- Agregar Excel "para reutilizar" el flujo automatizado.
- Bloquear Ref/Pax o exigir búsqueda de file.
- Cambiar el orden/mensajes de validación sin actualizar los tests de contrato.
- Importar módulos del motor automatizado desde código manual.

---

## 2. Órdenes de Servicio — flujo automatizado ("Generar orden automatizada")

**Entrada:** `/service-order` → botón **Generar Orden Automatizada** (`handleAutomatedOrderClick`, `isAutomatedMode=true`).

**Componentes clave**

- `ServiceOrderGeneratorSheet` — router de creación; en este flujo monta `isAutomatedMode=true`.
- `src/components/service-order/automated/AutomatedOrderForm.tsx` — formulario automatizado; único que conoce Excel.
- `src/components/service-order/automated/AutomatedOrderImportPanel.tsx` — uploader `.xlsx`, botón **"Generar Servicios"** y panel de diagnóstico.
- `src/components/service-order/shared/ServiceOrderFileField.tsx` — campo File:*; recibe la búsqueda y sugerencias solo del flujo automatizado.
- Panel de generación: servicios generados, líneas faltantes, advertencias de revisión manual, transferencias omitidas y sugerencias de variantes.
- `ServiceOrderSummary` — resumen editable de los servicios generados.

**Servicios / lib**

- `src/lib/serviceOrderProcessor.ts` — `generateServicesFromExcelColumnWithDiagnostics`; aplica reglas, vuelos, horarios y exclusiones.
- `src/lib/serviceOrderGeneratorHelpers.ts` — `findFileInExcelData`, `extractIdiomaFromExcelData`. `sortServiceItems` se re-exporta desde `serviceOrderSorting`.
- `src/lib/excelCellStyles.ts` — matriz de celdas verdes (campers/Uyuni) que se ignoran.
- `src/lib/serviceOrderRuleService.ts` y `serviceOrderRuleMatching.ts` — reglas y coincidencias.
- `src/lib/serviceOrderSearch.ts` — búsqueda exacta del file y duplicados.
- `src/lib/idiomaService.ts` — idioma detectado desde el Excel.
- `xlsx` para leer el archivo y `exceljs` para la exportación final.

**Firestore**

- `serviceOrders` (escritura/lectura).
- `serviceOrderRules` (reglas de generación).
- `serviceOrderIdiomas`, `serviceOrderIdiomaDecisions`.
- Lectura de maestros.

**Invariantes**

- Conserva el cargador `.xlsx`, la búsqueda de file, las sugerencias y **"Generar Servicios"**.
- Conserva el panel de generación y sus advertencias.
- `ref` y `nPax` bloqueados por defecto; se editan solo con el lápiz.
- El bloque de datos tiene opacidad `0.45` hasta que `fileSearchStatus === "found"`.
- **ANAVIN se ignora por completo**: `agency.excludedServiceLineKeywords` (`src/config/agency.ts`) se aplica en `serviceOrderProcessor`; no genera servicio, sugerencia ni advertencia.
- Las celdas verdes (programas de campers/Uyuni) se ignoran.
- La validación de guardado es la misma que en manual, pero el flujo sí puede depender del Excel para generar servicios.

**Tests**

- `src/__tests__/unit/automatedOrderForm.contract.test.tsx` — contrato directo: uploader `.xlsx`, búsqueda, "Generar Servicios", Ref/Pax bloqueados y atenuación.
- `src/__tests__/unit/serviceOrderGeneratorSheet.manual.test.tsx` — casos de modo automatizado (uploader visible, Ref/Pax bloqueados, desbloqueo al volver a manual).
- `src/__tests__/unit/serviceOrderProcessor.test.ts` — motor, exclusiones (ANAVIN), líneas sin vuelo, celdas verdes.
- `src/__tests__/unit/serviceOrderGeneratorHelpers.test.ts` — búsqueda de file e idioma.
- `src/__tests__/unit/serviceOrderGenerator.test.ts` — exportación Excel.
- `src/__tests__/unit/serviceOrderRuleMatching.test.ts`, `serviceOrderRuleService.test.ts` — reglas.

**No hacer**

- Quitar el uploader o la búsqueda "para simplificar".
- Hacer que ANAVIN vuelva a generar servicios o advertencias.
- Quitar el bloqueo de Ref/Pax o la opacidad sin decisión de producto.
- Reutilizar el formulario manual como reemplazo del automatizado.

---

## 3. Generador de reportes / Cajas Chicas

**Entrada:** `/home` → **Cajas Chicas** → `/city-selection` → **La Paz** → `/generator`.

> **Reportes Mensuales** (`/home` → botón **Reportes Mensuales**) abre `MonthlyDownloadModal` para descargar órdenes por mes; no es el generador de cajas chicas.

**Componentes clave**

- `src/app/(main)/generator/page.tsx` — carga del `.xlsx`, búsqueda de file, generación y descarga.
- `src/components/report/ResultsDialogContent.tsx` — resultados y descargas.
- `src/components/service-order/MonthlyDownloadModal.tsx` — descarga mensual de órdenes (flujo separado).

**Servicios / lib**

- `src/lib/report-generator.ts` — `generateExpenseDetails`, `resolveProgramSheetName`, reglas de gastos, armado del reporte.
- `src/lib/reportService.ts` — persistencia y consultas de reportes generados.
- `src/lib/ruleService.ts` — reglas de gastos (`expenseRules`).
- `src/lib/excel-utils.ts` — lectura/escritura de Excel.

**Firestore**

- `generatedReports` (registro de reportes descargados; incluye `fileNumber`, metadatos, `expenseItems`, `totalAmount` y `startDate` en documentos nuevos).
- `expenseRules` (reglas de caja chica).
- `userProfiles.generatedReportsCount` (contador por usuario).

**Invariantes**

- El insumo es un archivo `.xlsx`; el flujo **sí** depende de Excel. La hoja se resuelve con `resolveProgramSheetName` (`Hoja1`/`Sheet1` o, si no, la primera hoja).
- Las reglas de gasto se leen de `expenseRules`; no duplicar reglas en la UI.
- Cada reporte descargado se registra en `generatedReports` con su detalle y monto (`expenseItems`, `totalAmount`, `startDate`) y suma al contador del usuario. Los documentos históricos sin esos campos se toleran.
- La lógica de caja chica es independiente del motor de órdenes de servicio.

**Tests**

- `src/__tests__/unit/report-generator.test.ts`
- `src/__tests__/unit/reportService.test.ts`
- `src/__tests__/unit/ruleService.test.ts`
- `src/__tests__/unit/excel-utils.test.ts`

**No hacer**

- Reutilizar `serviceOrderProcessor` para cajas chicas (son dominios distintos).
- Cambiar el esquema de `expenseRules` sin aprobación y sin tests.
- Mezclar la generación de reportes con la creación de órdenes.

---

## 4. Liquidación de Guías

**Entrada:** `/guide-liquidation`; subrutas:

- `/guide-liquidation/new` — nueva liquidación.
- `/guide-liquidation/by-guide` — vista por guía.
- `/guide-liquidation/criteria` — criterios de idioma/reglas.
- `/guide-liquidation/history` — historial.
- `/guide-liquidation/edit/[id]` — edición.

**Componentes clave**

- `src/components/guide-liquidation/GuideLiquidationForm.tsx`
- `GuideLiquidationTable.tsx`, `GuideLiquidationFooter.tsx`
- `GenerateLiqModal.tsx`, `EditLiqModal.tsx`, `PayModal.tsx`
- `LiquidationPDFPreviewModal.tsx`, `LiquidationViewerModal.tsx`
- `StatusBadge.tsx`, `IdiomaPills.tsx`

**Servicios / lib**

- `src/lib/guideLiquidationService.ts` — CRUD, totales, estados, pago, borrado.
- `src/lib/guideLiquidationCriteriaService.ts` — criterios de idioma y sugerencias.
- `src/lib/guideLiquidationPDF.ts` — PDF de la liquidación.
- `src/lib/serviceOrderStorage.ts` — `markOrdersWithLiquidation` / `unmarkOrdersWithLiquidation`.

**Firestore**

- `guideLiquidations` (liquidaciones).
- `guideLiquidationCriteria` (criterios).
- `serviceOrders` (flag `hasLiquidation`).
- Lectura de `guides`.

**Invariantes**

- `total` se calcula sumando solo los ítems con `checked=true`.
- `guideKey` es una clave normalizada por nombre, **no** un uid de Firebase.
- Al guardar una liquidación se marcan las órdenes involucradas con `hasLiquidation`.
- Al borrar, solo se desmarcan las órdenes si **no quedan** liquidaciones para ese file.
- El PDF se genera desde los datos guardados, no desde estado efímero de la UI.

**Tests**

- `src/__tests__/unit/guideLiquidationService.test.ts`
- `src/__tests__/unit/guideLiquidationCriteriaService.test.ts`

**No hacer**

- Cambiar el cálculo de totales o el marcado de órdenes sin tests.
- Tratar `guideKey` como uid.
- Borrar una liquidación sin evaluar el desmarcado de órdenes.

---

## 5. Timeline

**Entrada:** `/home` → **Timeline de Órdenes** (`/timeline`).

**Componentes clave**

- `src/components/LiveTimeline.tsx`
- `src/app/(main)/timeline/page.tsx`

**Servicios / lib**

- `src/lib/orderTimeline.ts` — construcción de filas, segmentos, estados y filtros.
- `src/lib/orderMonth.ts` — claves de mes.
- `src/lib/serviceOrderStorage.ts` — `getServiceOrdersByMonth`.

**Firestore**

- Solo lectura de `serviceOrders` por mes (con caché).

**Invariantes**

- El timeline es **read-only**: no guarda ni modifica órdenes.
- Los servicios se agrupan por fecha; los huecos no cuentan como servicio.
- Los estados (`upcoming`, `active`, `completed`) dependen de la fecha actual y la zona horaria de La Paz.
- Los filtros no deben disparar lecturas adicionales innecesarias.

**Tests**

- `src/__tests__/unit/orderTimeline.test.ts`
- `src/__tests__/unit/liveTimeline.test.tsx`
- `src/__tests__/unit/orderMonth.test.ts`
- `src/__tests__/unit/serviceOrderMonth.test.ts`

**No hacer**

- Agregar escrituras o acciones de edición al timeline.
- Duplicar la lógica de agrupación en el componente.

---

## 6. Estadísticas

**Entrada:** `/home` → **Estadísticas** (`/statistics`).

**Componentes clave**

- `src/components/statistics/StatisticsDashboard.tsx`
- `KpiCard`, `MatrixCard`, `RankingCard`, `InsightsTrendCard`, `PeriodPicker`, `MultiSelectFilter`, `ExportableCard`.

**Servicios / lib**

- `src/hooks/useStatistics.ts` — carga, filtros y estado.
- `src/lib/statistics/statsService.ts` — carga por meses.
- `statsAggregator`, `statsCanonical`, `statsFilters`, `statsNormalizer`, `statsPeriod`, `statsExport`.

**Firestore**

- Solo lectura de `serviceOrders` por mes (con caché mensual).

**Invariantes**

- Las estadísticas son **read-only**.
- Un pedido por mes; los filtros y exportaciones no vuelven a leer Firestore.
- El período por defecto y los meses visibles se calculan con `statsPeriod`.
- Los datos se normalizan antes de agregar; no mezclar formatos crudos en las tarjetas.

**Tests**

- `statsAggregator.test.ts`, `statsCanonical.test.ts`, `statsExport.test.ts`, `statsFilters.test.ts`, `statsNormalizer.test.ts`, `statsPeriod.test.ts`, `statsService.test.ts`.

**No hacer**

- Introducir fetching por filtro o por render.
- Cambiar fórmulas/criterios sin actualizar los tests de agregación.
- Escribir en Firestore desde este módulo.

---

## 7. Monitor de vuelos

**Entrada:** `/home` → **Control de Vuelos** (`/flight-monitor`). El **Buscador de Vuelos** vive en `/flight-search`.

**Componentes clave**

- `src/app/(main)/flight-monitor/page.tsx` — tablero por día, filas de órdenes, estado NAABOL/AeroAPI.
- `src/app/(main)/flight-search/page.tsx` — búsqueda puntual de vuelos.

**Servicios / lib**

- `src/lib/flightMonitorParsing.ts` — extracción de vuelos/horarios, matching y estados.
- `src/ai/flows/flight-monitor-flow.ts` — snapshot NAABOL.
- `src/ai/flows/find-flight-flow.ts` — búsqueda puntual.
- `src/lib/flightSearchCounterService.ts` — cupos diarios FlightAware/AirLabs.

**Firestore**

- Lectura de `serviceOrders` (próximas órdenes).
- `flightSearchStats` y `airlabsFlightSearchStats` (contadores diarios).

**Invariantes**

- NAABOL es la fuente principal para el día operativo actual; AeroAPI es fallback puntual.
- No consultar el tablero de días futuros como si NAABOL los expusiera.
- Los contadores separan FlightAware y AirLabs; NAABOL no consume cupos.
- El parsing no debe alterar las órdenes.

**Tests**

- `src/__tests__/unit/flightMonitorParsing.test.ts`

**No hacer**

- Cambiar reglas de matching/horarios sin tests.
- Agregar polling agresivo o consultas que consuman cupos sin control.
- Escribir en `serviceOrders` desde el monitor.

---

## 8. Administración / permisos

**Entrada:** `/admin/dashboard` (solo admin) y accesos directos:

- `/admin/data` — datos maestros.
- `/admin/users` — usuarios, roles y módulos.
- `/admin/edit-service-order-logic` — reglas de órdenes.
- `/admin/edit-petty-cash-logic` — reglas de caja chica.
- `/admin/contribute` — aporte de datos maestros.
- `/admin/dashboard` — contadores de vuelos y métricas.

**Componentes clave**

- Páginas admin.
- `src/hooks/useAuth.tsx` — `AppModule`, `isCurrentUserAdmin`, módulos por usuario.
- `AdminLinkCard` y tablas de datos.

**Servicios / lib**

- `src/lib/appConfigService.ts` — roles especiales (`appConfig/specialRoles`).
- `src/lib/serviceOrderCRUD.ts`, `serviceOrderMasterData.ts` — CRUD de maestros.
- `src/lib/serviceOrderRuleService.ts`, `ruleService.ts` — reglas.
- `src/lib/guideLiquidationCriteriaService.ts` — criterios.

**Firestore**

- `userProfiles` (perfil, admin, módulos, contador de reportes).
- `appConfig` (doc `specialRoles`).
- `guides`, `hotels`, `drivers`, `activities`, `flights`, `buses`.
- `serviceOrderRules`, `expenseRules`, `guideLiquidationCriteria`.

**Invariantes**

- Los módulos visibles se controlan con `AppModule` y `hasModule(...)`.
- Solo admin accede a `/admin/*`; las páginas validan y redirigen.
- Los cambios de permisos se reflejan en el menú y en las rutas.
- El CRUD de maestros no debe crear duplicados ni borrar datos referenciados sin confirmación.

**Tests**

- `src/__tests__/unit/appConfigService.test.ts`
- `src/__tests__/unit/validators.test.ts`
- `src/__tests__/unit/serviceOrder.mocked.test.ts`
- `src/__tests__/unit/serviceOrder.crud.test.ts`

**No hacer**

- Cambiar reglas de Firestore, roles o módulos sin aprobación explícita.
- Ejecutar migraciones o seeds sin aprobación.
- Borrar maestros referenciados por órdenes.

---

## Componentes compartidos y consumidores

| Componente / lib | Archivo | Consumidores | Flujos afectados | Precaución |
| --- | --- | --- | --- | --- |
| `ServiceOrderGeneratorSheet` | `src/components/service-order/ServiceOrderGeneratorSheet.tsx` | `/service-order`, tests de contrato | Manual + automatizada | Router: solo decide el flujo; no debe concentrar Excel |
| `shared/*` | `src/components/service-order/shared/` | `ManualOrderForm`, `AutomatedOrderForm`, router, tests | Manual + automatizada | Única superficie compartida; sin Excel ni lógica exclusiva de un flujo |
| `ServiceOrderSummary` | `src/components/service-order/ServiceOrderSummary.tsx` | `ServiceOrderGeneratorSheet`, `ServiceOrderEditModal`, `ServiceOrderDesktopTable`, `/dev/ui-kit`, tests | Manual, automatizada, edición, preview | Cambios de props/layout afectan a todos |
| `ServiceOrderEditModal` | `src/components/service-order/ServiceOrderEditModal.tsx` | `/service-order` | Edición de órdenes de cualquier origen | No asumir que la orden viene de Excel |
| `ServiceOrderPreviewModal` | `src/components/service-order/ServiceOrderPreviewModal.tsx` | `/service-order`, `/service-order-print` | Vista previa / impresión | Sirve a ambos orígenes |
| `serviceOrderProcessor` | `src/lib/serviceOrderProcessor.ts` | `AutomatedOrderForm` | Automatizada | No importar desde manual; ANAVIN excluido por config |
| `serviceOrderGeneratorHelpers` | `src/lib/serviceOrderGeneratorHelpers.ts` | `AutomatedOrderForm` | Automatizada | Solo Excel/búsqueda; no usar en manual |
| `serviceOrderSorting` | `src/lib/serviceOrderSorting.ts` | `ManualOrderForm`, tests | Manual (y quien necesite ordenar sin Excel) | Libre de Excel; opción correcta para manual |
| `excelCellStyles` | `src/lib/excelCellStyles.ts` | `AutomatedOrderForm` | Automatizada | Celdas verdes = campers/Uyuni, se ignoran |
| `serviceOrderGenerator` | `src/lib/serviceOrderGenerator.ts` | `/service-order` (exportación), tests | Órdenes guardadas de ambos orígenes | Exporta Excel; no confundir con la generación desde Excel |
| `serviceOrderStorage` | `src/lib/serviceOrderStorage.ts` | service-order, timeline, estadísticas, liquidación, monitor, tests | Todos los flujos de órdenes | Contrato de datos; no cambiar campos/flags sin aprobación |
| `serviceOrderSearch` | `src/lib/serviceOrderSearch.ts` | `/service-order`, sheet | Manual (duplicados) + automatizada (búsqueda) | La búsqueda exacta de file es del flujo automatizado |
| `idiomaService` | `src/lib/idiomaService.ts` | `ManualOrderForm`, `AutomatedOrderForm`, edición, preview, tests | Manual + automatizada | El idioma es obligatorio para guardar |
| `orderTimeline` | `src/lib/orderTimeline.ts` | `LiveTimeline` | Timeline | Solo lectura; no duplicar agrupación |
| `useAuth` / `AppModule` | `src/hooks/useAuth.tsx` | Home, menú, rutas y admin | Todos | Los permisos se validan por módulo y admin |
| `report-generator` | `src/lib/report-generator.ts` | `/generator` | Cajas Chicas | Dominio separado de órdenes |
| `guideLiquidationService` | `src/lib/guideLiquidationService.ts` | `/guide-liquidation/*` | Liquidación | Totales, estados y flags de órdenes |

---

## Manual vs Automatizada

| Aspecto | Manual ("Nueva orden") | Automatizada ("Generar orden automatizada") |
| --- | --- | --- |
| **Entrada** | `/service-order` → **Nueva orden** | `/service-order` → **Generar Orden Automatizada** |
| **Componente** | `ManualOrderForm` (router con `isAutomatedMode=false`) | `AutomatedOrderForm` (router con `isAutomatedMode=true`) |
| **Título del formulario** | "Nueva orden de servicio" | "Generar orden automatizada" |
| **Color del modal** | Borde celeste (`sky-400`) | Borde verde (`emerald-500`) |
| **Excel / uploader** | ❌ No existe | ✅ Cargador `.xlsx` obligatorio para generar |
| **Búsqueda de file** | ❌ No existe | ✅ Botón de búsqueda + sugerencias |
| **"Generar Servicios"** | ❌ No existe | ✅ Existe y usa `serviceOrderProcessor` |
| **Panel de generación** | ❌ No aplica | ✅ Servicios generados, faltantes y advertencias |
| **Ref / Pax** | ✅ Editables siempre | 🔒 Bloqueados; se editan con el lápiz |
| **Opacidad de datos** | 1 (sin atenuar) | `0.45` hasta `fileSearchStatus === "found"` |
| **Guardado** | Requiere file + idioma + guía + ≥1 servicio, todos con fecha y actividad; **no depende de Excel** | Misma validación; los servicios pueden venir de Excel |
| **ANAVIN** | No aplica (no hay parsing) | Se ignora por completo (servicio, sugerencia y advertencia) |
| **Imports permitidos** | Sin Excel ni motor automatizado (ESLint lo bloquea en `manual/**`) | Puede usar `xlsx`, `exceljs`, `serviceOrderProcessor`, `serviceOrderGeneratorHelpers`, `excelCellStyles` |
| **Test de contrato** | `manualOrderForm.contract.test.tsx` + `serviceOrderGeneratorSheet.manual.test.tsx` (casos manuales) | `automatedOrderForm.contract.test.tsx` + `serviceOrderGeneratorSheet.manual.test.tsx` (casos automatizados) + tests del motor |

---

## Regla de oro

Si un cambio parece "limpiar" o "unificar" los dos flujos de órdenes, **detente**: probablemente estás a punto de romper uno de los dos. Cambia solo el flujo objetivo, deja el otro intacto y demuéstralo con tests de ambos.
