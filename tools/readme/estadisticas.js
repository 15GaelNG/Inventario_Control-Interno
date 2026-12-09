#!/usr/bin/env node
/**
 * Estadísticas del README: la gráfica de líneas de código con el tiempo y las insignias.
 *
 *   node tools/readme/estadisticas.js            (o npm run estadisticas)
 *
 * Lee SOLO la historia de git (nada de las hojas ni de Apps Script) y escribe:
 *   - assets/readme/lineas-de-codigo.svg  la gráfica, con modo claro y oscuro;
 *   - README.md, entre <!-- estadisticas:inicio --> y <!-- estadisticas:fin -->: las insignias con los números.
 *
 * Cómo cuenta: recorre los commits de master por su primer padre (el estado de master cada día, no lo que
 * había en una rama a medias), se queda con el último de cada día y suma las líneas que agregó y quitó cada
 * archivo (`git diff --numstat`) desde el primer commit. Así, el total de un día es exactamente cuántas líneas
 * tenían esos archivos ese día, sin abrir uno solo. Las imágenes y los JSON no cuentan.
 *
 * Lo corre solo la Action `.github/workflows/estadisticas.yml` cada vez que algo entra a master. Sin
 * dependencias y sin servicios de fuera que lean el repo: sigue funcionando si el repo se hace privado (las
 * insignias son de shields.io pero estáticas: el número va en la URL, shields.io no lee nada).
 */
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..');
const SALIDA_SVG = path.join(RAIZ, 'assets', 'readme', 'lineas-de-codigo.svg');
const README = path.join(RAIZ, 'README.md');

/** Cada línea de código cae en una de estas; lo que no, no cuenta (docs, imágenes, datos). El orden es el de la pila. */
const CATEGORIAS = [
  { id: 'servidor', nombre: 'Servidor (.gs)', claro: '#1f4e79', oscuro: '#6ea8de', es: (r) => /^src\/.*\.gs$/.test(r) },
  { id: 'pantallas', nombre: 'Pantallas y PDF (.html)', claro: '#c08a1e', oscuro: '#e9b949', es: (r) => /^src\/.*\.html$/.test(r) },
  { id: 'pruebas', nombre: 'Pruebas', claro: '#3f7d4e', oscuro: '#7cc48f', es: (r) => /^tests\/.*\.(c|m)?js$|^tests\/.*\.py$/.test(r) },
  { id: 'herramientas', nombre: 'Herramientas', claro: '#7a5c99', oscuro: '#b99ad6', es: (r) => /^tools\/.*\.((c|m)?js|py|ps1)$|^[^/]+\.ps1$/.test(r) },
];

function git(args) {
  return execFileSync('git', args, { cwd: RAIZ, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

function categoriaDe(ruta) {
  const c = CATEGORIAS.find((x) => x.es(ruta));
  return c ? c.id : null;
}

/** El estado de master al final de cada día: [{ hash, dia }], del más viejo al más nuevo. */
function diasDeMaster(rama) {
  const porDia = new Map();
  git(['log', '--first-parent', '--reverse', '--format=%H %cs', rama]).trim().split('\n').forEach((l) => {
    const [hash, dia] = l.split(' ');
    porDia.set(dia, hash); // el último del día gana
  });
  return [...porDia].map(([dia, hash]) => ({ dia, hash }));
}

/** Suma por categoría lo que cambió de `antes` a `despues` (las líneas binarias vienen como "-" y no cuentan). */
function aplicarDiferencia(totales, antes, despues) {
  // El primer commit se compara contra nada (--root): todo lo suyo cuenta como agregado.
  const salida = antes
    ? git(['diff', '--numstat', '--no-renames', antes, despues])
    : git(['diff-tree', '--root', '-r', '--numstat', '--no-renames', '--no-commit-id', despues]);
  salida.split('\n').forEach((l) => {
    const [mas, menos, ruta] = l.split('\t');
    if (!ruta || mas === '-') return;
    const cat = categoriaDe(ruta);
    if (cat) totales[cat] += Number(mas) - Number(menos);
  });
}

function serie(rama) {
  const totales = Object.fromEntries(CATEGORIAS.map((c) => [c.id, 0]));
  let anterior = null;
  return diasDeMaster(rama).map(({ dia, hash }) => {
    aplicarDiferencia(totales, anterior, hash);
    anterior = hash;
    return { dia, ...totales };
  });
}

// ------------------------------------------------------------------------------------------------ la gráfica

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const miles = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const corto = (n) => (n >= 1000 ? (Math.round(n / 100) / 10).toString().replace(/\.0$/, '') + 'k' : String(n));
const aFecha = (dia) => new Date(dia + 'T12:00:00Z').getTime();

/** Un paso "bonito" para el eje Y: 1, 2 o 5 × 10^n. */
function pasoEje(maximo, marcas) {
  const crudo = maximo / marcas;
  const base = Math.pow(10, Math.floor(Math.log10(crudo)));
  return [1, 2, 5, 10].map((m) => m * base).find((p) => p >= crudo);
}

function svg(puntos) {
  const ancho = 880, alto = 340;
  const m = { izq: 64, der: 200, arriba: 48, abajo: 36 };
  const w = ancho - m.izq - m.der, h = alto - m.arriba - m.abajo;
  const total = (p) => CATEGORIAS.reduce((s, c) => s + p[c.id], 0);
  const t0 = aFecha(puntos[0].dia), t1 = aFecha(puntos[puntos.length - 1].dia);
  const maximo = Math.max(...puntos.map(total));
  const paso = pasoEje(maximo, 5);
  const tope = Math.ceil(maximo / paso) * paso;
  const x = (dia) => m.izq + (t1 === t0 ? w : ((aFecha(dia) - t0) / (t1 - t0)) * w);
  const y = (v) => m.arriba + h - (v / tope) * h;
  const f = (n) => n.toFixed(1);

  // Áreas apiladas: cada una va de la suma de las de abajo a la suma con ella.
  const areas = CATEGORIAS.map((c, i) => {
    const abajo = (p) => CATEGORIAS.slice(0, i).reduce((s, d) => s + p[d.id], 0);
    const arriba = puntos.map((p) => `${f(x(p.dia))},${f(y(abajo(p) + p[c.id]))}`);
    const piso = puntos.slice().reverse().map((p) => `${f(x(p.dia))},${f(y(abajo(p)))}`);
    return `<path class="a-${c.id}" d="M${arriba.join('L')}L${piso.join('L')}Z"/>`;
  });

  const rejilla = [];
  for (let v = 0; v <= tope; v += paso) {
    rejilla.push(`<line class="rejilla" x1="${m.izq}" x2="${m.izq + w}" y1="${f(y(v))}" y2="${f(y(v))}"/>`);
    rejilla.push(`<text class="eje" x="${m.izq - 8}" y="${f(y(v) + 4)}" text-anchor="end">${corto(v)}</text>`);
  }

  // Una marca por mes, el día 1.
  const meses = [];
  const inicio = new Date(t0);
  for (let d = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 1)); d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const dia = d.toISOString().slice(0, 10);
    const etiqueta = MESES[d.getUTCMonth()] + (d.getUTCMonth() === 0 ? ' ' + d.getUTCFullYear() : '');
    meses.push(`<line class="rejilla" x1="${f(x(dia))}" x2="${f(x(dia))}" y1="${m.arriba}" y2="${m.arriba + h}"/>`);
    meses.push(`<text class="eje" x="${f(x(dia))}" y="${m.arriba + h + 20}" text-anchor="middle">${etiqueta}</text>`);
  }

  const ultimo = puntos[puntos.length - 1];
  const leyenda = CATEGORIAS.slice().reverse().map((c, i) => {
    const ly = m.arriba + 34 + i * 38;
    return `<rect class="a-${c.id}" x="${m.izq + w + 24}" y="${ly - 11}" width="12" height="12" rx="2"/>` +
      `<text class="texto" x="${m.izq + w + 44}" y="${ly}">${c.nombre}</text>` +
      `<text class="eje" x="${m.izq + w + 44}" y="${ly + 13}">${miles(ultimo[c.id])}</text>`;
  });

  const estilos = CATEGORIAS.map((c) => `.a-${c.id}{fill:${c.claro}}`).join('') +
    '@media (prefers-color-scheme:dark){' + CATEGORIAS.map((c) => `.a-${c.id}{fill:${c.oscuro}}`).join('') +
    '.titulo,.texto{fill:#e6e8eb}.eje{fill:#9aa4ae}.rejilla{stroke:#30363d}}';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img" aria-labelledby="t d">
<title id="t">Líneas de código con el tiempo</title>
<desc id="d">${miles(total(ultimo))} líneas al ${ultimo.dia}, por tipo: ${CATEGORIAS.map((c) => c.nombre + ' ' + miles(ultimo[c.id])).join(', ')}.</desc>
<style>text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}.titulo{font-size:15px;font-weight:600;fill:#1f2328}.texto{font-size:12px;fill:#1f2328}.eje{font-size:11px;fill:#656d76}.rejilla{stroke:#d0d7de;stroke-width:1}${estilos}</style>
<text class="titulo" x="${m.izq}" y="24">Líneas de código: ${miles(total(ultimo))}</text>
<text class="eje" x="${m.izq + w}" y="24" text-anchor="end">al ${ultimo.dia}</text>
${rejilla.join('\n')}
${meses.join('\n')}
${areas.join('\n')}
${leyenda.join('\n')}
</svg>
`;
}

// ------------------------------------------------------------------------------------------------ las insignias

function insignia(etiqueta, valor, color, enlace) {
  const e = (s) => encodeURIComponent(String(s)).replace(/-/g, '--').replace(/_/g, '__');
  const img = `<img alt="${etiqueta}: ${valor}" src="https://img.shields.io/badge/${e(etiqueta)}-${e(valor)}-${color}?style=flat-square">`;
  return enlace ? `<a href="${enlace}">${img}</a>` : img;
}

function insignias(ultimo, rama) {
  const lineas = CATEGORIAS.reduce((s, c) => s + ultimo[c.id], 0);
  const pruebas = git(['ls-tree', '-r', '--name-only', rama, 'tests/']).split('\n').filter((r) => /\.test\.(c|m)?js$/.test(r)).length;
  // Por número y sin --first-parent: hubo PR que entraron por avance rápido o aplastados ("… (#12)").
  const numeros = new Set();
  git(['log', '--format=%s', rama]).split('\n').forEach((s) => {
    const m = s.match(/^Merge pull request #(\d+)/) || s.match(/\(#(\d+)\)$/);
    if (m) numeros.add(m[1]);
  });
  const prs = numeros.size;
  const commits = git(['rev-list', '--count', rama]).trim();
  return [
    insignia('líneas de código', miles(lineas), '1f4e79', 'assets/readme/lineas-de-codigo.svg'),
    insignia('pruebas', pruebas, '3f7d4e', 'tests/'),
    insignia('PRs fusionados', prs, '7a5c99'),
    insignia('commits', miles(Number(commits)), '656d76'),
  ].join('\n');
}

function actualizarReadme(bloque) {
  const texto = fs.readFileSync(README, 'utf8');
  const re = /(<!-- estadisticas:inicio -->)[\s\S]*?(<!-- estadisticas:fin -->)/;
  if (!re.test(texto)) throw new Error('README.md no tiene los marcadores <!-- estadisticas:inicio --> / <!-- estadisticas:fin -->');
  const nuevo = texto.replace(re, `$1\n${bloque}\n$2`);
  if (nuevo !== texto) fs.writeFileSync(README, nuevo);
  return nuevo !== texto;
}

function main() {
  const rama = process.argv[2] || 'HEAD';
  const puntos = serie(rama);
  if (!puntos.length) throw new Error('No hay commits en ' + rama);
  fs.mkdirSync(path.dirname(SALIDA_SVG), { recursive: true });
  const grafica = svg(puntos);
  const cambioSvg = !fs.existsSync(SALIDA_SVG) || fs.readFileSync(SALIDA_SVG, 'utf8') !== grafica;
  if (cambioSvg) fs.writeFileSync(SALIDA_SVG, grafica);
  const cambioReadme = actualizarReadme(insignias(puntos[puntos.length - 1], rama));
  const ultimo = puntos[puntos.length - 1];
  console.log(`${puntos.length} días, del ${puntos[0].dia} al ${ultimo.dia}: ` +
    CATEGORIAS.map((c) => `${c.id} ${miles(ultimo[c.id])}`).join(', ') +
    `. ${cambioSvg ? 'Gráfica nueva' : 'Gráfica igual'}; ${cambioReadme ? 'insignias nuevas' : 'insignias iguales'}.`);
}

if (require.main === module) main();
module.exports = { categoriaDe, svg, insignia, CATEGORIAS };
