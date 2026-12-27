/* Plataforma JPD Digital: área privada (enlace de acceso por correo + Supabase con seguridad por filas). */
(function () {
  'use strict';
  var root = document.getElementById('jpd-app');
  if (!root || !window.supabase) return;
  var SB = window.supabase.createClient(root.dataset.url, root.dataset.key, { auth: { flowType: 'implicit', persistSession: true, detectSessionInUrl: true } });
  var VEND = document.currentScript.src.replace(/acceso\.js.*$/, 'vendor/'), VQ = (document.currentScript.src.match(/\?.*$/) || [''])[0];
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
  /* Icono del diseño ilustrado (oculto en el clásico) */
  var IC = { inicio: 'home', usuarios: 'users', solicitudes: 'userplus', estudiantes: 'report', consulta: 'grad', cumples: 'cake', mias: 'grad', tutores: 'family', mensajes: 'inbox', chat: 'chat', visitas: 'chart', config: 'admin', bitacora: 'log', perfil: 'user',
    news: 'news', events: 'star', calendar: 'cal', albums: 'photo', videos: 'play', honors: 'medal', testimonials: 'quote', phrases: 'bulb', docs: 'folder', programs: 'book', staff: 'team', birthdays: 'cake', faq: 'help', admissions: 'form', links: 'web', site: 'school', tema: 'palette' };
  function ico(k) { var d = (window.JPD_IC || {})[IC[k] || k]; return d ? '<svg class="ic il" viewBox="0 0 256 256" aria-hidden="true">' + d + '</svg>' : ''; }
  function toast(msg, bad) {
    var t = document.createElement('div'); t.className = 'jp-toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('in'); }, 10);
    setTimeout(function () { t.classList.remove('in'); setTimeout(function () { t.remove(); }, 400); }, 4200);
  }
  function busy(btn, on, label) { if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.textContent = label || 'Procesando…'; btn.disabled = true; } else { btn.textContent = btn.dataset.t || btn.textContent; btn.disabled = false; } }
  function log(accion, detalle) { return SB.rpc('registrar', { p_accion: accion, p_detalle: detalle || null }).then(function () {}, function () {}); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function loadScript(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
  function needXLSX() { return window.XLSX ? Promise.resolve() : loadScript(VEND + 'xlsx.full.min.js' + VQ); }
  function needZip() { return window.JSZip ? Promise.resolve() : loadScript(VEND + 'jszip.min.js' + VQ); }
  /* «CUARTO A», «4to a», «4TO  A» → «4TO A» */
  var GR = { PRIMERO: 1, SEGUNDO: 2, TERCERO: 3, CUARTO: 4, QUINTO: 5, SEXTO: 6 }, ORD = ['', '1RO', '2DO', '3RO', '4TO', '5TO', '6TO'];
  function secCode(t) {
    var m = norm(t).match(/^(?:(PRIMERO|SEGUNDO|TERCERO|CUARTO|QUINTO|SEXTO)|([1-6]) ?(?:RO|ERO|ER|DO|TO|O)?) ?([A-H])$/);
    return m ? ORD[m[1] ? GR[m[1]] : +m[2]] + ' ' + m[3] : '';
  }
  function grado(t) { var m = norm(t).match(/^(?:(PRIMERO|SEGUNDO|TERCERO|CUARTO|QUINTO|SEXTO)|([1-6]) ?(?:RO|ERO|ER|DO|TO|O)?)$/); return m ? ORD[m[1] ? GR[m[1]] : +m[2]] : ''; }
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
      '<h2>Iniciar sesión</h2><div id="jp-al" class="jp-al" role="alert" tabindex="-1" hidden></div>' +
      '<form id="jp-f" novalidate><label for="jp-mail">Correo</label><input id="jp-mail" type="email" autocomplete="username" placeholder="Tu correo completo" aria-describedby="jp-mail-h" required><small class="jp-hint" id="jp-mail-h">Docentes: @docente.edu.do · Estudiantes: @estudiante.edu.do · Familias: el correo personal registrado en el centro.</small>' +
      '<label for="jp-pw" class="sp">Contraseña</label><span class="jp-pw"><input id="jp-pw" type="password" autocomplete="current-password"><button type="button" id="jp-eye" aria-pressed="false">Mostrar</button></span>' +
      '<button class="btn" type="submit">Entrar</button></form><p class="jp-right"><button type="button" class="link" id="jp-rec">¿Olvidaste tu contraseña?</button></p>' +
      '<p class="jp-msg" role="status">' + (msg || '') + '</p>' +
      '<div class="jp-or"><span>o</span></div><button class="btn ghost-d wide" type="button" id="jp-link">Entrar con un código o enlace al correo</button>' +
      '<p class="jp-ask">¿Primera vez aquí? <button type="button" class="link" id="jp-ask">Solicitar acceso</button></p>' +
      '</div></div>';
    $('#jp-eye').addEventListener('click', function () { var i = $('#jp-pw'), v = i.type === 'password'; i.type = v ? 'text' : 'password'; this.textContent = v ? 'Ocultar' : 'Mostrar'; this.setAttribute('aria-pressed', v); });
    $('#jp-rec').addEventListener('click', function () { recover($('#jp-mail').value.trim()); });
    $('#jp-ask').addEventListener('click', function () { requestForm($('#jp-mail').value.trim()); });
    var al = $('#jp-al'), EJ = '<dl class="jp-ej"><dt>Docentes</dt><dd>nombre.apellido@docente.edu.do</dd><dt>Estudiantes</dt><dd>nombre.apellido@estudiante.edu.do</dd><dt>Familias y casos especiales</dt><dd>tucorreo@gmail.com, el mismo que registraste en el centro</dd></dl>',
      COMO = '<ul><li>En «Correo», escribe tu correo completo, según tu caso:' + EJ + '</li><li>Sin espacios ni tildes, y con la @ y lo que va después.</li><li>Pulsa «Enviarme el enlace» y abre tu correo: te llegará un enlace y un código para entrar. Dentro, crea tu contraseña en «Mi perfil».</li></ul>';
    function limpia() { al.hidden = true; al.innerHTML = ''; ['#jp-mail', '#jp-pw'].forEach(function (q) { $(q).removeAttribute('aria-invalid'); }); $('.jp-msg').textContent = ''; }
    /* Aviso en recuadro: qué pasó y, si hace falta, cómo entrar por primera vez */
    function alerta(titulo, texto, campos, primera) {
      limpia();
      al.innerHTML = '<p class="jp-al-t">' + esc(titulo) + '</p>' + (texto ? '<p>' + esc(texto) + '</p>' : '') +
        (primera ? '<div class="jp-al-p"><p><b>¿Es tu primera vez o no tienes contraseña?</b></p>' + COMO + '<div class="jp-actions"><button type="button" class="btn" data-a="link">Enviarme el enlace</button>' + (primera === 'clave' ? '<button type="button" class="link" data-a="rec">Olvidé mi contraseña</button>' : '') + '</div></div>' : '');
      al.hidden = false; campos.forEach(function (q) { $(q).setAttribute('aria-invalid', 'true'); });
      $$('[data-a]', al).forEach(function (b) { b.addEventListener('click', function () { if (b.dataset.a === 'rec') recover($('#jp-mail').value.trim()); else enlace(b); }); });
      if (campos[0]) $(campos[0]).focus({ preventScroll: true });
      al.scrollIntoView({ block: 'center' });
    }
    function malCorreo(v) { alerta(v ? 'Ese correo no está bien escrito' : 'Falta tu correo', 'Debe quedar completo, con la @ y sin espacios. Ejemplos:', ['#jp-mail']); al.insertAdjacentHTML('beforeend', EJ); }
    $('#jp-f').addEventListener('input', function (e) { e.target.removeAttribute('aria-invalid'); });
    $('#jp-f').addEventListener('submit', function (e) {
      e.preventDefault();
      var m = $('#jp-mail').value.trim().toLowerCase(), w = $('#jp-pw').value, b = $('#jp-f [type=submit]');
      if (!okMail(m)) { malCorreo(m); return; }
      if (!w) { alerta('Falta tu contraseña', '', ['#jp-pw'], 'clave'); return; }
      limpia(); busy(b, true, 'Entrando…');
      SB.auth.signInWithPassword({ email: m, password: w }).then(function (r) { if (r.error) throw r.error; }).catch(function (x) {
        busy(b, false);
        /* no se dice cuál de los dos falló: así nadie puede averiguar qué correos tienen cuenta */
        if ((x && x.code) === 'invalid_credentials' || /invalid login/i.test((x && x.message) || '')) { $('#jp-pw').value = ''; alerta('Correo o contraseña incorrectos', 'Revisa el correo y escribe la contraseña otra vez. Las mayúsculas y minúsculas cuentan.', ['#jp-pw', '#jp-mail'], 'clave'); }
        else alerta('No se pudo entrar', authMsg(x), []);
      });
    });
    function enlace(b) {
      var m = $('#jp-mail').value.trim().toLowerCase();
      if (!okMail(m)) { malCorreo(m); return; }
      busy(b, true, 'Verificando…');
      SB.rpc('puede_solicitar', { p_correo: m }).then(function (r) {
        if (r.error) throw r.error;
        if (!r.data) {
          alerta('Tu acceso todavía no está disponible', 'Comprueba que el correo esté bien escrito. Si lo está, pide el acceso a la administración.', []);
          al.insertAdjacentHTML('beforeend', '<div class="jp-actions"><button type="button" class="btn" id="jp-ask2">Solicitar acceso</button></div>');
          $('#jp-ask2').addEventListener('click', function () { requestForm(m); }); return;
        }
        return sendLink(m).then(function (r2) {
          if (r2.error) throw r2.error;
          codeStep(m, false);
        });
      }).catch(function (err) { alerta('No se pudo enviar el correo', authMsg(err), []); })
        .then(function () { busy(b, false); });
    }
    $('#jp-link').addEventListener('click', function () { enlace(this); });
  }

  function shell(title, sub, tabs) {
    var t = tabs ? '<nav class="jp-tabs" role="tablist">' + tabs.map(function (x) { return '<button type="button" role="tab" data-v="' + x[0] + '"' + (x[0] === VIEW ? ' aria-selected="true"' : '') + '>' + ico(x[0]) + esc(x[1]) + '</button>'; }).join('') + '</nav>' : '';
    root.innerHTML = '<div class="jp-app"><header class="jp-head"><button type="button" class="jp-me" id="jp-me" aria-label="Abrir mi perfil">' + ava(ME.correo, ME.nombre, 'lg') + '</button><div class="jp-hi"><p class="kicker">' + esc(ROLES[ME.rol] || '') + '</p><h2>' + esc(title) + '</h2><p class="jp-sub">' + esc(sub) + '</p><p class="jp-sinc" id="jp-sinc" hidden></p></div>' +
      '<div class="jp-head-act">' + (ME.rol === 'admin' && window.showDirectoryPicker && window.indexedDB ? '<button class="btn" type="button" id="jp-sync" title="Trae al instante los cambios del Registro Digital">Actualizar notas</button>' : '') + '<button class="jp-bell" type="button" id="jp-bell" aria-expanded="false" aria-controls="jp-pop" aria-label="Notificaciones">' + BELL + '<span class="jp-badge" hidden></span></button><button class="btn ghost-d" type="button" id="jp-out">Cerrar sesión</button><div class="jp-pop" id="jp-pop" role="region" aria-label="Notificaciones" hidden></div></div></header>' + t + '<div id="jp-nag" class="jp-nag" hidden></div><div id="jp-ayuda"></div><section id="jp-prog" class="jp-prog" aria-label="Progreso de calificaciones" hidden></section><section id="jp-avisos" class="jp-avisos" aria-label="Avisos del Registro Digital" hidden></section><div id="jp-body" class="jp-body"><p class="jp-load">Cargando…</p></div></div>';
    $('#jp-out').addEventListener('click', function () { stopLive(); SB.auth.signOut().then(function () { location.hash = ''; renderLogin('Cerraste la sesión.'); }); });
    if ($('#jp-sync')) $('#jp-sync').addEventListener('click', dirNow);
    wireBell(); sinc(); $('#jp-me').addEventListener('click', function () { go('perfil'); });
    $$('.jp-tabs button').forEach(function (b) { b.addEventListener('click', function () { go(b.dataset.v); }); });
  }
  /* Fecha y hora de la última sincronización con el Registro Digital y de los últimos cambios en las notas (la ven todos los roles) */
  function sinc() {
    if (!$('#jp-sinc')) return Promise.resolve();
    return Promise.all([SB.from('config').select('clave,valor').in('clave', ['notas_revision', 'notas_cambio']), SB.from('calificaciones').select('actualizado_en').order('actualizado_en', { ascending: false }).limit(1)]).then(function (rs) {
      var el = $('#jp-sinc'), o = {}; if (!el || rs[0].error) return;
      rs[0].data.forEach(function (x) { o[x.clave] = Date.parse(x.valor) || 0; });
      var cam = o.notas_cambio || (rs[1].data && rs[1].data[0] ? Date.parse(rs[1].data[0].actualizado_en) : 0), rev = Math.max(o.notas_revision || 0, cam);
      el.hidden = !rev; if (!rev) return;
      el.innerHTML = '<span>Última sincronización con el Registro Digital: <b>' + esc(fecha(rev)) + '</b></span><span>Últimos cambios en las notas: <b>' + esc(fecha(cam || rev)) + '</b></span>';
    }).catch(function () { /* dato informativo: si falla, no se muestra */ });
  }
  /* revisado: se leyó toda la carpeta sin fallos; cambio: se guardaron notas nuevas */
  function sincMark(revisado, cambio) {
    var t = new Date().toISOString(), f = [];
    if (revisado) f.push({ clave: 'notas_revision', valor: t });
    if (cambio) f.push({ clave: 'notas_cambio', valor: t });
    if (!f.length) return Promise.resolve();
    return SB.from('config').upsert(f).then(function (x) { if (x.error) throw x.error; return sinc(); }).catch(function () { toast('Las notas están al día, pero no se pudo guardar la fecha de sincronización.', true); });
  }
  function body(html) { var b = $('#jp-body'); if (b) b.innerHTML = html; return b; }

  /* ---------- datos ---------- */
  function getStudents() {
    return SB.from('estudiantes').select('id,seccion,numero,nombre,correo,activo').order('seccion').order('numero').limit(5000).then(function (r) { if (r.error) throw r.error; return r.data; });
  }
  /* Retirados: { id: fila } solo para el personal; los demás roles no reciben nada */
  function getRetiros() {
    return SB.from('retiros').select('estudiante_id,desde,marcado_por,marcado_nombre,marcado_en,estado,validado_nombre,estudiantes(seccion,nombre)').eq('retirado', true).limit(1000).then(function (r) {
      if (r.error) throw r.error; var o = {}; r.data.forEach(function (x) { o[x.estudiante_id] = x; }); return o;
    });
  }
  function dia(f) { var a = String(f || '').split('-'); return a.length === 3 ? new Date(+a[0], a[1] - 1, +a[2]).toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'; }
  function getGrades(ids) {
    var q = SB.from('calificaciones').select('estudiante_id,asignatura,tipo,p1,p2,p3,p4,final,avance,actualizado_en').limit(20000);
    if (ids) q = q.in('estudiante_id', ids);
    return q.then(function (r) { if (r.error) throw r.error; return r.data; });
  }
  function cell(v) { return v == null ? '<td class="na">—</td>' : '<td class="' + (v < 70 ? 'low' : '') + '">' + esc(v) + '</td>'; }
  function gradeTable(st, grades, retirado) {
    var ac = grades.filter(function (g) { return g.tipo !== 'modulo'; }), mo = grades.filter(function (g) { return g.tipo === 'modulo'; });
    var last = grades.reduce(function (a, g) { return g.actualizado_en > a ? g.actualizado_en : a; }, '');
    var h = '<article class="jp-card"><header><h3>' + esc(st.nombre) + '</h3><span class="jp-pill">' + esc(st.seccion) + '</span></header>';
    if (!grades.length) return h + '<p class="jp-empty">' + (retirado ? 'Sin calificaciones registradas.' : 'Notas pendientes de publicar: los docentes todavía no han registrado calificaciones.') + '</p></article>';
    if (ac.length) h += '<div class="jp-scroll"><table class="jp-t"><thead><tr><th>Asignatura</th><th>P1</th><th>P2</th><th>P3</th><th>P4</th><th>Final</th></tr></thead><tbody>' +
      ac.map(function (g) { return '<tr><th scope="row">' + esc(g.asignatura) + '</th>' + cell(g.p1) + cell(g.p2) + cell(g.p3) + cell(g.p4) + cell(g.final) + '</tr>'; }).join('') + '</tbody></table></div>';
    if (mo.length) h += '<h4>Módulos formativos</h4><div class="jp-scroll"><table class="jp-t"><thead><tr><th>Módulo</th><th>Total</th><th>Avance</th></tr></thead><tbody>' +
      mo.map(function (g) { return '<tr><th scope="row">' + esc(g.asignatura) + '</th>' + cell(!g.final && !g.avance ? null : g.final) + '<td><span class="jp-bar"><i style="width:' + Math.min(100, g.avance || 0) + '%"></i></span> ' + esc(g.avance == null ? '—' : g.avance + ' %') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    return h + '<p class="jp-small">Notas cargadas al portal: ' + fecha(last) + '. El guion (—) indica una nota aún no publicada; no equivale a cero. Las calificaciones oficiales son las del Registro Digital del centro.</p></article>';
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
    Promise.all([getStudents(), getRegistros(), SB.from('secciones_docente').select('seccion').eq('correo', ME.correo), getRetiros(), rpc('posibles_retirados')]).then(function (rs) {
      var ret = rs[3], pos = rs[4] || [], sel = null, selG = [], sts = rs[0], reg = rs[1], mine = (rs[2].data || []).map(function (x) { return x.seccion; }).sort();
      CACHE.sts = sts;
      var secs = []; sts.forEach(function (s) { if (secs.indexOf(s.seccion) < 0) secs.push(s.seccion); });
      if (!secs.length) {
        if (ME.rol !== 'docente') { body('<p class="jp-empty">Todavía no se han cargado estudiantes. Se cargan desde «Estudiantes y notas» con los libros del Registro Digital.</p>'); return; }
        body(regButtons(reg, mine) + '<p class="jp-empty">' + (mine.length ? 'Tus secciones asignadas (' + esc(mine.join(', ')) + ') todavía no tienen estudiantes cargados. Aparecerán cuando la administración suba el Registro Digital de esas secciones.' : 'Todavía no tienes secciones asignadas. La administración las asigna desde el panel.') + '</p>');
        return;
      }
      var b = body((ME.rol === 'docente' ? regButtons(reg, mine) : '<div id="jp-regbox"></div>') + '<div class="jp-bar-tools"><label>Sección <select id="jp-sec">' + secs.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('') + '</select></label>' +
        '<label>Estado <select id="jp-est"></select></label><label>Buscar <input id="jp-q" type="search" placeholder="Nombre del estudiante"></label></div><p class="jp-small" id="jp-est-n" hidden></p><div class="jp-split"><ul id="jp-list" class="jp-list"></ul><div id="jp-det"><p class="jp-empty">Elige un estudiante para ver sus calificaciones.</p></div></div>');
      function list() {
        var est = $('#jp-est').value, sec = $('#jp-sec').value, q = norm($('#jp-q').value), rb = $('#jp-regbox');
        if (rb && rb.dataset.s !== sec) { rb.dataset.s = sec; rb.innerHTML = regButtons(reg, [sec]); }
        var todas = est === 'ret' || est === 'pos', nt = $('#jp-est-n'); $('#jp-sec').disabled = todas; nt.hidden = !todas;
        nt.textContent = est === 'pos' ? 'No tienen ninguna nota, aunque la mayoría de su sección sí. Puede que se hayan retirado o que falte publicarles: confírmalo antes de marcarlos. Se muestran todas las secciones.' : 'Se muestran los retirados de todas las secciones. Si alguno regresa, ábrelo y pulsa «Reactivar».';
        $('#jp-list').innerHTML = sts.filter(function (s) { return (est === 'ret' ? ret[s.id] : est === 'pos' ? pos.indexOf(s.id) > -1 && !ret[s.id] : est === 'act' ? !ret[s.id] : true) && (q ? norm(s.nombre).indexOf(q) > -1 : todas || s.seccion === sec); }).map(function (s) {
          return '<li><button type="button" data-id="' + s.id + '"' + (sel && sel.id === s.id ? ' class="on"' : '') + '>' + (ret[s.id] ? '<span class="jp-pill ' + (ret[s.id].estado === 'pendiente' ? 'warn">Por validar' : 'off">Retirado') + '</span>' : '') + '<b>' + esc(s.nombre) + '</b><small>' + esc(s.seccion) + (s.correo ? ' · ' + esc(s.correo) : '') + '</small></button></li>';
        }).join('') || '<li class="jp-empty">Sin resultados.</li>';
      }
      $('#jp-sec', b).addEventListener('change', list); $('#jp-q', b).addEventListener('input', list);
      function estados() {
        var e = $('#jp-est'), v = e.value || 'todos', np = pos.filter(function (i) { return !ret[i]; }).length, nr = sts.filter(function (s) { return ret[s.id]; }).length;
        e.innerHTML = [['todos', 'Todos'], ['act', 'Activos'], ['ret', 'Retirados (' + nr + ')'], ['pos', 'Posibles retirados (' + np + ')']].map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === v ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('');
      }
      function ficha() { if (!sel || !$('#jp-det')) return; $('#jp-det').innerHTML = '<div id="jp-ret"></div>' + gradeTable(sel, selG, !!ret[sel.id]); caja(); }
      function caja() {   // estado del estudiante elegido, con el botón para cambiarlo
        var c = $('#jp-ret'); if (!c || !sel) return; var r = ret[sel.id], pv = r && r.estado === 'pendiente', mio = porValidar(sel.id);
        c.className = 'jp-ret' + (r ? ' si' : '');
        c.innerHTML = '<p>' + (r ? '<b>Retirado</b> desde el ' + esc(dia(r.desde)) + '. <small>Marcado por ' + esc(r.marcado_nombre || r.marcado_por) + ' el ' + esc(fecha(r.marcado_en).replace(/\.$/, '')) + '. ' + (pv ? '<b>Falta que lo valide</b> el coordinador de la sección o la administración.' : r.validado_nombre && r.validado_nombre !== r.marcado_nombre ? 'Validado por ' + esc(r.validado_nombre) + '.' : 'No cuenta en las notas pendientes.') + '</small>' : '<b>Activo.</b> <small>Márcalo como retirado solo si dejó de asistir al centro. No lo uses por ausencias cortas ni porque falten notas.</small>') + '</p><button type="button" class="btn ghost-d">' + (r ? 'Reactivar' : 'Marcar como retirado') + '</button>' + (mio ? '<button type="button" class="btn" data-val>Revisar y validar</button>' : '');
        $('button', c).addEventListener('click', function () { cambia(sel, !r); });
        if (mio) $('[data-val]', c).addEventListener('click', function () { validar(mio); });
      }
      function cambia(st, si) {
        var h = new Date(), hoy = h.getFullYear() + '-' + ('0' + (h.getMonth() + 1)).slice(-2) + '-' + ('0' + h.getDate()).slice(-2);
        modal(si ? '<h3>Marcar como retirado</h3><p><b>' + esc(st.nombre) + '</b> · ' + esc(st.seccion) + '</p><label>No asiste desde<input name="f" type="date" required max="' + hoy + '" value="' + hoy + '"></label><div class="jp-adv" role="note"><b>Atención: revisa antes de confirmar</b><ul><li>Comprueba que sea el estudiante y la sección correctos.</li><li>No lo marques por ausencias cortas ni porque un docente aún no haya publicado sus notas.</li><li>El cambio lo verá todo el personal de la sección, y el estudiante dejará de contar en las notas pendientes.</li><li>El coordinador de la sección y la administración recibirán un aviso para validarlo.</li></ul><p>No borra sus notas. Si te equivocas o el estudiante regresa, pulsa «Reactivar».</p></div><label class="jp-check"><input type="checkbox" required> Confirmo que este estudiante dejó de asistir al centro</label>'
          : '<h3>Reactivar estudiante</h3><p><b>' + esc(st.nombre) + '</b> · ' + esc(st.seccion) + '</p><p class="jp-small">Volverá a contar en las notas pendientes y en el progreso de sus docentes.</p>', function (d) {
          var bt = $('[type=submit]', d); busy(bt, true, 'Guardando…');
          rpc('estudiante_retiro', { p_id: st.id, p_si: si, p_desde: si ? $('form', d).f.value : null }).then(function () {
            log(si ? 'estudiante marcado como retirado' : 'estudiante reactivado', st.nombre + ' (' + st.seccion + ')'); d.close();
            toast(si ? 'Marcado como retirado' : 'Estudiante reactivado'); poll(); avisos(); progreso(); return refresca();
          }).catch(function (e) { busy(bt, false); fail(e); });
        }, si ? 'Sí, marcar como retirado' : 'Reactivar');
      }
      function refresca() {
        return Promise.all([getRetiros(), rpc('posibles_retirados')]).then(function (x) { if (!document.body.contains(b) || !$('#jp-est')) return; ret = x[0]; pos = x[1] || []; estados(); list(); if ($('#jp-ret')) ficha(); });
      }
      CACHE.retiros = refresca; $('#jp-est', b).addEventListener('change', list); estados(); list();
      $('#jp-list').addEventListener('click', function (e) {
        var x = e.target.closest('[data-id]'); if (!x) return;
        $$('#jp-list button').forEach(function (y) { y.classList.toggle('on', y === x); });
        var st = sts.filter(function (s) { return s.id === x.dataset.id; })[0];
        sel = st; $('#jp-det').innerHTML = '<p class="jp-load">Cargando…</p>';
        getGrades([st.id]).then(function (gs) { if (sel !== st || !$('#jp-det')) return; selG = gs; ficha(); }).catch(fail);
      });
    }).catch(fail);
  }

  /* ---------- panel de administración ---------- */
  function viewUsers() {
    Promise.all([SB.from('perfiles').select('*').order('rol').order('nombre'), SB.from('secciones_docente').select('*'), SB.from('coordinaciones').select('*')]).then(function (rs) {
      if (rs[0].error) throw rs[0].error;
      var users = rs[0].data, secs = rs[1].data || [], coos = rs[2].data || [];
      var cooOf = function (m) { return coos.filter(function (s) { return s.correo === m; }).map(function (s) { return s.seccion; }).sort().join(', '); };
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
          return '<tr data-m="' + esc(u.correo) + '"><td><input type="checkbox" class="u-ck" aria-label="Seleccionar ' + esc(u.nombre) + '"></td><td><span class="jp-who">' + ava(u.correo, u.nombre, 'sm') + '<b>' + esc(u.nombre) + '</b></span></td><td>' + esc(u.correo) + '<br><small>' + (u.tiene_clave ? 'Entra con contraseña' : u.clave_pendiente ? 'Contraseña por crear' : 'Entra con enlace') + '</small></td>' +
            '<td><select class="u-rol" aria-label="Rol">' + Object.keys(ROLES).map(function (k) { return '<option value="' + k + '"' + (u.rol === k ? ' selected' : '') + '>' + ROLES[k] + '</option>'; }).join('') + '</select></td>' +
            '<td>' + esc(u.area || '') + (secOf(u.correo) ? '<br><small>Secciones: ' + esc(secOf(u.correo)) + '</small>' : '') + (cooOf(u.correo) ? '<br><small>Coordina: ' + esc(cooOf(u.correo)) + '</small>' : '') + '</td>' +
            '<td><label class="jp-sw"><input type="checkbox" class="u-hab"' + (u.habilitado ? ' checked' : '') + '><span></span></label></td>' +
            '<td>' + fecha(u.invitado_en) + '</td><td>' + fecha(u.ultimo_acceso) + '</td>' +
            '<td class="jp-row-act"><button type="button" class="link u-one">Enviar enlace</button><button type="button" class="link u-edit">Editar</button><button type="button" class="link u-pass">Restablecer contraseña</button><button type="button" class="link danger u-del">Quitar</button></td></tr>';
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
        if (e.target.classList.contains('u-pass')) resetPass(u);
        if (e.target.classList.contains('u-edit')) userForm(u, secOf(m), cooOf(m));
        if (e.target.classList.contains('u-del') && confirm('¿Quitar a ' + u.nombre + ' de la plataforma? Perderá el acceso.')) {
          SB.from('perfiles').delete().eq('correo', m).then(function (r) { if (r.error) throw r.error; log('usuario quitado', m); users = users.filter(function (x) { return x.correo !== m; }); rows(); toast('Usuario quitado'); }).catch(fail);
        }
      });
      $('#u-en').addEventListener('click', function () { var l = picked(); Promise.all(l.map(function (m) { return upd(m, { habilitado: true }); })).then(function () { log('usuarios habilitados', l.length + ''); rows(); toast(l.length + ' habilitado(s)'); }).catch(fail); });
      $('#u-dis').addEventListener('click', function () { var l = picked(); Promise.all(l.map(function (m) { return upd(m, { habilitado: false }); })).then(function () { log('usuarios deshabilitados', l.length + ''); rows(); toast(l.length + ' deshabilitado(s)'); }).catch(fail); });
      $('#u-send').addEventListener('click', function () { sendMany(picked(), this); });
      $('#u-add').addEventListener('click', function () { userForm(null, '', ''); });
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
  function userForm(u, secs, coos) {
    var nuevo = !u; u = u || { correo: '', nombre: '', rol: 'docente', area: '', habilitado: false };
    modal('<h3>' + (nuevo ? 'Agregar usuario' : 'Editar usuario') + '</h3>' +
      '<label>Correo<input name="correo" type="email" required value="' + esc(u.correo) + '"' + (nuevo ? '' : ' readonly') + '></label>' +
      '<label>Nombre completo<input name="nombre" required value="' + esc(u.nombre) + '"></label>' +
      '<label>Rol<select name="rol">' + Object.keys(ROLES).map(function (k) { return '<option value="' + k + '"' + (u.rol === k ? ' selected' : '') + '>' + ROLES[k] + '</option>'; }).join('') + '</select></label>' +
      '<label>Área o cargo<input name="area" value="' + esc(u.area || '') + '"></label>' +
      '<label>Secciones que imparte (docentes, separadas por comas)<input name="secs" placeholder="4TO A, 4TO B" value="' + esc(secs) + '"></label>' +
      '<label>Secciones o grados que coordina (solo directivos, separados por comas)<input name="coos" placeholder="1RO, 2DO, 3RO A" value="' + esc(coos) + '"></label>' +
      '<label>Teléfono<input name="tel" type="tel" maxlength="20" value="' + esc(u.telefono || '') + '"></label>' +
      (MINIS[u.correo] ? '<label class="jp-check"><input type="checkbox" name="sinfoto"> Quitar su foto de perfil</label>' : '') +
      '<label class="jp-check"><input type="checkbox" name="hab"' + (u.habilitado ? ' checked' : '') + '> Habilitado para entrar</label>', function (d) {
      var f = $('form', d), m = f.correo.value.trim().toLowerCase();
      if (!okMail(m)) { alert('Correo no válido'); return; }
      var row = { correo: m, nombre: f.nombre.value.trim(), rol: f.rol.value, area: f.area.value.trim() || null, telefono: f.tel.value.trim() || null, habilitado: f.hab.checked };
      var list = f.secs.value.split(',').map(function (s) { return secCode(s) || s.trim().toUpperCase().replace(/\s+/g, ' '); }).filter(function (s, i, a) { return s && a.indexOf(s) === i; });
      var cl = f.coos.value.split(',').map(function (s) { return secCode(s) || grado(s); });
      if (f.coos.value.trim() && cl.some(function (s) { return !s; })) { alert('Revisa las secciones que coordina. Escribe un grado completo (4TO) o una sección (4TO A), separados por comas.'); return; }
      cl = cl.filter(function (s, i, a) { return s && a.indexOf(s) === i; });
      if (cl.length && row.rol !== 'directivo') { alert('Para coordinar secciones, la persona debe tener el rol «Directivo».'); return; }
      SB.from('perfiles').upsert(row).then(function (r) {
        if (r.error) throw r.error;
        return SB.from('coordinaciones').delete().eq('correo', m);
      }).then(function (r) {
        if (r.error) throw r.error;
        return cl.length ? SB.from('coordinaciones').insert(cl.map(function (s) { return { correo: m, seccion: s }; })) : null;
      }).then(function (r) {
        if (r && r.error) throw r.error;
        return SB.from('secciones_docente').delete().eq('correo', m);
      }).then(function () {
        return list.length ? SB.from('secciones_docente').insert(list.map(function (s) { return { correo: m, seccion: s }; })) : null;
      }).then(function (r) {
        if (r && r.error) throw r.error;
        if (f.sinfoto && f.sinfoto.checked) return SB.from('perfil_fotos').delete().eq('correo', m).then(function (x) { if (x.error) throw x.error; delete MINIS[m]; log('foto de perfil quitada', m); });
      }).then(function () {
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
    var out = { file: fileName, seccion: '', students: [], grades: [], subjects: [], hojas: [] };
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
        var hj = { asignatura: n.trim(), filas: [] }; out.hojas.push(hj);
        for (var i = 2; i < A.length; i++) {
          var x = A[i] || []; if (num(x[0]) == null || !x[1]) continue;
          var g = { nombre: String(x[1]).trim().replace(/\s+/g, ' '), asignatura: n.trim(), tipo: 'academica', p1: num(x[pc]), p2: num(x[pc + 1]), p3: num(x[pc + 2]), p4: num(x[pc + 3]), final: fc > -1 ? num(x[fc]) : null, avance: null };
          hj.filas.push({ no: num(x[0]), nombre: g.nombre, p: [g.p1, g.p2, g.p3, g.p4], txt: [0, 1, 2, 3].map(function (k) { var v = x[pc + k]; return typeof v === 'string' && v.trim() && !/^\d+([.,]\d+)?\s*%?$|^[-–—.]+$|^n\/?a$/i.test(v.trim()) ? v.trim().slice(0, 20) : ''; }) });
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

  /* ---------- avisos del Registro Digital ---------- */
  var AV_REGLAS = 3;   // súbelo al cambiar las reglas: todos los libros se vuelven a revisar una vez
  function parecido(a, b) {   // 0 a 1, por pares de letras
    var g = function (t) { t = norm(t).replace(/ /g, ''); var o = {}; for (var i = 0; i < t.length - 1; i++) { var k = t.substr(i, 2); o[k] = (o[k] || 0) + 1; } return [o, Math.max(t.length - 1, 0)]; };
    var x = g(a), y = g(b), c = 0; Object.keys(x[0]).forEach(function (k) { c += Math.min(x[0][k], y[0][k] || 0); });
    return x[1] + y[1] ? 2 * c / (x[1] + y[1]) : 0;
  }
  function lista(ns) { return ns.length > 12 ? ns.slice(0, 12).join(', ') + ' y ' + (ns.length - 12) + ' más' : ns.join(', '); }
  function textoFalta(nos, total, per) { return (nos.length === 1 ? 'Falta 1' : 'Faltan ' + nos.length) + ' de ' + total + ' notas del ' + per + ' período: No. ' + lista(nos) + '.'; }
  /* Quita de los avisos a los estudiantes retirados, sin esperar otra lectura del Excel */
  function sinRetirados(l, ret) {
    var R = {}; Object.keys(ret).forEach(function (i) { var e = ret[i].estudiantes; if (e) R[e.seccion + '|' + norm(e.nombre)] = 1; });
    return l.filter(function (a) {
      if (a.tipo === 'falta' || a.tipo === 'dos') return !R[a.seccion + '|' + a.clave.split('|').pop()];
      if (a.tipo !== 'sinnota' || !a.faltan) return true;
      var q = a.faltan.l.filter(function (x) { return !R[a.seccion + '|' + x[1]]; }), f = a.faltan.l.length - q.length;
      if (f && q.length && a.faltan.con) a.detalle = textoFalta(q.map(function (x) { return x[0]; }), a.faltan.t - f, a.faltan.per);
      return q.length > 0;
    });
  }
  function revisar(p) {
    var A = [], put = function (nivel, tipo, asig, ref, detalle, faltan) { A.push({ faltan: faltan || null, clave: [tipo, p.seccion, asig, ref].join('|').slice(0, 400), seccion: p.seccion, asignatura: asig, nivel: nivel, tipo: tipo, detalle: detalle.slice(0, 1000) }); };
    var no = {}, falta = {}, PER = ['primer', 'segundo', 'tercer', 'cuarto'];
    p.students.forEach(function (s) {
      var k = norm(s.nombre);
      if (no[k]) put('error', 'repetido', '', k, s.nombre + ' aparece dos veces en el listado (No. ' + no[k].numero + ' y No. ' + s.numero + ').'); else no[k] = s;
    });
    p.hojas.forEach(function (h) {
      var hay = {}; h.filas.forEach(function (r) { hay[norm(r.nombre)] = 1; });
      var libres = p.students.filter(function (s) { return !hay[norm(s.nombre)]; });
      h.filas.forEach(function (r) {
        var k = norm(r.nombre), quien = r.nombre + ' (No. ' + r.no + ')', con = r.p.some(function (v) { return v != null; });
        if (!no[k] && con) {
          var best = null, pt = 0.55; libres.forEach(function (s) { var x = parecido(s.nombre, r.nombre); if (x > pt) { pt = x; best = s; } });
          if (best) libres.splice(libres.indexOf(best), 1);
          put('error', 'nombre', h.asignatura, k, quien + ' no coincide con el listado de la sección y su nota no se carga.' + (best ? ' ¿Será «' + best.nombre + '», No. ' + best.numero + ' del listado? Escríbelo igual.' : ' Escribe el nombre igual que en el listado.'));
        }
        r.p.forEach(function (v, i) {
          if (r.txt[i]) put('error', 'texto', h.asignatura, k + '|' + i, quien + ': en el ' + PER[i] + ' período dice «' + r.txt[i] + '» en lugar de un número.');
          else if (v != null && (v < 0 || v > 100)) put('error', 'rango', h.asignatura, k + '|' + i, quien + ': en el ' + PER[i] + ' período tiene ' + v + '. La nota debe estar entre 0 y 100.');
        });
      });
      libres.forEach(function (s) { var k = norm(s.nombre); (falta[k] = falta[k] || { s: s, h: [] }).h.push(h.asignatura); });
    });
    Object.keys(falta).forEach(function (k) { var x = falta[k]; put('revisar', 'falta', '', k, x.s.nombre + ' (No. ' + x.s.numero + ' del listado) no aparece ' + (x.h.length === p.hojas.length ? 'en ninguna hoja de asignatura.' : 'en: ' + x.h.join(', ') + '.')); });
    PER.forEach(function (per, i) {   // un período cuenta como abierto cuando al menos un tercio de las asignaturas ya tiene notas
      var con = p.hojas.map(function (h) { return h.filas.filter(function (r) { return r.p[i] != null; }).length; });
      if (con.filter(Boolean).length < p.hojas.length / 3 || !con.some(Boolean)) return;
      p.hojas.forEach(function (h, j) {
        var sin = h.filas.filter(function (r) { return r.p[i] == null && !r.txt[i] && no[norm(r.nombre)]; });
        if (!sin.length) return;
        put('pendiente', 'sinnota', h.asignatura, i, con[j] ? textoFalta(sin.map(function (r) { return r.no; }), h.filas.length, per) : 'Aún no tiene notas del ' + per + ' período.', { l: sin.map(function (r) { return [r.no, norm(r.nombre)]; }), t: h.filas.length, per: per, con: con[j] });
      });
    });
    var u = {}; return A.filter(function (a) { return u[a.clave] ? false : (u[a.clave] = 1); });
  }
  /* Guarda los avisos vigentes y borra los del mismo grupo que ya no se detectan */
  function putAvisos(rows, grupo, reabrir) {
    var stamp = new Date().toISOString(); rows.forEach(function (r) { r.visto_en = stamp; });
    return (rows.length ? SB.from('avisos_registro').upsert(rows, { onConflict: 'clave' }) : Promise.resolve({})).then(function (x) {
      if (x.error) throw x.error;
      return grupo(SB.from('avisos_registro').delete()).lt('visto_en', stamp);
    }).then(function (x) {
      if (x.error) throw x.error;   // marcado como corregido, pero el Excel recién leído sigue igual: se reabre
      return reabrir ? grupo(SB.from('avisos_registro').update({ corregido_en: null, corregido_por: null, reabierto_en: stamp })).not('corregido_en', 'is', null) : {};
    }).then(function (x) { if (x.error) throw x.error; });
  }
  /* Avisos que dependen de varios libros: libros omitidos y estudiantes en dos secciones */
  function avisosGlobales(libros, reabrir) {
    var om = [], dos = [], por = {}, visto = {};
    Object.keys(libros).forEach(function (k) {
      var o = libros[k], f = k.split('/').pop(), sec = o.sec || secCode(f.replace(/\.xlsx$/i, '')) || f;
      if (o.aviso) om.push({ clave: ('libro|' + k).slice(-400), seccion: sec, asignatura: '', nivel: 'error', tipo: 'libro', detalle: 'El libro «' + f + '» no se está actualizando: ' + o.aviso + ' Se conservan las notas anteriores.' });
      (o.L || []).forEach(function (s) { var n = norm(s[1]); (por[n] = por[n] || []).push({ sec: o.sec, no: s[0], nombre: s[1] }); });
    });
    Object.keys(por).forEach(function (n) {
      por[n].forEach(function (a) {
        var otros = por[n].filter(function (b) { return b.sec !== a.sec; }), c = ('dos|' + a.sec + '|' + n).slice(0, 400);
        if (!otros.length || visto[c]) return; visto[c] = 1;
        dos.push({ clave: c, seccion: a.sec, asignatura: '', nivel: 'revisar', tipo: 'dos', detalle: a.nombre + ' (No. ' + a.no + ') también está en ' + otros.map(function (b) { return b.sec + ' (No. ' + b.no + ')'; }).join(' y ') + '. Si cambió de sección, debe quedar solo en una.' });
      });
    });
    return putAvisos(om.concat(dos), function (q) { return q.in('tipo', ['libro', 'dos']); }, reabrir)
      .then(function () { return SB.from('config').upsert({ clave: 'registros_revision', valor: new Date().toISOString() }); }).then(function (x) { if (x.error) throw x.error; });
  }
  var AVS = { abierto: null, sec: '', desc: false, timer: 0 };
  var AVN = { hecho: ['Marcados como corregidos', 'Se comprueban la próxima vez que se lea ese Excel'], error: ['Por corregir', 'Errores que impiden cargar una nota o la muestran mal'], revisar: ['Por revisar', 'Pueden ser errores; conviene confirmarlos'], pendiente: ['Notas pendientes', 'Notas del período que faltan por registrar'] };
  function avisos() {
    var el = $('#jp-avisos'); if (!el || !ME) return;
    if (['admin', 'directivo', 'administrativo', 'docente'].indexOf(ME.rol) < 0 || ['inicio', 'consulta', 'estudiantes'].indexOf(VIEW) < 0) { el.hidden = true; return; }
    if (!AVS.timer) AVS.timer = setInterval(function () { if (ME && !document.hidden && !document.querySelector('dialog[open]')) { avisos(); progreso(); sinc(); } }, 5 * 60 * 1000);
    Promise.all([SB.from('avisos_registro').select('*').order('seccion').order('asignatura').order('id').limit(1000), getRegistros(), SB.from('config').select('valor').eq('clave', 'registros_revision').maybeSingle(), ME.rol === 'docente' ? SB.from('docente_asignaturas').select('seccion,asignatura').eq('correo', ME.correo) : { data: [] }, getRetiros()]).then(function (rs) {
      if (rs[0].error) throw rs[0].error;
      rs[0].data = sinRetirados(rs[0].data || [], rs[4]);
      var mias = rs[3].data || [];   // con asignaturas asignadas, el docente ve las suyas y los avisos generales de la sección
      if (mias.length) rs[0].data = rs[0].data.filter(function (a) { return !a.asignatura || mias.some(function (m) { return m.seccion === a.seccion && m.asignatura === a.asignatura; }); });
      if (!ME || $('#jp-avisos') !== el) return;
      pintaAvisos(el, rs[0].data || [], rs[1], rs[2].data && rs[2].data.valor);
    }).catch(function (e) { console.error(e); el.hidden = true; });
  }
  function pintaAvisos(el, todos, reg, rev) {
    var admin = ME.rol === 'admin', secs = [], desc = todos.filter(function (a) { return a.descartado_en; }), act = todos.filter(function (a) { return !a.descartado_en; });
    if (!rev) { el.hidden = true; return; }
    act.forEach(function (a) { a.g = a.corregido_en ? 'hecho' : a.nivel; }); desc.forEach(function (a) { a.g = 'desc'; });
    act.forEach(function (a) { if (secs.indexOf(a.seccion) < 0) secs.push(a.seccion); }); secs.sort();
    if (secs.indexOf(AVS.sec) < 0) AVS.sec = '';
    var ver = act.filter(function (a) { return !AVS.sec || a.seccion === AVS.sec; }), n = function (k, l) { return l.filter(function (a) { return a.g === k; }).length; };
    // un registro = una asignatura en una sección; cuenta una sola vez aunque le falten notas de varios períodos
    var unicos = function (l) { return l.filter(function (x, i) { return l.indexOf(x) === i; }); }, pend = act.filter(function (a) { return a.g === 'pendiente'; });
    var pen = unicos(pend.map(function (a) { return a.seccion + '|' + a.asignatura; })), penS = unicos(pend.map(function (a) { return a.seccion; }));
    var grave = n('error', act), item = function (a) {
      var u = regUrl(reg, a.seccion);
      return '<li><div><p class="jp-av-t"><b>' + esc(a.seccion) + '</b>' + (a.asignatura ? ' · ' + esc(a.asignatura) : '') + '</p><p>' + esc(a.detalle) + '</p>' + (a.g !== 'hecho' && a.reabierto_en ? '<p class="jp-av-r">Se marcó como corregido, pero el Excel sigue igual en la última lectura.</p>' : '') + '<small>' + (a.g === 'hecho' ? 'Marcado por ' + esc(a.corregido_por) + ' el ' + esc(fecha(a.corregido_en)) : 'Detectado el ' + esc(fecha(a.detectado_en))) + '</small></div><div class="jp-av-a">' +
        (u ? '<a target="_blank" rel="noopener" href="' + esc(u) + '">Abrir registro</a>' : '') + (a.g === 'hecho' ? '<button type="button" data-cor="' + a.id + '">Deshacer</button>' : a.g === 'error' || a.g === 'revisar' ? '<button type="button" data-cor="' + a.id + '">Ya lo corregí</button>' : '') + (admin && a.g !== 'hecho' ? '<button type="button" data-des="' + a.id + '">' + (a.g === 'desc' ? 'Restaurar' : a.nivel === 'error' ? 'Quitar aviso' : 'No es un error') + '</button>' : '') + '</div></li>';
    };
    el.hidden = false; el.className = 'jp-avisos' + (grave ? ' mal' : act.length ? '' : ' ok');
    if (!act.length && !desc.length) { el.innerHTML = '<div class="jp-av-h"><div><h3>' + ico('alert') + 'Avisos del Registro Digital</h3><p>Sin errores detectados' + (ME.rol === 'docente' ? ' en tus secciones' : '') + '. Última revisión: ' + esc(fecha(rev)) + '</p></div></div>'; return; }
    var abierto = AVS.abierto == null ? grave > 0 : AVS.abierto;
    el.innerHTML = '<div class="jp-av-h"><div><h3>' + ico('alert') + 'Avisos del Registro Digital</h3><p>' + (['error', 'revisar', 'hecho', 'pendiente'].filter(function (k) { return n(k, act); }).map(function (k) { return '<span class="jp-av-n ' + k + '"><b>' + (k === 'pendiente' ? pen.length : n(k, act)) + '</b> ' + (k === 'pendiente' ? (pen.length === 1 ? 'registro de notas incompleto' : 'registros de notas incompletos') + ' en ' + penS.length + (penS.length === 1 ? ' sección' : ' secciones') : AVN[k][0].toLowerCase()) + '</span>'; }).join('') || 'Sin avisos vigentes.') + '</p></div>' +
      '<button type="button" class="btn ghost-d" id="av-tg" aria-expanded="' + abierto + '" aria-controls="av-b">' + (abierto ? 'Ocultar' : 'Ver avisos') + '</button></div>' +
      '<div id="av-b"' + (abierto ? '' : ' hidden') + '><div class="jp-av-f">' + (secs.length > 1 ? '<label>Sección <select id="av-s"><option value="">Todas</option>' + secs.map(function (s) { return '<option' + (s === AVS.sec ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></label>' : '') +
      '<small>Se corrigen en el Excel de OneDrive. El aviso desaparece solo en la siguiente revisión. Última: ' + esc(fecha(rev)) + '</small></div>' +
      ['error', 'revisar', 'hecho', 'pendiente'].map(function (k) {
        var l = ver.filter(function (a) { return a.g === k; }); if (!l.length) return '';
        return '<details class="jp-av-g ' + k + '"' + ((AVS[k] == null ? k === 'error' || k === 'revisar' : AVS[k]) ? ' open' : '') + ' data-g="' + k + '"><summary><b>' + AVN[k][0] + ' (' + l.length + ')</b> <small>' + AVN[k][1] + '</small></summary><ul>' + l.map(item).join('') + '</ul></details>';
      }).join('') + (admin && desc.length ? '<details class="jp-av-g" data-g="desc"' + (AVS.desc ? ' open' : '') + '><summary><b>Descartados (' + desc.length + ')</b> <small>Quitados por la administración</small></summary><ul>' + desc.map(item).join('') + '</ul></details>' : '') + '</div>';
    $('#av-tg', el).addEventListener('click', function () { AVS.abierto = !abierto; pintaAvisos(el, todos, reg, rev); $('#av-tg', el).focus(); });
    if ($('#av-s', el)) $('#av-s', el).addEventListener('change', function () { AVS.sec = this.value; pintaAvisos(el, todos, reg, rev); $('#av-s', el).focus(); });
    $$('details[data-g]', el).forEach(function (d) { d.addEventListener('toggle', function () { AVS[d.dataset.g] = d.open; }); });
    $$('[data-cor]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var a = todos.filter(function (x) { return String(x.id) === b.dataset.cor; })[0], si = !a.corregido_en; b.disabled = true;
        rpc('avisos_marcar', { p_id: a.id, p_si: si }).then(function () { if (si) { toast('Gracias. Se comprobará la próxima vez que se lea ese Excel.'); log('aviso marcado como corregido', a.seccion + ' ' + a.asignatura); } avisos(); }).catch(function (e) { b.disabled = false; fail(e); });
      });
    });
    $$('[data-des]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var a = todos.filter(function (x) { return String(x.id) === b.dataset.des; })[0], q = !a.descartado_en; b.disabled = true;
        SB.from('avisos_registro').update({ descartado_en: q ? new Date().toISOString() : null, descartado_por: q ? ME.correo : null }).eq('id', a.id).then(function (r) { if (r.error) throw r.error; avisos(); }).catch(function (e) { b.disabled = false; fail(e); });
      });
    });
  }

  /* ---------- progreso de calificaciones ---------- */
  function putProgreso(p) {   // solo conteos, sin los retirados; periodo 0 = avance medio de un módulo técnico
    return getRetiros().then(function (ret) { var R = {}; Object.keys(ret).forEach(function (i) { var e = ret[i].estudiantes; if (e && e.seccion === p.seccion) R[norm(e.nombre)] = 1; }); return putConteos(p, R); });
  }
  function putConteos(p, R) {
    var stamp = new Date().toISOString(), no = {}, rows = [], add = function (a, i, c, t) { rows.push({ seccion: p.seccion, asignatura: a, periodo: i, con: c, total: t, actualizado_en: stamp }); };
    p.students.forEach(function (s) { if (!R[norm(s.nombre)]) no[norm(s.nombre)] = 1; });
    p.hojas.forEach(function (h) {
      if (rows.some(function (r) { return r.asignatura === h.asignatura; })) return;
      var F = h.filas.filter(function (r) { return no[norm(r.nombre)]; });
      [0, 1, 2, 3].forEach(function (i) { add(h.asignatura, i + 1, F.filter(function (r) { return r.p[i] != null; }).length, F.length); });
    });
    var mo = {}; p.grades.forEach(function (g) { if (g.tipo === 'modulo' && !R[norm(g.nombre)]) (mo[g.asignatura] = mo[g.asignatura] || []).push(Math.max(0, Math.min(100, g.avance || 0))); });
    Object.keys(mo).forEach(function (a) { add(a, 0, Math.round(mo[a].reduce(function (x, y) { return x + y; }, 0) / mo[a].length), 100); });
    return (rows.length ? SB.from('progreso_registro').upsert(rows, { onConflict: 'seccion,asignatura,periodo' }) : Promise.resolve({})).then(function (x) {
      if (x.error) throw x.error;
      return SB.from('progreso_registro').delete().eq('seccion', p.seccion).lt('actualizado_en', stamp);
    }).then(function (x) { if (x.error) throw x.error; });
  }
  var PG = { per: 0, por: '', abierto: false }, PERN = ['', 'Primer período', 'Segundo período', 'Tercer período', 'Cuarto período'];
  function progreso() {
    var el = $('#jp-prog'); if (!el || !ME) return;
    if (['admin', 'directivo', 'administrativo', 'docente'].indexOf(ME.rol) < 0 || ['inicio', 'consulta'].indexOf(VIEW) < 0) { el.hidden = true; return; }
    Promise.all([SB.from('progreso_registro').select('*').limit(1000), SB.from('docente_asignaturas').select('*').limit(1000), rpc('progreso_centro'), SB.from('config').select('valor').eq('clave', 'registros_periodo').maybeSingle(), getRegistros(), ME.rol === 'docente' ? { data: [] } : SB.from('perfiles').select('correo,nombre,area,rol').in('rol', ['docente', 'admin', 'directivo', 'administrativo']).order('nombre')]).then(function (rs) {
      [0, 1, 5].forEach(function (i) { if (rs[i].error) throw rs[i].error; });
      if (!ME || $('#jp-prog') !== el) return;
      pintaProg(el, { filas: rs[0].data || [], asig: rs[1].data || [], centro: rs[2] || [], cfg: (rs[3].data && rs[3].data.valor) || {}, reg: rs[4], gente: rs[5].data || [] });
    }).catch(function (e) { console.error(e); el.hidden = true; });
  }
  function suma(l) { var c = 0, t = 0; l.forEach(function (r) { c += r.con; t += r.total; }); return { con: c, total: t, pct: t ? (c >= t ? 100 : Math.min(99, Math.floor(100 * c / t))) : 0 }; }
  function barra(x, grande) { return '<span class="jp-pg' + (grande ? ' gr' : '') + (x.pct === 100 ? ' ok' : '') + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + x.pct + '"><i style="width:' + x.pct + '%"></i></span>'; }
  function animo(x) {
    var f = x.total - x.con, n = f === 1 ? '1 nota' : f + ' notas';
    return !x.total ? '' : x.pct === 100 ? '¡Período completo! Gracias por entregar todas tus calificaciones.' : x.pct >= 90 ? '¡Ya casi! Solo te ' + (f === 1 ? 'falta ' : 'faltan ') + n + ' para completar el período.' : x.pct >= 50 ? 'Vas muy bien: ya pasaste de la mitad. Te faltan ' + n + '.' : x.con ? 'Buen comienzo. Te faltan ' + n + '; avanza sección por sección.' : 'Todo listo para empezar. Elige una sección y registra sus primeras notas.';
  }
  function plazo(cfg, per, completo) {
    if (+cfg.n !== per || !/^\d{4}-\d\d-\d\d$/.test(cfg.limite || '')) return '';
    var a = cfg.limite.split('-'), h = new Date(), d = Math.round((new Date(+a[0], a[1] - 1, +a[2]) - new Date(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5), f = new Date(+a[0], a[1] - 1, +a[2]).toLocaleDateString('es-DO', { day: 'numeric', month: 'long' });
    return '<span class="jp-pl' + (!completo && d < 0 ? ' mal' : !completo && d <= 7 ? ' cerca' : '') + '">' + (d < 0 ? 'La fecha límite fue el ' + f : d === 0 ? 'La fecha límite es hoy' : 'Fecha límite: ' + f + ' (' + (d === 1 ? 'falta 1 día' : 'faltan ' + d + ' días') + ')') + '</span>';
  }
  function pintaProg(el, D) {
    var doc = ME.rol === 'docente', admin = ME.rol === 'admin';
    if (!D.filas.length) { el.hidden = true; return; }
    var auto = 1; D.centro.forEach(function (c) { if (c.iniciadas >= c.hojas / 3 && c.periodo > auto) auto = +c.periodo; });
    var per = PG.per || +D.cfg.n || auto, K = function (r) { return r.seccion + '|' + r.asignatura; }, quien = {}, nom = {};
    D.asig.forEach(function (a) { quien[K(a)] = a.correo; }); D.gente.forEach(function (g) { nom[g.correo] = g.nombre; });
    var F = D.filas.filter(function (r) { return r.periodo === per && r.total; }), M = D.filas.filter(function (r) { return r.periodo === 0; }), asignado = D.asig.length > 0;
    if (doc && asignado) { F = F.filter(function (r) { return quien[K(r)]; }); M = M.filter(function (r) { return quien[K(r)]; }); }
    var T = suma(F), c = D.centro.filter(function (x) { return +x.periodo === per; })[0], C = c ? suma([{ con: +c.con, total: +c.total }]) : null;
    var fila = function (t, x, extra, mod) { return '<li><div class="jp-pg-t"><b>' + t + '</b><span>' + (mod ? x.pct + ' % de avance' : x.pct === 100 ? 'Completo ✓' : x.con + ' de ' + x.total + ' notas · ' + x.pct + ' %') + '</span></div>' + barra(x) + (extra || '') + '</li>'; };
    var orden = function (a, b) { return a.x.pct - b.x.pct || (a.t < b.t ? -1 : 1); }, det = '', res = '';
    if (doc) {
      det = F.map(function (r) { var u = regUrl(D.reg, r.seccion); return { t: r.asignatura + r.seccion, x: suma([r]), h: esc(r.asignatura) + ' · ' + esc(r.seccion), e: u && r.con < r.total ? '<a target="_blank" rel="noopener" href="' + esc(u) + '">Abrir registro</a>' : '' }; }).sort(orden).map(function (o) { return fila(o.h, o.x, o.e); }).join('') +
        M.map(function (r) { return fila(esc(r.asignatura) + ' · ' + esc(r.seccion), suma([r]), '', 1); }).join('');
      res = '<p class="jp-an">' + (asignado ? animo(T) : 'Este es el avance de tus secciones con todas sus asignaturas. La administración aún no ha indicado cuáles impartes.') + '</p>' + (C ? '<p class="jp-small">Promedio del centro: ' + C.pct + ' %</p>' : '');
    } else {
      var por = PG.por || (asignado ? 'docente' : 'seccion'), G = {}, sin = F.filter(function (r) { return !quien[K(r)]; }).length;
      F.forEach(function (r) { var k = por === 'docente' ? quien[K(r)] || '' : r[por]; (G[k] = G[k] || []).push(r); });
      var gs = Object.keys(G).map(function (k) { return { k: k, t: por === 'docente' ? (k ? nom[k] || k : 'Sin docente asignado') : k, x: suma(G[k]), l: G[k] }; });
      var doce = gs.filter(function (g) { return por === 'docente' && g.k; });
      gs.sort(function (a, b) { return (!a.k) - (!b.k) || orden(a, b); });
      det = gs.map(function (g) {
        return '<li><details><summary><div class="jp-pg-t"><b>' + esc(g.t) + '</b><span>' + (g.x.pct === 100 ? 'Completo ✓' : g.x.con + ' de ' + g.x.total + ' notas · ' + g.x.pct + ' %') + '</span></div>' + barra(g.x) + '</summary><ul>' +
          g.l.map(function (r) { return { t: r.asignatura + r.seccion, x: suma([r]), h: por === 'seccion' ? esc(r.asignatura) + (quien[K(r)] ? ' <small>' + esc(nom[quien[K(r)]] || '') + '</small>' : '') : esc(r.seccion) + (por === 'docente' ? ' · ' + esc(r.asignatura) : quien[K(r)] ? ' <small>' + esc(nom[quien[K(r)]] || '') + '</small>' : '') }; }).sort(orden).map(function (o) { return fila(o.h, o.x); }).join('') + '</ul></details></li>';
      }).join('');
      var cuenta = function (f) { return doce.filter(f).length; };
      res = (doce.length ? '<p class="jp-pg-k"><span><b>' + cuenta(function (g) { return g.x.pct === 100; }) + '</b> con el período completo</span><span><b>' + cuenta(function (g) { return g.x.con && g.x.pct < 100; }) + '</b> en progreso</span><span><b>' + cuenta(function (g) { return !g.x.con; }) + '</b> sin iniciar</span></p>' : '') +
        (sin ? '<p class="jp-small">' + (asignado ? (sin === 1 ? 'Una asignatura todavía no tiene' : sin + ' asignaturas todavía no tienen') + ' docente asignado.' : 'Falta indicar qué docente imparte cada asignatura para ver el progreso por docente.') + '</p>' : '');
    }
    var ab = doc || PG.abierto;
    el.hidden = false;
    el.innerHTML = '<div class="jp-av-h"><div><h3>' + ico('progress') + (doc ? 'Tu progreso de calificaciones' : 'Progreso de calificaciones') + '</h3></div><div class="jp-pg-c"><label><span class="sr">Período</span><select id="pg-p">' + [1, 2, 3, 4].map(function (i) { return '<option value="' + i + '"' + (i === per ? ' selected' : '') + '>' + PERN[i] + '</option>'; }).join('') + '</select></label>' +
      (doc ? '' : '<button type="button" class="btn ghost-d" id="pg-tg" aria-expanded="' + ab + '">' + (ab ? 'Ocultar detalle' : 'Ver detalle') + '</button>') + '</div></div>' +
      '<div class="jp-pg-g"><strong>' + T.pct + ' %</strong><div>' + barra(T, 1) + '<p class="jp-small">' + T.con + ' de ' + T.total + ' notas registradas ' + plazo(D.cfg, per, T.pct === 100) + '</p></div></div>' + res +
      (admin ? '<div class="jp-pg-a"><button type="button" class="link" id="pg-as">Asignar docentes</button><button type="button" class="link" id="pg-fe">Período y fecha límite</button></div>' : '') +
      (ab ? (doc ? '' : '<div class="jp-pg-f" role="group" aria-label="Agrupar">' + [['docente', 'Por docente'], ['seccion', 'Por sección'], ['asignatura', 'Por asignatura']].map(function (x) { return '<button type="button" data-por="' + x[0] + '" aria-pressed="' + (x[0] === por) + '">' + x[1] + '</button>'; }).join('') + '</div>') + '<ul class="jp-pg-l">' + det + '</ul>' : '');
    $('#pg-p', el).addEventListener('change', function () { PG.per = +this.value; pintaProg(el, D); $('#pg-p', el).focus(); });
    if ($('#pg-tg', el)) $('#pg-tg', el).addEventListener('click', function () { PG.abierto = !PG.abierto; pintaProg(el, D); $('#pg-tg', el).focus(); });
    $$('[data-por]', el).forEach(function (b) { b.addEventListener('click', function () { PG.por = b.dataset.por; pintaProg(el, D); $('[data-por="' + PG.por + '"]', el).focus(); }); });
    if (admin) {
      $('#pg-as', el).addEventListener('click', function () { asignar(D, quien); });
      $('#pg-fe', el).addEventListener('click', function () {
        modal('<h3>Período en curso</h3><label>Período que se está completando<select name="n">' + [1, 2, 3, 4].map(function (i) { return '<option value="' + i + '"' + (i === (+D.cfg.n || auto) ? ' selected' : '') + '>' + PERN[i] + '</option>'; }).join('') + '</select></label><label>Fecha límite para registrar las notas (opcional)<input name="f" type="date" value="' + esc(D.cfg.limite || '') + '"></label><p class="jp-small">Los docentes verán cuántos días faltan.</p>', function (d) {
          var f = $('form', d);
          SB.from('config').upsert({ clave: 'registros_periodo', valor: { n: +f.n.value, limite: f.f.value || '' } }).then(function (r) { if (r.error) throw r.error; d.close(); PG.per = 0; toast('Guardado'); progreso(); }).catch(fail);
        });
      });
    }
  }
  /* Asignación docente · asignatura · sección: se elige una asignatura y se indica quién la imparte en cada sección */
  function asignar(D, quien) {
    var T = {}; D.filas.forEach(function (r) { var k = r.asignatura; if (!T[k]) T[k] = []; if (T[k].indexOf(r.seccion) < 0) T[k].push(r.seccion); });
    var as = Object.keys(T).sort(), pon = {}, clave = function (a) { return a === 'FIHR' ? 'Formación Integral Humana y Religiosa' : /^Ciencias Naturales/.test(a) ? 'Ciencias de la Naturaleza' : a; };
    var d = modal('<h3>Asignar docentes</h3><p class="jp-small">Elige una asignatura e indica quién la imparte en cada sección. El docente podrá consultar esas secciones cuando su cuenta esté habilitada.</p><label>Asignatura<select name="a">' + as.map(function (a) { return '<option>' + esc(a) + '</option>'; }).join('') + '</select></label><div id="as-l"></div>', function () {
      var ks = Object.keys(pon).filter(function (k) { return (quien[k] || '') !== pon[k]; }), b = $('[type=submit]', d); if (!ks.length) { d.close(); return; }
      busy(b, true, 'Guardando…');
      var par = function (k) { var i = k.indexOf('|'); return { seccion: k.slice(0, i), asignatura: k.slice(i + 1) }; }, fin = Object.assign({}, quien); ks.forEach(function (k) { if (pon[k]) fin[k] = pon[k]; else delete fin[k]; });
      var alta = ks.filter(function (k) { return pon[k]; }).map(function (k) { return Object.assign(par(k), { correo: pon[k] }); }), vis = {}, secs = alta.map(function (r) { return { correo: r.correo, seccion: r.seccion }; }).filter(function (r) { var k = r.correo + r.seccion; return vis[k] ? 0 : (vis[k] = 1); });
      var ok = function (r) { if (r && r.error) throw r.error; };
      (alta.length ? SB.from('docente_asignaturas').upsert(alta, { onConflict: 'seccion,asignatura' }) : Promise.resolve()).then(ok).then(function () {
        return secs.length ? SB.from('secciones_docente').upsert(secs, { onConflict: 'correo,seccion', ignoreDuplicates: true }) : null;
      }).then(ok).then(function () {
        return ks.reduce(function (pr, k) {
          return pr.then(function () { return pon[k] ? null : SB.from('docente_asignaturas').delete().eq('seccion', par(k).seccion).eq('asignatura', par(k).asignatura); }).then(ok).then(function () {
            var s = par(k).seccion, v = quien[k];   // quien ya no da nada en la sección deja de verla
            return !v || Object.keys(fin).some(function (x) { return fin[x] === v && par(x).seccion === s; }) ? null : SB.from('secciones_docente').delete().eq('correo', v).eq('seccion', s);
          }).then(ok);
        }, Promise.resolve());
      }).then(function () { log('docentes asignados', ks.length + ' asignaciones'); d.close(); toast('Asignaciones guardadas'); progreso(); }).catch(function (e) { busy(b, false); fail(e); });
    });
    var sel = $('[name=a]', d), pinta = function () {
      var a = sel.value, area = D.gente.map(function (g) { return { g: g, p: parecido(g.area || '', clave(a)) }; }), op = function (l, v) { return l.map(function (o) { return '<option value="' + esc(o.g.correo) + '"' + (o.g.correo === v ? ' selected' : '') + '>' + esc(o.g.nombre) + '</option>'; }).join(''); };
      var mis = area.filter(function (o) { return o.p > 0.75; }), otr = area.filter(function (o) { return o.p <= 0.75; });
      $('#as-l', d).innerHTML = T[a].sort().map(function (s) { var k = s + '|' + a, v = k in pon ? pon[k] : quien[k] || ''; return '<label class="jp-as"><span>' + esc(s) + '</span><select data-k="' + esc(k) + '"><option value="">Sin asignar</option>' + (mis.length ? '<optgroup label="De esta área">' + op(mis, v) + '</optgroup><optgroup label="Otros">' + op(otr, v) + '</optgroup>' : op(otr, v)) + '</select></label>'; }).join('');
    };
    sel.addEventListener('change', pinta); $('#as-l', d).addEventListener('change', function (e) { if (e.target.dataset.k) pon[e.target.dataset.k] = e.target.value; }); pinta();
  }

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
        .then(function () { return putAvisos(revisar(p), function (q) { return q.eq('seccion', p.seccion).not('tipo', 'in', '(libro,dos)'); }, true); })
        .then(function () { return putProgreso(p); })
        .then(function () { return SB.from('estudiantes').select('nombre').eq('seccion', p.seccion).lt('actualizado_en', stamp); })
        .then(function (x) { return { students: rows.length, grades: gs.length, miss: miss, gone: (x.data || []).map(function (s) { return s.nombre + ' (' + p.seccion + ')'; }) }; });
    });
  }

  /* Abre .xlsx sueltos o el ZIP de la carpeta descargado de OneDrive; devuelve [{name, path, buf()}] */
  function expandFiles(fs) {
    return fs.reduce(function (pr, f) {
      return pr.then(function (out) {
        if (f.buf) { out.push(f); return out; }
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
          p.path = f.path; p.sig = f.sig; p.ok = !!(p.valida && p.students.length);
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
            var dir = ps.some(function (p) { return p.sig; });
            if (dir) dirMark(ps);
            sincMark(dir, true);
            log('registro digital cargado', good.map(function (p) { return p.seccion; }).join(', '));
            $('#r-out').innerHTML = '<p class="jp-ok">Se guardaron ' + good.length + ' secciones, ' + tot.s + ' estudiantes y ' + tot.g + ' calificaciones.' + (tot.m ? ' ' + tot.m + ' filas no coincidieron con el listado de la sección.' : '') + '</p>' +
              (tot.gone.length ? '<details class="jp-card"><summary>Estudiantes que ya no aparecen en el listado del Excel (' + tot.gone.length + ')</summary><p class="jp-small">Se conservan en el portal con sus últimas notas.</p><p>' + tot.gone.map(esc).join('<br>') + '</p></details>' : '');
            studentsList();
          }).catch(function (e) { busy(b2, false); fail(e); });
      });
    }).catch(fail).then(function () { busy(btn, false); });
  }

  /* ---------- carpeta sincronizada de OneDrive: se lee desde la computadora del administrador ---------- */
  var DIR = { busy: false, timer: 0, msg: '' };
  function dirDB(mode, fn) {
    return new Promise(function (ok, ko) {
      var q = indexedDB.open('jpd-registro', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('kv'); };
      q.onerror = function () { ko(q.error); };
      q.onsuccess = function () {
        var db = q.result, t = db.transaction('kv', mode), r = fn(t.objectStore('kv'));
        t.oncomplete = function () { db.close(); ok(r && r.result); };
        t.onerror = t.onabort = function () { db.close(); ko(t.error); };
      };
    });
  }
  function dirKey() { return 'carpeta:' + ME.correo; }
  function dirGet() { return dirDB('readonly', function (o) { return o.get(dirKey()); }); }
  function dirPut(v) { return dirDB('readwrite', function (o) { return v ? o.put(v, dirKey()) : o.delete(dirKey()); }); }
  /* Recorre la carpeta y devuelve [{name, path, buf(), sig}] sin abrir todavía los libros */
  function dirWalk(h, path, out, depth) {
    var it = h.values();
    function next() {
      return it.next().then(function (x) {
        if (x.done) return out;
        var e = x.value, p = path + '/' + e.name;
        if (/^[.~]/.test(e.name)) return next();
        if (e.kind === 'directory') return (depth < 5 ? dirWalk(e, p, out, depth + 1) : Promise.resolve()).then(next);
        if (!/\.xlsx$/i.test(e.name)) return next();
        return e.getFile().then(function (f) {
          var m = p.match(/(?:^|\/)((?:PRIMER|SEGUNDO) CICLO\/.*)$/i);
          out.push({ name: e.name, path: m ? m[1] : '', sig: { k: p, m: f.lastModified, s: f.size }, buf: function () { return f.arrayBuffer(); } });
        }).then(next);
      });
    }
    return next();
  }
  /* Guarda qué versión de cada libro ya se revisó, para leer después solo los que cambien */
  function listado(p) { return p.students.map(function (s) { return [s.numero, s.nombre]; }); }
  function dirMark(ps) {
    return dirGet().then(function (c) {
      if (!c) return;
      c.libros = {};
      ps.forEach(function (p) { if (p.sig) c.libros[p.sig.k] = { m: p.sig.m, s: p.sig.s, sec: p.ok ? p.seccion : '', n: p.ok ? p.students.length : 0, g: p.ok ? p.grades.length : 0, v: AV_REGLAS, L: p.ok ? listado(p) : [], aviso: p.ok ? '' : p.aviso || 'Omitido.' }; });
      c.activa = true; c.fecha = Date.now();
      return dirPut(c).then(function () { return avisosGlobales(c.libros, true); });
    }).then(function () { DIR.msg = ''; dirPanel(); dirAuto(); avisos(); progreso(); }).catch(function () { toast('Las notas se guardaron, pero no se pudo recordar la carpeta.', true); });
  }
  function dirSync() {
    if (DIR.busy) return DIR.run;
    if (!ME || ME.rol !== 'admin' || !window.indexedDB) return Promise.resolve();
    DIR.busy = true; DIR.res = null; dirBtn();
    var c;
    DIR.run = dirGet().then(function (v) {
      c = v; if (!c || !c.activa) return;
      return c.h.queryPermission({ mode: 'read' }).then(function (st) {
        if (st !== 'granted') return;
        DIR.res = { done: [], falla: 0, omit: 0 };
        DIR.msg = 'Buscando cambios…'; dirPanel();
        return dirWalk(c.h, c.h.name, [], 0).then(function (files) {
          var ch = files.filter(function (f) { var o = c.libros[f.sig.k]; return !o || o.v !== AV_REGLAS || o.m !== f.sig.m || o.s !== f.sig.s; }), done = [], falla = 0;
          var guarda = function () { return dirGet().then(function (now) { return now && now.activa ? dirPut(c) : null; }); };
          return (ch.length ? needXLSX() : Promise.resolve()).then(function () {
            return ch.reduce(function (pr, f, i) {
              return pr.then(function () { DIR.msg = 'Revisando libro ' + (i + 1) + ' de ' + ch.length + '…'; dirPanel(); dirBtn(); return sleep(30); }).then(f.buf).then(function (buf) {
                var old = c.libros[f.sig.k] || {}, p, aviso = '';
                try { p = parseRegistro(XLSX.read(buf, { type: 'array' }), f.name); } catch (e) { p = null; }
                if (!p) aviso = 'No se pudo leer el archivo.';
                else if (!p.valida || !p.students.length) aviso = p.aviso || 'No se reconoce la sección o el listado.';
                else if (files.some(function (x) { var o = c.libros[x.sig.k]; return x.sig.k !== f.sig.k && o && o.sec === p.seccion; })) aviso = 'Hay otro libro de la misma sección.';
                if (p && !old.sec) Object.keys(c.libros).forEach(function (k) { if (c.libros[k].sec === p.seccion) old = c.libros[k]; });   // libro movido o renombrado
                if (aviso) { /* ya descartado */ }
                else if (old.sec && old.sec !== p.seccion) aviso = 'El libro cambió de sección.';
                else if (p.students.length < (old.n || 0) * 0.8 || p.grades.length < (old.g || 0) * 0.8) aviso = 'Tiene muchos menos datos que antes.';
                var reg = { m: f.sig.m, s: f.sig.s, sec: old.sec || '', n: old.n || 0, g: old.g || 0, v: AV_REGLAS, L: old.L || [], aviso: aviso };
                if (aviso) { c.libros[f.sig.k] = reg; DIR.res.omit++; return; }
                return saveRegistro(p).then(function () { reg.sec = p.seccion; reg.n = p.students.length; reg.g = p.grades.length; reg.L = listado(p); c.libros[f.sig.k] = reg; if (old.v === AV_REGLAS || !old.sec) done.push(p.seccion); }).then(guarda);
              }).catch(function () { falla++; });   // libro abierto o sin conexión: se reintenta en la próxima revisión
            }, Promise.resolve());
          }).then(function () {
            c.fecha = Date.now();
            Object.keys(c.libros).forEach(function (k) { if (c.libros[k].aviso && !files.some(function (f) { return f.sig.k === k; })) delete c.libros[k]; });
            /* de un libro movido o renombrado solo cuenta el que sigue en la carpeta */
            var hoy = {}; files.forEach(function (f) { if (c.libros[f.sig.k]) hoy[f.sig.k] = c.libros[f.sig.k]; });
            return avisosGlobales(hoy, ch.length > 0).then(guarda);
          }).then(function () {
            DIR.res.done = done; DIR.res.falla = falla;
            DIR.msg = falla ? falla + ' libro(s) no se pudieron leer o guardar; se reintentará.' : '';
            if (done.length) { log('registro digital actualizado', done.join(', ')); toast('Notas actualizadas: ' + done.join(', ')); if ($('#r-list')) studentsList(); var on = $('#jp-list button.on'); if (on) on.click(); }
            avisos(); progreso(); sincMark(!falla, done.length > 0);
          });
        });
      });
    }).catch(function () { DIR.res = { error: true }; DIR.msg = 'No se pudo leer la carpeta. Comprueba que OneDrive esté abierto o vuelve a conectarla.'; })
      .then(function () { DIR.busy = false; dirBtn(); dirPanel(); });
    return DIR.run;
  }
  function dirBtn() { var b = $('#jp-sync'); if (b) { b.disabled = DIR.busy; b.textContent = DIR.busy ? (/libro \d/.test(DIR.msg) ? DIR.msg.replace(/^Revisando libro (\d+ de \d+).*/, 'Revisando $1…') : 'Actualizando…') : 'Actualizar notas'; } }
  /* Actualización inmediata a pedido: siempre termina diciendo qué pasó */
  function dirNow() {
    return (DIR.busy ? DIR.run : Promise.resolve()).then(dirGet).then(function (c) {
      if (!c || !c.activa) { toast('Primero conecta la carpeta del Registro Digital en esta computadora.', true); go('estudiantes'); return; }
      return c.h.queryPermission({ mode: 'read' }).then(function (st) { return st === 'granted' ? st : c.h.requestPermission({ mode: 'read' }); }).then(function (st) {
        if (st !== 'granted') { toast('Falta el permiso para leer la carpeta. Pulsa de nuevo y elige «Permitir en cada visita».', true); dirPanel(); return; }
        return dirSync().then(function () {
          var r = DIR.res;
          if (!r || r.error) toast('No se pudo leer la carpeta. Comprueba que OneDrive esté abierto.', true);
          else if (r.falla || r.omit) toast((r.falla ? r.falla + ' libro(s) no se pudieron leer. ' : '') + (r.omit ? r.omit + ' libro(s) omitidos. ' : '') + 'Mira el detalle en «Estudiantes y notas».', true);
          else if (!r.done.length) toast('Todo está al día: no hay cambios nuevos en esta computadora.');
        });
      });
    }).catch(fail);
  }
  function dirAuto() { if (!DIR.timer) DIR.timer = setInterval(dirSync, 15 * 60 * 1000); }
  function dirReview(h, btn) { return dirWalk(h, h.name, [], 0).then(function (fs) { if (!fs.length) throw new Error('No hay libros de Excel (.xlsx) en esa carpeta'); return loadRegistros(fs, btn); }); }
  function dirPanel() {
    var el = $('#r-dir'); if (!el) return;
    if (!window.showDirectoryPicker || !window.indexedDB) { el.innerHTML = '<h3>Carpeta sincronizada</h3><p class="jp-small">Para conectar la carpeta de OneDrive, entra desde Chrome o Edge en una computadora.</p>'; return; }
    dirGet().then(function (c) {
      return (c ? c.h.queryPermission({ mode: 'read' }) : Promise.resolve('')).then(function (st) {
        var av = c && c.libros ? Object.keys(c.libros).filter(function (k) { return c.libros[k].aviso; }) : [], txt, bt;
        if (!c) { txt = 'Elige la carpeta del Registro Digital que OneDrive sincroniza en esta computadora. El portal solo la lee; nunca cambia los Excel.'; bt = '<button class="btn" type="button" data-d="new">Conectar carpeta</button>'; }
        else if (st !== 'granted') { txt = 'La carpeta «' + esc(c.h.name) + '» necesita permiso. Elige «Permitir en cada visita» para no repetirlo.'; bt = '<button class="btn" type="button" data-d="ok">Dar permiso</button>'; }
        else if (!c.activa) { txt = 'Carpeta «' + esc(c.h.name) + '» conectada. Revisa los libros y guarda una vez para activar la actualización.'; bt = '<button class="btn" type="button" data-d="all">Revisar libros</button>'; }
        else { txt = 'Carpeta «' + esc(c.h.name) + '» conectada. Última revisión: ' + esc(fecha(c.fecha)).replace(/\.?$/, '.') + ' Se revisa al entrar y cada 15 minutos mientras el portal esté abierto.'; bt = '<button class="btn" type="button" data-d="now"' + (DIR.busy ? ' disabled' : '') + '>Actualizar ahora</button><button class="btn ghost-d" type="button" data-d="all">Revisar todos los libros</button>'; }
        el.innerHTML = '<h3>Carpeta sincronizada</h3><p class="jp-small">' + txt + '</p>' + (DIR.msg ? '<p class="jp-small"><b>' + esc(DIR.msg) + '</b></p>' : '') +
          (av.length ? '<p class="jp-small"><b>Libros omitidos; se conservan las notas anteriores:</b><br>' + av.map(function (k) { return esc(k.split('/').pop() + ': ' + c.libros[k].aviso); }).join('<br>') + '</p>' : '') +
          '<div class="jp-actions">' + bt + (c ? '<button class="btn ghost-d" type="button" data-d="off">Desconectar</button>' : '') + '</div>';
        $$('[data-d]', el).forEach(function (b) {
          b.addEventListener('click', function () {
            var a = b.dataset.d;
            if (a === 'new') window.showDirectoryPicker({ id: 'registro', mode: 'read' }).then(function (h) { return dirPut({ h: h, libros: {}, activa: false }).then(function () { return dirReview(h, b); }).then(dirPanel); }).catch(function (e) { if (e.name !== 'AbortError') fail(e); dirPanel(); });
            else if (a === 'ok') c.h.requestPermission({ mode: 'read' }).then(function () { dirPanel(); return dirSync(); }).catch(fail);
            else if (a === 'all') dirReview(c.h, b).catch(fail);
            else if (a === 'now') dirNow();
            else dirPut(null).then(function () { DIR.msg = ''; dirPanel(); }).catch(fail);
          });
        });
      });
    }).catch(function () { el.innerHTML = '<h3>Carpeta sincronizada</h3><p class="jp-small">Este navegador no permite recordar la carpeta (¿ventana privada?).</p>'; });
  }

  function viewStudentsAdmin() {
    body('<section class="jp-card" id="r-dir"></section>' +
      '<div class="jp-drop" id="r-drop"><h3>Actualizar notas desde el Registro Digital</h3>' +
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
    studentsList(); dirPanel();
  }
  function studentsList() {
    Promise.all([getStudents(), getRegistros(), getRetiros()]).then(function (rs) {
      var sts = rs[0], reg = rs[1], ret = rs[2]; CACHE.sts = sts;
      var by = {}; sts.forEach(function (s) { (by[s.seccion] = by[s.seccion] || []).push(s); });
      var keys = Object.keys(by);
      $('#r-list').innerHTML = keys.length ? '<div class="jp-scroll"><table class="jp-t"><thead><tr><th>Sección</th><th>Estudiantes</th><th>Con correo vinculado</th><th>Registro Digital</th></tr></thead><tbody>' +
        keys.map(function (k) { return '<tr><th scope="row">' + esc(k) + '</th><td>' + by[k].length + (function (n) { return n ? ' <small>(' + n + (n === 1 ? ' retirado)' : ' retirados)') + '</small>' : ''; })(by[k].filter(function (s) { return ret[s.id]; }).length) + '</td><td>' + by[k].filter(function (s) { return s.correo; }).length + '</td><td>' + (regUrl(reg, k) ? '<a target="_blank" rel="noopener" href="' + esc(regUrl(reg, k)) + '">Abrir registro</a>' : '—') + '</td></tr>'; }).join('') + '</tbody></table></div>' :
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
      body('<div id="cp-box" class="jp-card" data-full="1"></div><div class="jp-card"><h3>Solicitud de enlace desde la página de acceso</h3>' +
        '<label class="jp-check"><input type="checkbox" id="c-pub"' + (c.solicitud_publica === true ? ' checked' : '') + '> Permitir que los usuarios <b>habilitados</b> pidan su propio enlace escribiendo su correo en /acceso/</label>' +
        '<p class="jp-small">Desactivado: solo tú envías los enlaces desde «Usuarios» (los administradores siempre pueden pedir el suyo). Activado: cualquier usuario habilitado puede pedir un enlace nuevo cuando lo necesite.</p></div>' +
        '<div class="jp-card"><h3>Solicitudes de acceso</h3><label class="jp-check"><input type="checkbox" id="c-sol"' + (c.solicitudes_abiertas === false ? '' : ' checked') + '> Recibir solicitudes de personas que no están en el listado</label><p class="jp-small">Pedir acceso no concede nada: cada solicitud espera tu aprobación en la campanita.</p></div>' +
        '<div class="jp-card"><h3>Recuperar contraseña</h3><label class="jp-check"><input type="checkbox" id="c-rec"' + (c.recuperacion_correo === false ? '' : ' checked') + '> Enviar el código al correo sin esperar mi aprobación</label><p class="jp-small">Solo para personas habilitadas a las que ya les enviaste un enlace. Si lo desactivas, cada caso llegará a tu campanita.</p>' +
        '<form id="c-waf"><label for="c-wa">WhatsApp de ayuda</label><input id="c-wa" class="jp-in" type="tel" placeholder="809-000-0000" value="' + esc(c.whatsapp_ayuda || '') + '"><div class="jp-actions"><button class="btn" type="submit">Guardar</button></div></form><p class="jp-small">Aparece en «Recuperar contraseña» para cualquier visitante, así que usa un número del centro. Déjalo vacío para ocultar esa opción.</p></div>' +
        '<div class="jp-card"><h3>Carpeta del Registro Digital</h3><form id="c-reg"><label for="c-base">Dirección de la carpeta en OneDrive</label><input id="c-base" class="jp-in" type="url" value="' + esc(c.registros_base || '') + '"><div class="jp-actions"><button class="btn" type="submit">Guardar</button></div></form>' +
        '<p class="jp-small">Los botones «Abrir registro» usan esta carpeta. Cada persona entra con su cuenta institucional y solo abre los archivos que OneDrive ya le permite. Secciones con enlace: ' + esc(Object.keys(c.registros_rutas || {}).sort().join(', ') || 'ninguna todavía; se crean al cargar el ZIP') + '.</p></div>' +
        '<div class="jp-card"><h3>Correo de envío</h3><p class="jp-small">Los enlaces se envían desde el servidor de correo configurado en Supabase (Authentication → Emails → SMTP Settings). Sin un servidor propio, Supabase solo permite unos pocos correos por hora.</p></div>');
      cpPanel();
      $('#c-reg').addEventListener('submit', function (e) {
        e.preventDefault(); var u = okBase($('#c-base').value);
        if (!u) { toast('Pega la dirección de la carpeta en OneDrive (…sharepoint.com/…).', true); return; }
        SB.from('config').upsert({ clave: 'registros_base', valor: u }).then(function (x) { if (x.error) throw x.error; log('carpeta del Registro Digital actualizada'); toast('Configuración guardada'); }).catch(fail);
      });
      $('#c-rec').addEventListener('change', function () { var v = this.checked; SB.from('config').upsert({ clave: 'recuperacion_correo', valor: v }).then(function (x) { if (x.error) throw x.error; log('código de recuperación ' + (v ? 'automático' : 'con aprobación')); toast('Configuración guardada'); }).catch(fail); });
      $('#c-waf').addEventListener('submit', function (e) {
        e.preventDefault(); var n = $('#c-wa').value.replace(/\D/g, ''); if (/^8[024]9\d{7}$/.test(n)) n = '1' + n;
        if (n && !/^\d{10,15}$/.test(n)) { toast('Escribe el número completo, con su código de área.', true); return; }
        SB.from('config').upsert({ clave: 'whatsapp_ayuda', valor: n }).then(function (x) { if (x.error) throw x.error; log('WhatsApp de ayuda actualizado'); toast(n ? 'WhatsApp guardado' : 'Opción de WhatsApp oculta'); }).catch(fail);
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
  var AV = null, TIMER = 0, CHTIMER = 0, CHAN = null, CH = { para: '' }, GENTE = [], MEDIT = { sel: null };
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
    return rpc('mis_avisos').then(function (a) { if (!a || !ME) return; a.retiros = AV && AV.retiros || []; AV = a; paintBell();
      if (ME.rol === 'admin' || ME.rol === 'directivo') return rpc('retiros_por_validar').then(function (l) { if (!AV) return; var antes = AV.retiros.length; AV.retiros = l || []; paintBell(); if (antes !== AV.retiros.length && VIEW === 'consulta' && CACHE.retiros) CACHE.retiros().catch(function () {}); });
    }).catch(function (e) { console.warn('avisos', e); });
  }
  function porValidar(id) { return ((AV && AV.retiros) || []).filter(function (x) { return x.id === id; })[0]; }
  function validar(x) {
    var q = x.retirado ? 'retiro' : 'reingreso';
    function fin(ok, d, bt) {
      var nota = $('form', d).nota.value.trim();
      if (!ok && nota.length < 5) { $('.jp-msg', d).textContent = 'Para devolverlo, escribe el motivo: le llegará a quien lo marcó.'; $('form', d).nota.focus(); return; }
      busy(bt, true, 'Guardando…');
      rpc('retiro_resolver', { p_id: x.id, p_ok: ok, p_nota: nota || null }).then(function () {
        d.close(); toast(ok ? (x.retirado ? 'Retiro validado' : 'Reingreso validado') : 'Devuelto: el estudiante volvió a su estado anterior'); poll(); avisos(); progreso(); if (VIEW === 'consulta' && CACHE.retiros) CACHE.retiros().catch(function () {});
      }).catch(function (e) { busy(bt, false); $('.jp-msg', d).textContent = e.message || 'No se pudo guardar.'; poll(); });
    }
    var d = modal('<h3>Validar ' + q + '</h3><p><b>' + esc(x.nombre) + '</b> · ' + esc(x.seccion) + '</p><p>' + esc(x.por || 'Un miembro del personal') + (x.retirado ? ' lo marcó como retirado. No asiste desde el ' + esc(dia(x.desde)) + '.' : ' indicó que volvió al centro.') + ' <small>' + hace(x.en) + '</small></p>' +
      '<div class="jp-adv" role="note"><b>Antes de validar</b><ul><li>' + (x.retirado ? 'Confirma con el registro del centro o con la familia que dejó de asistir.' : 'Confirma que el estudiante está asistiendo de nuevo.') + '</li><li>Si lo devuelves, el estudiante vuelve a su estado anterior y se avisa a quien lo marcó.</li></ul></div>' +
      '<label>Nota (obligatoria si lo devuelves)<textarea name="nota" rows="2" maxlength="400"></textarea></label><p class="jp-msg" role="alert"></p>', function (d) { fin(true, d, $('[type=submit]', d)); }, 'Validar ' + q);
    var no = document.createElement('button'); no.type = 'button'; no.className = 'btn ghost-d'; no.textContent = 'Devolver';
    $('[type=submit]', d).before(no); no.addEventListener('click', function () { fin(false, d, no); });
  }
  function paintBell() {
    var b = $('#jp-bell'); if (!b || !AV) return;
    var nc = chatCount(AV), nr = AV.retiros.length, n = AV.n_solicitudes + AV.n_mensajes + nc + nr, i = $('.jp-badge', b);
    i.textContent = n > 99 ? '99+' : n; i.hidden = !n; b.classList.toggle('on', !!n);
    b.setAttribute('aria-label', n ? 'Notificaciones: ' + n + ' sin atender' : 'Notificaciones: ninguna pendiente');
    document.title = (n ? '(' + n + ') ' : '') + document.title.replace(/^\(\d+\) /, '');
    [['solicitudes', AV.n_solicitudes], ['consulta', nr], ['mensajes', AV.n_mensajes], ['chat', nc]].forEach(function (x) {
      var t = $('.jp-tabs [data-v="' + x[0] + '"]'); if (!t) return;
      var s = $('.jp-dot', t); if (!s) { s = document.createElement('span'); s.className = 'jp-dot'; t.appendChild(s); }
      s.textContent = x[1]; s.hidden = !x[1];
    });
    if (!$('#jp-pop').hidden) paintPop();
  }
  function paintPop() {
    var h = '';
    if (AV.n_solicitudes) h += '<h4>Solicitudes de acceso</h4>' + AV.solicitudes.map(function (s) {
      return '<div class="jp-av"><b>' + esc(s.nombre) + '</b><small>' + esc(s.correo) + '</small><small>' + esc(ROLES[s.rol] || s.rol) + ' · ' + (s.tipo === 'clave' ? 'olvidó su contraseña' : s.en_listado ? 'está en tu listado' : 'no está en tu listado') + ' · ' + hace(s.creado_en) + '</small>' +
        '<span class="jp-av-act"><button type="button" class="btn" data-ap="' + s.id + '">' + (s.tipo === 'clave' ? 'Enviar código' : 'Aprobar') + '</button><button type="button" class="btn ghost-d" data-re="' + s.id + '">Rechazar</button></span></div>';
    }).join('') + (AV.n_solicitudes > AV.solicitudes.length ? '<button type="button" class="link" data-go="solicitudes">Ver las ' + AV.n_solicitudes + ' solicitudes</button>' : '');
    if (AV.retiros.length) h += '<h4>Retirados por validar</h4>' + AV.retiros.slice(0, 8).map(function (x) { return '<button type="button" class="jp-av" data-val="' + esc(x.id) + '"><b>' + esc(x.nombre) + '</b><small>' + esc(x.seccion) + ' · ' + (x.retirado ? 'marcado como retirado' : 'volvió al centro') + '</small><small>' + esc(x.por) + ' · ' + hace(x.en) + '</small></button>'; }).join('') + (AV.retiros.length > 8 ? '<p class="jp-small">Y ' + (AV.retiros.length - 8) + ' más. Aparecerán al atender estos.</p>' : '');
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
      if (x.dataset.val) { var v = porValidar(x.dataset.val); close(); if (v) validar(v); return; }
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
    var tr = 0; function pingRet() { clearTimeout(tr); tr = setTimeout(function () { if (!ME || !isStaff(ME.rol)) return; poll(); avisos(); progreso(); if (VIEW === 'consulta' && CACHE.retiros) CACHE.retiros().catch(function () {}); }, 400); }
    function ping(x) { clearTimeout(t); t = setTimeout(function () { poll(); if (x === 'chat' && VIEW === 'chat') thread(); if (x === 'sol' && VIEW === 'solicitudes') viewRequests(); }, 250); }
    CHAN = SB.channel('jpd-avisos')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensajes' }, function () { ping('men'); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_mensajes' }, function () { ping('chat'); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'solicitudes' }, function () { ping('sol'); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'retiros' }, pingRet).subscribe();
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
    modal('<h3>' + (s.tipo === 'clave' ? 'Ayudar a recuperar la contraseña' : 'Aprobar acceso') + '</h3><p>' + esc(s.nombre) + ' · ' + esc(s.correo) + '</p>' + (s.tipo === 'clave' ? '<p class="jp-small">Recibirá un código y un enlace en ese correo para entrar y crear una contraseña nueva. Si ya no usa ese correo, confirma quién es y regístralo con el correo nuevo en «Usuarios».</p>' : s.en_listado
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
    }, s.tipo === 'clave' ? 'Enviar' : 'Aprobar');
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
          '<div class="jp-tags"><span class="jp-pill">' + esc(ROLES[s.rol] || s.rol) + '</span><span class="jp-pill ' + (s.tipo === 'clave' ? 'warn">Olvidó su contraseña' : s.en_listado ? 'ok">En tu listado' : 'warn">No está en tu listado') + '</span></div>' +
          '<div class="jp-actions"><button type="button" class="btn" data-ap="' + s.id + '">' + (s.tipo === 'clave' ? 'Enviar código' : 'Aprobar') + '</button><button type="button" class="btn ghost-d" data-re="' + s.id + '">Rechazar</button></div></article>';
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
  function loadPeople() { return rpc('directorio', { p_todos: false }).then(function (d) { GENTE = d.filter(function (p) { return p.correo !== ME.correo; }); people(); }); }
  function people() {
    var ul = $('#ch-list'); if (!ul) return;
    var un = {}; ((AV && AV.chat) || []).forEach(function (c) { un[c.con] = c.n; });
    var ord = { on: 0, away: 1, off: 2 }, l = GENTE.slice().sort(function (a, b) { return ord[estado(a)] - ord[estado(b)] || a.nombre.localeCompare(b.nombre); });
    function dot(k) { return un[k] && k !== CH.para ? '<span class="jp-dot">' + un[k] + '</span>' : ''; }
    var n = l.filter(function (p) { return estado(p) === 'on'; }).length;
    $('#ch-on').innerHTML = '<i class="st on"></i>' + (n ? n + (n === 1 ? ' colega en línea' : ' colegas en línea') : 'Solo tú en línea');
    ul.innerHTML = '<li><button type="button" data-c=""' + (CH.para ? '' : ' class="on"') + '><b>Sala general ' + dot('') + '</b><small>Todo el personal</small></button></li>' + l.map(function (p) {
      return '<li><button type="button" data-c="' + esc(p.correo) + '"' + (CH.para === p.correo ? ' class="on"' : '') + '>' + ava(p.correo, p.nombre, 'sm', estado(p)) + '<b>' + esc(p.nombre) + ' ' + dot(p.correo) + '</b><small>' + estadoTxt(p) + ' · ' + esc(p.area || ROLES[p.rol]) + '</small></button></li>';
    }).join('');
    var c = GENTE.filter(function (p) { return p.correo === CH.para; })[0];
    $('#ch-h').innerHTML = CH.para ? (c ? '<button type="button" class="link" id="ch-ver">Ver perfil</button>' : '') + '<b>' + esc(c ? c.nombre : CH.para) + '</b><small>' + (c ? estadoTxt(c) + ' · ' : '') + 'Conversación privada entre ustedes dos</small>' : '<b>Sala general</b><small>La ven docentes, dirección y personal administrativo</small>';
    if ($('#ch-ver')) $('#ch-ver').addEventListener('click', function () { verPerfil(CH.para); });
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

  /* ---------- perfil, foto y contraseña ---------- */
  var MINIS = {}, AMR = '';
  function iniciales(n) { var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[1][0] : '')).toUpperCase(); }
  function ava(correo, nombre, cls, st) { return '<span class="jp-ava ' + (cls || '') + '" aria-hidden="true">' + (MINIS[correo] ? '<img src="' + esc(MINIS[correo]) + '" alt="">' : esc(iniciales(nombre))) + (st ? '<i class="st ' + st + '"></i>' : '') + '</span>'; }
  function loadMinis() { return SB.from('perfil_fotos').select('correo,mini').limit(2000).then(function (r) { if (r.error) return; MINIS = {}; r.data.forEach(function (f) { MINIS[f.correo] = f.mini; }); paintAva(); }, function () {}); }
  function paintAva() { var b = $('#jp-me'); if (b) b.innerHTML = ava(ME.correo, ME.nombre, 'lg'); if (VIEW === 'chat') people(); if (VIEW === 'usuarios') $$('#u-tb tr[data-m] .jp-ava').forEach(function (a) { var m = a.closest('tr').dataset.m; if (MINIS[m]) a.innerHTML = '<img src="' + esc(MINIS[m]) + '" alt="">'; }); }
  function readAmr(s) { try { var p = JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return (p.amr || []).some(function (a) { return (a.method || a) === 'password'; }) ? 'password' : 'otp'; } catch (e) { return 'otp'; } }
  function authMsg(e) {
    var c = (e && e.code) || '', m = (e && e.message) || String(e);
    if (c === 'invalid_credentials' || /invalid login/i.test(m)) return 'Correo o contraseña incorrectos. Si nunca creaste una contraseña, entra con el enlace o el código.';
    if (c === 'same_password' || /different from the old/i.test(m)) return 'La contraseña nueva debe ser distinta de la anterior.';
    if (c === 'weak_password' || /weak|at least/i.test(m)) return 'Esa contraseña es muy débil. Usa una más larga o menos común.';
    if (c === 'otp_expired' || /expired|invalid.*token|token.*invalid/i.test(m)) return 'El código no es correcto o ya venció. Pide uno nuevo.';
    if (/rate limit|security purposes|too many/i.test(m) || (e && e.status === 429)) return 'Se hicieron muchos intentos. Espera un minuto y vuelve a probar.';
    if (/fetch|network/i.test(m)) return 'No hay conexión. Revisa tu internet e intenta de nuevo.';
    return m;
  }
  var REGLAS = [['10 caracteres o más', function (v) { return v.length >= 10; }], ['Una letra', function (v) { return /[a-zñáéíóú]/i.test(v); }], ['Un número', function (v) { return /\d/.test(v); }]];
  function passModal() {
    var adm = ME.rol === 'admin', pide = !adm && ME.tiene_clave && AMR === 'password';
    var dlg = modal('<h3>' + (ME.tiene_clave ? 'Cambiar contraseña' : 'Crear contraseña') + '</h3><p class="jp-small">Con tu correo y esta contraseña entrarás sin esperar un enlace. Nadie más puede verla, ni siquiera la administración.</p>' +
      '<input type="email" name="u" autocomplete="username" value="' + esc(ME.correo) + '" hidden>' +
      (pide ? '<label>Contraseña actual<input name="old" type="password" autocomplete="current-password" required></label>' : '') +
      (adm ? '<label>Código de tu aplicación de autenticación<input name="cod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label>' : '') +
      '<label>Contraseña nueva<input name="n1" type="password" autocomplete="new-password" required maxlength="72"></label><ul class="jp-rules">' + REGLAS.map(function (r) { return '<li>' + r[0] + '</li>'; }).join('') + '</ul>' +
      '<label>Repite la contraseña nueva<input name="n2" type="password" autocomplete="new-password" required maxlength="72"></label>' +
      '<label class="jp-check"><input type="checkbox" name="ver"> Mostrar las contraseñas</label><p class="jp-msg" role="alert"></p>', function (d) {
      var f = $('form', d), b = $('[type=submit]', d), out = $('.jp-msg', d), v = f.n1.value;
      if (REGLAS.some(function (r) { return !r[1](v); })) { out.textContent = 'La contraseña nueva todavía no cumple los tres requisitos.'; f.n1.focus(); return; }
      if (v !== f.n2.value) { out.textContent = 'Las dos contraseñas nuevas no coinciden.'; f.n2.focus(); return; }
      out.textContent = ''; busy(b, true, 'Guardando…');
      (adm ? mfaCheck(f.cod.value) : pide ? SB.auth.signInWithPassword({ email: ME.correo, password: f.old.value }) : Promise.resolve({})).then(function (r) {
        if (r.error) throw r.error.code === 'invalid_credentials' ? { message: 'La contraseña actual no es correcta.' } : r.error;
        return SB.auth.updateUser({ password: v });
      }).then(function (r) { if (r.error) throw r.error; return rpc('marcar_clave'); }).then(function () {
        ME.tiene_clave = true; ME.clave_pendiente = false; log('contraseña actualizada');
        SB.auth.signOut({ scope: 'others' }).catch(function () {});
        d.close(); toast('Contraseña guardada. Se cerró tu sesión en otros dispositivos.'); nagPaint(); if (VIEW === 'perfil') viewProfile();
      }).catch(function (e) { busy(b, false); out.textContent = authMsg(e); });
    }, 'Guardar contraseña');
    var f = $('form', dlg);
    f.n1.addEventListener('input', function () { $$('.jp-rules li', dlg).forEach(function (li, i) { li.classList.toggle('ok', REGLAS[i][1](f.n1.value)); }); });
    f.ver.addEventListener('change', function () { ['old', 'n1', 'n2'].forEach(function (k) { if (f[k]) f[k].type = f.ver.checked ? 'text' : 'password'; }); });
  }
  function nagPaint() {
    var n = $('#jp-nag'); if (!n) return; var off = ''; try { off = sessionStorage.getItem('jpd-nag'); } catch (e) {}
    n.hidden = (ME.tiene_clave && !ME.clave_pendiente) || !!off || VIEW === 'perfil'; if (n.hidden) return;
    n.innerHTML = '<span>' + (ME.tiene_clave ? 'Pediste recuperar tu contraseña. Crea una nueva para completar el cambio.' : 'Crea tu contraseña para entrar la próxima vez sin esperar un enlace.') + '</span><button type="button" class="btn" id="n-ok">' + (ME.tiene_clave ? 'Crear una nueva' : 'Crear contraseña') + '</button><button type="button" class="link" id="n-no">Ahora no</button>';
    $('#n-ok').addEventListener('click', passModal);
    $('#n-no').addEventListener('click', function () { try { sessionStorage.setItem('jpd-nag', '1'); } catch (e) {} n.hidden = true; });
  }
  function viewProfile() {
    Promise.all([SB.from('perfiles').select('*').eq('correo', ME.correo).maybeSingle(), SB.from('perfil_fotos').select('datos').eq('correo', ME.correo).maybeSingle(), SB.from('secciones_docente').select('seccion').eq('correo', ME.correo)]).then(function (rs) {
      if (rs[0].error) throw rs[0].error; if (VIEW !== 'perfil') return; Object.assign(ME, rs[0].data);
      var foto = rs[1].data && rs[1].data.datos, secs = (rs[2].data || []).map(function (x) { return x.seccion; }).sort().join(', '), est = ME.rol === 'estudiante';
      var fila = function (t, v) { return v ? '<div><dt>' + t + '</dt><dd>' + esc(v) + '</dd></div>' : ''; };
      body('<div class="jp-prof"><aside><span class="jp-ava xl">' + (foto ? '<img src="' + esc(foto) + '" alt="Tu foto de perfil">' : esc(iniciales(ME.nombre))) + '</span><h3>' + esc(ME.nombre) + '</h3><p class="jp-small">' + esc(ME.area || ROLES[ME.rol]) + '</p>' +
        '<div class="jp-actions"><button type="button" class="btn ghost-d" id="p-foto">' + (foto ? 'Cambiar foto' : 'Subir foto') + '</button>' + (foto ? '<button type="button" class="link danger" id="p-quitar">Quitar</button>' : '') + '</div>' +
        '<p class="jp-small">' + (isStaff(ME.rol) ? 'Tu foto la ve el personal del centro.' : 'Tu foto solo la ven tú y la administración.') + '</p></aside><div>' +
        '<section><h3>Datos del centro</h3><dl class="jp-dl">' + fila('Correo', ME.correo) + fila('Rol', ROLES[ME.rol]) + fila('Área o cargo', ME.area) + fila('Secciones', secs) + '</dl><p class="jp-small">Estos datos los administra el centro. <button type="button" class="link" id="p-corr">Pedir una corrección</button></p></section>' +
        (est ? '' : '<section><h3>Datos personales</h3><form id="p-f"><label>Teléfono<input class="jp-in" name="tel" type="tel" autocomplete="tel" maxlength="20" placeholder="809-000-0000" value="' + esc(ME.telefono || '') + '"></label>' +
          (isStaff(ME.rol) ? '<label class="jp-check"><input type="checkbox" name="most"' + (ME.mostrar_telefono ? ' checked' : '') + '> Mostrar mi teléfono al personal del centro</label>' : '') +
          '<label>Presentación<textarea class="jp-in" name="pres" rows="3" maxlength="300" placeholder="Qué enseñas o de qué te encargas">' + esc(ME.presentacion || '') + '</textarea></label><button class="btn" type="submit">Guardar cambios</button></form></section>') +
        '<section><h3>Contraseña</h3><p>' + (ME.tiene_clave ? 'Tienes una contraseña creada. También puedes entrar con un código al correo.' : 'Todavía entras solo con enlace o código. Crea una contraseña para entrar directamente.') + '</p><button type="button" class="btn' + (ME.tiene_clave ? ' ghost-d' : '') + '" id="p-pass">' + (ME.tiene_clave ? 'Cambiar contraseña' : 'Crear contraseña') + '</button></section>' +
        '<section><h3>Sesiones</h3><p>Si entraste en una computadora compartida o perdiste el celular, cierra tu sesión en todos los demás dispositivos.</p><button type="button" class="btn ghost-d" id="p-ses">Cerrar las demás sesiones</button></section></div></div>');
      $('#p-foto').addEventListener('click', function () { pickFiles('image/*', false).then(function (fs) { if (fs && fs[0]) cropper(fs[0]); }); });
      if (foto) $('#p-quitar').addEventListener('click', function () { SB.from('perfil_fotos').delete().eq('correo', ME.correo).then(function (r) { if (r.error) throw r.error; delete MINIS[ME.correo]; paintAva(); viewProfile(); toast('Foto quitada'); }).catch(fail); });
      $('#p-corr').addEventListener('click', function () { modal('<h3>Pedir una corrección</h3><label>¿Qué dato hay que corregir?<textarea name="t" rows="4" required maxlength="1000"></textarea></label>', function (d) { rpc('enviar_mensaje', { p_tipo: 'rol', p_valor: 'admin', p_asunto: 'Corrección de datos de mi perfil', p_cuerpo: $('form', d).t.value, p_responde: null }).then(function () { d.close(); toast('Enviado a la administración'); }).catch(fail); }, 'Enviar'); });
      if (!est) $('#p-f').addEventListener('submit', function (e) {
        e.preventDefault(); var f = e.target, b = $('button', f); busy(b, true, 'Guardando…');
        rpc('guardar_perfil', { p_telefono: f.tel.value, p_mostrar: !!(f.most && f.most.checked), p_presentacion: f.pres.value }).then(function () { toast('Perfil actualizado'); }).catch(function (x) { toast(x.message || 'No se pudo guardar', true); }).then(function () { busy(b, false); });
      });
      $('#p-pass').addEventListener('click', passModal);
      $('#p-ses').addEventListener('click', function () { var b = this; busy(b, true, 'Cerrando…'); SB.auth.signOut({ scope: 'others' }).then(function (r) { if (r && r.error) throw r.error; toast('Se cerraron las demás sesiones'); }).catch(fail).then(function () { busy(b, false); }); });
    }).catch(fail);
  }
  function cropper(file) {
    if (file.size > 20 * 1048576) { toast('La foto pesa demasiado. Elige una de menos de 20 MB.', true); return; }
    var im = new Image(), url = URL.createObjectURL(file);
    im.onerror = function () { URL.revokeObjectURL(url); toast('No se pudo abrir esa imagen. Usa una foto JPG o PNG.', true); };
    im.onload = function () {
      var S = 280, z = 1, x = 0, y = 0, base = S / Math.min(im.width, im.height);
      var d = modal('<h3>Ajusta tu foto</h3><p class="jp-small">Arrastra la foto para centrar tu rostro y usa la barra para acercarla.</p><canvas class="jp-crop" width="' + S * 2 + '" height="' + S * 2 + '" tabindex="0" aria-label="Foto; muévela con las flechas"></canvas><label>Acercar<input type="range" name="z" min="1" max="4" step="0.01" value="1"></label>', function (dl) {
        var b = $('[type=submit]', dl); busy(b, true, 'Guardando…');
        function out(n, q) { var c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d'), n); return c.toDataURL('image/jpeg', q); }
        var mini = out(96, .8);
        rpc('guardar_foto', { p_datos: out(360, .85), p_mini: mini }).then(function () { MINIS[ME.correo] = mini; dl.close(); paintAva(); toast('Foto actualizada'); if (VIEW === 'perfil') viewProfile(); }).catch(function (e) { busy(b, false); toast(e.message || 'No se pudo guardar', true); });
      }, 'Usar esta foto');
      d.addEventListener('close', function () { URL.revokeObjectURL(url); });
      var c = $('canvas', d), g = c.getContext('2d'), p = null;
      function draw(k, n) { var e = base * z * n / S, w = im.width * e, h = im.height * e; k.fillStyle = '#fff'; k.fillRect(0, 0, n, n); k.imageSmoothingQuality = 'high'; k.drawImage(im, (n - w) / 2 + x * n / S, (n - h) / 2 + y * n / S, w, h); }
      function paint() { var mx = (im.width * base * z - S) / 2, my = (im.height * base * z - S) / 2; x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); draw(g, S * 2); }
      c.addEventListener('pointerdown', function (e) { p = [e.clientX - x, e.clientY - y]; c.setPointerCapture(e.pointerId); });
      c.addEventListener('pointermove', function (e) { if (p) { x = e.clientX - p[0]; y = e.clientY - p[1]; paint(); } });
      ['pointerup', 'pointercancel'].forEach(function (n) { c.addEventListener(n, function () { p = null; }); });
      c.addEventListener('keydown', function (e) { var k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key]; if (k) { e.preventDefault(); x += k[0]; y += k[1]; paint(); } });
      $('[name=z]', d).addEventListener('input', function () { var n = +this.value; x *= n / z; y *= n / z; z = n; paint(); });
      paint();
    };
    im.src = url;
  }
  function verPerfil(m) {
    rpc('perfil_publico', { p_correo: m }).then(function (p) {
      if (!p) return; var tel = String(p.telefono || '').replace(/\D/g, '');
      var d = modal('<div class="jp-card-p"><span class="jp-ava xl">' + (p.foto ? '<img src="' + esc(p.foto) + '" alt="">' : esc(iniciales(p.nombre))) + '</span><h3>' + esc(p.nombre) + '</h3><p class="jp-small">' + esc(ROLES[p.rol]) + (p.area ? ' · ' + esc(p.area) : '') + '</p>' + (p.presentacion ? '<p class="jp-pre">' + esc(p.presentacion) + '</p>' : '') +
        '<p>' + esc(p.correo) + (tel ? '<br><a href="tel:' + tel + '">' + esc(p.telefono) + '</a>' : '') + '</p></div>', function (x) { x.close(); }, 'Cerrar');
      $('[data-x]', d).remove();
    }).catch(fail);
  }
  function resetPass(u) {
    if (!u.habilitado) { toast('Primero habilita a este usuario.', true); return; }
    modal('<h3>Restablecer contraseña</h3><p>La contraseña actual de <b>' + esc(u.nombre) + '</b> dejará de servir en el portal. Le llegará un correo a <b>' + esc(u.correo) + '</b> para entrar y crear una nueva.</p><p class="jp-small">Tú nunca ves ni escribes su contraseña.</p>', function (d) {
      var b = $('[type=submit]', d); busy(b, true, 'Enviando…');
      SB.from('perfiles').update({ tiene_clave: false, clave_pendiente: true }).eq('correo', u.correo).then(function (r) {
        if (r.error) throw r.error; log('contraseña restablecida', u.correo); return sendLink(u.correo);
      }).then(function (r) {
        if (r.error) { toast('Se restableció, pero el correo no salió: ' + authMsg(r.error), true); return; }
        toast('Contraseña restablecida y correo enviado'); return SB.from('perfiles').update({ invitado_en: new Date().toISOString() }).eq('correo', u.correo);
      }).then(function () { d.close(); viewUsers(); }).catch(function (e) { d.close(); fail(e); });
    }, 'Restablecer');
  }

  /* recuperación desde la página de acceso */
  function recover(mail) {
    var card = $('.jp-login-card');
    card.innerHTML = '<h2>Recuperar contraseña</h2><p>Escribe tu correo y elige cómo quieres recuperarla.</p><label for="r-mail">Correo</label><input id="r-mail" type="email" autocomplete="email" value="' + esc(mail) + '">' +
      '<div class="jp-opts"><button type="button" id="r-cod"><b>Recibir un código en mi correo</b><small>Lo más rápido. Entras con el código y creas una contraseña nueva.</small></button>' +
      '<button type="button" id="r-wa" hidden><b>Escribir por WhatsApp</b><small>Abre un chat con la administración del centro.</small></button>' +
      '<button type="button" id="r-adm"><b>Pedir ayuda a la administración</b><small>Si ya no usas ese correo o el código no te llega.</small></button></div><p class="jp-msg" role="status"></p><button type="button" class="link" id="r-back">Volver a iniciar sesión</button>';
    var out = $('.jp-msg'), wa = '';
    function m() { var v = $('#r-mail').value.trim().toLowerCase(); if (!okMail(v)) { out.textContent = 'Escribe primero tu correo.'; $('#r-mail').focus(); return ''; } return v; }
    $('#r-back').addEventListener('click', function () { renderLogin(); });
    rpc('ayuda_acceso').then(function (n) { var b = $('#r-wa'); if (n && b) { wa = n; b.hidden = false; } }).catch(function () {});
    $('#r-wa').addEventListener('click', function () { var v = m(); if (v) window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent('Hola. Olvidé mi contraseña de la Plataforma JPD Digital. Mi correo es ' + v + ' y mi nombre es: '), '_blank', 'noopener'); });
    $('#r-adm').addEventListener('click', function () { var v = m(), b = this; if (!v) return; b.disabled = true; rpc('pedir_clave', { p_correo: v, p_medio: 'admin' }).then(function () { out.innerHTML = '<b>Listo.</b> Si ese correo tiene acceso, la administración recibió tu solicitud y te ayudará a entrar.'; }).catch(function (e) { out.textContent = authMsg(e); b.disabled = false; }); });
    $('#r-cod').addEventListener('click', function () {
      var v = m(), b = this; if (!v) return; b.disabled = true; out.textContent = 'Enviando…';
      rpc('pedir_clave', { p_correo: v, p_medio: 'correo' }).then(function (r) { return r === 'enviar' ? sendLink(v) : {}; }).then(function (r) { if (r.error) throw r.error; codeStep(v, true); }).catch(function (e) { out.textContent = authMsg(e); b.disabled = false; });
    });
  }
  /* el enlace del correo no gasta el acceso hasta que la persona pulsa «Entrar» (algunos correos abren los enlaces solos) */
  function linkStep(h) {
    renderLogin(); history.replaceState(null, '', location.pathname);
    $('.jp-login-card').innerHTML = '<h2>Todo listo</h2><p>Pulsa el botón para entrar a la Plataforma JPD Digital desde este dispositivo.</p><button type="button" class="btn wide" id="t-in">Entrar</button><p class="jp-msg" role="status"></p><button type="button" class="link" id="t-back">Entrar de otra forma</button>';
    $('#t-back').addEventListener('click', function () { renderLogin(); });
    $('#t-in').addEventListener('click', function () {
      var b = this; busy(b, true, 'Entrando…');
      SB.auth.verifyOtp({ token_hash: h, type: 'email' }).then(function (r) { if (r.error) throw r.error; }).catch(function (x) { busy(b, false); $('.jp-msg').textContent = /expired|invalid/i.test((x.code || '') + x.message) ? 'Este enlace ya se usó o venció. Pide uno nuevo desde «Entrar de otra forma».' : authMsg(x); });
    });
  }
  function codeStep(mail, rec) {
    $('.jp-login-card').innerHTML = '<h2>Revisa tu correo</h2><p>' + (rec ? 'Si <b>' + esc(mail) + '</b> tiene acceso' : 'Enviamos un correo a <b>' + esc(mail) + '</b>. Si lo recibiste') + ', encontrarás un código y un enlace. Escribe el código aquí o abre el enlace.</p>' +
      '<form id="k-f" novalidate><label for="k-c">Código</label><input id="k-c" class="jp-code" inputmode="numeric" autocomplete="one-time-code" maxlength="10"><button class="btn" type="submit">Entrar con el código</button></form><p class="jp-msg" role="status"></p>' +
      '<p class="jp-small">¿No llegó? Mira en correo no deseado o espera un minuto para pedir otro.</p><button type="button" class="link" id="k-back">' + (rec ? 'Probar otra forma' : 'Volver') + '</button>';
    $('#k-c').focus(); $('#k-back').addEventListener('click', function () { if (rec) recover(mail); else renderLogin(); });
    $('#k-f').addEventListener('submit', function (e) {
      e.preventDefault(); var c = $('#k-c').value.replace(/\D/g, ''), b = $('#k-f button'), out = $('.jp-msg');
      if (c.length < 6) { out.textContent = 'Escribe el código completo que llegó a tu correo.'; return; }
      busy(b, true, 'Verificando…');
      SB.auth.verifyOtp({ email: mail, token: c, type: 'email' }).then(function (r) { if (r.error) throw r.error; }).catch(function (x) { busy(b, false); out.textContent = authMsg(x); });
    });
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

  /* ---------- copias de seguridad: archivo cifrado en la computadora del administrador ---------- */
  var CP = { busy: false, msg: '', timer: 0 }, CP_DIAS = 7, CP_MAX = 12;
  var CP_N = { perfiles: 'Usuarios', estudiantes: 'Estudiantes', calificaciones: 'Calificaciones', secciones_docente: 'Secciones por docente', docente_asignaturas: 'Asignaturas por docente', tutores: 'Familias vinculadas', coordinaciones: 'Coordinaciones', retiros: 'Retirados', config: 'Configuración', cumpleanos: 'Cumpleaños', perfil_fotos: 'Fotos de perfil', solicitudes: 'Solicitudes', mensajes: 'Mensajes', chat_mensajes: 'Sala docente', avisos_registro: 'Avisos del Registro', progreso_registro: 'Progreso', bitacora: 'Bitácora' };
  function cpKey() { return 'copias:' + ME.correo; }
  function cpGet() { return window.indexedDB ? dirDB('readonly', function (o) { return o.get(cpKey()); }) : Promise.resolve(null); }
  function cpPut(v) { return dirDB('readwrite', function (o) { return v ? o.put(v, cpKey()) : o.delete(cpKey()); }); }
  function b64(u) { var t = ''; new Uint8Array(u).forEach(function (c) { t += String.fromCharCode(c); }); return btoa(t); }
  function un64(t) { return Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }); }
  function cpClave(pw, salt) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
      .then(function (k) { return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); });
  }
  function cpFlujo(buf, T, f) { return new Response(new Blob([buf]).stream().pipeThrough(new T(f))).arrayBuffer(); }
  function cpCifrar(datos, k) {
    var iv = crypto.getRandomValues(new Uint8Array(12)), cab = new TextEncoder().encode(JSON.stringify({ f: 'JPD-COPIA', v: 1, fecha: datos.fecha, salt: b64(k.salt), iv: b64(iv) }) + '\n');
    return cpFlujo(new TextEncoder().encode(JSON.stringify(datos)), CompressionStream, 'gzip').then(function (z) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: cab }, k.key, z); })
      .then(function (c) { return new Blob([cab, c], { type: 'application/octet-stream' }); });
  }
  function cpAbrir(buf, clave) {   // clave: función que recibe la sal y devuelve la llave
    var u = new Uint8Array(buf), n = u.indexOf(10), h = null;
    try { h = JSON.parse(new TextDecoder().decode(u.slice(0, n))); } catch (e) {}
    if (n < 0 || !h || h.f !== 'JPD-COPIA' || h.v !== 1) return Promise.reject(new Error('Ese archivo no es una copia del portal.'));
    return Promise.resolve(clave(un64(h.salt))).then(function (key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(h.iv), additionalData: u.slice(0, n + 1) }, key, u.slice(n + 1)); })
      .catch(function () { throw new Error('La contraseña no es correcta o el archivo está dañado.'); })
      .then(function (z) { return cpFlujo(z, DecompressionStream, 'gzip'); }).then(function (j) { return JSON.parse(new TextDecoder().decode(j)); });
  }
  function cpDatos() {
    var d = { fecha: new Date().toISOString(), por: ME.correo, tablas: {} };
    return rpc('copia_resumen').then(function (l) {
      return l.reduce(function (p, x) {
        var paso = x.t === 'perfil_fotos' ? 25 : 1000; d.tablas[x.t] = [];
        function sigue() { return rpc('copia_leer', { p_tabla: x.t, p_desde: d.tablas[x.t].length, p_n: paso }).then(function (f) { d.tablas[x.t] = d.tablas[x.t].concat(f); if (f.length === paso) return sigue(); }); }
        return p.then(sigue).then(function () { if (d.tablas[x.t].length < x.n) throw new Error('La copia quedó incompleta (' + (CP_N[x.t] || x.t) + '). Inténtalo de nuevo.'); });
      }, Promise.resolve());
    }).then(function () { return d; });
  }
  function cpNombre(f) { var d = new Date(f), z = function (n) { return ('0' + n).slice(-2); }; return 'Copia portal JPD ' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + z(d.getMinutes()) + '.jpdcopia'; }
  function cpHecha(fecha) { return SB.from('config').upsert({ clave: 'registros_copia', valor: { fecha: fecha, por: ME.nombre } }).then(function (x) { if (x.error) throw x.error; return log('copia de seguridad guardada'); }); }
  /* Guarda en la carpeta elegida, vuelve a abrir el archivo para comprobarlo y conserva las últimas 12 */
  function cpGuardar(c) {
    if (CP.busy) return Promise.resolve();
    CP.busy = true; CP.msg = ''; cpPanel(); var datos, nom;
    return cpDatos().then(function (d) { datos = d; nom = cpNombre(d.fecha); return cpCifrar(d, c); })
      .then(function (bl) { return c.h.getFileHandle(nom, { create: true }).then(function (fh) { return fh.createWritable().then(function (w) { return w.write(bl).then(function () { return w.close(); }); }).then(function () { return fh.getFile(); }); }); })
      .then(function (f) { return f.arrayBuffer(); }).then(function (b) { return cpAbrir(b, function () { return c.key; }); })
      .then(function (v) { if (JSON.stringify(v) !== JSON.stringify(datos)) throw new Error('La copia no coincide con los datos. Inténtalo de nuevo.'); return cpLimpiar(c.h); })
      .then(function () { c.fecha = datos.fecha; c.nom = nom; return cpPut(c); }).then(function () { return cpHecha(datos.fecha); })
      .then(function () { CP.busy = false; toast('Copia de seguridad guardada y comprobada'); cpPanel(); })
      .catch(function (e) { CP.busy = false; CP.msg = e.name === 'NotFoundError' ? 'No se encontró la carpeta. Vuelve a elegirla.' : e.message || 'No se pudo guardar la copia.'; cpPanel(); toast('No se pudo guardar la copia de seguridad: ' + CP.msg, true); });
  }
  function cpLimpiar(h) {
    var l = [], it = h.values();
    function sig() { return it.next().then(function (x) { if (x.done) return; if (x.value.kind === 'file' && /^Copia portal JPD \d{4}-\d\d-\d\d \d{4}\.jpdcopia$/.test(x.value.name)) l.push(x.value.name); return sig(); }); }
    return sig().then(function () { return l.sort().slice(0, -CP_MAX).reduce(function (p, n) { return p.then(function () { return h.removeEntry(n); }); }, Promise.resolve()); }).catch(function () {});
  }
  function cpVieja(f) { return !f || Date.now() - new Date(f).getTime() > CP_DIAS * 86400000; }
  function cpAuto() {
    function mira() {
      if (!ME || ME.rol !== 'admin' || CP.busy) return;
      cpGet().then(function (c) { if (!c || !cpVieja(c.fecha)) return; return c.h.queryPermission({ mode: 'readwrite' }).then(function (st) { if (st === 'granted') return cpGuardar(c); }); }).catch(function () {});
    }
    setTimeout(mira, 20000); if (!CP.timer) CP.timer = setInterval(mira, 3600000);
  }
  function cpNueva(h) {   // contraseña de las copias; la escribe solo el administrador
    var d = modal('<h3>Contraseña de las copias</h3><p>Cada copia se guarda cifrada. Sin esta contraseña nadie podrá abrirla, ni siquiera tú.</p><div class="jp-adv" role="note"><b>Anótala en un lugar seguro</b><p>No se guarda en el portal ni se puede recuperar. Usa una distinta de la que usas para entrar.</p></div>' +
      '<label>Contraseña (12 caracteres o más)<input name="a" type="password" autocomplete="new-password" minlength="12" required></label><label>Repítela<input name="b" type="password" autocomplete="new-password" required></label><label class="jp-check"><input type="checkbox" required> Ya la anoté en un lugar seguro</label><p class="jp-msg" role="alert"></p>', function (d) {
      var f = $('form', d), out = $('.jp-msg', d), salt = crypto.getRandomValues(new Uint8Array(16));
      if (f.a.value.length < 12) { out.textContent = 'Usa 12 caracteres o más.'; return; }
      if (f.a.value !== f.b.value) { out.textContent = 'Las dos contraseñas no coinciden.'; return; }
      busy($('[type=submit]', d), true, 'Preparando…');
      cpClave(f.a.value, salt).then(function (key) {
        var c = { h: h, key: key, salt: salt, fecha: '' }; d.close();
        if (h) return cpPut(c).then(function () { return cpGuardar(c); });
        CP.busy = true; cpPanel();
        return cpDatos().then(function (x) { return cpCifrar(x, c).then(function (bl) { var a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = cpNombre(x.fecha); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); return cpHecha(x.fecha); }); })
          .then(function () { CP.busy = false; cpPanel(); toast('Copia descargada. Guárdala en un lugar seguro.'); });
      }).catch(function (e) { CP.busy = false; cpPanel(); fail(e); });
    }, h ? 'Guardar y hacer la primera copia' : 'Descargar copia');
    return d;
  }
  function cpElegir() {
    if (!window.showDirectoryPicker) return cpNueva(null);
    window.showDirectoryPicker({ id: 'copias', mode: 'readwrite' }).then(function (h) {
      return dirGet().catch(function () { return null; }).then(function (r) {
        return (r && r.h ? r.h.isSameEntry(h).then(function (y) { return y || r.h.resolve(h); }) : Promise.resolve(false)).then(function (dentro) {
          if (dentro) { toast('Esa carpeta es la del Registro Digital y la comparte todo el equipo. Elige una carpeta solo tuya.', true); return; }
          cpNueva(h);
        });
      });
    }).catch(function (e) { if (e.name !== 'AbortError') fail(e); });
  }
  function cpRestaurar() {
    pickFiles('.jpdcopia').then(function (fs) {
      if (!fs.length) return;
      modal('<h3>Comprobar una copia</h3><p class="jp-small">' + esc(fs[0].name) + '</p><label>Contraseña de las copias<input name="p" type="password" autocomplete="off" required></label><p class="jp-msg" role="alert"></p>', function (d) {
        var b = $('[type=submit]', d), pw = $('form', d).p.value; busy(b, true, 'Abriendo…');
        fs[0].arrayBuffer().then(function (buf) { return cpAbrir(buf, function (salt) { return cpClave(pw, salt); }); })
          .then(function (x) { return rpc('copia_resumen').then(function (l) { d.close(); cpComparar(x, l); }); })
          .catch(function (e) { busy(b, false); $('.jp-msg', d).textContent = e.message; });
      }, 'Abrir');
    }).catch(fail);
  }
  function cpComparar(x, l) {
    modal('<h3>Copia del ' + esc(fecha(x.fecha)) + '</h3><p>La copia está completa y se puede abrir.</p><div class="jp-scroll"><table class="jp-t"><thead><tr><th>Datos</th><th>En la copia</th><th>Ahora</th></tr></thead><tbody>' + l.map(function (t) { return '<tr><th scope="row">' + esc(CP_N[t.t] || t.t) + '</th><td>' + (x.tablas[t.t] || []).length + '</td><td>' + t.n + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="jp-adv" role="note"><b>Recuperar lo que falte</b><ul><li>Agrega solo lo que se borró. No cambia ni elimina nada de lo actual.</li><li>También vuelve lo que quitaste a propósito después de esa fecha, como un usuario.</li></ul></div><label class="jp-check"><input type="checkbox" required> Entiendo y quiero recuperar lo que falte</label><p class="jp-msg" role="status"></p>', function (d) {
      var b = $('[type=submit]', d), si = 0, no = 0; busy(b, true, 'Recuperando…');
      l.reduce(function (p, t) {
        var f = x.tablas[t.t] || [], paso = t.t === 'perfil_fotos' ? 25 : 500, trozos = []; for (var i = 0; i < f.length; i += paso) trozos.push(f.slice(i, i + paso));
        return trozos.reduce(function (q, z) { return q.then(function () { $('.jp-msg', d).textContent = (CP_N[t.t] || t.t) + '…'; return rpc('copia_recuperar', { p_tabla: t.t, p_filas: z }); }).then(function (r) { si += r.agregadas; no += r.omitidas; }); }, p);
      }, Promise.resolve()).then(function () { log('datos recuperados de una copia', si + ' agregados, ' + no + ' omitidos'); d.close(); toast(si ? (si === 1 ? 'Se recuperó 1 registro' : 'Se recuperaron ' + si + ' registros') + (no ? '; ' + no + ' no se pudieron' : '') : no ? 'No se agregó nada; ' + no + ' registros no se pudieron recuperar' : 'No faltaba nada', !si && !!no); })
        .catch(function (e) { busy(b, false); $('.jp-msg', d).textContent = 'Se detuvo: ' + (e.message || e) + '. Puedes repetirlo sin riesgo.'; });
    }, 'Recuperar');
  }
  function cpPanel() {
    var el = $('#cp-box'); if (!el) return;
    Promise.all([SB.from('config').select('valor').eq('clave', 'registros_copia').maybeSingle(), cpGet().catch(function () { return null; })]).then(function (rs) {
      var u = rs[0].data && rs[0].data.valor, c = rs[1];
      return (c ? c.h.queryPermission({ mode: 'readwrite' }) : Promise.resolve('')).then(function (st) {
        var vieja = cpVieja(u && u.fecha), txt = u ? 'Última copia: ' + esc(fecha(u.fecha)) + (u.por ? ', por ' + esc(u.por) : '') + '.' : 'Todavía no hay ninguna copia de seguridad.', bt;
        if (!c) { txt += window.showDirectoryPicker ? ' Elige una carpeta solo tuya, por ejemplo en tu OneDrive personal, y el portal guardará allí una copia cifrada cada semana cuando entres desde esta computadora.' : ' En este navegador puedes descargarla. Para que sea automática, entra desde Chrome o Edge en una computadora.'; bt = '<button class="btn" type="button" data-c="new">' + (window.showDirectoryPicker ? 'Elegir carpeta' : 'Descargar copia') + '</button>'; }
        else if (st !== 'granted') { txt += ' La carpeta «' + esc(c.h.name) + '» necesita permiso. Elige «Permitir en cada visita» para que sea automática.'; bt = '<button class="btn" type="button" data-c="ok">Dar permiso y copiar</button>'; }
        else { txt += ' Se guarda sola cada semana en «' + esc(c.h.name) + '» cuando entras desde esta computadora. Se conservan las últimas ' + CP_MAX + '.'; bt = '<button class="btn" type="button" data-c="now">Hacer copia ahora</button>'; }
        el.className = 'jp-card' + (vieja ? ' jp-adv' : '');
        el.innerHTML = '<h3>Copia de seguridad</h3><p class="jp-small">' + txt + '</p>' + (CP.msg ? '<p class="jp-small"><b>' + esc(CP.msg) + '</b></p>' : '') + '<div class="jp-actions">' + bt + (el.dataset.full ? '<button class="btn ghost-d" type="button" data-c="ver">Comprobar o recuperar</button>' + (c ? '<button class="btn ghost-d" type="button" data-c="new">Cambiar carpeta o contraseña</button>' : '') : '') + '</div>' +
          (el.dataset.full ? '<p class="jp-small">Incluye usuarios, notas, configuración y mensajes generales. No incluye contraseñas, visitas ni conversaciones privadas entre otras personas.</p>' : '');
        $$('button', el).forEach(function (b) {
          if (CP.busy) { b.disabled = true; if (/now|ok/.test(b.dataset.c)) b.textContent = 'Guardando copia…'; }
          b.addEventListener('click', function () {
            var a = b.dataset.c;
            if (a === 'new') cpElegir(); else if (a === 'ver') cpRestaurar(); else if (a === 'now') cpGuardar(c);
            else c.h.requestPermission({ mode: 'readwrite' }).then(function (s2) { if (s2 === 'granted') return cpGuardar(c); cpPanel(); }).catch(fail);
          });
        });
      });
    }).catch(function (e) { console.warn('copias', e); });
  }

  /* ---------- cumpleaños (lista privada) ---------- */
  var MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  function viewCumples() {
    SB.from('cumpleanos').select('*').order('mes').order('dia').order('nombre').then(function (r) {
      if (r.error) throw r.error; var l = r.data;
      var b = body('<div class="jp-actions"><button class="btn" type="button" id="cu-add">Agregar cumpleaños</button><span class="jp-small">' + l.length + (l.length === 1 ? ' persona' : ' personas') + '</span></div>' + (l.length ? '<div class="jp-scroll"><table class="jp-t"><thead><tr><th>Fecha</th><th>Nombre</th><th>Cargo</th><th></th></tr></thead><tbody>' +
        l.map(function (c) { return '<tr><td>' + c.dia + ' de ' + MES[c.mes - 1].toLowerCase() + '</td><th scope="row">' + esc(c.nombre) + '</th><td>' + esc(c.cargo || '') + '</td><td class="jp-row-act"><button type="button" class="link" data-ed="' + esc(c.id) + '">Editar</button><button type="button" class="link danger" data-qu="' + esc(c.id) + '">Quitar</button></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="jp-empty">Todavía no hay cumpleaños.</p>'));
      $('#cu-add').addEventListener('click', function () { form(null); });
      b.querySelectorAll('[data-ed],[data-qu]').forEach(function (x) {
        x.addEventListener('click', function () {
          var c = l.filter(function (y) { return y.id === (x.dataset.ed || x.dataset.qu); })[0];
          if (x.dataset.ed) return form(c);
          modal('<h3>Quitar cumpleaños</h3><p>Se quitará a <b>' + esc(c.nombre) + '</b> de la lista y no se publicará su felicitación.</p>', function (d) {
            SB.from('cumpleanos').delete().eq('id', c.id).then(function (q) { if (q.error) throw q.error; log('cumpleaños quitado', c.nombre); d.close(); toast('Quitado'); viewCumples(); }).catch(fail);
          }, 'Sí, quitar');
        });
      });
      function form(c) {
        var n = c || { nombre: '', cargo: '', mes: new Date().getMonth() + 1, dia: new Date().getDate(), mensaje: '' };
        modal('<h3>' + (c ? 'Editar' : 'Agregar') + ' cumpleaños</h3><label>Nombre, igual que en «Equipo»<input name="nombre" required minlength="3" maxlength="120" value="' + esc(n.nombre) + '"></label><label>Cargo o área<input name="cargo" maxlength="120" value="' + esc(n.cargo || '') + '"></label>' +
          '<label>Día<input name="dia" type="number" min="1" max="31" required value="' + n.dia + '"></label><label>Mes<select name="mes">' + MES.map(function (m, i) { return '<option value="' + (i + 1) + '"' + (n.mes === i + 1 ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></label>' +
          '<label>Mensaje (opcional)<textarea name="mensaje" rows="2" maxlength="400">' + esc(n.mensaje || '') + '</textarea></label><p class="jp-msg" role="alert"></p>', function (d) {
          var f = $('form', d), row = { nombre: f.nombre.value.trim(), cargo: f.cargo.value.trim() || null, dia: +f.dia.value, mes: +f.mes.value, mensaje: f.mensaje.value.trim() || null };
          if (row.dia > new Date(2024, row.mes, 0).getDate()) { $('.jp-msg', d).textContent = 'Ese día no existe en ' + MES[row.mes - 1].toLowerCase() + '.'; return; }
          (c ? SB.from('cumpleanos').update(row).eq('id', c.id) : SB.from('cumpleanos').insert(row)).then(function (q) { if (q.error) throw q.error; log(c ? 'cumpleaños editado' : 'cumpleaños agregado', row.nombre); d.close(); toast('Guardado'); viewCumples(); }).catch(fail);
        });
      }
    }).catch(fail);
  }

  /* ---------- accesos directos del administrador ---------- */
  var SITIO = [['tema', 'Personalización', 'Diseño, portada y asistente'], ['news', 'Noticias', 'Publicar y editar noticias'], ['events', 'Agenda', 'Próximas actividades'], ['calendar', 'Calendario escolar', 'Fechas del año escolar'], ['albums', 'Álbumes', 'Fotos de la galería'], ['videos', 'Videos', 'Videos de otras plataformas'], ['honors', 'Cuadro de honor', 'Reconocimientos por período'], ['testimonials', 'Testimonios', 'Familias, estudiantes y egresados'], ['phrases', 'Frase del día', 'Agregar frases propias'], ['docs', 'Recursos', 'Documentos y archivos'], ['programs', 'Oferta académica', 'Programas del centro'], ['staff', 'Equipo', 'Personal del centro'], ['faq', 'Preguntas frecuentes', 'Dudas de las familias'], ['admissions', 'Inscripciones', 'Pasos y requisitos'], ['links', 'Enlaces de interés', 'Sitios recomendados'], ['site', 'Datos del centro', 'Contacto, historia y avisos']];
  var PLAT = { cumples: 'Felicitaciones del personal', usuarios: 'Cuentas, roles y enlaces', solicitudes: 'Aprobar o rechazar accesos', estudiantes: 'Listados y registros', consulta: 'Calificaciones por sección', tutores: 'Familias vinculadas', mensajes: 'Escribir a los miembros', chat: 'Conversación del personal', visitas: 'Estadísticas del portal', config: 'Ajustes de acceso', bitacora: 'Registro de actividad', perfil: 'Tu foto y contraseña' };
  function viewHome() {
    var b = body('<div id="cp-box" class="jp-card"></div><section class="jp-dir"><h3>Contenido del sitio</h3><p class="jp-small">Se abre en el panel de contenido, que pide tu llave de GitHub si no la has guardado en este dispositivo.</p><div class="jp-tiles">' +
      SITIO.map(function (x) { return '<a class="jp-tile" href="../admin/#' + x[0] + '" target="jpd-admin">' + ico(x[0]) + '<b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></a>'; }).join('') +
      '</div></section><section class="jp-dir"><h3>Plataforma</h3><div class="jp-tiles">' +
      VIEWS.admin.filter(function (x) { return PLAT[x[0]]; }).map(function (x) { return '<button type="button" class="jp-tile" data-go="' + x[0] + '">' + ico(x[0]) + '<b>' + esc(x[1]) + '</b><small>' + esc(PLAT[x[0]]) + '</small></button>'; }).join('') + '</div></section>');
    $$('[data-go]', b).forEach(function (x) { x.addEventListener('click', function () { go(x.dataset.go); }); });
    cpPanel();
  }

  /* ---------- navegación por rol ---------- */
  var VIEWS = {
    admin: [['inicio', 'Administrar portal', viewHome], ['usuarios', 'Usuarios', viewUsers], ['solicitudes', 'Solicitudes', viewRequests], ['estudiantes', 'Estudiantes y notas', viewStudentsAdmin], ['consulta', 'Consultar notas', viewSections], ['tutores', 'Padres y tutores', viewTutors], ['mensajes', 'Mensajes', viewMessages], ['chat', 'Sala docente', viewChat], ['cumples', 'Cumpleaños', viewCumples], ['visitas', 'Visitas', viewVisits], ['config', 'Configuración', viewConfig], ['bitacora', 'Bitácora', viewLog], ['perfil', 'Mi perfil', viewProfile]],
    directivo: [['consulta', 'Calificaciones', viewSections], ['mensajes', 'Mensajes', viewMessages], ['chat', 'Sala docente', viewChat], ['perfil', 'Mi perfil', viewProfile]],
    administrativo: [['consulta', 'Calificaciones', viewSections], ['mensajes', 'Mensajes', viewMessages], ['chat', 'Sala docente', viewChat], ['perfil', 'Mi perfil', viewProfile]],
    docente: [['consulta', 'Mis secciones', viewSections], ['mensajes', 'Mensajes', viewMessages], ['chat', 'Sala docente', viewChat], ['perfil', 'Mi perfil', viewProfile]],
    estudiante: [['mias', 'Mis calificaciones', viewMine], ['mensajes', 'Mensajes', viewMessages], ['perfil', 'Mi perfil', viewProfile]],
    tutor: [['mias', 'Calificaciones', viewMine], ['mensajes', 'Mensajes', viewMessages], ['perfil', 'Mi perfil', viewProfile]]
  };
  /* Ayuda breve de cada sección: [para qué sirve, pasos] */
  var AYUDA = {
    inicio: ['Desde aquí administras el sitio público y la plataforma privada.', ['«Contenido del sitio» cambia lo que ve el público: noticias, fotos, calendario.', '«Plataforma» maneja cuentas, notas y mensajes. Solo la ve quien inicia sesión.', '«Actualizar notas» trae los cambios de los Excel de OneDrive. Úsalo en la computadora que tiene la carpeta conectada.']],
    usuarios: ['Aquí decides quién puede entrar y con qué rol.', ['«Agregar usuario» crea la cuenta con su rol y secciones.', 'Marca a la persona y pulsa «Habilitar»: sin esto no puede entrar.', '«Enviar enlace de acceso» le manda un correo para entrar.', '«Deshabilitar» le quita el acceso sin borrar su cuenta.']],
    solicitudes: ['Personas que pidieron entrar a la plataforma.', ['Comprueba el nombre, el correo y el rol antes de aprobar.', 'Si no reconoces a la persona, recházala o confirma primero con el centro.']],
    estudiantes: ['Aquí se cargan los listados y las notas del Registro Digital.', ['Con la carpeta conectada, basta con pulsar «Actualizar notas».', 'Sin la carpeta, descarga el ZIP de OneDrive y arrástralo aquí.', 'Las notas se corrigen siempre en el Excel, no en el portal.']],
    consulta: ['Consulta las notas y el estado de cada estudiante.', ['Elige la sección y pulsa el nombre del estudiante para ver sus notas.', 'El guion (—) significa que la nota aún no se ha publicado; no es un cero.', 'Las notas se escriben en el Excel de OneDrive, no en el portal. Ábrelo con «Abrir registro».', '«Ya lo corregí» se pulsa después de arreglar el error en el Excel. Si el error sigue, el aviso vuelve a aparecer.', '«Marcar como retirado» es solo para quien dejó de asistir al centro. Si regresa, pulsa «Reactivar».', 'Cada cambio de estado lo valida el coordinador de la sección o la administración. «Por validar» indica que falta esa revisión.', 'El filtro «Posibles retirados» muestra estudiantes sin ninguna nota. Es una sugerencia: confirma cada caso.']],
    mias: ['Aquí ves las calificaciones publicadas por los docentes.', ['P1 a P4 son los cuatro períodos del año escolar.', 'El guion (—) significa que la nota aún no se ha publicado; no es un cero.', 'Si ves un error, comunícate con el docente o con la secretaría del centro.']],
    tutores: ['Aquí vinculas a cada familia con su estudiante.', ['Comprueba bien el nombre y la sección: el tutor verá las calificaciones de ese estudiante.', 'Después, habilita su cuenta en «Usuarios» y envíale el enlace.']],
    mensajes: ['Mensajes internos de la plataforma.', ['Pulsa un mensaje de la lista para leerlo.', 'Antes de enviar, revisa a quién va dirigido.']],
    chat: ['Conversación privada del personal del centro.', ['Elige a la izquierda con quién hablar y comprueba el nombre arriba antes de escribir.', 'Enter envía el mensaje; Mayús + Enter baja de línea.', 'Los estudiantes y las familias no ven esta sala.']],
    cumples: ['La lista es privada: solo la ven los administradores.', ['El día del cumpleaños, el portal publica la felicitación con nombre, cargo y foto. Al día siguiente desaparece.', 'La foto se toma de «Equipo», buscando el mismo nombre.', 'Si agregas a alguien que cumple hoy, su felicitación sale con la próxima publicación del portal.', 'Pide permiso a la persona antes de agregarla.']],
    visitas: ['Cuántas personas visitan el portal y qué páginas ven.', ['Solo los administradores ven estos datos.']],
    config: ['Ajustes generales de acceso, copias de seguridad y del Registro Digital.', ['«Copia de seguridad» guarda los datos cifrados en tu computadora. Compruébala de vez en cuando con «Comprobar o recuperar».', 'Los cambios afectan a todos los usuarios. Lee la explicación de cada opción antes de cambiarla.']],
    bitacora: ['Historial de lo que se ha hecho en la plataforma.', ['Muestra quién hizo cada cambio y cuándo, incluidos los estudiantes marcados como retirados.']],
    perfil: ['Tus datos, tu foto y tu contraseña.', ['Usa una contraseña que solo tú conozcas y no la compartas.', 'En una computadora compartida, pulsa «Cerrar sesión» al terminar.']]
  };
  function ayuda() {
    var el = $('#jp-ayuda'), a = AYUDA[VIEW]; if (!el) return;
    el.innerHTML = a ? '<details class="jp-ay"><summary><span>' + ico('bulb') + esc(a[0]) + '</span> <b>¿Cómo se usa?</b></summary><ul>' + a[1].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>' : '';
  }
  function go(v) {
    var list = VIEWS[ME.rol] || []; var it = list.filter(function (x) { return x[0] === v; })[0] || list[0];
    VIEW = it[0]; try { sessionStorage.setItem('jpd-view', VIEW); } catch (e) {}
    $$('.jp-tabs button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.v === VIEW ? 'true' : 'false'); });
    body('<p class="jp-load">Cargando…</p>'); nagPaint(); ayuda(); progreso(); avisos(); it[2]();
  }
  /* ---------- verificación en dos pasos (obligatoria para administradores) ---------- */
  function mfaCheck(code, id) {
    return (id ? Promise.resolve(id) : SB.auth.mfa.listFactors().then(function (r) { if (r.error) throw r.error; return ((r.data.totp || [])[0] || {}).id; })).then(function (f) {
      return SB.auth.mfa.challengeAndVerify({ factorId: f, code: String(code).replace(/\D/g, '') });
    }).then(function (r) { if (r.error) throw { message: /rate|too many/i.test(r.error.message) ? 'Demasiados intentos. Espera un minuto.' : 'El código no es correcto. Espera a que cambie en la aplicación y escribe el nuevo.' }; return {}; });
  }
  function mfaGate() {
    return SB.auth.mfa.getAuthenticatorAssuranceLevel().then(function (r) {
      if (r.error) throw r.error;
      if (r.data.currentLevel === 'aal2') return;
      if (r.data.nextLevel === 'aal2') return mfaScreen(null);
      return SB.auth.mfa.listFactors().then(function (l) {   // quita intentos de activación que quedaron a medias
        if (l.error) throw l.error;
        return Promise.all((l.data.all || []).filter(function (f) { return f.status !== 'verified'; }).map(function (f) { return SB.auth.mfa.unenroll({ factorId: f.id }); }));
      }).then(function () { return SB.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Portal JPD', issuer: 'Portal JPD' }); })
        .then(function (e) { if (e.error) throw e.error; return mfaScreen(e.data); });
    });
  }
  function mfaScreen(nuevo) {
    return new Promise(function (ok) {
      root.innerHTML = '<div class="jp-login"><div class="jp-login-card"><h2>' + (nuevo ? 'Protege tu cuenta de administrador' : 'Verificación en dos pasos') + '</h2>' +
        (nuevo ? '<p>1. Instala en tu teléfono Google Authenticator o Microsoft Authenticator.</p><p>2. Escanea este código con la aplicación:</p><p><img alt="Código QR para la aplicación de autenticación" width="190" height="190" src="' + esc(nuevo.totp.qr_code) + '"></p>' +
          '<details><summary>No puedo escanearlo</summary><p class="jp-small">Escribe esta clave en la aplicación. No la compartas:</p><p><code style="word-break:break-all">' + esc(nuevo.totp.secret) + '</code></p></details><p>3. Escribe el código de 6 números que aparece.</p>'
          : '<p>Abre tu aplicación de autenticación y escribe el código de 6 números de «Portal JPD».</p>') +
        '<form id="mf" novalidate><label for="mf-c">Código</label><input id="mf-c" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required><button class="btn" type="submit">' + (nuevo ? 'Activar y entrar' : 'Entrar') + '</button></form>' +
        '<p class="jp-msg" role="status"></p><p class="jp-right"><button type="button" class="link" id="mf-x">Cerrar sesión</button></p></div></div>';
      $('#mf-c').focus();
      $('#mf-x').addEventListener('click', function () { SB.auth.signOut({ scope: 'local' }).then(function () { renderLogin(); }); });
      $('#mf').addEventListener('submit', function (e) {
        e.preventDefault(); var b = $('#mf [type=submit]'), out = $('.jp-msg'), c = $('#mf-c').value.replace(/\D/g, '');
        if (c.length !== 6) { out.textContent = 'El código tiene 6 números.'; return; }
        busy(b, true, 'Verificando…'); out.textContent = '';
        mfaCheck(c, nuevo && nuevo.id).then(function () { ok(); }).catch(function (x) { busy(b, false); out.textContent = authMsg(x); $('#mf-c').select(); });
      });
    });
  }

  /* ---------- cierre por inactividad (equipos compartidos del centro) ---------- */
  var ACT = 0, IDLE = 0;
  function limite(rol) { return (rol === 'admin' ? 4 : 2) * 3600000; }
  function ultima() { try { return +localStorage.getItem('jpd-act') || 0; } catch (e) { return 0; } }
  function activo() { var n = Date.now(); if (ME && n - ACT > 30000) { ACT = n; try { localStorage.setItem('jpd-act', n); } catch (e) {} } }
  function vencida(rol) { var u = Math.max(ultima(), ACT); return !!u && Date.now() - u > limite(rol); }
  function porInactividad() { return SB.auth.signOut({ scope: 'local' }).then(function () { try { localStorage.removeItem('jpd-act'); } catch (e) {} ACT = 0; renderLogin('Cerramos tu sesión por inactividad, para proteger tus datos. Vuelve a entrar.'); }); }
  function vigilar() {
    if (IDLE) return;
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (t) { document.addEventListener(t, function () { if (ME && !vencida(ME.rol)) activo(); }, { passive: true, capture: true }); });
    IDLE = setInterval(function () { if (ME && vencida(ME.rol)) porInactividad(); }, 60000);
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
      AMR = readAmr(session);
      if (AMR === 'password' && !r.data.tiene_clave) {
        SB.auth.signOut({ scope: 'local' }).then(function () { renderLogin('Esa contraseña ya no es válida: la administración la restableció. Entra con el enlace que llegó a tu correo o pide un código.'); });
        return;
      }
      var nueva = Date.now() - new Date(session.user.last_sign_in_at || 0).getTime() < 300000;
      if (!nueva && vencida(r.data.rol)) return porInactividad();
      return (r.data.rol === 'admin' ? mfaGate() : Promise.resolve()).then(function () { entrar(r.data); });
    }).catch(function (e) { fail(e); started = false; renderLogin('No se pudo completar la entrada. Inténtalo de nuevo.'); });
  }
  function entrar(p) {
      ME = p; ACT = 0; activo(); vigilar();
      try { if (!sessionStorage.getItem('jpd-in')) { sessionStorage.setItem('jpd-in', '1'); log('inicio de sesión'); rpc('marcar_entrada').catch(function () {}); } } catch (e) {}
      if (location.hash.indexOf('access_token') > -1) history.replaceState(null, '', location.pathname);
      var list = VIEWS[ME.rol] || [];
      var saved = ''; try { saved = sessionStorage.getItem('jpd-view') || ''; } catch (e) {}
      VIEW = (list.filter(function (x) { return x[0] === saved; })[0] || list[0] || [''])[0];
      shell('Hola, ' + ME.nombre.split(' ')[0], ME.rol === 'admin' ? 'Panel de administración de la plataforma' : (ME.area || 'Plataforma JPD Digital'), list.length > 1 ? list.map(function (x) { return [x[0], x[1]]; }) : null);
      if (ME.rol === 'admin') { dirSync(); dirAuto(); cpAuto(); }
      try { if (ME.rol === 'admin') localStorage.setItem('jpd-novis', '1'); } catch (e) {}
      go(VIEW); startLive(); loadMinis(); if (ME.clave_pendiente) passModal();
  }

  var started = false;
  SB.auth.onAuthStateChange(function (ev, session) {
    if (session && !started) { started = true; start(session); }
    if (ev === 'SIGNED_OUT') { stopLive(); started = false; ME = null; AV = null; MINIS = {}; document.title = document.title.replace(/^\(\d+\) /, ''); try { sessionStorage.removeItem('jpd-in'); } catch (e) {} }
  });
  var TH = (location.hash.match(/^#t=([\w-]{20,200})$/) || [])[1];
  SB.auth.getSession().then(function (r) {
    if (TH && !r.data.session) { linkStep(TH); return; }
    if (TH) history.replaceState(null, '', location.pathname);
    if (r.data.session) { if (!started) { started = true; start(r.data.session); } }
    else if (/error_description=/.test(location.hash)) renderLogin('El enlace ya no es válido o venció. Pide uno nuevo.');
    else renderLogin();
  });
})();
