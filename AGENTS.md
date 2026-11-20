# AGENTS.md — Guardrails para agentes de IA

Este repo tiene flujos de negocio parecidos que **comparten componentes**. El error más caro hasta hoy fue agregar Excel al flujo de **Nueva orden** (manual) porque vive en el mismo `ServiceOrderGeneratorSheet` que la **orden automatizada**.

Antes de editar, identifica el módulo y el flujo exacto. Si un cambio toca un componente compartido, debes probar **todos** sus consumidores.

El formulario está separado en `manual/ManualOrderForm`, `automated/AutomatedOrderForm` y piezas comunes en `shared/`. `ServiceOrderGeneratorSheet` es solo el router que elige uno según `isAutomatedMode`.

---

## Mapa de módulos y flujos

| Módulo / flujo | Entrada principal | Componentes clave | Servicios / lib | Firestore |
| --- | --- | --- | --- | --- |
| **Órdenes de Servicio — manual** | `/service-order` → **Nueva orden** | `ServiceOrderGeneratorSheet` (router), `manual/ManualOrderForm`, `shared/ServiceOrderFormFields`, `ServiceOrderSummary`, `ServiceOrderEditModal` | `serviceOrderStorage`, `serviceOrderDraftValidation`, `serviceOrderSorting`, `serviceOrderService`, `idiomaService` | `serviceOrders`, `serviceOrderIdiomas`, `serviceOrderIdiomaDecisions`; lee maestros |
| **Órdenes de Servicio — automatizada** | `/service-order` → **Generar Orden Automatizada** | `ServiceOrderGeneratorSheet` (router), `automated/AutomatedOrderForm`, `AutomatedOrderImportPanel`, panel de generación, `ServiceOrderSummary` | `serviceOrderProcessor`, `serviceOrderGeneratorHelpers`, `excelCellStyles`, `serviceOrderRuleService`, `serviceOrderSearch`, `idiomaService` | Las mismas de órdenes; reglas en `serviceOrderRules` |
| **Generador de reportes / Cajas Chicas** | `/home` → **Cajas Chicas** → `/city-selection` → **La Paz** → `/generator` | Página `generator`, `ResultsDialogContent` | `report-generator`, `reportService`, `ruleService`, `excel-utils` | `generatedReports`, `expenseRules`; contador en `userProfiles` |
| **Liquidación de Guías** | `/guide-liquidation` y subrutas `new`, `by-guide`, `criteria`, `history`, `edit/[id]` | `components/guide-liquidation/*` | `guideLiquidationService`, `guideLiquidationCriteriaService`, `guideLiquidationPDF` | `guideLiquidations`, `guideLiquidationCriteria`; lee/escribe flags en `serviceOrders` |
| **Timeline** | `/timeline` | `LiveTimeline` | `orderTimeline`, `orderMonth`, `serviceOrderStorage` | Solo lectura de `serviceOrders` (por mes) |
| **Estadísticas** | `/statistics` | `StatisticsDashboard`, tarjetas y filtros | `useStatistics`, `lib/statistics/*` | Solo lectura de `serviceOrders` (por mes) |
| **Monitor de vuelos** | `/home` → **Control de Vuelos** (`/flight-monitor`) | Página `flight-monitor`; buscador en `/flight-search` | `flightMonitorParsing`, `ai/flows/flight-monitor-flow`, `ai/flows/find-flight-flow`, `flightSearchCounterService` | Lee `serviceOrders`; contadores en `flightSearchStats` / `airlabsFlightSearchStats` |
| **Administración / permisos** | `/admin/dashboard`, `/admin/data`, `/admin/users`, `/admin/edit-*-logic`, `/admin/contribute` | Páginas admin, `useAuth` (`AppModule`) | `appConfigService`, `serviceOrderCRUD`, `serviceOrderMasterData`, `serviceOrderRuleService`, `ruleService` | `userProfiles`, `appConfig`, maestros (`guides`, `hotels`, `drivers`, `activities`, `flights`, `buses`), reglas |

Detalle por flujo, invariantes y tests: [`docs/FLOWS.md`](docs/FLOWS.md).

---

## Reglas que no se deben romper

### Órdenes de Servicio — flujo manual ("Nueva orden")

- **Sin Excel**: no mostrar uploader, `input[type=file]`, búsqueda de file, sugerencias de file ni botón **"Generar Servicios"**.
- **Ref y Pax editables** desde el inicio (sin lápiz, sin bloqueo).
- **Guardado bloqueado** hasta cumplir: `file` + `idioma` + `guía` + **al menos un servicio**, y **todos** los servicios deben tener fecha y actividad. El mensaje debe indicar qué falta (`getServiceOrderDraftError`).
- **El guardado no depende de Excel**: nunca exigir `selectedFile`, `excelData` ni `fileSearchStatus === "found"` para guardar una orden manual.
- No importar en `src/components/service-order/manual/**`: `xlsx`, `exceljs`, `@/lib/excel-utils`, `@/lib/excelCellStyles`, `@/lib/serviceOrderProcessor`, `@/lib/serviceOrderGeneratorHelpers`, ni nada de `automated/`. ESLint lo bloquea.
- Para ordenar servicios usa `@/lib/serviceOrderSorting` (libre de Excel), **no** `serviceOrderGeneratorHelpers`.

### Órdenes de Servicio — flujo automatizado ("Generar Orden Automatizada")

- **Conserva Excel**: cargador `.xlsx`, búsqueda de file, sugerencias y botón **"Generar Servicios"**.
- **Conserva el panel de generación** (servicios generados, líneas faltantes, advertencias, transferencias omitidas).
- **Ref y Pax bloqueados** por defecto; se editan solo con el botón de lápiz.
- **Opacidad reducida** del bloque de datos hasta que la búsqueda encuentre el file (`fileSearchStatus !== "found"`).
- **ANAVIN se ignora por completo**: no genera servicio, sugerencia ni advertencia. La lista vive en `agency.excludedServiceLineKeywords` (`src/config/agency.ts`) y la aplica `serviceOrderProcessor`.
- No "simplificar" el flujo automatizado reutilizando `ManualOrderForm` ni moviendo Excel a `shared/`.

### Datos y Firestore

- **No tocar** `firestore.rules`, esquema de colecciones, índices, migraciones (`runMigrateRoots`), scripts de datos ni lógica de persistencia **sin aprobación explícita** del usuario.
- No ejecutar migraciones, seeds, borrados ni escrituras masivas contra Firestore.
- No cambiar nombres de colecciones/campos ni el significado de flags (`hasLiquidation`, `isRoot`, `splitFrom`, etc.).
- Si un cambio de UI requiere un campo nuevo, primero propón el cambio de datos y espera aprobación.

### Componentes compartidos

- `ServiceOrderGeneratorSheet` es el **router** de manual y automatizada. No debe contener Excel, uploader, búsqueda de file ni lógica de negocio: eso vive solo en `automated/`.
- `ServiceOrderSummary` se usa en el sheet, en la edición, en la tabla de escritorio, en la vista previa y en el UI kit. Un cambio de layout/props afecta a todos.
- `src/components/service-order/shared/` es la **única** superficie compartida: contratos (`types.ts`), campos (`ServiceOrderFormFields`), file field, panel de detalle y `useServiceOrderDraft`. No debe contener Excel ni lógica exclusiva de un flujo.
- No crear un segundo componente "parecido" sin revisar si debe ser shared. No duplicar reglas de negocio en la UI.

---

## Checklist "antes de editar"

1. **Identifica módulo y flujo**: ¿manual, automatizada, cajas chicas, liquidación, timeline, estadísticas, vuelos o admin? Escribe cuál en el PR.
2. **Busca todos los usos del componente compartido** que vas a tocar. Por ejemplo:
   - `ServiceOrderGeneratorSheet`
   - `ServiceOrderSummary`
   - `ServiceOrderEditModal`
   - `serviceOrderProcessor`
   - `isAutomatedMode`
3. **Lista los flujos afectados** y confirma si el cambio debe aplicar a uno o a varios.
4. **Escribe o actualiza un test por flujo**. Si tocas el sheet compartido, los tests de manual **y** automatizado deben cubrir el comportamiento.
5. **Verifica** antes de entregar:
   ```powershell
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd run test:unit
   ```

---

## Lectura obligatoria al iniciar

Al empezar un chat o retomar el repo:

1. Lee este `AGENTS.md` completo.
2. Lee `docs/FLOWS.md` y la sección del flujo que vas a tocar.
3. Lee el test de contrato del flujo (tabla de tests).
4. Si `graphify-out/` existe y está fresco, úsalo para consultas de arquitectura.

No empieces a editar hasta completar esta lectura.

---

## Plan obligatorio antes de editar

Incluso para un cambio mínimo, escribe un plan breve (3–6 bullets) antes de tocar código:

1. Flujo/módulo afectado.
2. Componentes compartidos y consumidores revisados.
3. Cambio mínimo propuesto.
4. Tests de contrato que se actualizarán.
5. Verificación: typecheck, lint, tests, build y evidencia visual si aplica.
6. Versión propuesta si se va a publicar.

Para un cambio de una línea, el plan puede ser de tres líneas; no lo omitas.

---

## Evidencia visual y funcional

- **Cambios de UI:** captura del estado **antes** y **después**, en claro/oscuro si aplica. Guarda las imágenes en `test-results/` y comparte las rutas.
- **Cambios de lógica, datos o backend:** no se exige captura; la evidencia son tests, diff y salida de comandos.
- No se acepta “se ve bien” sin evidencia.

---

## Versionado y release

- **“Súbelo”** significa: rama corta → PR a `develop` → CI → merge → PR de release `develop` → `master` → CI → merge.
- Bug fix, ajuste de UI o refactor interno: **patch** (`3.7.3 → 3.7.4`).
- Nueva funcionalidad visible: **minor** (`3.7.4 → 3.8.0`).
- Cambio incompatible: **major** (`3.8.0 → 4.0.0`).
- Solo documentación: **sin bump**, salvo que se publique como release.
- El agente debe indicar la versión propuesta en el plan y actualizar `CHANGELOG.md` si hay cambio visible.

---

## Graphify y ahorro de tokens

- `graphify-out/` es un grafo de arquitectura: úsalo para preguntas de relaciones, consumidores y ubicación de módulos antes de leer archivos.
- Un grafo viejo puede mentir. Revisa la fecha de `graphify-out/GRAPH_REPORT.md`; si es anterior al último release grande, regenéralo con el skill `graphify` antes de confiar en él.
- Graphify no sustituye los tests, `AGENTS.md` ni `docs/FLOWS.md`.

---

## Definición de terminado

- [ ] Plan breve y flujos afectados escritos antes de editar.
- [ ] `npm.cmd run typecheck` sin errores.
- [ ] `npm.cmd run lint` sin **errores nuevos** (puede haber warnings preexistentes).
- [ ] `npm.cmd run test:unit` en verde.
- [ ] `npm.cmd run build` si no hay dev server levantado (no lo ejecutes si el usuario pidió no hacerlo).
- [ ] Evidencia visual antes/después si cambió UI.
- [ ] `CHANGELOG.md` actualizado si cambió comportamiento visible.
- [ ] Versión propuesta (patch/minor/major/sin bump) indicada.
- [ ] `graphify-out/` regenerado si se usó y estaba viejo.
- [ ] PR con los flujos afectados marcados y los tests por flujo indicados.

---

## Tests de contrato por flujo

| Flujo | Tests que lo protegen |
| --- | --- |
| **Manual** | `src/__tests__/unit/manualOrderForm.contract.test.tsx`, `serviceOrderGeneratorSheet.manual.test.tsx` (primeros 4 casos), `serviceOrderDraftValidation.test.ts`, `serviceOrderSummary.test.tsx`, `e2e/service-order-summary.spec.ts` |
| **Automatizada** | `src/__tests__/unit/automatedOrderForm.contract.test.tsx`, `serviceOrderGeneratorSheet.manual.test.tsx` (casos de modo automatizado), `serviceOrderProcessor.test.ts` (incluye ANAVIN), `serviceOrderGeneratorHelpers.test.ts`, `serviceOrderGenerator.test.ts`, `serviceOrderRuleMatching.test.ts`, `serviceOrderRuleService.test.ts` |
| **Órdenes (núcleo)** | `serviceOrder.crud.test.ts`, `serviceOrder.guides.test.ts`, `serviceOrder.activity.test.ts`, `serviceOrder.mocked.test.ts`, `serviceOrderQuery.test.ts`, `serviceOrderMonth.test.ts`, `serviceOrderSummary.test.tsx` |
| **Idioma** | `idioma.test.ts`, `serviceOrderDraftValidation.test.ts`, casos de idioma en `serviceOrderGeneratorSheet.manual.test.tsx` |
| **Cajas Chicas / reportes** | `report-generator.test.ts`, `reportService.test.ts`, `ruleService.test.ts`, `excel-utils.test.ts` |
| **Liquidación de Guías** | `guideLiquidationService.test.ts`, `guideLiquidationCriteriaService.test.ts` |
| **Timeline** | `orderTimeline.test.ts`, `liveTimeline.test.tsx`, `orderMonth.test.ts`, `serviceOrderMonth.test.ts` |
| **Estadísticas** | `statsAggregator.test.ts`, `statsCanonical.test.ts`, `statsExport.test.ts`, `statsFilters.test.ts`, `statsNormalizer.test.ts`, `statsPeriod.test.ts`, `statsService.test.ts` |
| **Monitor de vuelos** | `flightMonitorParsing.test.ts` |
| **Admin / permisos** | `appConfigService.test.ts`, `validators.test.ts`, `serviceOrder.mocked.test.ts` |
| **Visual / responsive** | `e2e/visual-smoke.spec.ts`, `e2e/service-order-summary.spec.ts` |

---

## Flujo de ramas

- Se trabaja en **`develop`** (o en una rama corta que salga de `develop`).
- Los features/fixes se integran a `develop` por **Pull Request**.
- **`master` es solo release**: se actualiza con un **merge desde `develop`** (PR de release). **Nunca** commit directo a `master`.
- No hacer `force push` ni borrar `master`/`develop`.
- El check requerido es **`test`** (job del workflow `.github/workflows/test.yml`; GitHub lo reporta así en la API).
- Configuración recomendada y script idempotente: [`docs/BRANCH_PROTECTION.md`](docs/BRANCH_PROTECTION.md) y `scripts/protect-branches.ps1`.
- La protección ya está aplicada: PR obligatorio, check `test`, 0 aprobaciones, sin force push ni borrado, y aplica a admins.

```text
feature/*  ──PR──▶  develop  ──PR de release (merge)──▶  master
```
