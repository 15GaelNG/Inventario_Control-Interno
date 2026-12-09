# Cómo contribuir

Lo básico para que un cambio entre a `master` sin sorpresas. Las reglas completas del código están en
[`CLAUDE.md`](CLAUDE.md); aquí va lo que se revisa en cada PR.

## El flujo

1. Parte de `master` al día y abre **una rama por cambio** (`lineas-facturas`, `resguardos-heredados`…).
2. Prueba en **tu DEV** con `npm run push` (nunca `clasp push` directo: no comprime ni verifica).
3. Corre `npm test`: una prueba que falla por tu cambio no entra. Si ya fallaba en `master`, dilo en el PR.
4. Abre el **Pull Request a `master`** con la plantilla: qué cambia, cómo se probó y qué hay que hacer al desplegar.
5. Producción se despliega aparte, desde `master` y con autorización ([README › Producción](README.md#producción)).

## Antes de abrir el PR

- [ ] **Nada de datos reales en el repo: es público.** Ni números de línea, ni nombres, ni montos, ni IDs de libros
      de producción en pruebas o ejemplos. Usa datos inventados (`4420000001`, `PERSONA DE PRUEBA`).
- [ ] Toda escritura de una hoja pasa por `SheetUtils` (Líneas, por `LineasDatos`) y todo en Drive por `DriveUtils`:
      así queda en la bitácora.
- [ ] Toda función de nivel superior que no sea `api…` empieza con `soloEditor_()`.
- [ ] Lo repetido va a un componente de `src/html/js/componentes/`, no a otra copia.
- [ ] Una pantalla nueva es una entrada en `NAV_GRUPOS` con su módulo en `config/Modulos.gs`; una llamada nueva del
      servidor va en `src/api/<Módulo>.gs`.
- [ ] Se ve bien en celular: `npm run captura -- <escena> --matriz --revisar`.

## Las trampas de Apps Script

Apps Script borra de los `.html` lo que parece comentario, **aunque esté dentro de un string**:

| No escribas | Escribe | Por qué |
|---|---|---|
| `'https://…'` dentro de un `<script>` | `'https:\/\/…'` | Corta la línea en `//` y la página carga en blanco |
| `<?` o `?>` en un comentario de `Index.html` / `FirmaExterna.html` | descríbelo en palabras | Se ejecuta como código del servidor |
| `/*` dentro de un string | escápalo | Se come todo hasta el siguiente `*/` |

`npm run push` revisa la página como la entrega Apps Script, así que lo atrapa antes de que llegue a nadie. La
vista previa local no lo ve.

## Preguntas

Abre un issue o pregunta al equipo. Si encontraste un problema de seguridad, no abras un issue: sigue
[`SECURITY.md`](SECURITY.md).
