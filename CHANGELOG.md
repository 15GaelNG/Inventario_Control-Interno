# Cambios

Lo más importante de cada mes. El detalle está en los [Pull Requests](https://github.com/15GaelNG/Inventario_Control-Interno/pulls?q=is%3Apr+is%3Amerged)
y en [`docs/`](docs/README.md). Producción sirve versiones fijas: lo que se fusiona a `master` llega a la gente
cuando se despliega (ver [README › Producción](README.md#producción)).

## Diciembre 2026

- **Líneas: Facturas y adendums**: qué ya se cargó del proveedor y qué falta, por mes (#50).
- **Resguardos**: los equipos guardados desde antes del panel entran EN RESGUARDO y sin área, para poder
  entregarlos a líneas (#51).
- **Líneas**: una línea sale de Dirección General (#52), y se junta con su línea actual un número anterior que el
  cuadre había dejado suelto como CANCELADA (#53).
- **Gestión de Activos** completa con solo su permiso, para Capital Humano; el rol CLIENT la ve con todas las áreas
  (#47, #48).
- **Temporada de Navidad** sobre un núcleo común de temporadas (#49).
- README, raíz del repo ordenada y gráfica de líneas de código que se actualiza sola.

## Noviembre 2026

- **Un solo motor de PDF**: los 7 documentos se generan en HTML, sin Google Docs (#18, #22, #27, #28, #34, #36, #37).
- **Expediente**: un solo motor para las carpetas de Drive de vehículos, equipos y líneas (#25, #26, #31).
- **Líneas: cancelaciones**: todas las canceladas (también las de antes del sistema), la carta como un solo
  camino y la proyección total (#29, #32, #33, #35, #41).
- **Marca Control Interno / Flotillas CM**: logos y apariencia por persona y por módulo (#13, #14), logo
  «Terrenos Premium» (#42).
- **Modo oscuro** con más contraste y el componente `Carga` para lo que está cargando (#19).
- **Sesión**: copia de respaldo para que perder la caché no saque a nadie (#30), 180 min sin uso y 24 h de máximo (#40).
- **Bitácora**: cada DEV con su propio libro de LOGS (#38).
- **Producción**: la cuenta que despliega queda fija en `tools/subir/destinos.json` (#43, #44, #46).

## Octubre 2026

- **4-oct: corte a producción.** La web app reemplaza a AppSheet en el día a día.
- **Permisos en árbol**: módulo → sección, perfiles por área y alcance por departamento (rol CLIENT para POST VENTA).
- **Acceso**: contraseñas con huella, código por correo en dispositivos nuevos, recuperación por enlace y bitácora
  de accesos.
- **Bitácora de ingresos y cambios**: toda escritura pasa por `SheetUtils`/`DriveUtils` y queda anotada (#6, #7, #8).
- **Homologación del código**: componentes compartidos, `app.html` y Líneas partidos por pantallas, una `api…` por
  módulo (#4, #5).
- **Panorama de Líneas** contra la factura del proveedor (#12) y el cuadre de líneas contra el reporte.
- **Expediente por NUCO** en Drive: verificaciones, inspecciones, sensores y responsivas en la carpeta de su unidad.

## Septiembre 2026

- Arranque: login propio, roles y los primeros módulos (Accesorios, Incidencias).
- Un proyecto DEV de Apps Script por persona y `setup-dev.ps1` (#1).
- **Migración**: IDs en todas las hojas, llaves y referencias, limpieza del libro y ensayo en el laboratorio
  ([`docs/ids.md`](docs/ids.md), [`docs/migracion-2026-09/`](docs/migracion-2026-09/)).
