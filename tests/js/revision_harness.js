// Arnés de node para el alcance de «Revisar» en la web (tests/test_revision_js.py).
// Carga comun.js, revision.js y etiquetas.js tal cual, con un DOM y un fetch simulados: nada sale a AWS.
//   node tests/js/revision_harness.js <escenario> [carpeta static]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const STATIC = process.argv[3] || path.join(__dirname, '..', '..', 'tagsx', 'web', 'static');
const CUENTA = '123456789012';
const arn = x => `arn:aws:ec2:eu-south-2:${CUENTA}:instance/i-${x}`;
const A = arn('a'), B = arn('b'), C = arn('c');

// ------------------------------------------------------------------ DOM mínimo
function elemento() {
  const oyentes = {};
  return {
    oyentes, hidden: false, disabled: false, textContent: '', innerHTML: '', title: '', className: '', value: '',
    checked: false, indeterminate: false, dataset: {}, style: {}, files: [], scrollTop: 0, scrollHeight: 0, onclick: null,
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener(tipo, f) { (oyentes[tipo] = oyentes[tipo] || []).push(f); },
    querySelector: () => null, querySelectorAll: () => [], appendChild() {}, remove() {}, focus() {}, click() {},
    closest: () => null,
  };
}
const elementos = new Map();
const porId = id => { if (!elementos.has(id)) elementos.set(id, elemento()); return elementos.get(id); };

// fetch: /api/plan contesta lo que el escenario ponga en la cola; se guarda lo que se pidió
const peticiones = [], respuestasPlan = [];
async function fetchFalso(url, opciones = {}) {
  const cuerpo = opciones.body ? JSON.parse(opciones.body) : null;
  peticiones.push({ url, cuerpo });
  let datos = {};
  if (url === '/api/plan') datos = respuestasPlan.length ? respuestasPlan.shift() : planVacio(cuerpo.items);
  return { ok: true, status: 200, json: async () => datos };
}
function planVacio(items) {
  return {
    account: CUENTA, perfil_aws: '',
    resumen: { recursos: items.length, crear: 0, cambiar: 0, borrar: 0, conflictos: 0, errores: 0, avisos: 0 },
    plan: items.map(i => ({ arn: i.arn, nombre: '', estado: 'cambiar', crear: {}, cambiar: {}, borrar: {}, conflictos: [], errores: [], avisos: [], sin_cambio: [] })),
  };
}

const ctx = {
  console, setTimeout: () => 0, clearTimeout() {}, fetch: fetchFalso, FormData: class {},
  localStorage: { getItem: () => null, setItem() {} },
  location: { hash: '' }, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
  document: { getElementById: porId, addEventListener() {}, querySelectorAll: () => [], createElement: elemento, title: '' },
};
ctx.window = ctx;
ctx.addEventListener = () => {};
ctx.dispatchEvent = () => {};
vm.createContext(ctx);
for (const f of ['comun.js', 'revision.js', 'etiquetas.js']) {
  const fichero = path.join(STATIC, f);
  if (fs.existsSync(fichero)) vm.runInContext(fs.readFileSync(fichero, 'utf8'), ctx, { filename: f });
}
const js = codigo => vm.runInContext(codigo, ctx);

// ------------------------------------------------------------------ ayudas
// Tres recursos leídos de AWS; ed y sel como los dejaría la tabla
function preparar(ed, sel) {
  ctx.__ed = ed; ctx.__sel = sel;
  js(`(() => {
    const recursos = [
      { arn: ${JSON.stringify(A)}, id: 'i-a', nombre: 'a', servicio: 'ec2', region: 'eu-south-2', tags: { Name: 'a', Owner: 'ana' } },
      { arn: ${JSON.stringify(B)}, id: 'i-b', nombre: 'b', servicio: 'ec2', region: 'eu-south-2', tags: { Name: 'b' } },
      { arn: ${JSON.stringify(C)}, id: 'i-c', nombre: 'c', servicio: 'ec2', region: 'eu-south-2', tags: { Name: 'c' } },
    ];
    recursos.forEach((r, i) => { r._i = i; });
    E.datos = { cuenta: ${JSON.stringify(CUENTA)}, recursos, claves: ['Name', 'Owner'] };
    E.recursos = recursos; E.porArn = new Map(recursos.map(r => [r.arn, r])); E.visibles = recursos;
    E.ed = JSON.parse(JSON.stringify(__ed)); E.sel = new Set(__sel);
    pintarBarra();
  })()`);
}
const boton = () => { const b = porId('eRevisar'); return { disabled: b.disabled, texto: b.textContent }; };
const esperar = () => new Promise(r => setImmediate(r));
async function pulsarRevisar() {
  const antes = peticiones.length;
  for (const f of porId('eRevisar').oyentes.click || []) f({});
  await esperar(); await esperar();
  return peticiones.slice(antes).filter(p => p.url === '/api/plan').map(p => p.cuerpo.items);
}
async function pulsarTomarBase() {
  const antes = peticiones.length;
  const cBase = porId('cBase');
  assert.ok(cBase.onclick, 'el plan con conflictos ofrece «Tomar lo que hay ahora en AWS…»');
  cBase.onclick();
  await esperar(); await esperar();
  return peticiones.slice(antes).filter(p => p.url === '/api/plan').map(p => p.cuerpo.items);
}
const arns = items => items.map(i => i.arn).sort();
const conConflicto = (arnConflicto, otros = []) => {
  const p = planVacio([{ arn: arnConflicto }, ...otros.map(a => ({ arn: a }))]);
  p.resumen.conflictos = 1;
  p.plan[0].conflictos = [{ clave: 'Owner', leido: 'ana', ahora: 'luis' }];
  return p;
};
const ED = { [A]: { Owner: 'eva' }, [B]: { Env: 'dev' } };   // A y B con cambios; C sin cambios

// ------------------------------------------------------------------ escenarios
const ESCENARIOS = {
  // El caso límite de 0.1.1: solo C (sin cambios) marcado → antes revisaba A y B
  async solo_marcado_sin_cambios() {
    preparar(ED, [C]);
    assert.equal(boton().disabled, true, 'el botón se deshabilita');
    assert.notEqual(boton().texto, 'Revisar cambios');
    assert.deepEqual(await pulsarRevisar(), [], 'no se pide plan de A ni de B');
    const r = js(`alcanceRevision(E.ed, E.sel)`);
    assert.deepEqual([...r.arns], []);
    assert.equal(r.modo, 'ninguno');
  },
  async varios_marcados_sin_cambios() {
    preparar({ [A]: { Owner: 'eva' } }, [B, C]);
    assert.equal(boton().disabled, true);
    assert.deepEqual(await pulsarRevisar(), []);
  },
  async sin_seleccion_revision_global() {
    preparar(ED, []);
    assert.deepEqual(boton(), { disabled: false, texto: 'Revisar cambios' });
    const [items] = await pulsarRevisar();
    assert.deepEqual(arns(items), [A, B].sort());
  },
  async seleccion_parcial_con_y_sin_cambios() {
    preparar(ED, [A, C]);
    assert.deepEqual(boton(), { disabled: false, texto: 'Revisar 1 de 2 recursos' });
    const [items] = await pulsarRevisar();
    assert.deepEqual(arns(items), [A], 'solo A: ni B (no marcado) ni C (sin cambios)');
    assert.deepEqual(items[0], { arn: A, cambios: { Owner: 'eva' }, base: { Owner: 'ana' } });
  },
  async seleccion_parcial_solo_con_cambios() {
    preparar(ED, [B]);
    assert.deepEqual(boton(), { disabled: false, texto: 'Revisar 1 de 2 recursos' });
    const [items] = await pulsarRevisar();
    assert.deepEqual(items, [{ arn: B, cambios: { Env: 'dev' }, base: { Env: null } }]);
  },
  async seleccion_de_todos_los_cambiados_mas_otro() {
    preparar(ED, [A, B, C]);
    assert.deepEqual(boton(), { disabled: false, texto: 'Revisar cambios' });
    assert.deepEqual(arns((await pulsarRevisar())[0]), [A, B].sort());
  },
  async sin_cambios_deshabilitado() {
    preparar({}, []);
    assert.deepEqual(boton(), { disabled: true, texto: 'Revisar cambios' });
    preparar({}, [C]);
    assert.deepEqual(boton(), { disabled: true, texto: 'Revisar cambios' });
    assert.deepEqual(await pulsarRevisar(), []);
  },
  // Tras un conflicto se revisan otra vez LOS MISMOS recursos, con lo de AWS como base, aunque la selección cambie
  async conflicto_en_revision_parcial_no_amplia() {
    preparar(ED, [A]);
    respuestasPlan.push(conConflicto(A));
    assert.deepEqual(arns((await pulsarRevisar())[0]), [A]);
    js(`E.sel = new Set([${JSON.stringify(C)}])`);   // ni con C (sin cambios) marcado se amplía
    const [items] = await pulsarTomarBase();
    assert.deepEqual(items, [{ arn: A, cambios: { Owner: 'eva' }, base: { Owner: 'luis' } }]);
  },
  async conflicto_tras_seleccion_de_otro() {
    preparar(ED, [B]);
    respuestasPlan.push(conConflicto(B));
    assert.deepEqual(arns((await pulsarRevisar())[0]), [B]);
    js(`E.sel = new Set()`);
    const [items] = await pulsarTomarBase();
    assert.deepEqual(arns(items), [B], 'sin selección no pasa a revisar también A');
  },
  async conflicto_en_revision_global_mantiene_todos() {
    preparar(ED, []);
    respuestasPlan.push(conConflicto(A, [B]));
    assert.deepEqual(arns((await pulsarRevisar())[0]), [A, B].sort());
    js(`E.sel = new Set([${JSON.stringify(B)}])`);   // marcar ahora no recorta la revisión ya empezada
    const [items] = await pulsarTomarBase();
    assert.deepEqual(arns(items), [A, B].sort());
    assert.deepEqual(items.find(i => i.arn === A).base, { Owner: 'luis' });
  },
};

(async () => {
  const nombre = process.argv[2];
  if (nombre === '--lista') { console.log(Object.keys(ESCENARIOS).join('\n')); return; }
  const f = ESCENARIOS[nombre];
  if (!f) { console.error(`escenario desconocido: ${nombre}`); process.exit(2); }
  await f();
  console.log('ok');
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
