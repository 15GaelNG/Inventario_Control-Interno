# Documentación del Control Interno

Por dónde entrar según lo que traigas.

## Si vas a tocar los IDs o las llaves

| Documento | Para qué |
|---|---|
| [ids.md](ids.md) | **El modelo.** Qué formato tiene un ID, por qué ese y no otro, los prefijos por hoja, y las reglas de negocio ya confirmadas. Empieza aquí. |
| [ensayo-final.md](ensayo-final.md) | **El guion de la corrida**, paso por paso: el ensayo en el laboratorio y el viernes en el libro bueno. Con qué esperar en cada paso y cuándo NO seguir. |
| [ids-asignacion.md](ids-asignacion.md) | **El procedimiento.** Cómo se le pone ID a lo que ya existe, dónde va cada referencia, el pipeline con su respaldo y su reversa, y de dónde nacen los IDs nuevos. |
| [limpieza-spreadsheet.md](limpieza-spreadsheet.md) | **La bitácora.** Lo que de verdad se ejecutó el 29/09/2026, con los números, dónde quedaron los respaldos y qué quedó pendiente. |

## Si vas a tocar datos que se copian entre hojas

| Documento | Para qué |
|---|---|
| [relaciones.md](relaciones.md) | Por qué varias hojas guardan copias de columnas que pertenecen a otra, y cómo se mantienen iguales. Se lee junto con `ids.md`. |

## Si vas a construir un módulo

| Documento | Para qué |
|---|---|
| [mapeo-modulos.md](mapeo-modulos.md) | Qué módulo de AppSheet corresponde a qué hoja, y en qué estado está cada uno. |
| [lineas-homologacion.md](lineas-homologacion.md) | **El diagnóstico de Líneas**, medido contra producción. Por qué la FK NO es el problema, y qué sí. **Empieza por el aviso de arriba: el módulo se reestructuró el 30/09/2026 y hay partes que ya no aplican.** |
| [lineas-estado.md](lineas-estado.md) | Líneas hoy: qué hace, hojas, Drive, archivos y cómo se publica (5-oct-2026). |
| [helpdesk-integracion.md](helpdesk-integracion.md) | Cómo mostrar en la app lo que muestra el helpdesk de TI sin su cooperación (estrategia B: token por usuario). Lo medido del helpdesk y lo que ya hace el módulo. |

## Lo que hay que saber antes de tocar producción

Cinco cosas que no están en el código y que muerden:

1. **Agregar, mover o quitar una COLUMNA rompe la app de AppSheet** hasta que alguien
   regenere el esquema en su editor, y les pega a los usuarios en campo. Quitar *filas* no.
   Detalle en [ids.md](ids.md).
2. **`getSheetByColumns` elige la hoja por sus columnas, no por su nombre**, y desempata por
   más filas. Una copia con la misma forma compite. Detalle en
   [limpieza-spreadsheet.md](limpieza-spreadsheet.md).
3. **Producción no tiene la hoja `PERFILES`**, y por eso los permisos usan el ROL viejo y
   todos entran. Correr `configurarPermisos()` allá dejaría a 40 personas sin módulos hasta
   que alguien les asigne perfil. Detalle en
   [limpieza-spreadsheet.md](limpieza-spreadsheet.md).
4. **`VEHICULOS` guarda estatus dentro de sus columnas de datos**: `BAJA VEHICULAR`,
   `FUERA DE SERVICIO`, `NUCO SIN INFORMACION` y `SIN ESPECIFICAR` ocupan **1,124 celdas
   fuera de lugar en 13 columnas** — `SEDE` y `UBICACION` 309 cada una, `DEPARTAMENTO` 139,
   `RESPONSABLE VEHICULO` 125, `PLACA` 84. La mitad de la flota (323 de 648) tiene al menos
   una. Sincronizar sin filtrarlas *borra* el dato bueno de los otros módulos. Y ojo con la
   otra mitad del problema: `INSPECCION VEHICULAR` e `INCIDENCIAS` son **bitácoras
   fechadas**, no cachés — su departamento es el del día del evento y corregirlo reescribe
   el pasado. Detalle en [relaciones.md](relaciones.md), inventario celda por celda en
   [`migracion-2026-09/inconsistencias-vehiculos.xlsx`](migracion-2026-09/inconsistencias-vehiculos.xlsx).
5. **El catálogo `DEPARTAMENTOS` está desactualizado** y no sirve para validar: le faltan
   `OOAM TECNICO` y `OOAM ADMINISTRATIVO`, que son áreas reales de 25 vehículos activos.
   Validar contra él rechaza datos buenos.

## Los Excel y fotos de la migración (septiembre de 2026)

Viven en [`migracion-2026-09/`](migracion-2026-09/). Son **fotos** de cuando se pusieron los IDs y se limpió
el libro (29 y 30-sep-2026), no tableros: no se actualizan solos.

| Archivo | Qué trae |
|---|---|
| `prefijos-ids.xlsx` | Prefijos por módulo, el formato del ID, reglas confirmadas y pendientes por persona |
| `auditoria-ids.xlsx` | Una fila por hoja: columna vieja, columna nueva y un ejemplo de cada lado para cotejar |
| `pestanas-sin-uso.xlsx` | Las pestañas que el código no nombra, con su riesgo |
| `fechas-de-alta.xlsx` | Qué columna de fecha representa el alta de cada hoja |
| `inconsistencias-vehiculos.xlsx` | `VEHICULOS` contra las 5 hojas que copian sus datos, y el relleno dentro de `VEHICULOS` mismo |
| `inconsistencias-vehiculos-dev.xlsx` | Lo mismo, medido en la BD de pruebas |
| `limpiezas-planeadas.xlsx` | Qué se asumió y qué se iba a limpiar en los datos (lo genera `tools/limpiezas/generar.py`) |
| `ensayo-antes.json`, `ensayo-despues.json`, `dev-antes.json` | Las fotos del verificador externo antes y después del ensayo ([ensayo-final.md](ensayo-final.md)) |

## El resto, por tema

| Tema | Documentos |
|---|---|
| Subir y desplegar | [subir-automatico.md](subir-automatico.md) (la Action, `subir.js`, los dos links de producción) |
| Código y arquitectura | [homologacion-codigo.md](homologacion-codigo.md) (componentes, `SheetUtils`, `HojaServicio`, las fases), [pdf-motor.md](pdf-motor.md) y [su sesión del 5-nov](pdf-motor-sesion-2026-11-05.md), [modo-oscuro.md](modo-oscuro.md) |
| Permisos y auditoría | [permisos-arbol.md](permisos-arbol.md), [bitacora.md](bitacora.md) |
| Personas | [personas-ligas.md](personas-ligas.md), [personas-unificar.md](personas-unificar.md) |
| Líneas | [lineas-carta-cancelacion.md](lineas-carta-cancelacion.md), [lineas-cancelaciones-descuadre.md](lineas-cancelaciones-descuadre.md) |
| Expediente por NUCO (Drive) | [nucos-expediente.md](nucos-expediente.md), [nucos-inspecciones.md](nucos-inspecciones.md), [nucos-servicios.md](nucos-servicios.md), [nucos-verificaciones.md](nucos-verificaciones.md), [nucos-verificaciones-app.md](nucos-verificaciones-app.md), [nucos-sensores-app.md](nucos-sensores-app.md), [nucos-fase3-pendiente.md](nucos-fase3-pendiente.md) |
| Rendimiento y espacio | [responsiva-vehicular-lentitud.md](responsiva-vehicular-lentitud.md), [espacio-y-bases-de-datos.md](espacio-y-bases-de-datos.md) |
| Migración (septiembre) | [guion-lab.md](guion-lab.md), [ensayo-final.md](ensayo-final.md), [`appsheet/`](appsheet/) |
| Incidentes | [incidente-2026-10-14-firmas-carpeta-vieja.md](incidente-2026-10-14-firmas-carpeta-vieja.md) |
