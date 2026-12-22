/* Plataforma JPD Digital: área privada (enlace de acceso por correo + Supabase con seguridad por filas). */
(function () {
  'use strict';
  var root = document.getElementById('jpd-app');
  if (!root || !window.supabase) return;
  var SB = window.supabase.createClient(root.dataset.url, root.dataset.key, { auth: { flowType: 'implicit', persistSession: true, detectSessionInUrl: true } });
  var REDIRECT = location.origin + location.pathname;
  var ROLES = { admin: 'Administrador', directivo: 'Directivo', docente: 'Docente', administrativo: 'Personal administrativo', estudiante: 'Estudiante', tutor: 'Padre, madre o tutor' };
  var ME = null, VIEW = '', CACHE = {};

  /* ---------- utilidades ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s, el) { return (el || root).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || root).querySelectorAll(s)); }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9Ñ ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function num(v) { if (v == null || v === '') return null; var n = parseFloat(String(v).replace('%', '').replace(',', '.')); return isNaN(n) ? null : Math.round(n * 100) / 100; }
  function fecha(t) { if (!t) return '—'; var d = new Date(t); return d.toLocaleDateString('es-DO', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + d.toLocaleTimeString('es-DO', { hour: 'numeric', minute: '2-digit' }); }
  function okMail(m) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m || ''); }
  function toast(msg, bad) {
    var t = document.createElement('div'); t.className = 'jp-toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('in'); }, 10);
    setTimeout(function () { t.classList.remove('in'); setTimeout(function () { t.remove(); }, 400); }, 4200);
  }
  function busy(btn, on, label) { if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.textContent = label || 'Procesando…'; btn.disabled = true; } else { btn.textContent = btn.dataset.t || btn.textContent; btn.disabled = false; } }
  function log(accion, detalle) { return SB.rpc('registrar', { p_accion: accion, p_detalle: detalle || null }).then(function () {}, function () {}); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function loadScript(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
  function needXLSX() { return window.XLSX ? Promise.resolve() : loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); }
  function needZip() { return window.JSZip ? Promise.resolve() : loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'); }
  /* «CUARTO A», «4to a», «4TO  A» → «4TO A» */
  var GR = { PRIMERO: 1, SEGUNDO: 2, TERCERO: 3, CUARTO: 4, QUINTO: 5, SEXTO: 6 }, ORD = ['', '1RO', '2DO', '3RO', '4TO', '5TO', '6TO'];
  function secCode(t) {
    var m = norm(t).match(/^(?:(PRIMERO|SEGUNDO|TERCERO|CUARTO|QUINTO|SEXTO)|([1-6]) ?(?:RO|ERO|ER|DO|TO|O)?) ?([A-H])$/);
    return m ? ORD[m[1] ? GR[m[1]] : +m[2]] + ' ' + m[3] : '';
  }
  /* Registro Digital en OneDrive: el portal solo abre el archivo original; OneDrive decide quién puede entrar. */
  function getRegistros() {
    return SB.from('config').select('clave,valor').in('clave', ['registros_base', 'registros_rutas']).then(function (r) {
      var o = { base: '', rutas: {} };
      (r.data || []).forEach(function (x) { if (x.clave === 'registros_base') o.base = okBase(x.valor); else if (x.valor && typeof x.valor === 'object') o.rutas = x.valor; });
      return o;
    });
  }
  function okBase(u) { u = String(u || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, ''); return /^https:\/\/[a-z0-9-]+\.sharepoint\.com\/[^\s"<>]+$/i.test(u) ? u : ''; }
  function regUrl(o, sec) { return o.base && o.rutas[sec] ? o.base + '/' + o.rutas[sec].split('/').map(encodeURIComponent).join('/') + '?web=1' : ''; }
  function regButtons(o, secs) {
    if (!o.base || !secs.length) return '';
    var con = secs.filter(function (s) { return regUrl(o, s); });
    return '<section class="jp-reg"><div><h3>Registro Digital</h3><p class="jp-small">Abre el Excel original en OneDrive con tu cuenta institucional. Es el mismo archivo que trabaja todo el equipo.</p></div><div class="jp-actions">' +
      con.map(function (s) { return '<a class="btn" target="_blank" rel="noopener" href="' + esc(regUrl(o, s)) + '">Abrir registro ' + esc(s) + '</a>'; }).join('') +
      (con.length < secs.length ? '<a class="btn ghost-d" target="_blank" rel="noopener" href="' + esc(o.base) + '">Abrir carpeta del Registro</a>' : '') + '</div></section>';
  }
  function sendLink(email) {
    return SB.auth.signInWithOtp({ email: email, options: { emailRedirectTo: REDIRECT, shouldCreateUser: true } });
  }

  /* ---------- inicio de sesión ---------- */
  function renderLogin(msg) {
    root.innerHTML = '<div class="jp-login"><div class="jp-login-card">' +
      '<h2>Iniciar sesión</h2><p>Escribe tu correo institucional. Si tu acceso está habilitado, recibirás un <b>enlace de acceso</b> para entrar sin contraseña.</p>' +
      '<form id="jp-f" novalidate><label for="jp-mail">Correo institucional</label><input id="jp-mail" type="email" autocomplete="email" placeholder="nombre.apellido@docente.edu.do" required>' +
      '<button class="btn" type="submit">Recibir enlace de acceso</button></form>' +
      '<p class="jp-msg" role="status">' + (msg || '') + '</p>' +
      '<p class="jp-ask">¿Primera vez aquí? <button type="button" class="link" id="jp-ask">Solicitar acceso</button></p>' +
      '<p class="jp-small">La administración del centro aprueba cada acceso. Si no recibes el correo, revisa la carpeta de correo no deseado o consulta en la secretaría.</p>' +
      '</div></div>';
    $('#jp-ask').addEventListener('click', function () { requestForm($('#jp-mail').value.trim()); });
    $('#jp-f').addEventListener('submit', function (e) {
      e.preventDefault();
      var m = $('#jp-mail').value.trim().toLowerCase(), b = $('#jp-f button'), out = $('.jp-msg');
      if (!okMail(m)) { out.textContent = 'Escribe un correo válido.'; return; }
      busy(b, true, 'Verificando…');
      SB.rpc('puede_solicitar', { p_correo: m }).then(function (r) {
        if (r.error) throw r.error;
        if (!r.data) { out.innerHTML = 'Tu acceso todavía no está disponible. Puedes <button type="button" class="link" id="jp-ask2">solicitarlo a la administración</button>.'; $('#jp-ask2').addEventListener('click', function () { requestForm(m); }); return; }
        return sendLink(m).then(function (r2) {
          if (r2.error) throw r2.error;
          out.innerHTML = '<b>Listo.</b> Te enviamos un enlace de acceso a <b>' + esc(m) + '</b>. Ábrelo desde este mismo dispositivo.';
        });
      }).catch(function (err) { out.textContent = 'No se pudo enviar el enlace: ' + (err.message || err) + '. Intenta más tarde.'; })
        .then(function () { busy(b, false); });
    });
  }

  function shell(title, sub, tabs) {
    var t = tabs ? '<nav class="jp-tabs" role="tablist">' + tabs.map(function (x) { return '<button type="button" role="tab" data-v="' + x[0] + '"' + (x[0] === VIEW ? ' aria-selected="true"' : '') + '>' + esc(x[1]) + '</button>'; }).join('') + '</nav>' : '';
    root.innerHTML = '<div class="jp-app"><header class="jp-head"><div><p class="kicker">' + esc(ROLES[ME.rol] || '') + '</p><h2>' + esc(title) + '</h2><p class="jp-sub">' + esc(sub) + '</p></div>' +
      '<div class="jp-head-act"><button class="jp-bell" type="button" id="jp-bell" aria-expanded="false" aria-controls="jp-pop" aria-label="Notificaciones">' + BELL + '<span class="jp-badge" hidden></span></button><button class="btn ghost-d" type="button" id="jp-out">Cerrar sesión</button><div class="jp-pop" id="jp-pop" role="region" aria-label="Notificaciones" hidden></div></div></header>' + t + '<div id="jp-body" class="jp-body"><p class="jp-load">Cargando…</p></div></div>';
    $('#jp-out').addEventListener('click', function () { stopLive(); SB.auth.signOut().then(function () { location.hash = ''; renderLogin('Cerraste la sesión.'); }); });
    wireBell();
    $$('.jp-tabs button').forEach(function (b) { b.addEventListener('click', function () { go(b.dataset.v); }); });
  }
  function body(html) { var b = $('#jp-body'); if (b) b.innerHTML = html; return b; }

  /* ---------- datos ---------- */
  function getStudents() {
    return SB.from('estudiantes').select('id,seccion,numero,nombre,correo,activo').order('seccion').order('numero').limit(5000).then(function (r) { if (r.error) throw r.error; return r.data; });
  }
  function getGrades(ids) {
    var q = SB.from('calificaciones').select('estudiante_id,asignatura,tipo,p1,p2,p3,p4,final,avance,actualizado_en').limit(20000);
    if (ids) q = q.in('estudiante_id', ids);
    return q.then(function (r) { if (r.error) throw r.error; return r.data; });
  }
  function cell(v) { return v == null ? '<td class="na">—</td>' : '<td class="' + (v < 70 ? 'low' : '') + '">' + esc(v) + '</td>'; }
  function gradeTable(st, grades) {
    var ac = grades.filter(function (g) { return g.tipo !== 'modulo'; }), mo = grades.filter(function (g) { return g.tipo === 'modulo'; });
    var last = grades.reduce(function (a, g) { return g.actualizado_en > a ? g.actualizado_en : a; }, '');
    var h = '<article class="jp-card"><header><h3>' + esc(st.nombre) + '</h3><span class="jp-pill">' + esc(st.seccion) + '</span></header>';
    if (!grades.length) return h + '<p class="jp-empty">Todavía no hay calificaciones registradas.</p></article>';
    if (ac.length) h += '<div class="jp-scroll"><table class="jp-t"><thead><tr><th>Asignatura</th><th>P1</th><th>P2</th><th>P3</th><th>P4</th><th>Final</th></tr></thead><tbody>' +
      ac.map(function (g) { return '<tr><th scope="row">' + esc(g.asignatura) + '</th>' + cell(g.p1) + cell(g.p2) + cell(g.p3) + cell(g.p4) + cell(g.final) + '</tr>'; }).join('') + '</tbody></table></div>';
    if (mo.length) h += '<h4>Módulos formativos</h4><div class="jp-scroll"><table class="jp-t"><thead><tr><th>Módulo</th><th>Total</th><th>Avance</th></tr></thead><tbody>' +
      mo.map(function (g) { return '<tr><th scope="row">' + esc(g.asignatura) + '</th>' + cell(!g.final && !g.avance ? null : g.final) + '<td><span class="jp-bar"><i style="width:' + Math.min(100, g.avance || 0) + '%"></i></span> ' + esc(g.avance == null ? '—' : g.avance + ' %') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    return h + '<p class="jp-small">Notas cargadas al portal: ' + fecha(last) + '. Las calificaciones oficiales son las del Registro Digital del centro.</p></article>';
  }

  /* ---------- vistas: estudiante y tutor ---------- */
  function viewMine() {
    getStudents().then(function (sts) {
      if (!sts.length) { body('<p class="jp-empty">Tu cuenta aún no está vinculada a un estudiante. Comunícate con la secretaría del centro.</p>'); return; }
      return getGrades(sts.map(function (s) { return s.id; })).then(function (gs) {
        body(sts.map(function (s) { return gradeTable(s, gs.filter(function (g) { return g.estudiante_id === s.id; })); }).join(''));
      });
    }).catch(fail);
  }

  /* ---------- vistas: docentes, directivos, administrativos y admin ---------- */
  function viewSections() {
    Promise.all([getStudents(), getRegistros(), SB.from('secciones_docente').select('seccion').eq('correo', ME.correo)]).then(function (rs) {
      var sts = rs[0], reg = rs[1], mine = (rs[2].data || []).map(function (x) { return x.seccion; }).sort();
      CACHE.sts = sts;
      var secs = []; sts.forEach(function (s) { if (secs.indexOf(s.seccion) < 0) secs.push(s.seccion); });
      if (!secs.length) {
        if (ME.rol !== 'docente') { body('<p class="jp-empty">Todavía no se han cargado estudiantes. Se cargan desde «Estudiantes y notas» con los libros del Registro Digital.</p>'); return; }
        body(regButtons(reg, mine) + '<p class="jp-empty">' + (mine.length ? 'Tus secciones asignadas (' + esc(mine.join(', ')) + ') todavía no tienen estudiantes cargados. Aparecerán cuando la administración suba el Registro Digital de esas secciones.' : 'Todavía no tienes secciones asignadas. La administración las asigna desde el panel.') + '</p>');
        return;
      }
      var b = body((ME.rol === 'docente' ? regButtons(reg, mine) : '<div id="jp-regbox"></div>') + '<div class="jp-bar-tools"><label>Sección <select id="jp-sec">' + secs.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('') + '</select></label>' +
        '<label>Buscar <input id="jp-q" type="search" placeholder="Nombre del estudiante"></label></div><div class="jp-split"><ul id="jp-list" class="jp-list"></ul><div id="jp-det"><p class="jp-empty">Elige un estudiante para ver sus calificaciones.</p></div></div>');
      function list() {
        var sec = $('#jp-sec').value, q = norm($('#jp-q').value), rb = $('#jp-regbox');
        if (rb && rb.dataset.s !== sec) { rb.dataset.s = sec; rb.innerHTML = regButtons(reg, [sec]); }
        $('#jp-list').innerHTML = sts.filter(function (s) { return q ? norm(s.nombre).indexOf(q) > -1 : s.seccion === sec; }).map(function (s) {
          return '<li><button type="button" data-id="' + s.id + '"><b>' + esc(s.nombre) + '</b><small>' + esc(s.seccion) + (s.correo ? ' · ' + esc(s.correo) : '') + '</small></button></li>';
        }).join('') || '<li class="jp-empty">Sin resultados.</li>';
      }
      $('#jp-sec', b).addEventListener('change', list); $('#jp-q', b).addEventListener('input', list); list();
      $('#jp-list').addEventListener('click', function (e) {
        var x = e.target.closest('[data-id]'); if (!x) return;
        $$('#jp-list button').forEach(function (y) { y.classList.toggle('on', y === x); });
        var st = sts.filter(function (s) { return s.id === x.dataset.id; })[0];
        $('#jp-det').innerHTML = '<p class="jp-load">Cargando…</p>';
        getGrades([st.id]).then(function (gs) { $('#jp-det').innerHTML = gradeTable(st, gs); }).catch(fail);
      });
    }).catch(fail);
  }

  /* ---------- panel de administración ---------- */
  function viewUsers() {
    Promise.all([SB.from('perfiles').select('*').order('rol').order('nombre'), SB.from('secciones_docente').select('*')]).then(function (rs) {
      if (rs[0].error) throw rs[0].error;
      var users = rs[0].data, secs = rs[1].data || [];
      var secOf = function (m) { return secs.filter(function (s) { return s.correo === m; }).map(function (s) { return s.seccion; }).join(', '); };
      body('<div class="jp-bar-tools"><label>Buscar <input id="u-q" type="search" placeholder="Nombre o correo"></label>' +
        '<label>Rol <select id="u-r"><option value="">Todos</option>' + Object.keys(ROLES).map(function (k) { return '<option value="' + k + '">' + ROLES[k] + '</option>'; }).join('') + '</select></label>' +
        '<label>Estado <select id="u-h"><option value="">Todos</option><option value="1">Habilitados</option><option value="0">Sin habilitar</option></select></label></div>' +
        '<div class="jp-actions"><button class="btn" type="button" id="u-add">Agregar usuario</button><button class="btn ghost-d" type="button" id="u-imp">Importar lista</button>' +
        '<span class="jp-sel">Seleccionados: <b id="u-n">0</b></span><button class="btn ghost-d" type="button" id="u-en" disabled>Habilitar</button><button class="btn ghost-d" type="button" id="u-dis" disabled>Deshabilitar</button><button class="btn" type="button" id="u-send" disabled>Enviar enlace de acceso</button></div>' +
        '<p class="jp-small">Los enlaces solo se envían cuando tú pulsas «Enviar». Un usuario sin habilitar no puede entrar aunque tenga un enlace.</p>' +
        '<div class="jp-scroll"><table class="jp-t jp-users"><thead><tr><th><input type="checkbox" id="u-all" aria-label="Seleccionar todos"></th><th>Nombre</th><th>Correo</th><th>Rol</th><th>Área / secciones</th><th>Habilitado</th><th>Enlace enviado</th><th>Último acceso</th><th></th></tr></thead><tbody id="u-tb"></tbody></table></div>');
      function rows() {
        var q = norm($('#u-q').value), r = $('#u-r').value, h = $('#u-h').value;
        $('#u-tb').innerHTML = users.filter(function (u) {
          return (!q || norm(u.nombre + ' ' + u.correo).indexOf(q) > -1) && (!r || u.rol === r) && (!h || String(+u.habilitado) === h);
        }).map(function (u) {
          return '<tr data-m="' + esc(u.correo) + '"><td><input type="checkbox" class="u-ck" aria-label="Seleccionar ' + esc(u.nombre) + '"></td><td><b>' + esc(u.nombre) + '</b></td><td>' + esc(u.correo) + '</td>' +
            '<td><select class="u-rol" aria-label="Rol">' + Object.keys(ROLES).map(function (k) { return '<option value="' + k + '"' + (u.rol === k ? ' selected' : '') + '>' + ROLES[k] + '</option>'; }).join('') + '</select></td>' +
            '<td>' + esc(u.area || '') + (secOf(u.correo) ? '<br><small>Secciones: ' + esc(secOf(u.correo)) + '</small>' : '') + '</td>' +
            '<td><label class="jp-sw"><input type="checkbox" class="u-hab"' + (u.habilitado ? ' checked' : '') + '><span></span></label></td>' +
            '<td>' + fecha(u.invitado_en) + '</td><td>' + fecha(u.ultimo_acceso) + '</td>' +
            '<td class="jp-row-act"><button type="button" class="link u-one">Enviar enlace</button><button type="button" class="link u-edit">Editar</button><button type="button" class="link danger u-del">Quitar</button></td></tr>';
        }).join('') || '<tr><td colspan="9" class="jp-empty">Sin usuarios con ese filtro.</td></tr>';
        count();
      }
      function picked() { return $$('.u-ck').filter(function (c) { return c.checked; }).map(function (c) { return c.closest('tr').dataset.m; }); }
      function count() { var n = picked().length; $('#u-n').textContent = n; ['#u-en', '#u-dis', '#u-send'].forEach(function (s) { $(s).disabled = !n; }); }
      function upd(m, patch) { return SB.from('perfiles').update(patch).eq('correo', m).then(function (r) { if (r.error) throw r.error; users.forEach(function (u) { if (u.correo === m) Object.assign(u, patch); }); }); }
      function sendMany(list, btn) {
        list = list.filter(function (m) { var u = users.filter(function (x) { return x.correo === m; })[0]; return u && u.habilitado; });
        if (!list.length) { toast('Primero habilita a los usuarios a los que enviarás el enlace.', true); return; }
        if (!confirm('Se enviará un enlace de acceso a ' + list.length + ' usuario(s). ¿Continuar?')) return;
        busy(btn, true, 'Enviando…'); var ok = 0, bad = [];
        list.reduce(function (p, m, i) {
          return p.then(function () {
            btn.textContent = 'Enviando ' + (i + 1) + ' de ' + list.length + '…';
            return sendLink(m).then(function (r) {
              if (r.error) { bad.push(m + ': ' + r.error.message); return; }
              ok++; return upd(m, { invitado_en: new Date().toISOString() }).then(function () { return log('enlace enviado', m); });
            }).then(function () { return sleep(1200); });
          });
        }, Promise.resolve()).then(function () {
          busy(btn, false); rows();
          toast('Enlaces enviados: ' + ok + (bad.length ? ' · con error: ' + bad.length : ''), !!bad.length);
          if (bad.length) alert('No se pudieron enviar:\n' + bad.join('\n') + '\n\nSi el error habla de límite de envíos, espera unos minutos y vuelve a intentarlo.');
        });
      }
      ['#u-q', '#u-r', '#u-h'].forEach(function (s) { $(s).addEventListener('input', rows); });
      $('#u-all').addEventListener('change', function () { var v = this.checked; $$('.u-ck').forEach(function (c) { c.checked = v; }); count(); });
      $('#u-tb').addEventListener('change', function (e) {
        var tr = e.target.closest('tr'); if (!tr) return; var m = tr.dataset.m;
        if (e.target.classList.contains('u-ck')) return count();
        if (e.target.classList.contains('u-hab')) upd(m, { habilitado: e.target.checked }).then(function () { log(e.target.checked ? 'usuario habilitado' : 'usuario deshabilitado', m); toast(e.target.checked ? 'Usuario habilitado' : 'Usuario deshabilitado'); }).catch(fail);
        if (e.target.classList.contains('u-rol')) upd(m, { rol: e.target.value }).then(function () { log('rol cambiado', m + ' → ' + e.target.value); toast('Rol actualizado'); }).catch(fail);
      });
      $('#u-tb').addEventListener('click', function (e) {
        var tr = e.target.closest('tr'); if (!tr) return; var m = tr.dataset.m, u = users.filter(function (x) { return x.correo === m; })[0];
        if (e.target.classList.contains('u-one')) sendMany([m], e.target);
        if (e.target.classList.contains('u-edit')) userForm(u, secOf(m));
        if (e.target.classList.contains('u-del') && confirm('¿Quitar a ' + u.nombre + ' de la plataforma? Perderá el acceso.')) {
          SB.from('perfiles').delete().eq('correo', m).then(function (r) { if (r.error) throw r.error; log('usuario quitado', m); users = users.filter(function (x) { return x.correo !== m; }); rows(); toast('Usuario quitado'); }).catch(fail);
        }
      });
      $('#u-en').addEventListener('click', function () { var l = picked(); Promise.all(l.map(function (m) { return upd(m, { habilitado: true }); })).then(function () { log('usuarios habilitados', l.length + ''); rows(); toast(l.length + ' habilitado(s)'); }).catch(fail); });
      $('#u-dis').addEventListener('click', function () { var l = picked(); Promise.all(l.map(function (m) { return upd(m, { habilitado: false }); })).then(function () { log('usuarios deshabilitados', l.length + ''); rows(); toast(l.length + ' deshabilitado(s)'); }).catch(fail); });
      $('#u-send').addEventListener('click', function () { sendMany(picked(), this); });
      $('#u-add').addEventListener('click', function () { userForm(null, ''); });
      $('#u-imp').addEventListener('click', importUsers);
      rows();
    }).catch(fail);
  }

  function modal(html, onSubmit, ok) {
    var d = document.createElement('dialog'); d.className = 'jp-modal';
    d.innerHTML = '<form method="dialog">' + html + '<div class="jp-actions end"><button class="btn ghost-d" value="cancel" type="button" data-x>Cancelar</button><button class="btn" type="submit">' + (ok || 'Guardar') + '</button></div></form>';
    document.body.appendChild(d); d.showModal();
    $('[data-x]', d).addEventListener('click', function () { d.close(); });
    d.addEventListener('close', function () { d.remove(); });
    $('form', d).addEventListener('submit', function (e) { e.preventDefault(); onSubmit(d); });
    return d;
  }
  function userForm(u, secs) {
    var nuevo = !u; u = u || { correo: '', nombre: '', rol: 'docente', area: '', habilitado: false };
    modal('<h3>' + (nuevo ? 'Agregar usuario' : 'Editar usuario') + '</h3>' +
      '<label>Correo<input name="correo" type="email" required value="' + esc(u.correo) + '"' + (nuevo ? '' : ' readonly') + '></label>' +
      '<label>Nombre completo<input name="nombre" required value="' + esc(u.nombre) + '"></label>' +
      '<label>Rol<select name="rol">' + Object.keys(ROLES).map(function (k) { return '<option value="' + k + '"' + (u.rol === k ? ' selected' : '') + '>' + ROLES[k] + '</option>'; }).join('') + '</select></label>' +
      '<label>Área o cargo<input name="area" value="' + esc(u.area || '') + '"></label>' +
      '<label>Secciones que imparte (docentes, separadas por comas)<input name="secs" placeholder="4TO A, 4TO B" value="' + esc(secs) + '"></label>' +
      '<label class="jp-check"><input type="checkbox" name="hab"' + (u.habilitado ? ' checked' : '') + '> Habilitado para entrar</label>', function (d) {
      var f = $('form', d), m = f.correo.value.trim().toLowerCase();
      if (!okMail(m)) { alert('Correo no válido'); return; }
      var row = { correo: m, nombre: f.nombre.value.trim(), rol: f.rol.value, area: f.area.value.trim() || null, habilitado: f.hab.checked };
      var list = f.secs.value.split(',').map(function (s) { return secCode(s) || s.trim().toUpperCase().replace(/\s+/g, ' '); }).filter(function (s, i, a) { return s && a.indexOf(s) === i; });
      SB.from('perfiles').upsert(row).then(function (r) {
        if (r.error) throw r.error;
        return SB.from('secciones_docente').delete().eq('correo', m);
      }).then(function () {
        return list.length ? SB.from('secciones_docente').insert(list.map(function (s) { return { correo: m, seccion: s }; })) : null;
      }).then(function (r) {
        if (r && r.error) throw r.error;
        log(nuevo ? 'usuario agregado' : 'usuario editado', m); d.close(); toast('Guardado'); viewUsers();
      }).catch(fail);
    });
  }

  function readSheetFile(file) {
    return needXLSX().then(function () { return file.arrayBuffer(); }).then(function (buf) { return XLSX.read(buf, { type: 'array' }); });
  }
  function pickFiles(accept, multiple) {
    return new Promise(function (ok) { var i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple; i.onchange = function () { ok(Array.prototype.slice.call(i.files)); }; i.click(); });
  }
  function tableRows(wb) {
    var ws = wb.Sheets[wb.SheetNames[0]], rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
    return rows.map(function (r) { var o = {}; Object.keys(r).forEach(function (k) { o[norm(k).toLowerCase()] = String(r[k]).trim(); }); return o; });
  }
  function importUsers() {
    pickFiles('.xlsx,.xls,.csv').then(function (fs) {
      if (!fs.length) return;
      return readSheetFile(fs[0]).then(function (wb) {
        var rows = tableRows(wb).map(function (r) {
          return { correo: (r.correo || r.email || r['correo institucional'] || '').toLowerCase(), nombre: r.nombre || r['nombre completo'] || '', rol: (r.rol || 'docente').toLowerCase(), area: r.area || r.cargo || null, habilitado: false };
        }).filter(function (r) { return okMail(r.correo) && ROLES[r.rol]; });
        if (!rows.length) { alert('No se encontraron filas válidas. El archivo debe tener columnas «nombre», «correo» y, opcionalmente, «rol» y «área».'); return; }
        if (!confirm('Se agregarán o actualizarán ' + rows.length + ' usuario(s), sin habilitar. ¿Continuar?')) return;
        return SB.from('perfiles').upsert(rows, { onConflict: 'correo', ignoreDuplicates: true }).then(function (r) {
          if (r.error) throw r.error; log('lista de usuarios importada', rows.length + ''); toast(rows.length + ' usuario(s) importados'); viewUsers();
        });
      });
    }).catch(fail);
  }

  /* --- Registro Digital: lectura de los libros de Excel de cada sección --- */
  function parseRegistro(wb, fileName) {
    var S = function (n) {   // siempre desde A1, aunque la hoja empiece más abajo
      var ws = wb.Sheets[n]; if (!ws || !ws['!ref']) return [];
      var rg = XLSX.utils.decode_range(ws['!ref']); rg.s.r = 0; rg.s.c = 0;
      return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true, blankrows: true, range: rg });
    };
    var lname = wb.SheetNames.filter(function (n) { return /^listado/i.test(n.trim()); })[0];
    var out = { file: fileName, seccion: '', students: [], grades: [], subjects: [] };
    if (lname) {
      var L = S(lname);
      for (var q = 0; q < Math.min(6, L.length) && !out.seccion; q++) { var c0 = String((L[q] && L[q][0]) || '').trim(); if (/^\d\s*\S{0,3}\s+[A-Z]$/i.test(c0)) out.seccion = c0.toUpperCase().replace(/\s+/g, ' '); }
      for (var r = 1; r < L.length; r++) { var row = L[r] || []; if (num(row[1]) != null && row[2] && String(row[2]).trim()) out.students.push({ numero: num(row[1]), nombre: String(row[2]).trim().replace(/\s+/g, ' ') }); }
    }
    var fn = fileName.split('/').pop().replace(/\.xlsx?$/i, ''), byFile = secCode(fn), inside = secCode(out.seccion);
    if (byFile && inside && byFile !== inside) out.aviso = 'El listado interno dice ' + inside + '; se usará el nombre del archivo.';
    out.seccion = byFile || inside || out.seccion || fn.toUpperCase();
    out.valida = !!(byFile || inside);
    wb.SheetNames.forEach(function (n) {
      var A = S(n), h0 = A[0] || [], h1 = A[1] || [];
      if (h0[1] && /NOMBRES/i.test(h0[1])) {                 // asignatura académica
        var pc = h0.findIndex(function (v) { return v && /promedio por per/i.test(v); });
        var fc = h0.findIndex(function (v) { return v && /CALIFICACI.N FINAL/i.test(v); });
        if (pc < 0) return; out.subjects.push(n.trim());
        for (var i = 2; i < A.length; i++) {
          var x = A[i] || []; if (num(x[0]) == null || !x[1]) continue;
          var g = { nombre: String(x[1]).trim().replace(/\s+/g, ' '), asignatura: n.trim(), tipo: 'academica', p1: num(x[pc]), p2: num(x[pc + 1]), p3: num(x[pc + 2]), p4: num(x[pc + 3]), final: fc > -1 ? num(x[fc]) : null, avance: null };
          if (g.p1 != null || g.p2 != null || g.p3 != null || g.p4 != null || g.final != null) out.grades.push(g);
        }
      } else if (/^MF /i.test(n.trim()) && h1[1] && /NOMBRES/i.test(h1[1])) {   // módulo formativo técnico
        var tc = h1.findIndex(function (v) { return v && /^TOTAL/i.test(String(v).trim()); });
        var ac = h1.findIndex(function (v) { return v && /AVANCE/i.test(v); });
        var title = (h0[0] ? String(h0[0]).trim() : n.trim());
        var name = title + ' (' + n.trim() + ')'; out.subjects.push(name);
        for (var j = 2; j < A.length; j++) {
          var y = A[j] || []; if (num(y[0]) == null || !y[1]) continue;
          out.grades.push({ nombre: String(y[1]).trim().replace(/\s+/g, ' '), asignatura: name, tipo: 'modulo', p1: null, p2: null, p3: null, p4: null, final: tc > -1 ? num(y[tc]) : null, avance: ac > -1 ? num(y[ac]) : null });
        }
      }
    });
    return out;
  }
  window.JPD_parseRegistro = parseRegistro;

  function saveRegistro(p, onStep) {
    var stamp = new Date().toISOString();
    var rows = p.students.map(function (s) { return { seccion: p.seccion, numero: s.numero, nombre: s.nombre, actualizado_en: stamp }; });
    return SB.from('estudiantes').upsert(rows, { onConflict: 'seccion,nombre' }).select('id,nombre').then(function (r) {
      if (r.error) throw r.error;
      var id = {}; r.data.forEach(function (s) { id[norm(s.nombre)] = s.id; });
      var miss = 0, gs = p.grades.map(function (g) {
        var k = id[norm(g.nombre)]; if (!k) { miss++; return null; }
        return { estudiante_id: k, asignatura: g.asignatura, tipo: g.tipo, p1: g.p1, p2: g.p2, p3: g.p3, p4: g.p4, final: g.final, avance: g.avance, actualizado_en: stamp };
      }).filter(Boolean);
      var chunks = []; for (var i = 0; i < gs.length; i += 500) chunks.push(gs.slice(i, i + 500));
      return chunks.reduce(function (pr, c) { return pr.then(function () { onStep && onStep(); return SB.from('calificaciones').upsert(c, { onConflict: 'estudiante_id,asignatura' }).then(function (x) { if (x.error) throw x.error; }); }); }, Promise.resolve())
        .then(function () {   // notas borradas en el Excel: se retiran también del portal (solo asignaturas presentes en el libro)
          return p.subjects.length ? SB.from('calificaciones').delete().in('estudiante_id', r.data.map(function (s) { return s.id; })).in('asignatura', p.subjects).lt('actualizado_en', stamp).then(function (x) { if (x.error) throw x.error; }) : null;
        })
        .then(function () { return SB.from('estudiantes').select('nombre').eq('seccion', p.seccion).lt('actualizado_en', stamp); })
        .then(function (x) { return { students: rows.length, grades: gs.length, miss: miss, gone: (x.data || []).map(function (s) { return s.nombre + ' (' + p.seccion + ')'; }) }; });
    });
  }

  /* Abre .xlsx sueltos o el ZIP de la carpeta descargado de OneDrive; devuelve [{name, path, buf()}] */
  function expandFiles(fs) {
    return fs.reduce(function (pr, f) {
      return pr.then(function (out) {
        if (!/\.zip$/i.test(f.name)) { if (/\.xlsx$/i.test(f.name)) out.push({ name: f.name, path: '', buf: function () { return f.arrayBuffer(); } }); return out; }
        return needZip().then(function () { return JSZip.loadAsync(f); }).then(function (z) {
          z.forEach(function (path, e) {
            var n = path.split('/').pop();
            if (e.dir || !/\.xlsx$/i.test(n) || /^~\$|^\./.test(n) || /__MACOSX/.test(path)) return;
            var m = path.match(/(?:^|\/)((?:PRIMER|SEGUNDO) CICLO\/.*)$/i);
            out.push({ name: n, path: m && path.indexOf('\ufffd') < 0 ? m[1] : '', buf: function () { return e.async('arraybuffer'); } });
          });
          return out;
        });
      });
    }, Promise.resolve([]));
  }
  function loadRegistros(fs, btn) {
    if (!fs.length) return Promise.resolve();
    busy(btn, true, 'Leyendo archivos…');
    return Promise.all([needXLSX(), expandFiles(fs)]).then(function (rs) {
      var files = rs[1], ps = [];
      if (!files.length) throw new Error('No se encontraron libros de Excel (.xlsx) en lo que elegiste');
      return files.reduce(function (pr, f, i) {
        return pr.then(function () { btn.textContent = 'Leyendo ' + (i + 1) + ' de ' + files.length + '…'; return sleep(10); }).then(f.buf).then(function (buf) {
          var p; try { p = parseRegistro(XLSX.read(buf, { type: 'array' }), f.name); } catch (e) { p = { file: f.name, seccion: '—', students: [], grades: [], subjects: [], aviso: 'No se pudo leer el archivo.' }; }
          p.path = f.path; p.ok = !!(p.valida && p.students.length);
          if (!p.ok && !p.aviso) p.aviso = p.students.length ? 'No se reconoce la sección.' : 'Sin listado de estudiantes.';
          if (p.ok && ps.some(function (x) { return x.ok && x.seccion === p.seccion; })) { p.ok = false; p.aviso = 'Hay otro libro de la misma sección; este no se cargará.'; }
          ps.push(p);
        });
      }, Promise.resolve()).then(function () { return ps; });
    }).then(function (ps) {
      var good = ps.filter(function (p) { return p.ok; });
      ps.sort(function (a, b) { return a.seccion < b.seccion ? -1 : a.seccion > b.seccion ? 1 : 0; });
      $('#r-out').innerHTML = '<div class="jp-card"><h3>Vista previa: ' + good.length + ' de ' + ps.length + ' libros listos para cargar</h3><div class="jp-scroll"><table class="jp-t"><thead><tr><th>Sección</th><th>Archivo</th><th>Estudiantes</th><th>Asignaturas y módulos</th><th>Notas</th><th>Observación</th></tr></thead><tbody>' +
        ps.map(function (p) { return '<tr><th scope="row">' + esc(p.seccion) + '</th><td>' + esc(p.file) + '</td><td>' + p.students.length + '</td><td>' + p.subjects.length + '</td><td>' + p.grades.length + '</td><td' + (p.aviso ? ' class="low"' : '') + '>' + esc(p.aviso || 'Correcto') + '</td></tr>'; }).join('') +
        '</tbody></table></div><div class="jp-actions end"><button class="btn" type="button" id="r-save"' + (good.length ? '' : ' disabled') + '>Guardar en la plataforma</button></div></div>';
      $('#r-save').addEventListener('click', function () {
        var b2 = this, tot = { s: 0, g: 0, m: 0, gone: [] }; busy(b2, true, 'Guardando…');
        good.reduce(function (pr, p, i) { return pr.then(function () { b2.textContent = 'Guardando ' + p.seccion + ' (' + (i + 1) + '/' + good.length + ')…'; return saveRegistro(p).then(function (r) { tot.s += r.students; tot.g += r.grades; tot.m += r.miss; tot.gone = tot.gone.concat(r.gone); }); }); }, Promise.resolve())
          .then(function () {
            if (!good.some(function (p) { return p.path; })) return;
            return getRegistros().then(function (o) {
              good.forEach(function (p) { if (p.path) o.rutas[p.seccion] = p.path; });
              return SB.from('config').upsert({ clave: 'registros_rutas', valor: o.rutas }).then(function (x) { if (x.error) throw x.error; });
            });
          })
          .then(function () {
            log('registro digital cargado', good.map(function (p) { return p.seccion; }).join(', '));
            $('#r-out').innerHTML = '<p class="jp-ok">Se guardaron ' + good.length + ' secciones, ' + tot.s + ' estudiantes y ' + tot.g + ' calificaciones.' + (tot.m ? ' ' + tot.m + ' filas no coincidieron con el listado de la sección.' : '') + '</p>' +
              (tot.gone.length ? '<details class="jp-card"><summary>Estudiantes que ya no aparecen en el listado del Excel (' + tot.gone.length + ')</summary><p class="jp-small">Se conservan en el portal con sus últimas notas.</p><p>' + tot.gone.map(esc).join('<br>') + '</p></details>' : '');
            studentsList();
          }).catch(function (e) { busy(b2, false); fail(e); });
      });
    }).catch(fail).then(function () { busy(btn, false); });
  }

  function viewStudentsAdmin() {
    body('<div class="jp-drop" id="r-drop"><h3>Actualizar notas desde el Registro Digital</h3>' +
      '<ol class="jp-steps"><li>Abre la carpeta en OneDrive y pulsa <b>Descargar</b>: obtendrás un archivo ZIP.</li><li>Arrastra el ZIP aquí, o elígelo con el botón. No hace falta descomprimirlo.</li><li>Revisa la vista previa y guarda.</li></ol>' +
      '<div class="jp-actions"><a class="btn ghost-d" id="r-od" target="_blank" rel="noopener" hidden>Abrir carpeta en OneDrive</a><button class="btn" type="button" id="r-imp">Elegir ZIP o Excel</button><button class="btn ghost-d" type="button" id="r-link">Vincular correos de estudiantes</button></div>' +
      '<p class="jp-small">El portal guarda solo los promedios por período, la calificación final y el avance de los módulos. Repite la carga cuando los docentes actualicen las notas.</p></div>' +
      '<div id="r-out"></div><h3 class="jp-h">Estudiantes cargados</h3><div id="r-list"></div>');
    var btn = $('#r-imp'), d = $('#r-drop');
    btn.addEventListener('click', function () { pickFiles('.zip,.xlsx', true).then(function (fs) { return loadRegistros(fs, btn); }); });
    ['dragover', 'dragenter'].forEach(function (n) { d.addEventListener(n, function (e) { e.preventDefault(); d.classList.add('over'); }); });
    d.addEventListener('dragleave', function (e) { if (!d.contains(e.relatedTarget)) d.classList.remove('over'); });
    d.addEventListener('drop', function (e) { e.preventDefault(); d.classList.remove('over'); if (!btn.disabled) loadRegistros(Array.prototype.slice.call(e.dataTransfer.files), btn); });
    $('#r-link').addEventListener('click', linkEmails);
    getRegistros().then(function (o) { var a = $('#r-od'); if (a && o.base) { a.href = o.base; a.hidden = false; } });
    studentsList();
  }
  function studentsList() {
    Promise.all([getStudents(), getRegistros()]).then(function (rs) {
      var sts = rs[0], reg = rs[1]; CACHE.sts = sts;
      var by = {}; sts.forEach(function (s) { (by[s.seccion] = by[s.seccion] || []).push(s); });
      var keys = Object.keys(by);
      $('#r-list').innerHTML = keys.length ? '<div class="jp-scroll"><table class="jp-t"><thead><tr><th>Sección</th><th>Estudiantes</th><th>Con correo vinculado</th><th>Registro Digital</th></tr></thead><tbody>' +
        keys.map(function (k) { return '<tr><th scope="row">' + esc(k) + '</th><td>' + by[k].length + '</td><td>' + by[k].filter(function (s) { return s.correo; }).length + '</td><td>' + (regUrl(reg, k) ? '<a target="_blank" rel="noopener" href="' + esc(regUrl(reg, k)) + '">Abrir registro</a>' : '—') + '</td></tr>'; }).join('') + '</tbody></table></div>' :
        '<p class="jp-empty">Aún no se ha cargado ningún libro del Registro Digital.</p>';
    }).catch(fail);
  }
  function linkEmails() {
    pickFiles('.xlsx,.xls,.csv').then(function (fs) {
      if (!fs.length) return;
      return Promise.all([readSheetFile(fs[0]), getStudents()]).then(function (res) {
        var rows = tableRows(res[0]), sts = res[1], done = [], miss = [];
        rows.forEach(function (r) {
          var m = (r.correo || r.email || r['correo institucional'] || '').toLowerCase(), n = norm(r.nombre || r['nombre completo'] || r.estudiante || ''), sec = norm(r.seccion || r.curso || r.grado || '');
          if (!okMail(m) || !n) return;
          var hit = sts.filter(function (s) { return norm(s.nombre) === n && (!sec || norm(s.seccion) === sec); });
          if (hit.length === 1) done.push({ st: hit[0], correo: m, nombre: hit[0].nombre }); else miss.push((r.nombre || '?') + (sec ? ' (' + sec + ')' : ''));
        });
        if (!done.length) { alert('No hubo coincidencias. El archivo debe tener columnas «nombre», «sección» y «correo», con los nombres escritos igual que en el Registro Digital.'); return; }
        if (!confirm('Se vincularán ' + done.length + ' estudiantes' + (miss.length ? ' (' + miss.length + ' sin coincidencia)' : '') + '. También se crearán sus usuarios sin habilitar. ¿Continuar?')) return;
        return done.reduce(function (p, d) { return p.then(function () { return SB.from('estudiantes').update({ correo: d.correo }).eq('id', d.st.id).then(function (r) { if (r.error) throw r.error; }); }); }, Promise.resolve())
          .then(function () { return SB.from('perfiles').upsert(done.map(function (d) { return { correo: d.correo, nombre: d.nombre, rol: 'estudiante', area: d.st.seccion, habilitado: false }; }), { onConflict: 'correo', ignoreDuplicates: true }); })
          .then(function (r) {
            if (r && r.error) throw r.error; log('correos de estudiantes vinculados', done.length + '');
            $('#r-out').innerHTML = '<p class="jp-ok">Vinculados: ' + done.length + '.</p>' + (miss.length ? '<details class="jp-card"><summary>Sin coincidencia (' + miss.length + ')</summary><p>' + miss.map(esc).join('<br>') + '</p></details>' : '');
            studentsList();
          });
      });
    }).catch(fail);
  }

  function viewTutors() {
    Promise.all([SB.from('tutores').select('correo,estudiante_id,parentesco'), SB.from('perfiles').select('correo,nombre,habilitado').eq('rol', 'tutor'), getStudents()]).then(function (rs) {
      var ts = rs[0].data || [], ps = rs[1].data || [], sts = rs[2];
      var stName = function (id) { var s = sts.filter(function (x) { return x.id === id; })[0]; return s ? s.nombre + ' · ' + s.seccion : '—'; };
      var pName = function (m) { var p = ps.filter(function (x) { return x.correo === m; })[0]; return p ? p.nombre : m; };
      body('<div class="jp-card"><h3>Vincular padre, madre o tutor</h3><p class="jp-small">El tutor entra con su correo personal y solo ve las calificaciones de los estudiantes vinculados. Después, habilítalo y envíale el enlace desde «Usuarios».</p>' +
        '<form id="t-f" class="jp-grid"><label>Correo del tutor<input name="correo" type="email" required></label><label>Nombre del tutor<input name="nombre" required></label>' +
        '<label>Parentesco<select name="par"><option>Madre</option><option>Padre</option><option>Tutor/a</option></select></label>' +
        '<label>Estudiante<input name="est" list="t-dl" required placeholder="Escribe para buscar"><datalist id="t-dl">' + sts.map(function (s) { return '<option value="' + esc(s.nombre + ' · ' + s.seccion) + '">'; }).join('') + '</datalist></label>' +
        '<div class="jp-actions end"><button class="btn" type="submit">Vincular</button></div></form></div>' +
        '<div class="jp-scroll"><table class="jp-t"><thead><tr><th>Tutor</th><th>Correo</th><th>Parentesco</th><th>Estudiante</th><th></th></tr></thead><tbody>' +
        (ts.map(function (t) { return '<tr><td>' + esc(pName(t.correo)) + '</td><td>' + esc(t.correo) + '</td><td>' + esc(t.parentesco || '') + '</td><td>' + esc(stName(t.estudiante_id)) + '</td><td><button type="button" class="link danger" data-m="' + esc(t.correo) + '" data-e="' + t.estudiante_id + '">Desvincular</button></td></tr>'; }).join('') || '<tr><td colspan="5" class="jp-empty">Sin tutores vinculados.</td></tr>') +
        '</tbody></table></div>');
      $('#t-f').addEventListener('submit', function (e) {
        e.preventDefault(); var f = this, m = f.correo.value.trim().toLowerCase();
        var st = sts.filter(function (s) { return s.nombre + ' · ' + s.seccion === f.est.value; })[0];
        if (!okMail(m) || !st) { alert('Revisa el correo y elige un estudiante de la lista.'); return; }
        SB.from('perfiles').upsert({ correo: m, nombre: f.nombre.value.trim(), rol: 'tutor', area: f.par.value, habilitado: false }, { onConflict: 'correo', ignoreDuplicates: true })
          .then(function (r) { if (r.error) throw r.error; return SB.from('tutores').upsert({ correo: m, estudiante_id: st.id, parentesco: f.par.value }); })
          .then(function (r) { if (r.error) throw r.error; log('tutor vinculado', m + ' → ' + st.nombre); toast('Tutor vinculado'); viewTutors(); }).catch(fail);
      });
      $('#jp-body').addEventListener('click', function (e) {
        var b = e.target.closest('[data-e]'); if (!b || !confirm('¿Desvincular a este tutor del estudiante?')) return;
        SB.from('tutores').delete().eq('correo', b.dataset.m).eq('estudiante_id', b.dataset.e).then(function (r) { if (r.error) throw r.error; log('tutor desvinculado', b.dataset.m); viewTutors(); }).catch(fail);
      });
    }).catch(fail);
  }

  function viewConfig() {
    SB.from('config').select('*').then(function (r) {
      var c = {}; (r.data || []).forEach(function (x) { c[x.clave] = x.valor; });
      body('<div class="jp-card"><h3>Solicitud de enlace desde la página de acceso</h3>' +
        '<label class="jp-check"><input type="checkbox" id="c-pub"' + (c.solicitud_publica === true ? ' checked' : '') + '> Permitir que los usuarios <b>habilitados</b> pidan su propio enlace escribiendo su correo en /acceso/</label>' +
        '<p class="jp-small">Desactivado: solo tú envías los enlaces desde «Usuarios» (los administradores siempre pueden pedir el suyo). Activado: cualquier usuario habilitado puede pedir un enlace nuevo cuando lo necesite.</p></div>' +
        '<div class="jp-card"><h3>Solicitudes de acceso</h3><label class="jp-check"><input type="checkbox" id="c-sol"' + (c.solicitudes_abiertas === false ? '' : ' checked') + '> Recibir solicitudes de personas que no están en el listado</label><p class="jp-small">Pedir acceso no concede nada: cada solicitud espera tu aprobación en la campanita.</p></div>' +
        '<div class="jp-card"><h3>Carpeta del Registro Digital</h3><form id="c-reg"><label for="c-base">Dirección de la carpeta en OneDrive</label><input id="c-base" class="jp-in" type="url" value="' + esc(c.registros_base || '') + '"><div class="jp-actions"><button class="btn" type="submit">Guardar</button></div></form>' +
        '<p class="jp-small">Los botones «Abrir registro» usan esta carpeta. Cada persona entra con su cuenta institucional y solo abre los archivos que OneDrive ya le permite. Secciones con enlace: ' + esc(Object.keys(c.registros_rutas || {}).sort().join(', ') || 'ninguna todavía; se crean al cargar el ZIP') + '.</p></div>' +
        '<div class="jp-card"><h3>Correo de envío</h3><p class="jp-small">Los enlaces se envían desde el servidor de correo configurado en Supabase (Authentication → Emails → SMTP Settings). Sin un servidor propio, Supabase solo permite unos pocos correos por hora.</p></div>');
      $('#c-reg').addEventListener('submit', function (e) {
        e.preventDefault(); var u = okBase($('#c-base').value);
        if (!u) { toast('Pega la dirección de la carpeta en OneDrive (…sharepoint.com/…).', true); return; }
        SB.from('config').upsert({ clave: 'registros_base', valor: u }).then(function (x) { if (x.error) throw x.error; log('carpeta del Registro Digital actualizada'); toast('Configuración guardada'); }).catch(fail);
      });
      $('#c-sol').addEventListener('change', function () {
        var v = this.checked;
        SB.from('config').upsert({ clave: 'solicitudes_abiertas', valor: v }).then(function (x) { if (x.error) throw x.error; log('solicitudes de acceso ' + (v ? 'abiertas' : 'cerradas')); toast('Configuración guardada'); }).catch(fail);
      });
      $('#c-pub').addEventListener('change', function () {
        var v = this.checked;
        SB.from('config').upsert({ clave: 'solicitud_publica', valor: v }).then(function (x) { if (x.error) throw x.error; log('solicitud pública ' + (v ? 'activada' : 'desactivada')); toast('Configuración guardada'); }).catch(fail);
      });
    }).catch(fail);
  }

  function viewLog() {
    SB.from('bitacora').select('*').order('cuando', { ascending: false }).limit(200).then(function (r) {
      if (r.error) throw r.error;
      body('<div class="jp-scroll"><table class="jp-t"><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>' +
        (r.data.map(function (x) { return '<tr><td>' + fecha(x.cuando) + '</td><td>' + esc(x.quien) + '</td><td>' + esc(x.accion) + '</td><td>' + esc(x.detalle || '') + '</td></tr>'; }).join('') || '<tr><td colspan="4" class="jp-empty">Sin actividad registrada.</td></tr>') +
        '</tbody></table></div>');
    }).catch(fail);
  }

  function fail(e) { console.error(e); var m = (e && (e.message || e.error_description)) || String(e); toast('Error: ' + m, true); var b = $('#jp-body'); if (b && /Cargando/.test(b.textContent)) b.innerHTML = '<p class="jp-empty">No se pudo cargar: ' + esc(m) + '</p>'; }

  /* ---------- comunicación: campanita, solicitudes, mensajes, chat del personal y visitas ---------- */
  var AV = null, TIMER = 0, CHTIMER = 0, CHAN = null, CH = { para: '' }, DIR = [], MEDIT = { sel: null };
  var BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 22a2.4 2.4 0 0 0 2.4-2.2H9.6A2.4 2.4 0 0 0 12 22zm7-6.2-1.7-1.9V10a5.4 5.4 0 0 0-4.1-5.3V4a1.2 1.2 0 0 0-2.4 0v.7A5.4 5.4 0 0 0 6.7 10v3.9L5 15.8v1.7h14z"/></svg>';
  var ASK = ['docente', 'administrativo', 'directivo', 'estudiante', 'tutor'];
  function isStaff(r) { return ['admin', 'directivo', 'docente', 'administrativo'].indexOf(r) > -1; }
  function rpc(f, a) { return SB.rpc(f, a || {}).then(function (r) { if (r.error) throw r.error; return r.data; }); }
  function hace(t) {
    var s = Math.max(0, (Date.now() - new Date(t)) / 1000);
    return s < 60 ? 'ahora' : s < 3600 ? 'hace ' + Math.floor(s / 60) + ' min' : s < 86400 ? 'hace ' + Math.floor(s / 3600) + ' h' : fecha(t);
  }
  function roleOpts(list, sel) { return list.map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + ROLES[k] + '</option>'; }).join(''); }
  function chatCount(a) { return (a.chat || []).reduce(function (n, c) { return n + c.n; }, 0); }

  function poll() {
    if (!ME) return Promise.resolve();
    return rpc('mis_avisos').then(function (a) { if (!a || !ME) return; AV = a; paintBell(); }).catch(function (e) { console.warn('avisos', e); });
  }
  function paintBell() {
    var b = $('#jp-bell'); if (!b || !AV) return;
    var nc = chatCount(AV), n = AV.n_solicitudes + AV.n_mensajes + nc, i = $('.jp-badge', b);
    i.textContent = n > 99 ? '99+' : n; i.hidden = !n; b.classList.toggle('on', !!n);
    b.setAttribute('aria-label', n ? 'Notificaciones: ' + n + ' sin atender' : 'Notificaciones: ninguna pendiente');
    document.title = (n ? '(' + n + ') ' : '') + document.title.replace(/^\(\d+\) /, '');
    [['solicitudes', AV.n_solicitudes], ['mensajes', AV.n_mensajes], ['chat', nc]].forEach(function (x) {
      var t = $('.jp-tabs [data-v="' + x[0] + '"]'); if (!t) return;
      var s = $('.jp-dot', t); if (!s) { s = document.createElement('span'); s.className = 'jp-dot'; t.appendChild(s); }
      s.textContent = x[1]; s.hidden = !x[1];
    });
    if (!$('#jp-pop').hidden) paintPop();
  }
  function paintPop() {
    var h = '';
    if (AV.n_solicitudes) h += '<h4>Solicitudes de acceso</h4>' + AV.solicitudes.map(function (s) {
      return '<div class="jp-av"><b>' + esc(s.nombre) + '</b><small>' + esc(s.correo) + '</small><small>' + esc(ROLES[s.rol] || s.rol) + ' · ' + (s.en_listado ? 'está en tu listado' : 'no está en tu listado') + ' · ' + hace(s.creado_en) + '</small>' +
        '<span class="jp-av-act"><button type="button" class="btn" data-ap="' + s.id + '">Aprobar</button><button type="button" class="btn ghost-d" data-re="' + s.id + '">Rechazar</button></span></div>';
    }).join('') + (AV.n_solicitudes > AV.solicitudes.length ? '<button type="button" class="link" data-go="solicitudes">Ver las ' + AV.n_solicitudes + ' solicitudes</button>' : '');
    if (AV.n_mensajes) h += '<h4>Mensajes</h4>' + AV.mensajes.map(function (m) { return '<button type="button" class="jp-av" data-go="mensajes" data-msg="' + m.id + '"><b>' + esc(m.asunto) + '</b><small>' + esc(m.de_nombre) + ' · ' + hace(m.creado_en) + '</small></button>'; }).join('');
    if (AV.chat.length) h += '<h4>Sala docente</h4>' + AV.chat.map(function (c) { return '<button type="button" class="jp-av" data-go="chat" data-con="' + esc(c.con) + '"><b>' + (c.con ? esc(c.nombre) : 'Sala general') + '</b><small>' + c.n + (c.n === 1 ? ' mensaje nuevo' : ' mensajes nuevos') + ' · ' + hace(c.ultimo) + '</small></button>'; }).join('');
    $('#jp-pop').innerHTML = '<header><h3>Notificaciones</h3></header>' + (h || '<p class="jp-empty">Estás al día. No hay nada pendiente.</p>');
  }
  function wireBell() {
    var b = $('#jp-bell'), p = $('#jp-pop');
    function close() { p.hidden = true; b.setAttribute('aria-expanded', 'false'); }
    b.addEventListener('click', function () { var o = p.hidden; if (!o) { close(); return; } p.hidden = false; b.setAttribute('aria-expanded', 'true'); if (AV) paintPop(); else p.innerHTML = '<p class="jp-load">Cargando…</p>'; poll(); });
    p.addEventListener('click', function (e) {
      var x = e.target.closest('button'); if (!x) return;
      var id = +(x.dataset.ap || x.dataset.re || 0);
      if (id) { var s = AV.solicitudes.filter(function (q) { return q.id === id; })[0]; close(); if (s) solve(s, !!x.dataset.ap); return; }
      if (x.dataset.go) { close(); if (x.dataset.go === 'chat') CH.para = x.dataset.con || ''; if (x.dataset.msg) MEDIT.sel = +x.dataset.msg; go(x.dataset.go); }
    });
    root.addEventListener('keydown', function (e) { if (e.key === 'Escape' && p.isConnected && !p.hidden) { close(); b.focus(); } });
    document.addEventListener('click', function (e) { if (p.isConnected && !p.hidden && !p.contains(e.target) && !b.contains(e.target)) close(); });
  }
  function startLive() {
    stopLive(); poll(); TIMER = setInterval(poll, 45000);
    var t = 0;
    function ping(x) { clearTimeout(t); t = setTimeout(function () { poll(); if (x === 'chat' && VIEW === 'chat') thread(); if (x === 'sol' && VIEW === 'solicitudes') viewRequests(); }, 250); }
    CHAN = SB.channel('jpd-avisos')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensajes' }, function () { ping('men'); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_mensajes' }, function () { ping('chat'); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'solicitudes' }, function () { ping('sol'); }).subscribe();
  }
  function stopLive() { clearInterval(TIMER); clearInterval(CHTIMER); if (CHAN) { SB.removeChannel(CHAN); CHAN = null; } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ME) poll(); });

  /* solicitudes de acceso */
  function requestForm(mail) {
    var d = modal('<h3>Solicitar acceso</h3><p class="jp-small">La administración del centro revisará tu solicitud. Si la aprueba, recibirás el enlace de acceso en tu correo.</p>' +
      '<label>Nombre completo<input name="nombre" required minlength="5" maxlength="120" autocomplete="name"></label>' +
      '<label>Correo<input name="correo" type="email" required maxlength="160" value="' + esc(mail) + '"></label>' +
      '<label>Soy<select name="rol">' + roleOpts(ASK, 'docente') + '</select></label>' +
      '<label>Detalle para identificarte (opcional)<textarea name="detalle" maxlength="400" rows="3" placeholder="Área, curso o sección, o nombre del estudiante que representas"></textarea></label><p class="jp-msg" role="status"></p>', function (d) {
      var f = $('form', d), b = $('[type=submit]', d), m = f.correo.value.trim().toLowerCase(), out = $('.jp-msg', d);
      if (!okMail(m)) { out.textContent = 'Escribe un correo válido.'; return; }
      busy(b, true, 'Enviando…');
      rpc('solicitar_acceso', { p_correo: m, p_nombre: f.nombre.value.trim(), p_rol: f.rol.value, p_detalle: f.detalle.value.trim() }).then(function (r) {
        var t = { ok: 'Solicitud enviada. La administración la revisará y te llegará el enlace al correo si se aprueba.', ya: 'Ya tienes una solicitud en revisión con ese correo.', cerradas: 'Las solicitudes están cerradas por el momento. Comunícate con la secretaría del centro.', limite: 'Se recibieron demasiadas solicitudes. Intenta más tarde.', invalida: 'Revisa el nombre y el correo.' }[r];
        if (r === 'ok' || r === 'ya') { d.close(); var o = $('.jp-login-card > .jp-msg'); if (o) o.innerHTML = '<b>' + esc(t) + '</b>'; } else out.textContent = t || 'No se pudo enviar.';
      }).catch(function (e) { out.textContent = 'No se pudo enviar: ' + (e.message || e); }).then(function () { busy(b, false); });
    }, 'Enviar solicitud');
    return d;
  }
  function solve(s, ok) {
    if (!ok) {
      modal('<h3>Rechazar solicitud</h3><p>La solicitud de <b>' + esc(s.nombre) + '</b> (' + esc(s.correo) + ') quedará rechazada y no tendrá acceso. No se le envía ningún correo.</p>', function (d) {
        rpc('resolver_solicitud', { p_id: s.id, p_aprobar: false, p_nombre: null, p_rol: null }).then(function () { d.close(); log('solicitud rechazada', s.correo); toast('Solicitud rechazada'); after(); }).catch(fail);
      }, 'Rechazar');
      return;
    }
    modal('<h3>Aprobar acceso</h3><p>' + esc(s.correo) + '</p>' + (s.en_listado
      ? '<p class="jp-small">Ya está en tu listado: conserva el nombre y el rol que le asignaste, y queda habilitado.</p>'
      : '<p class="jp-small">No está en tu listado. Confirma su identidad antes de aprobar; se agregará a «Usuarios».</p><label>Nombre completo<input name="nombre" required value="' + esc(s.nombre) + '"></label><label>Rol<select name="rol">' + roleOpts(ASK, s.rol) + '</select></label>') +
      '<label class="jp-check"><input type="checkbox" name="env" checked> Enviarle ahora el enlace de acceso</label>', function (d) {
      var f = $('form', d), b = $('[type=submit]', d), env = f.env.checked, rol = f.rol ? f.rol.value : s.rol;
      busy(b, true, 'Aprobando…');
      rpc('resolver_solicitud', { p_id: s.id, p_aprobar: true, p_nombre: f.nombre ? f.nombre.value.trim() : null, p_rol: rol }).then(function () {
        log('solicitud aprobada', s.correo);
        var tip = rol === 'estudiante' || rol === 'tutor' ? ' Falta vincularlo con el estudiante para que vea notas.' : '';
        if (!env) { toast('Acceso aprobado.' + tip); return; }
        return sendLink(s.correo).then(function (r) {
          if (r.error) { toast('Aprobado, pero el enlace no salió: ' + r.error.message + '. Envíalo desde «Usuarios».', true); return; }
          log('enlace enviado', s.correo); toast('Aprobado y enlace enviado.' + tip);
          return SB.from('perfiles').update({ invitado_en: new Date().toISOString() }).eq('correo', s.correo);
        });
      }).then(function () { d.close(); after(); }).catch(function (e) { busy(b, false); d.close(); fail(e); after(); });
    }, 'Aprobar');
  }
  function after() { poll(); if (VIEW === 'solicitudes') viewRequests(); if (VIEW === 'usuarios') viewUsers(); }
  function viewRequests() {
    Promise.all([SB.from('solicitudes').select('*').order('creado_en', { ascending: false }).limit(200), SB.from('perfiles').select('correo')]).then(function (rs) {
      if (rs[0].error) throw rs[0].error; if (VIEW !== 'solicitudes') return;
      var known = {}; (rs[1].data || []).forEach(function (p) { known[p.correo] = 1; });
      var all = rs[0].data.map(function (s) { s.en_listado = !!known[s.correo]; return s; });
      var pen = all.filter(function (s) { return s.estado === 'pendiente'; }), res = all.filter(function (s) { return s.estado !== 'pendiente'; });
      var b = body('<h3 class="jp-h first">Por revisar</h3>' + (pen.length ? '<div class="jp-reqs">' + pen.map(function (s) {
        return '<article class="jp-req"><div><b>' + esc(s.nombre) + '</b><span>' + esc(s.correo) + '</span>' + (s.detalle ? '<p>' + esc(s.detalle) + '</p>' : '') + '<small>' + fecha(s.creado_en) + '</small></div>' +
          '<div class="jp-tags"><span class="jp-pill">' + esc(ROLES[s.rol] || s.rol) + '</span><span class="jp-pill ' + (s.en_listado ? 'ok">En tu listado' : 'warn">No está en tu listado') + '</span></div>' +
          '<div class="jp-actions"><button type="button" class="btn" data-ap="' + s.id + '">Aprobar</button><button type="button" class="btn ghost-d" data-re="' + s.id + '">Rechazar</button></div></article>';
      }).join('') + '</div>' : '<p class="jp-empty">No hay solicitudes pendientes. Cuando alguien pida acceso desde la página, aparecerá aquí y en la campanita.</p>') +
        (res.length ? '<h3 class="jp-h">Resueltas</h3><div class="jp-scroll"><table class="jp-t"><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Decisión</th><th>Fecha</th></tr></thead><tbody>' + res.map(function (s) { return '<tr><td>' + esc(s.nombre) + '</td><td>' + esc(s.correo) + '</td><td>' + esc(ROLES[s.rol] || s.rol) + '</td><td>' + (s.estado === 'aprobada' ? 'Aprobada' : 'Rechazada') + '</td><td>' + fecha(s.resuelto_en) + '</td></tr>'; }).join('') + '</tbody></table></div>' : ''));
      $$('[data-ap],[data-re]', b).forEach(function (x) { x.addEventListener('click', function () { var id = +(x.dataset.ap || x.dataset.re); solve(pen.filter(function (s) { return s.id === id; })[0], !!x.dataset.ap); }); });
    }).catch(fail);
  }

  /* mensajes */
  var GRUPOS = { personal: 'Todo el personal', docente: 'Docentes', administrativo: 'Personal administrativo', directivo: 'Equipo directivo', estudiante: 'Estudiantes', tutor: 'Padres, madres y tutores', admin: 'Administración del portal' };
  function dest(m) { return m.para_tipo === 'todos' ? 'Todos los miembros' : m.para_tipo === 'rol' ? GRUPOS[m.para_valor] : m.para_valor === ME.correo ? 'Ti' : m.para_valor; }
  function compose(re) {
    var jefe = !re && (ME.rol === 'admin' || ME.rol === 'directivo');
    (jefe ? rpc('directorio', { p_todos: true }) : Promise.resolve([])).then(function (ps) {
      modal('<h3>' + (re ? 'Responder a ' + esc(re.de_nombre) : 'Nuevo mensaje') + '</h3>' +
        (jefe ? '<label>Para<select name="para"><option value="todos">Todos los miembros</option>' + Object.keys(GRUPOS).map(function (g) { return '<option value="rol:' + g + '">' + GRUPOS[g] + '</option>'; }).join('') + '<optgroup label="Una persona">' + ps.filter(function (p) { return p.correo !== ME.correo; }).map(function (p) { return '<option value="correo:' + esc(p.correo) + '">' + esc(p.nombre) + ' · ' + ROLES[p.rol] + '</option>'; }).join('') + '</optgroup></select></label>'
          : re ? '' : '<p class="jp-small">Tu mensaje llega a la administración del portal.</p>') +
        '<label>Asunto<input name="asunto" required minlength="2" maxlength="140" value="' + (re ? esc((/^Re: /.test(re.asunto) ? '' : 'Re: ') + re.asunto).slice(0, 140) : '') + '"></label>' +
        '<label>Mensaje<textarea name="cuerpo" required rows="6" maxlength="4000"></textarea></label>', function (d) {
        var f = $('form', d), b = $('[type=submit]', d), v = jefe ? f.para.value.split(':') : ['rol', 'admin'];
        busy(b, true, 'Enviando…');
        rpc('enviar_mensaje', { p_tipo: v[0], p_valor: v[1] || null, p_asunto: f.asunto.value, p_cuerpo: f.cuerpo.value, p_responde: re ? re.id : null })
          .then(function () { d.close(); toast('Mensaje enviado'); if (VIEW === 'mensajes') viewMessages(); }).catch(function (e) { busy(b, false); toast(e.message || 'No se pudo enviar', true); });
      }, 'Enviar');
    }).catch(fail);
  }
  function viewMessages() {
    Promise.all([SB.from('mensajes').select('*').order('creado_en', { ascending: false }).limit(200), SB.rpc('marcar_leido', { p_clave: 'mensajes' })]).then(function (rs) {
      if (rs[0].error) throw rs[0].error; if (VIEW !== 'mensajes') return;
      var ms = rs[0].data; poll();
      body('<div class="jp-actions"><button class="btn" type="button" id="m-new">' + (ME.rol === 'admin' || ME.rol === 'directivo' ? 'Escribir mensaje' : 'Escribir a la administración') + '</button></div>' +
        (ms.length ? '<div class="jp-split"><ul class="jp-list" id="m-list">' + ms.map(function (m) { return '<li><button type="button" data-id="' + m.id + '"><b>' + esc(m.asunto) + '</b><small>' + (m.de === ME.correo ? 'Enviado a: ' + esc(dest(m)) : esc(m.de_nombre)) + ' · ' + hace(m.creado_en) + '</small></button></li>'; }).join('') + '</ul><div id="m-det"></div></div>' : '<p class="jp-empty">Todavía no hay mensajes.</p>'));
      $('#m-new').addEventListener('click', function () { compose(null); });
      if (!ms.length) return;
      function show(id) {
        var m = ms.filter(function (x) { return x.id === id; })[0] || ms[0], mine = m.de === ME.correo; MEDIT.sel = null;
        $$('#m-list button').forEach(function (x) { x.classList.toggle('on', +x.dataset.id === m.id); });
        $('#m-det').innerHTML = '<article class="jp-card"><h3>' + esc(m.asunto) + '</h3><p class="jp-small">De ' + esc(mine ? 'ti' : m.de_nombre) + ' para ' + esc(dest(m)) + ' · ' + fecha(m.creado_en) + '</p><div class="jp-pre">' + esc(m.cuerpo) + '</div><div class="jp-actions">' + (mine ? '<button type="button" class="link danger" id="m-del">Eliminar para todos</button>' : '<button type="button" class="btn ghost-d" id="m-re">Responder</button>') + '</div></article>';
        if (mine) $('#m-del').addEventListener('click', function () { modal('<h3>Eliminar mensaje</h3><p>Se borrará también para quienes lo recibieron. No se puede deshacer.</p>', function (d) { SB.from('mensajes').delete().eq('id', m.id).then(function (r) { if (r.error) throw r.error; d.close(); viewMessages(); }).catch(fail); }, 'Eliminar'); });
        else $('#m-re').addEventListener('click', function () { compose(m); });
      }
      $('#m-list').addEventListener('click', function (e) { var x = e.target.closest('[data-id]'); if (x) show(+x.dataset.id); });
      show(MEDIT.sel);
    }).catch(fail);
  }

  /* chat del personal */
  function estado(p) { return p.segundos != null && p.segundos < 150 ? 'on' : p.segundos != null && p.segundos < 900 ? 'away' : 'off'; }
  function estadoTxt(p) { var s = estado(p); return s === 'on' ? 'En línea' : s === 'away' ? 'Ausente' : p.visto_en ? 'Visto ' + hace(p.visto_en) : 'Aún no ha entrado'; }
  function viewChat() {
    body('<div class="jp-chat"><aside><p class="jp-on" id="ch-on"></p><ul class="jp-list" id="ch-list"></ul></aside><section><header id="ch-h"></header><div id="ch-msgs" tabindex="0" aria-label="Conversación"><p class="jp-load">Cargando…</p></div>' +
      '<form id="ch-f"><textarea id="ch-t" rows="1" maxlength="2000" placeholder="Escribe un mensaje" aria-label="Escribe un mensaje"></textarea><button class="btn" type="submit">Enviar</button></form></section></div>');
    $('#ch-list').addEventListener('click', function (e) { var x = e.target.closest('[data-c]'); if (!x) return; CH.para = x.dataset.c; $('#ch-msgs').dataset.k = ''; people(); thread(); $('#ch-t').focus(); });
    $('#ch-t').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#ch-f button').click(); } });
    $('#ch-f').addEventListener('submit', function (e) {
      e.preventDefault(); var t = $('#ch-t'), v = t.value.trim(), b = $('#ch-f button'); if (!v || b.disabled) return;
      b.disabled = true;
      rpc('enviar_chat', { p_para: CH.para || null, p_texto: v }).then(function () { t.value = ''; return thread(); }).catch(function (x) { toast(x.message || 'No se pudo enviar', true); }).then(function () { b.disabled = false; });
    });
    $('#ch-msgs').addEventListener('click', function (e) { var x = e.target.closest('[data-del]'); if (!x) return; SB.from('chat_mensajes').delete().eq('id', +x.dataset.del).then(function (r) { if (r.error) throw r.error; thread(); }).catch(fail); });
    loadPeople().then(thread).catch(fail);
    clearInterval(CHTIMER); var k = 0;
    CHTIMER = setInterval(function () { if (VIEW !== 'chat') { clearInterval(CHTIMER); return; } if (document.hidden) return; thread(); if (++k % 3 === 0) loadPeople().catch(function () {}); }, 12000);
  }
  function loadPeople() { return rpc('directorio', { p_todos: false }).then(function (d) { DIR = d.filter(function (p) { return p.correo !== ME.correo; }); people(); }); }
  function people() {
    var ul = $('#ch-list'); if (!ul) return;
    var un = {}; ((AV && AV.chat) || []).forEach(function (c) { un[c.con] = c.n; });
    var ord = { on: 0, away: 1, off: 2 }, l = DIR.slice().sort(function (a, b) { return ord[estado(a)] - ord[estado(b)] || a.nombre.localeCompare(b.nombre); });
    function dot(k) { return un[k] && k !== CH.para ? '<span class="jp-dot">' + un[k] + '</span>' : ''; }
    var n = l.filter(function (p) { return estado(p) === 'on'; }).length;
    $('#ch-on').innerHTML = '<i class="st on"></i>' + (n ? n + (n === 1 ? ' colega en línea' : ' colegas en línea') : 'Solo tú en línea');
    ul.innerHTML = '<li><button type="button" data-c=""' + (CH.para ? '' : ' class="on"') + '><b>Sala general ' + dot('') + '</b><small>Todo el personal</small></button></li>' + l.map(function (p) {
      return '<li><button type="button" data-c="' + esc(p.correo) + '"' + (CH.para === p.correo ? ' class="on"' : '') + '><b><i class="st ' + estado(p) + '"></i>' + esc(p.nombre) + ' ' + dot(p.correo) + '</b><small>' + estadoTxt(p) + ' · ' + esc(p.area || ROLES[p.rol]) + '</small></button></li>';
    }).join('');
    var c = DIR.filter(function (p) { return p.correo === CH.para; })[0];
    $('#ch-h').innerHTML = CH.para ? '<b>' + esc(c ? c.nombre : CH.para) + '</b><small>' + (c ? estadoTxt(c) + ' · ' : '') + 'Conversación privada entre ustedes dos</small>' : '<b>Sala general</b><small>La ven docentes, dirección y personal administrativo</small>';
  }
  function thread() {
    var box = $('#ch-msgs'); if (!box) return Promise.resolve();
    var para = CH.para, q = SB.from('chat_mensajes').select('*').order('creado_en', { ascending: false }).limit(100);
    if (para) q = q.or('and(de.eq."' + para + '",para.eq."' + ME.correo + '"),and(de.eq."' + ME.correo + '",para.eq."' + para + '")'); else q = q.is('para', null);
    return q.then(function (r) {
      if (r.error) throw r.error; if (!box.isConnected || para !== CH.para) return;
      var ms = r.data.reverse(), key = para + '|' + ms.map(function (m) { return m.id; }).join(); if (box.dataset.k === key) return;
      var first = !box.dataset.k, end = box.scrollHeight - box.scrollTop - box.clientHeight < 90; box.dataset.k = key; var day = '';
      box.innerHTML = ms.map(function (m) {
        var mine = m.de === ME.correo, dt = new Date(m.creado_en), d = dt.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' }), h = d !== day ? '<p class="jp-day">' + d + '</p>' : ''; day = d;
        return h + '<div class="jp-bub' + (mine ? ' me' : '') + '">' + (mine || para ? '' : '<b>' + esc(m.de_nombre) + '</b>') + '<span>' + esc(m.texto) + '</span><small>' + dt.toLocaleTimeString('es-DO', { hour: 'numeric', minute: '2-digit' }) + (mine || (ME.rol === 'admin' && !para) ? ' · <button type="button" data-del="' + m.id + '">Borrar</button>' : '') + '</small></div>';
      }).join('') || '<p class="jp-empty">Todavía no hay mensajes. Escribe el primero.</p>';
      if (first || end || (ms.length && ms[ms.length - 1].de === ME.correo)) box.scrollTop = box.scrollHeight;
      if (!document.hidden) return SB.rpc('marcar_leido', { p_clave: 'chat:' + para }).then(poll).then(people);
    }).catch(function (e) { console.warn(e); });
  }

  /* visitas (solo administradores) */
  function viewVisits(d) {
    d = typeof d === 'number' ? d : 30;
    rpc('estadisticas', { p_dias: d }).then(function (s) {
      if (VIEW !== 'visitas') return;
      var N = function (n) { return Number(n || 0).toLocaleString('es-DO'); }, max = Math.max.apply(null, s.serie.map(function (x) { return x.p; }).concat(1));
      var dd = function (x) { return new Date(x + 'T12:00:00').toLocaleDateString('es-DO', { day: 'numeric', month: 'short' }); };
      var dif = s.antes ? Math.round((s.personas - s.antes) / s.antes * 100) : null, rm = Math.max.apply(null, s.rutas.map(function (x) { return x.v; }).concat(1));
      function pag(r) { if (r === '/') return 'Portada'; try { r = decodeURIComponent(r); } catch (e) {} r = r.replace(/^\/|\/$/g, '').replace(/-/g, ' '); return r.charAt(0).toUpperCase() + r.slice(1); }
      body('<div class="jp-range" role="group" aria-label="Período">' + [7, 30, 90].map(function (n) { return '<button type="button" data-d="' + n + '" aria-pressed="' + (n === d) + '">' + n + ' días</button>'; }).join('') + '</div>' +
        '<dl class="jp-kpis"><div><dt>En el sitio ahora</dt><dd>' + N(s.ahora) + '</dd><small>Últimos 5 minutos</small></div><div><dt>Visitantes hoy</dt><dd>' + N(s.hoy) + '</dd><small>' + N(s.paginas_hoy) + ' páginas vistas</small></div>' +
        '<div><dt>Visitantes en ' + d + ' días</dt><dd>' + N(s.personas) + '</dd><small>' + (dif == null ? 'Sin período anterior para comparar' : (dif > 0 ? '+' : '') + dif + ' % frente al período anterior') + '</small></div><div><dt>Páginas vistas</dt><dd>' + N(s.paginas) + '</dd><small>' + (s.personas ? Math.round(s.moviles / s.personas * 100) + ' % entra desde el celular' : 'En ' + d + ' días') + '</small></div></dl>' +
        '<h3 class="jp-h">Visitantes por día</h3><p class="jp-read" id="v-read">Máximo: ' + N(max) + ' en un día</p><div class="jp-chart" role="img" aria-label="Visitantes por día en los últimos ' + d + ' días; total ' + N(s.personas) + '">' + s.serie.map(function (x) { return '<span data-t="' + dd(x.d) + ': ' + N(x.p) + (x.p === 1 ? ' visitante, ' : ' visitantes, ') + N(x.v) + ' páginas"><i style="height:' + (x.p / max * 100) + '%"></i></span>'; }).join('') + '</div><div class="jp-axis"><span>' + dd(s.serie[0].d) + '</span><span>' + dd(s.serie[s.serie.length - 1].d) + '</span></div>' +
        '<div class="jp-two"><section><h3 class="jp-h">Páginas más vistas</h3>' + (s.rutas.length ? '<ul class="jp-rank">' + s.rutas.map(function (x) { return '<li><span>' + esc(pag(x.ruta)) + '</span><b>' + N(x.v) + '</b><i style="width:' + (x.v / rm * 100) + '%"></i></li>'; }).join('') + '</ul>' : '<p class="jp-empty">Aún no hay visitas en este período.</p>') + '</section>' +
        '<section><h3 class="jp-h">De dónde llegan</h3>' + (s.origenes.length ? '<ul class="jp-rank">' + s.origenes.map(function (x) { return '<li><span>' + esc(x.origen) + '</span><b>' + N(x.p) + '</b><i style="width:' + (x.p / s.origenes[0].p * 100) + '%"></i></li>'; }).join('') + '</ul>' : '<p class="jp-empty">Todavía nadie ha llegado desde otro sitio.</p>') + '</section></div>' +
        '<p class="jp-small">' + (s.desde ? 'Se cuenta desde el ' + dd(s.desde) + '. ' : '') + 'Un visitante es un navegador distinto: quien entra desde el celular y la computadora cuenta dos veces. No se guardan nombres, correos ni direcciones IP, y los navegadores donde entra un administrador no se cuentan.</p>');
      $$('[data-d]').forEach(function (b) { b.addEventListener('click', function () { viewVisits(+b.dataset.d); }); });
      var rd = $('#v-read'), t0 = rd.textContent, c = $('.jp-chart');
      c.addEventListener('pointerover', function (e) { var x = e.target.closest('[data-t]'); if (x) rd.textContent = x.dataset.t; }); c.addEventListener('pointerleave', function () { rd.textContent = t0; });
    }).catch(fail);
  }

  /* ---------- navegación por rol ---------- */
  var VIEWS = {
    admin: [['usuarios', 'Usuarios', viewUsers], ['solicitudes', 'Solicitudes', viewRequests], ['estudiantes', 'Estudiantes y notas', viewStudentsAdmin], ['consulta', 'Consultar notas', viewSections], ['tutores', 'Padres y tutores', viewTutors], ['mensajes', 'Mensajes', viewMessages], ['chat', 'Sala docente', viewChat], ['visitas', 'Visitas', viewVisits], ['config', 'Configuración', viewConfig], ['bitacora', 'Bitácora', viewLog]],
    directivo: [['consulta', 'Calificaciones', viewSections], ['mensajes', 'Mensajes', viewMessages], ['chat', 'Sala docente', viewChat]],
    administrativo: [['consulta', 'Calificaciones', viewSections], ['mensajes', 'Mensajes', viewMessages], ['chat', 'Sala docente', viewChat]],
    docente: [['consulta', 'Mis secciones', viewSections], ['mensajes', 'Mensajes', viewMessages], ['chat', 'Sala docente', viewChat]],
    estudiante: [['mias', 'Mis calificaciones', viewMine], ['mensajes', 'Mensajes', viewMessages]],
    tutor: [['mias', 'Calificaciones', viewMine], ['mensajes', 'Mensajes', viewMessages]]
  };
  function go(v) {
    var list = VIEWS[ME.rol] || []; var it = list.filter(function (x) { return x[0] === v; })[0] || list[0];
    VIEW = it[0]; try { sessionStorage.setItem('jpd-view', VIEW); } catch (e) {}
    $$('.jp-tabs button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.v === VIEW ? 'true' : 'false'); });
    body('<p class="jp-load">Cargando…</p>'); it[2]();
  }
  function start(session) {
    var mail = (session.user.email || '').toLowerCase();
    SB.from('perfiles').select('*').eq('correo', mail).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      if (!r.data || !r.data.habilitado) {
        root.innerHTML = '<div class="jp-login"><div class="jp-login-card"><h2>Acceso no habilitado</h2><p>La cuenta <b>' + esc(mail) + '</b> todavía no tiene acceso a la plataforma. Comunícate con la administración del centro.</p><button class="btn ghost-d" type="button" id="jp-out">Cerrar sesión</button></div></div>';
        $('#jp-out').addEventListener('click', function () { SB.auth.signOut().then(function () { renderLogin(); }); });
        return;
      }
      ME = r.data;
      try { if (!sessionStorage.getItem('jpd-in')) { sessionStorage.setItem('jpd-in', '1'); log('inicio de sesión'); } } catch (e) {}
      if (location.hash.indexOf('access_token') > -1) history.replaceState(null, '', location.pathname);
      var list = VIEWS[ME.rol] || [];
      var saved = ''; try { saved = sessionStorage.getItem('jpd-view') || ''; } catch (e) {}
      VIEW = (list.filter(function (x) { return x[0] === saved; })[0] || list[0] || [''])[0];
      shell('Hola, ' + ME.nombre.split(' ')[0], ME.rol === 'admin' ? 'Panel de administración de la plataforma' : (ME.area || 'Plataforma JPD Digital'), list.length > 1 ? list.map(function (x) { return [x[0], x[1]]; }) : null);
      try { if (ME.rol === 'admin') localStorage.setItem('jpd-novis', '1'); } catch (e) {}
      go(VIEW); startLive();
    }).catch(function (e) { fail(e); renderLogin(); });
  }

  var started = false;
  SB.auth.onAuthStateChange(function (ev, session) {
    if (session && !started) { started = true; start(session); }
    if (ev === 'SIGNED_OUT') { stopLive(); started = false; ME = null; AV = null; document.title = document.title.replace(/^\(\d+\) /, ''); try { sessionStorage.removeItem('jpd-in'); } catch (e) {} }
  });
  SB.auth.getSession().then(function (r) {
    if (r.data.session) { if (!started) { started = true; start(r.data.session); } }
    else if (/error_description=/.test(location.hash)) renderLogin('El enlace ya no es válido o venció. Pide uno nuevo.');
    else renderLogin();
  });
})();
