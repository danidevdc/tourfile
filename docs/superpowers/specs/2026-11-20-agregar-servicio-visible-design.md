# «Agregar servicio» visible en Nueva orden + borde por flujo

- **Fecha:** 2026-11-20
- **Estado:** aprobado e implementado
- **Tipo:** ajuste de UI (patch)

## Intención

1. En **Nueva orden** (flujo manual), que la acción de agregar un servicio se
   entienda sin pasar el mouse: botón con texto **«Agregar servicio»** en lugar
   del ícono «+», y la ficha (Fecha / Actividad / Vuelo / Hora / Añadir) ya
   desplegada al abrir el modal.
2. Distinguir de un vistazo los dos modales de creación: **borde celeste azul**
   para «Nueva orden» y **borde verde** para «Generar orden automatizada».

## Alcance

- **Manual:** botón con texto, ficha desplegada por defecto y botón de
  guías/choferes también etiquetado para que la fila quede pareja.
- **Automatizada:** sin cambios de comportamiento; conserva el ícono «+», la
  ficha plegada y su tooltip.
- **Fuera de alcance:** `ServiceOrderEditModal`, previews, tablas, Firestore.

## Decisiones

- El botón «Agregar servicio» sigue siendo un interruptor: se puede plegar y
  desplegar; arranca **desplegado** solo en manual.
- Texto exacto: **«Agregar servicio»** con el ícono `CirclePlus`. El botón de
  guías/choferes pasa a **«Guías / Choferes»** con `UsersRound`.
- Colores: celeste `sky-400` (`dark:sky-500`) y verde `emerald-500`
  (`dark:emerald-400`), borde de 2 px en el `SheetContent`. Como el modal es de
  pantalla completa, el borde enmarca la ventana.
- El título del modal conserva su color actual; el color va solo en el borde.

## Implementación mínima

| Archivo | Cambio |
| --- | --- |
| `shared/useServiceOrderDraft.ts` | Nuevo parámetro opcional `initialAddServiceOpen` (default `false`) para el estado inicial de la ficha. |
| `manual/ManualOrderForm.tsx` | Pasa `initialAddServiceOpen: true`. |
| `shared/ServiceOrderDetailsPanel.tsx` | En manual, botones con texto; en automatizado, íconos con tooltip igual que hoy. |
| `ServiceOrderGeneratorSheet.tsx` | Clase de borde condicional según `isAutomatedMode`. |

Los dos flujos siguen usando el mismo panel compartido: el modo se decide con
la prop `isAutomatedMode` que ya existe. No se duplica el componente.

## Pruebas de contrato

- `manualOrderForm.contract.test.tsx`:
  - existe el botón «Agregar servicio» y la ficha ya está visible al abrir;
  - el contenedor del modal lleva el borde celeste.
- `automatedOrderForm.contract.test.tsx`:
  - no existe «Agregar servicio»; la ficha está plegada;
  - el contenedor del modal lleva el borde verde.
- `serviceOrderGeneratorSheet.manual.test.tsx`: se ajusta solo si alguna
  aserción choca con el nuevo estado inicial.

## Verificación y entrega

- `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test:unit`.
- Evidencia visual antes/después (claro y oscuro) en `test-results/`.
- `CHANGELOG.md` en `[Unreleased]`.
- **Versión propuesta: 3.7.4** (patch; ajuste de UI, sin cambio de datos).
