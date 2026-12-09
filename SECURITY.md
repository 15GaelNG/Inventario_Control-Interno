# Seguridad

## Reportar un problema

**No abras un issue público:** este repositorio es visible para cualquiera. Avisa directo al equipo de Control
Interno con qué encontraste, cómo reproducirlo y qué datos podría exponer.

Lo mismo si ves **datos reales en el repo** (nombres, números de línea, montos, credenciales): avísanos para
quitarlos; borrarlos en un commit nuevo no los saca de la historia.

## Qué protege el sistema

La web app está abierta a cualquier cuenta de Google, así que lo que protege es su propio inicio de sesión, en capas:

- contraseñas guardadas solo como huella (PBKDF2-HMAC-SHA256), con reglas para elegir una nueva;
- código por correo en un dispositivo nuevo o cuando algo se ve raro, y límite de intentos por correo;
- sesiones que vencen sin uso y se pueden cerrar todas a la vez;
- permisos revisados **en el servidor** por módulo, sección y área;
- bitácora de cada acceso y de cada cambio en las hojas.

El detalle está en [`CLAUDE.md`](CLAUDE.md) («Acceso: contraseñas, código por correo y bitácora») y en
[`docs/bitacora.md`](docs/bitacora.md).

## Secretos

Nunca van al repo: `.clasprc.json`, las llaves de cuentas de servicio, los tokens y las contraseñas (la de Geotab
vive en las Script Properties). El `.gitignore` ya los excluye. Los IDs de libros y carpetas no son secretos: el
acceso lo controla Drive.
