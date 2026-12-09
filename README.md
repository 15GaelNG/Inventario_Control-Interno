<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/cm-logo-dark.png">
  <img alt="Ciudad Maderas" src="assets/cm-logo-light.png" width="200">
</picture>

# Control Interno

**El sistema de Control Interno y Flotillas de Ciudad Maderas:** vehículos, líneas telefónicas, caja chica,
gestión de activos y más, en una sola web app hecha con Google Apps Script.

<!-- estadisticas:inicio -->
<a href="assets/readme/lineas-de-codigo.svg"><img alt="líneas de código: 152,038" src="https://img.shields.io/badge/l%C3%ADneas%20de%20c%C3%B3digo-152%2C038-1f4e79?style=flat-square"></a>
<a href="tests/"><img alt="pruebas: 154" src="https://img.shields.io/badge/pruebas-154-3f7d4e?style=flat-square"></a>
<img alt="PRs fusionados: 50" src="https://img.shields.io/badge/PRs%20fusionados-50-7a5c99?style=flat-square">
<img alt="commits: 1,760" src="https://img.shields.io/badge/commits-1%2C760-656d76?style=flat-square">
<!-- estadisticas:fin -->
<a href="https://github.com/15GaelNG/Inventario_Control-Interno/actions/workflows/subir.yml"><img alt="Subir a Apps Script" src="https://github.com/15GaelNG/Inventario_Control-Interno/actions/workflows/subir.yml/badge.svg"></a>
<img alt="Google Apps Script" src="https://img.shields.io/badge/Google%20Apps%20Script-V8-4285F4?style=flat-square&logo=google&logoColor=white">
<img alt="Node 24" src="https://img.shields.io/badge/Node-24-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white">

[Módulos](#qué-hace) · [Cómo está hecho](#cómo-está-hecho) · [Primer día](#primer-día) ·
[Día a día](#día-a-día) · [Producción](#producción) · [Documentación](#documentación)

<img alt="Panorama de Líneas en la vista previa local, con datos de ejemplo" src="assets/readme/panorama-lineas.png" width="820">

</div>

---

## Qué hace

Reemplaza a las apps de AppSheet con las que se llevaba el control. Está **en producción desde el 4 de octubre
de 2026** y cada área ve solo los módulos que le tocan.

| Grupo | Módulos |
|---|---|
| **Servicios Vehiculares** | Vehículos (ficha, documentos, responsiva, adherente, carpetas en Drive), Incidencias, Adquisición, Cambios, Reasignaciones, Verificaciones, Inspección Vehicular y sus tickets, Instalación de Sensores (Geotab), Hologramas, Solicitud de compra |
| **Líneas** | Líneas Telefónicas (plan, facturación, historial), Panorama, Resguardos y cancelaciones, Firmas pendientes, Facturas y adendums, Inventario de Accesorios, Control de Cambios |
| **Gestión de Activos** | Lo que tiene asignado cada persona, ligado a Capital Humano |
| **Caja chica** | Cajas, Arqueos, Cambios de monto y su Panorama |
| **Uber** | Viajes y Tickets |
| **Administración** | Usuarios y permisos (por módulo, sección y área), Datos conectados, Salud, Capital humano, Exportar a Excel |

Además: inicio de sesión propio con código por correo, firma a distancia, PDF de responsivas e inspecciones,
expediente por unidad en Drive, bitácora de cada cambio, modo oscuro y uso desde el celular.

<details>
<summary><b>La gráfica: líneas de código con el tiempo</b></summary>
<br>

<img alt="Líneas de código del repositorio desde septiembre de 2026, por tipo" src="assets/readme/lineas-de-codigo.svg" width="820">

Se rehace sola cada vez que algo entra a `master` ([`tools/readme/estadisticas.js`](tools/readme/estadisticas.js)).

</details>

## Cómo está hecho

| Capa | Qué se usa |
|---|---|
| Servidor | Google Apps Script (V8): `HtmlService` para la página, Sheets como base de datos, Drive para archivos |
| Pantalla | Una sola página con HTML, CSS y JavaScript sin frameworks, armada con componentes propios |
| Herramientas | Node 24 (`clasp`, compresor, vista previa con Chrome, pruebas) y Python con `uv` (migración y cargas) |
| Entrega | `npm run push` comprime y sube; una GitHub Action sube a los DEV y, con un botón, a producción |

```text
src/
├── Code.gs · Router.gs        entrada de la web app y la página
├── Auth.gs                    sesión; contraseñas, código y bitácora de accesos en services/
├── api/<Módulo>.gs            lo que la pantalla llama con google.script.run (api…), un archivo por módulo
├── services/                  la lógica de cada módulo (services/lineas/ es Líneas completo)
├── utils/                     SheetUtils, DriveUtils, HojaServicio, Expediente, Correos, caché…
├── config/                    Entornos.gs (cada proyecto y sus libros), Modulos.gs (el catálogo y permisos)
└── html/
    ├── Index.html             la página: incluye todo en orden
    ├── views/                 una plantilla por pantalla
    ├── js/                    el código de cada módulo y js/componentes/ (Formulario, DataTable, Firma…)
    └── pdf/                   las plantillas de los documentos
tests/                         pruebas de comportamiento y contratos de la arquitectura
tools/                         subir, vista previa, migración, cargas de Líneas, expediente NUCO…
docs/                          por qué las cosas son como son
```

Las reglas de la arquitectura (toda escritura pasa por `SheetUtils`, cada función del editor lleva candado, lo
repetido va a un componente…) están en [`CLAUDE.md`](CLAUDE.md) y casi todas tienen un contrato en `tests/`
que falla si alguien se las salta.

## Primer día

Necesitas **git** y una cuenta `@ciudadmaderas.com`. Node y `clasp` los instala el script, sin permisos de
administrador.

1. Clona el repo:
   ```powershell
   git clone https://github.com/15GaelNG/Inventario_Control-Interno
   cd Inventario_Control-Interno
   ```
2. Activa la Apps Script API en tu cuenta (una vez): <https://script.google.com/home/usersettings>.
3. Corre el script con tu nombre:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup-dev.ps1 -Nombre tunombre
   ```
   Instala fnm + Node, `npm install`, inicia sesión en `clasp`, crea **tu proyecto DEV** de Apps Script, escribe
   tu `.clasp.json` (no va a git) y sube el código. Se puede volver a correr.
4. Dale a tu DEV su configuración: un bloque con su `scriptId` en
   [`src/config/Entornos.gs`](src/config/Entornos.gs) (copia el de otro DEV) o, mientras tanto,
   `configurarEntornoDev` desde el editor. Todo apunta a la base de **pruebas**, nunca a producción.
5. En el editor: **Implementar → Probar implementaciones**. La URL que termina en `/dev` es tu app de pruebas.

## Día a día

```powershell
git switch master; git pull
git switch -c mi-cambio            # una rama por cambio
# … programar …
npm run push                       # comprime, sube a TU DEV y revisa que quedó igual
npm test                           # pruebas y contratos
npm run captura -- inicio          # vista previa local con datos de ejemplo (necesita Chrome)
git push -u origin mi-cambio       # y Pull Request a master
```

| Comando | Qué hace |
|---|---|
| `npm run push` / `push:lab` | Sube comprimido a tu DEV o al laboratorio, y verifica |
| `npm test` | Pruebas de comportamiento y contratos (`test:contratos` solo los segundos) |
| `npm run captura -- <escena>` | Captura de una pantalla en la vista previa local (`todas --matriz --revisar` para celular y tableta) |
| `npm run construir` | Solo comprime, para revisar lo que se va a subir |
| `npm run estadisticas` | Rehace la gráfica y las insignias de este README |

Cómo contribuir, qué revisar antes de abrir un PR y las trampas de Apps Script: [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Producción

Producción sirve **versiones fijas**: subir código no llega a nadie hasta mover los despliegues. Se despliega desde
`master`, con la cuenta que corre la app:

- `node tools/subir/subir.js prod --desplegar "qué cambia"`, o
- el botón **Run workflow** de la Action [Subir a Apps Script](.github/workflows/subir.yml).

Los dos comprimen, suben, revisan el entorno (libros, carpetas, permisos) y mueven **los dos** links a la versión
nueva. Detalle en [`docs/subir-automatico.md`](docs/subir-automatico.md) y en la sección «Producción» de
[`CLAUDE.md`](CLAUDE.md).

## Documentación

- [`docs/`](docs/README.md): el índice por tema (IDs, permisos, bitácora, Líneas, expediente por NUCO, migración…).
- [`CLAUDE.md`](CLAUDE.md): las reglas del código, al detalle.
- [`CHANGELOG.md`](CHANGELOG.md): qué cambió, por mes.
- [`SECURITY.md`](SECURITY.md): cómo reportar un problema de seguridad.

---

<div align="center">
<sub>Hecho por el equipo de Control Interno de Ciudad Maderas.</sub>
</div>
