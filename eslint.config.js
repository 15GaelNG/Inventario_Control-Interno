/**
 * ESLint (17-dic): revisa el código sin correrlo y avisa de lo que hoy solo truena en producción, como un nombre que
 * no existe (`no-undef`) o lo que se declara y nadie usa (`no-unused-vars`). `npm run lint`.
 *
 * Lo propio del proyecto: en Apps Script todos los .gs comparten un solo espacio global (LineasRepo se declara en un
 * archivo y se usa en treinta sin importarlo), y lo mismo los <script> de la pantalla (los include de Index.html). ESLint
 * revisa archivo por archivo, así que aquí se le da la lista de lo que declaran TODOS juntos (`declaradosEn`): solo
 * marca un nombre que no declara ningún archivo, ni el navegador, ni Apps Script.
 */
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const globals = require('globals');
const html = require('eslint-plugin-html');

const SRC = path.join(__dirname, 'src');

function archivos(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? archivos(p, ext) : p.endsWith(ext) ? [p] : [];
  });
}

/** Los nombres que declara un pedazo de JS en su nivel superior (function, const, let, var, class). */
function nombresDe(js) {
  let ast;
  try { ast = acorn.parse(js, { ecmaVersion: 2022, sourceType: 'script', allowReturnOutsideFunction: true }); } catch (e) { return []; }
  const salida = [];
  const patron = (p) => {
    if (!p) return;
    if (p.type === 'Identifier') salida.push(p.name);
    else if (p.type === 'ObjectPattern') p.properties.forEach((x) => patron(x.value || x.argument));
    else if (p.type === 'ArrayPattern') p.elements.forEach(patron);
    else if (p.type === 'AssignmentPattern') patron(p.left);
    else if (p.type === 'RestElement') patron(p.argument);
  };
  ast.body.forEach((n) => {
    if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) salida.push(n.id.name);
    if (n.type === 'VariableDeclaration') n.declarations.forEach((d) => patron(d.id));
  });
  return salida;
}

/** { nombre: 'readonly' } de lo que declaran todos los archivos juntos. */
function declaradosEn(lista, extraer) {
  const o = {};
  lista.forEach((f) => extraer(fs.readFileSync(f, 'utf8')).forEach((js) => nombresDe(js).forEach((n) => { o[n] = 'readonly'; })));
  return o;
}

const scriptsDe = (texto) => [...texto.replace(/\r\n/g, '\n').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

// Apps Script: sus servicios y los avanzados de appsscript.json (Sheets, People, Drive…)
const manifiesto = JSON.parse(fs.readFileSync(path.join(SRC, 'appsscript.json'), 'utf8'));
const appsScript = Object.fromEntries([
  'SpreadsheetApp', 'DriveApp', 'DocumentApp', 'SlidesApp', 'FormApp', 'GmailApp', 'MailApp', 'CalendarApp', 'ContactsApp',
  'ScriptApp', 'PropertiesService', 'CacheService', 'LockService', 'Utilities', 'Session', 'Logger', 'HtmlService',
  'ContentService', 'UrlFetchApp', 'XmlService', 'CardService', 'Charts', 'Browser', 'Maps', 'LanguageApp', 'Jdbc', 'Blob',
  'MimeType', 'console',
].concat(((manifiesto.dependencies || {}).enabledAdvancedServices || []).map((s) => s.userSymbol)).map((n) => [n, 'readonly']));

const servidor = declaradosEn(archivos(SRC, '.gs'), (t) => [t]);
const pantalla = declaradosEn(archivos(path.join(SRC, 'html'), '.html'), scriptsDe);

const reglas = {
  'no-undef': 'error',
  // Lo de nivel superior se usa desde otro archivo (o es una función del editor): solo lo local cuenta
  'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-duplicate-case': 'error',
  'no-dupe-else-if': 'error',
  'no-const-assign': 'error',
  'no-self-assign': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-func-assign': 'error',
  'no-import-assign': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
};

module.exports = [
  {
    files: ['src/**/*.gs'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: Object.assign({}, globals.es2021, appsScript, servidor) },
    rules: reglas,
  },
  {
    files: ['src/**/*.html'],
    plugins: { html },
    languageOptions: {
      ecmaVersion: 2022, sourceType: 'script',
      // google.script.run, y las librerías que Index.html carga de un CDN (Chart.js, su plugin de etiquetas y los íconos)
      globals: Object.assign({}, globals.browser, globals.es2021, { google: 'readonly', Chart: 'readonly', ChartDataLabels: 'readonly', lucide: 'readonly' }, pantalla),
    },
    rules: reglas,
  },
];
