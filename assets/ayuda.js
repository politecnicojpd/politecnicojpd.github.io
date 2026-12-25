/* Asistente del portal: responde solo con ayuda.json y el buscador. No envía ni guarda lo que se escribe. */
(function () {
  'use strict';
  var me = document.currentScript, box = document.getElementById('as'), btn = document.getElementById('as-btn'); if (!box || !btn) return;
  var log = box.querySelector('.as-log'), f = box.querySelector('form'), inp = f.querySelector('input'), D = null, IDX = null, cargando = null;
  var VACIAS = ' a al el la los las un una unos unas de del en y o u que qué es son se me mi mis tu tus su sus con por para como cual cuales hay puedo puede quiero saber sobre esta este eso tiene tienen hacer hago ser fue necesito favor hola buenas buenos dias tardes noches gracias centro politecnico escuela portal pagina liceo si no lo le les ya muy '.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  var SIN = { vacacion: 'receso', navidad: 'navideno', examen: 'evaluacion', prueba: 'evaluacion', nota: 'calificacion', regreso: 'reinicio', regresan: 'reinicio', regresamo: 'reinicio', vuelven: 'reinicio', volver: 'reinicio', volvemo: 'reinicio', reanudan: 'reinicio', empiezan: 'reinicio', comienzan: 'reinicio', profe: 'profesor', dire: 'directora', libre: 'feriado', fiesta: 'feriado' };
  function norm(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function raiz(w) { return w.length > 5 && /es$/.test(w) && !/[aeiou]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && /s$/.test(w) ? w.slice(0, -1) : w; }
  function pal(t) { return norm(t).split(' ').filter(function (w) { return w && VACIAS.indexOf(' ' + w + ' ') < 0; }).map(raiz); }
  function igual(a, b) { if (a === b) return 1; var n = Math.min(a.length, b.length); return n >= 5 && a.slice(0, Math.max(5, n - 2)) === b.slice(0, Math.max(5, n - 2)) ? 0.8 : 0; }
  function mejor(w, l) { return l.reduce(function (m, x) { return Math.max(m, igual(w, x)); }, 0); }
  function datos() {
    if (!cargando) cargando = fetch(me.dataset.src).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
      D = j; D.e.forEach(function (x) { x.w = pal(x[1]).concat(pal(x[0])); }); D.cal.forEach(function (c) { c.w = pal(c.t + ' ' + ({ feriado: 'feriado', receso: 'receso', calificaciones: 'calificacion entrega', evaluacion: 'evaluacion', clases: 'clases' }[c.k] || '')); }); return D;
    }).catch(function (e) { cargando = null; throw e; });
    return cargando;
  }
  function hoy() { var h = new Date(); return h.getFullYear() + '-' + ('0' + (h.getMonth() + 1)).slice(-2) + '-' + ('0' + h.getDate()).slice(-2); }
  function dia(s) { var a = s.split('-'); return new Date(+a[0], a[1] - 1, +a[2]).toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  function fecha(c) { return '• ' + c.t + ': ' + (c.e && c.e !== c.d ? 'del ' + dia(c.d) + ' al ' + dia(c.e) : dia(c.d)); }
  function calendario(q, ws) {
    var pide = /\b(cuando|fecha|fechas|vacacion|vacaciones|receso|feriado|feriados|calendario|reinicio|regres\w+|reanud\w+|proxim\w+|examen\w*|prueba\w*|evaluacion\w*)\b/.test(q) || /\bque dia (es|cae|son|se)\b/.test(q) || (/\bdia\b/.test(q) && /\b(entrega\w*|libre|clases?)\b/.test(q)); if (!pide) return null;
    var h = hoy(), w = ws.map(function (x) { return SIN[x] || x; }).filter(function (x) { return !/^(cuando|fecha|dia|proxim[ao]|calendario|escolar|ano)$/.test(x); });
    var fut = D.cal.filter(function (c) { return (c.e || c.d) >= h; }), res = [];
    if (w.length) {
      var p = fut.map(function (c) { return { c: c, p: w.reduce(function (s, x) { return s + mejor(x, c.w); }, 0) / w.length }; }), mx = p.reduce(function (m, x) { return Math.max(m, x.p); }, 0);
      if (mx >= 0.45) res = p.filter(function (x) { return x.p >= mx - 0.01; }).map(function (x) { return x.c; });
      else return null;
    } else res = fut;
    return res.length ? { t: (res.length > 1 ? 'Próximas fechas:\n' : '') + res.slice(0, 4).map(fecha).join('\n'), l: [['Ver calendario', D.curl]] } : null;
  }
  function tema(ws) {
    var N = D.e.length, pts = D.e.map(function (x) {
      var s = 0, c = 0; ws.forEach(function (w) { var m = mejor(w, x.w); if (m) { c++; s += m * Math.log(1 + N / D.e.filter(function (y) { return mejor(w, y.w); }).length); } });
      return { x: x, s: s * (0.4 + 0.6 * c / ws.length), c: c / ws.length };
    }).sort(function (a, b) { return b.s - a.s; });
    return pts[0] && pts[0].s >= 1.1 && pts[0].c >= 0.34 ? pts : null;
  }
  function buscar(ws) {
    return (IDX ? Promise.resolve(IDX) : fetch(D.buscar).then(function (r) { return r.json(); }).then(function (j) { j.forEach(function (x) { x.w = pal(x.t); }); return (IDX = j); })).then(function (l) {
      return l.map(function (x) { return { x: x, p: ws.reduce(function (s, w) { return s + mejor(w, x.w); }, 0) / ws.length }; }).filter(function (r) { return r.p >= 0.5; }).sort(function (a, b) { return b.p - a.p; }).slice(0, 3).map(function (r) { return r.x; });
    }).catch(function () { return []; });
  }
  function responde(t) {
    var q = norm(t), ws = pal(t);
    if (!ws.length) return Promise.resolve(/gracias/.test(q) ? { t: '¡Con gusto! Si tienes otra pregunta, escríbela.' } : { t: '¡Hola! Pregúntame sobre inscripción, horario, fechas, calificaciones o cómo usar la plataforma.', s: 1 });
    var c = calendario(q, ws); if (c) return Promise.resolve(c);
    var p = tema(ws);
    if (p) return Promise.resolve({ t: p[0].x[2], l: p[0].x[3], r: p.slice(1, 3).filter(function (o) { return o.s >= p[0].s * 0.6; }).map(function (o) { return o.x[0]; }) });
    return buscar(ws).then(function (l) { return l.length ? { t: 'Encontré esto en el portal:', l: l.map(function (x) { return [x.t, x.u]; }) } : { t: D.no, l: [D.con], s: 1 }; });
  }
  function el(t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x) n.textContent = x; return n; }
  function pon(quien, r) {
    var m = el('div', 'as-m ' + quien); m.appendChild(el('p', '', r.t));
    if (r.l && r.l.length) { var a = el('div', 'as-l'); r.l.forEach(function (x) { if (!/^(https?:\/\/|\/)/.test(x[1])) return; var k = el('a', '', x[0]); k.href = x[1]; if (/^http/.test(x[1])) { k.target = '_blank'; k.rel = 'noopener'; } else k.addEventListener('click', function () { if (innerWidth < 700) cierra(); }); a.appendChild(k); }); m.appendChild(a); }
    var s = r.s ? ['¿Cómo me inscribo?', '¿Cuál es el horario?', '¿Cuándo se reinician las clases?', '¿Cómo veo las notas?', 'Olvidé mi contraseña'] : r.r || [];
    if (s.length) { var b = el('div', 'as-s'); s.forEach(function (x) { var k = el('button', '', x); k.type = 'button'; k.addEventListener('click', function () { envia(x); }); b.appendChild(k); }); m.appendChild(b); }
    log.appendChild(m); log.scrollTop = quien === 'yo' ? log.scrollHeight : m.offsetTop - 60;
  }
  function envia(t) {
    t = t.trim(); if (!t) return; pon('yo', { t: t }); inp.value = '';
    datos().then(function () { return responde(t); }).then(function (r) { pon('bot', r); }).catch(function () { pon('bot', { t: 'No pude cargar la información. Revisa tu conexión e inténtalo de nuevo.' }); });
  }
  function abre() { box.hidden = false; btn.setAttribute('aria-expanded', 'true'); document.body.classList.add('as-on'); datos().catch(function () {}); if (!log.children.length) pon('bot', { t: '¡Hola! Soy el asistente automático del portal. Respondo con la información publicada aquí. ¿En qué te ayudo?', s: 1 }); inp.focus(); }
  function cierra() { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.body.classList.remove('as-on'); btn.focus(); }
  btn.addEventListener('click', function () { box.hidden ? abre() : cierra(); });
  box.querySelector('[data-as-x]').addEventListener('click', cierra);
  box.addEventListener('keydown', function (e) { if (e.key === 'Escape') cierra(); });
  f.addEventListener('submit', function (e) { e.preventDefault(); envia(inp.value); });
})();
