# Campo IDIOMA en Órdenes de Servicio

- **Fecha:** 2026-11-12
- **Estado:** propuesto, pendiente de aprobación
- **Tipo:** feature visual + datos (no es un fix)

## Intención

Agregar el idioma del grupo a la orden de servicio: leerlo automáticamente del
archivo madre, permitir corregirlo, guardarlo y mostrarlo en la orden impresa y
en la tabla general.

## Decisiones ya tomadas por el usuario

1. **Orden impresa / preview:** Opción A — `IDIOMA` en la misma fila de `FILE`,
   alineado a la derecha, como **texto plano en MAYÚSCULAS**: sin tag, sin punto
   y sin color.
2. **Tabla general:** Opción 1 — columna "Idioma" con tag de color.
3. **Tag de color:** se usa en todas las pantallas de la app (formulario,
   edición, tabla y móvil). La única excepción es la orden impresa/preview, que
   muestra el texto plano.
4. **Obligatorio:** sí, pero `--` (sin idioma) es un valor válido explícito.
   Si la orden automatizada no logra detectar un idioma de la base, muestra un
   aviso y deja el campo en `--`.
5. **Idioma desconocido:** la primera vez que aparece, el sistema pregunta si se
   desea agregar. Si acepta, se agrega al catálogo y queda disponible para las
   próximas órdenes. Si rechaza, la orden se guarda con `--` y la decisión se
   recuerda para no volver a preguntar por ese idioma.
6. **Órdenes antiguas:** no tienen el dato, se muestran con `—` y no bloquean
   la edición ni el guardado. No hay migración ni backfill.

## Modelo de datos

`ServiceOrderData.idioma?: string` en:

- `src/lib/serviceOrderGenerator.ts`
- `src/lib/serviceOrderMasterData.ts`

Valores canónicos: `ESPAÑOL`, `INGLÉS`, `ITALIANO`, `FRANCÉS`, `ALEMÁN`,
`JAPONÉS`, `CHINO`, `--` (sin idioma) o texto libre en mayúsculas para un idioma
no registrado.

`--` representa una elección explícita de "sin idioma". El campo ausente
(`undefined`) representa una orden antigua.

Firestore no necesita cambios de esquema: `data.idioma` viaja dentro del objeto
`data` que ya se guarda. Las copias por split/duplicado usan `{ ...orderData }`,
así que heredan el idioma automáticamente.

## Constantes compartidas

Nuevo módulo `src/lib/idioma.ts`:

- `SERVICE_ORDER_IDIOMAS`: los 7 idiomas base.
- `SERVICE_ORDER_IDIOMA_LABELS`: etiquetas con acentos.
- `SERVICE_ORDER_IDIOMA_COLORS`: color y clases de badge.
- `normalizeIdioma(value)`: mayúsculas, sin acentos, alias
  (`INGLÉS`/`Ingles`/`ENGLISH` → `INGLES`, etc.).
- `isKnownIdioma(value)` y `formatIdioma(value)`.

Nuevo `src/lib/idiomaService.ts` para el catálogo y las decisiones del usuario:

- `getServiceOrderIdiomas()`: lee los idiomas del catálogo (Firestore) y cae a
  los 7 base si no existe la colección.
- `addServiceOrderIdioma(name)`: agrega un idioma nuevo al catálogo.
- `getIgnoredIdiomas()` / `ignoreIdioma(name)`: recuerda los idiomas que el
  usuario decidió no agregar, para preguntar solo la primera vez.

**No se modifica** `IDIOMAS` de `guideLiquidationCriteriaService.ts`: agregarle
Francés y Chino cambiaría la matriz de precios de liquidación.

## Lectura del archivo madre

- Extender `FileSearchResult` con `idioma: string`.
- En `findFileInExcelData()`:
  1. buscar la etiqueta `IDIOMA` en las primeras ~15 filas alrededor de la
     columna del file (comparación normalizada, sin acentos ni espacios);
  2. tomar el valor a la derecha de la etiqueta; si no existe, debajo; si no,
     la celda de la columna del file en la fila de la etiqueta;
  3. si no hay etiqueta, buscar en la columna del file un valor que coincida
     con un idioma conocido;
  4. normalizar el valor; si es un idioma desconocido no vacío, devolverlo tal
     cual para que la UI lo trate como "no registrado".
- `handleSearchFile()` autocompleta `orderData.idioma` junto con `ref`, `nPax`
  y `hotel`.
- Si no se detecta nada: `idioma = ''`; el formulario arranca en `--`.

## Interfaz

### Selector

Componente reutilizable `IdiomaSelector` + `IdiomaBadge`:

- 7 idiomas con punto de color.
- Opción `-- (Sin idioma)`.
- Opción `Otro idioma…` con texto libre.
- Borde y fondo verde cuando tiene un valor válido, igual que File/Ref/PAX/Hotel.

### Nueva orden y orden automatizada

- Campo `Idioma *` después de Hotel.
- Autoseleccionado desde el Excel.
- El selector usa el tag de color con punto en la app.
- Si el valor detectado no está en el catálogo y es la primera vez que aparece:
  se muestra un diálogo "Idioma detectado no registrado" con dos acciones:
  **Sí, agregar idioma** o **No, dejarlo en `--`**.
  - Si agrega: se suma al catálogo y queda seleccionado.
  - Si no agrega: el campo queda en `--` y la decisión se guarda para no volver
    a preguntar por ese idioma.
- Validación: no se puede guardar sin una elección (un idioma o `--`).

### Editar orden

- Quinto campo del bloque de datos principales, con tag de color.
- Orden antigua: se muestra `—`, se puede completar, y guardar sin elegir no
  rompe nada.

### Orden impresa / preview

Opción A en los dos renderizadores:

- `src/components/service-order/ServiceOrderPreviewModal.tsx`
- `src/lib/simplePreviewModal.ts`

```
FILE:    CTFI108057                    IDIOMA:  INGLÉS
```

El idioma va como **texto plano en mayúsculas**, sin tag, sin punto y sin color.
Si no hay dato: `—`.

### Exportación Excel

`src/lib/serviceOrderGenerator.ts`: misma fila compartida FILE + IDIOMA.
La fila de encabezado de servicios se calcula dinámicamente
(`2 + infoData.length`) para que agregar la fila no rompa la tabla.

### Tabla general

- `src/app/(main)/service-order/page.tsx`: columna "Idioma" entre
  Responsable(s) y Estado, con badge compacto y ordenable.
- `src/components/service-order/ServiceOrderMobileCard.tsx`: el badge va en la
  línea de responsables; no se agrega columna en móvil.

## Validación y compatibilidad

- `getServiceOrderDraftError()` exige idioma (incluido `--`) al crear/generar.
- El modal de edición permite guardar una orden antigua sin idioma; si la orden
  ya tenía idioma, no permite dejarlo vacío.
- Todos los consumidores leen `data.idioma ?? ''`.

## Pruebas y verificación

- `src/lib/idioma.test.ts`: normalización, alias, desconocidos.
- `serviceOrderGeneratorHelpers.test.ts`: idioma conocido, con acentos,
  desconocido y ausente.
- `npm run typecheck`, `npm run lint`, `npm run test:unit`.
- Revisión visual con Playwright a 1366 px y 390 px.
- Verificación de split/duplicado y órdenes antiguas.

## Fuera de alcance

- CRUD de idiomas en administración.
- Cambios en la matriz de precios de liquidación.
- Backfill/migración de órdenes históricas.
