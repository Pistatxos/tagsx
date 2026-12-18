// Qué entra en «Revisar»: funciones puras (sin DOM) para poder probarlas con node (tests/test_revision_js.py).
'use strict';

// ed: arn -> {clave: valor | null}; sel: Set de arns marcados.
// - Sin nada marcado: se revisan todos los recursos con cambios (revisión global).
// - Con algo marcado: SOLO los marcados que tienen cambios; nunca se amplía a los no marcados.
//   Si ninguno de los marcados tiene cambios, no hay nada que revisar (modo «ninguno»).
function alcanceRevision(ed, sel) {
  const todos = Object.keys(ed);
  if (!sel || !sel.size) return { todos, arns: todos, modo: 'todos' };
  const arns = todos.filter(a => sel.has(a));
  const modo = !arns.length ? 'ninguno' : arns.length < todos.length ? 'solo' : 'todos';
  return { todos, arns, modo };
}

// Los items que se mandan a /api/plan para esos arns. base = lo leído de AWS (null = no existía).
function itemsRevision(ed, arns, porArn) {
  return arns.filter(a => ed[a]).map(arn => {
    const cambios = ed[arn], r = porArn.get(arn), base = {};
    for (const k in cambios) base[k] = r && k in r.tags ? r.tags[k] : null;
    return { arn, cambios, base };
  });
}

if (typeof module !== 'undefined') module.exports = { alcanceRevision, itemsRevision };
