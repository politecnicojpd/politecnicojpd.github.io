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
      '<p class="jp-small">El acceso se habilita por invitación de la administración del centro. Si no recibes el correo, revisa la carpeta de correo no deseado o consulta en la secretaría.</p>' +
      '</div></div>';
    $('#jp-f').addEventListener('submit', function (e) {
      e.preventDefault();
      var m = $('#jp-mail').value.trim().toLowerCase(), b = $('#jp-f button'), out = $('.jp-msg');
      if (!okMail(m)) { out.textContent = 'Escribe un correo válido.'; return; }
      busy(b, true, 'Verificando…');
      SB.rpc('puede_solicitar', { p_correo: m }).then(function (r) {
        if (r.error) throw r.error;
        if (!r.data) { out.innerHTML = 'Tu acceso todavía no está disponible. La administración del centro te enviará el enlace cuando se habilite.'; return; }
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
      '<button class="btn ghost-d" type="button" id="jp-out">Cerrar sesión</button></header>' + t + '<div id="jp-body" class="jp-body"><p class="jp-load">Cargando…</p></div></div>';
    $('#jp-out').addEventListener('click', function () { SB.auth.signOut().then(function () { location.hash = ''; renderLogin('Cerraste la sesión.'); }); });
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

  function modal(html, onSubmit) {
    var d = document.createElement('dialog'); d.className = 'jp-modal';
    d.innerHTML = '<form method="dialog">' + html + '<div class="jp-actions end"><button class="btn ghost-d" value="cancel" type="button" data-x>Cancelar</button><button class="btn" type="submit">Guardar</button></div></form>';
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
        '<div class="jp-card"><h3>Carpeta del Registro Digital</h3><form id="c-reg"><label for="c-base">Dirección de la carpeta en OneDrive</label><input id="c-base" class="jp-in" type="url" value="' + esc(c.registros_base || '') + '"><div class="jp-actions"><button class="btn" type="submit">Guardar</button></div></form>' +
        '<p class="jp-small">Los botones «Abrir registro» usan esta carpeta. Cada persona entra con su cuenta institucional y solo abre los archivos que OneDrive ya le permite. Secciones con enlace: ' + esc(Object.keys(c.registros_rutas || {}).sort().join(', ') || 'ninguna todavía; se crean al cargar el ZIP') + '.</p></div>' +
        '<div class="jp-card"><h3>Correo de envío</h3><p class="jp-small">Los enlaces se envían desde el servidor de correo configurado en Supabase (Authentication → Emails → SMTP Settings). Sin un servidor propio, Supabase solo permite unos pocos correos por hora.</p></div>');
      $('#c-reg').addEventListener('submit', function (e) {
        e.preventDefault(); var u = okBase($('#c-base').value);
        if (!u) { toast('Pega la dirección de la carpeta en OneDrive (…sharepoint.com/…).', true); return; }
        SB.from('config').upsert({ clave: 'registros_base', valor: u }).then(function (x) { if (x.error) throw x.error; log('carpeta del Registro Digital actualizada'); toast('Configuración guardada'); }).catch(fail);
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

  /* ---------- navegación por rol ---------- */
  var VIEWS = {
    admin: [['usuarios', 'Usuarios', viewUsers], ['estudiantes', 'Estudiantes y notas', viewStudentsAdmin], ['consulta', 'Consultar notas', viewSections], ['tutores', 'Padres y tutores', viewTutors], ['config', 'Configuración', viewConfig], ['bitacora', 'Bitácora', viewLog]],
    directivo: [['consulta', 'Calificaciones', viewSections]],
    administrativo: [['consulta', 'Calificaciones', viewSections]],
    docente: [['consulta', 'Mis secciones', viewSections]],
    estudiante: [['mias', 'Mis calificaciones', viewMine]],
    tutor: [['mias', 'Calificaciones', viewMine]]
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
      go(VIEW);
    }).catch(function (e) { fail(e); renderLogin(); });
  }

  var started = false;
  SB.auth.onAuthStateChange(function (ev, session) {
    if (session && !started) { started = true; start(session); }
    if (ev === 'SIGNED_OUT') { started = false; ME = null; try { sessionStorage.removeItem('jpd-in'); } catch (e) {} }
  });
  SB.auth.getSession().then(function (r) {
    if (r.data.session) { if (!started) { started = true; start(r.data.session); } }
    else if (/error_description=/.test(location.hash)) renderLogin('El enlace ya no es válido o venció. Pide uno nuevo.');
    else renderLogin();
  });
})();
