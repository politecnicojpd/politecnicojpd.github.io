/* Politécnico Juan Pablo Duarte y Díez — comportamiento del portal */
(function () {
  'use strict';
  var BASE = document.body.getAttribute('data-base') || '/';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2800);
  }
  var lastFocus = null;
  function openDlg(el) { lastFocus = document.activeElement; el.hidden = false; document.documentElement.style.overflow = 'hidden'; }
  function closeDlg(el) { el.hidden = true; document.documentElement.style.overflow = ''; if (lastFocus && lastFocus.focus) lastFocus.focus(); }

  /* menú */
  var nav = $('#nav'), mb = $('[data-menu]');
  if (mb && nav) {
    mb.addEventListener('click', function () {
      var open = nav.classList.toggle('open'); mb.setAttribute('aria-expanded', open);
      mb.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) { nav.classList.remove('open'); mb.setAttribute('aria-expanded', 'false'); } });
  }

  /* accesibilidad */
  var pref = {}; try { pref = JSON.parse(localStorage.getItem('jpd-a11y') || '{}'); } catch (e) {}
  var a11y = $('.a11y'), ab = $('[data-a11y]');
  function syncA11y() {
    document.documentElement.classList.toggle('big', !!pref.big);
    document.documentElement.classList.toggle('hc', !!pref.hc);
    var b = $('[data-big]'), h = $('[data-hc]');
    if (b) b.setAttribute('aria-pressed', !!pref.big);
    if (h) h.setAttribute('aria-pressed', !!pref.hc);
    try { localStorage.setItem('jpd-a11y', JSON.stringify(pref)); } catch (e) {}
  }
  if (ab && a11y) {
    ab.addEventListener('click', function () { a11y.hidden = !a11y.hidden; ab.setAttribute('aria-expanded', !a11y.hidden); });
    $('[data-big]').addEventListener('click', function () { pref.big = !pref.big; syncA11y(); });
    $('[data-hc]').addEventListener('click', function () { pref.hc = !pref.hc; syncA11y(); });
    syncA11y();
  }

  /* portada con fotos que rotan */
  var slidesEl = $('.slides');
  if (slidesEl) {
    var slides = $$('.slide', slidesEl), dots = $$('.dots button'), capEl = $('.cap-t'), caps = [];
    try { caps = JSON.parse(slidesEl.getAttribute('data-caps') || '[]'); } catch (e) {}
    var cur = 0, timer = null, reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /* cada foto espera en <template> hasta poco antes de su turno, para no cargarlas todas al abrir */
    var prep = function (i) {
      var s = slides[(i + slides.length) % slides.length], t = s && s.querySelector('template');
      if (t) s.replaceChild(t.content, t);
    };
    var go = function (i) {
      if (!slides.length) return;
      prep(i); prep(i + 1);
      slides[cur].classList.remove('on'); if (dots[cur]) dots[cur].removeAttribute('aria-current');
      cur = (i + slides.length) % slides.length;
      slides[cur].classList.add('on'); if (dots[cur]) dots[cur].setAttribute('aria-current', 'true');
      if (capEl) capEl.textContent = caps[cur] || '';
    };
    var play = function () { if (reduce || slides.length < 2) return; clearInterval(timer); timer = setInterval(function () { go(cur + 1); }, 6500); };
    if (document.readyState === 'complete') prep(1); else window.addEventListener('load', function () { prep(1); });
    dots.forEach(function (d, i) { ['pointerenter', 'focus'].forEach(function (ev) { d.addEventListener(ev, function () { prep(i); }); }); });
    dots.forEach(function (d, i) { d.addEventListener('click', function () { go(i); play(); }); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) clearInterval(timer); else play(); });
    play();
  }

  /* filtros por categoría */
  $$('.chips-f').forEach(function (bar) {
    var list = bar.closest('.wrap').querySelector('[data-filter]'), none = bar.closest('.wrap').querySelector('[data-none]');
    if (!list) return;
    function apply(f) {
      var shown = 0;
      $$('button', bar).forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-f') === f); });
      Array.prototype.forEach.call(list.children, function (c) { var ok = !f || c.getAttribute('data-cat') === f; c.hidden = !ok; if (ok) shown++; });
      if (none) none.hidden = shown > 0;
    }
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var f = b.getAttribute('data-f'); apply(f);
      var url = new URL(location.href); if (f) url.searchParams.set('cat', f); else url.searchParams.delete('cat');
      history.replaceState(null, '', url);
    });
    var q = new URLSearchParams(location.search).get('cat');
    if (q && $$('button', bar).some(function (b) { return b.getAttribute('data-f') === q; })) apply(q);
  });

  /* visor de fotos */
  var lb = $('#lb');
  if (lb) {
    var lbImg = $('img', lb), lbCap = $('figcaption', lb), list = [], li = 0;
    var show = function (i) {
      li = (i + list.length) % list.length; lbImg.src = list[li];
      lbCap.textContent = list.length > 1 ? (li + 1) + ' de ' + list.length : '';
      $('.lb-prev', lb).hidden = $('.lb-next', lb).hidden = list.length < 2;
    };
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-lb]'); if (!t) return;
      var holder = t.closest('[data-photos]');
      try { list = JSON.parse(holder.getAttribute('data-photos')); } catch (er) { list = [t.getAttribute('data-src') || t.src]; }
      if (!list.length) return;
      openDlg(lb); show(+t.getAttribute('data-i') || 0); $('.lb-x', lb).focus();
    });
    $('.lb-prev', lb).addEventListener('click', function () { show(li - 1); });
    $('.lb-next', lb).addEventListener('click', function () { show(li + 1); });
    $('.lb-x', lb).addEventListener('click', function () { closeDlg(lb); });
    lb.addEventListener('click', function (e) { if (e.target === lb || e.target.tagName === 'FIGURE') closeDlg(lb); });
    var sx = null;
    lb.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', function (e) { if (sx == null) return; var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(li + (dx < 0 ? 1 : -1)); sx = null; });
    document.addEventListener('keydown', function (e) {
      if (lb.hidden) return;
      if (e.key === 'Escape') closeDlg(lb); else if (e.key === 'ArrowRight') show(li + 1); else if (e.key === 'ArrowLeft') show(li - 1);
    });
  }

  /* búsqueda */
  var sDlg = $('#search');
  if (sDlg) {
    var input = $('input', sDlg), res = $('.search-res', sDlg), idx = null;
    var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    var run = function () {
      var q = norm(input.value).trim();
      if (!q) { res.innerHTML = ''; return; }
      var words = q.split(/\s+/);
      var hits = (idx || []).filter(function (it) { var h = norm(it.t + ' ' + it.s + ' ' + it.k); return words.every(function (w) { return h.indexOf(w) > -1; }); }).slice(0, 14);
      res.innerHTML = hits.length ? hits.map(function (h) {
        return '<li><a href="' + esc(h.u) + '"><b>' + esc(h.t) + '</b><small>' + esc(h.k) + (h.d ? ' · ' + esc(h.d) : '') + '</small></a></li>';
      }).join('') : '<li class="none">No encontramos resultados para «' + esc(input.value) + '».</li>';
    };
    var openS = function () {
      openDlg(sDlg); input.focus();
      if (!idx) fetch(BASE + 'search.json').then(function (r) { return r.json(); }).then(function (j) { idx = j; run(); }).catch(function () { idx = []; });
    };
    document.addEventListener('click', function (e) { if (e.target.closest('[data-search]')) openS(); });
    $('[data-close]', sDlg).addEventListener('click', function () { closeDlg(sDlg); });
    sDlg.addEventListener('click', function (e) { if (e.target === sDlg) closeDlg(sDlg); });
    input.addEventListener('input', run);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !sDlg.hidden) closeDlg(sDlg);
      if (e.key === '/' && sDlg.hidden && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); openS(); }
    });
  }

  /* copiar enlace */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]'); if (!b) return;
    var link = b.getAttribute('data-copy');
    if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) { navigator.share({ title: document.title, url: link }).catch(function () {}); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { toast('Enlace copiado'); }, function () { prompt('Copia este enlace:', link); });
  });

  /* calendario por meses */
  var calEl = $('.cal');
  if (calEl) {
    var data = []; try { data = JSON.parse(calEl.getAttribute('data-cal')); } catch (e) {}
    var MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    var pd = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var first = data.map(function (x) { return pd(x.d); }).filter(Boolean).sort(function (a, b) { return a - b; });
    var view = new Date(today.getFullYear(), today.getMonth(), 1);
    if (first.length && (view < new Date(first[0].getFullYear(), first[0].getMonth(), 1) || view > first[first.length - 1])) view = new Date(first[0].getFullYear(), first[0].getMonth(), 1);
    var grid = $('.cal-grid', calEl), title = $('.cal-top h2', calEl);
    var draw = function () {
      title.textContent = MES[view.getMonth()] + ' ' + view.getFullYear();
      var h = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map(function (d) { return '<div class="dow">' + d + '</div>'; }).join('');
      var start = new Date(view); start.setDate(1 - ((view.getDay() + 6) % 7));
      for (var i = 0; i < 42; i++) {
        var day = new Date(start); day.setDate(start.getDate() + i);
        if (i >= 35 && day.getMonth() !== view.getMonth()) break;
        var evs = data.filter(function (x) { var a = pd(x.d), b = pd(x.e) || a; return a && day >= a && day <= b; });
        var wk = day.getDay() === 0 || day.getDay() === 6;
        var cls = 'day' + (day.getMonth() !== view.getMonth() ? ' out' : '') + (+day === +today ? ' today' : '');
        h += '<div class="' + cls + '"' + (evs.length ? ' title="' + esc(evs.map(function (x) { return x.t; }).join(' · ')) + '"' : '') + '><span class="n">' + day.getDate() + '</span>' +
          evs.filter(function (x) { return !(wk && x.e && x.k === 'receso'); }).slice(0, 2).map(function (x) { return '<span class="ev k-' + esc(x.k) + '">' + esc(x.t) + '</span>'; }).join('') + '</div>';
      }
      grid.innerHTML = h;
    };
    $('[data-prev]', calEl).addEventListener('click', function () { view.setMonth(view.getMonth() - 1); draw(); });
    $('[data-next]', calEl).addEventListener('click', function () { view.setMonth(view.getMonth() + 1); draw(); });
    draw();
  }

  /* visor de recursos incrustados */
  function absUrl(u) { try { return new URL(u, location.href).href; } catch (e) { return u; } }
  function embed(u) {
    u = String(u || '').trim();
    var m = /<iframe[^>]+src=["']([^"']+)["']/i.exec(u);       // código de «Insertar» pegado tal cual
    if (m) return { src: m[1].replace(/&amp;/g, '&') };
    if (u && !/^https?:\/\//i.test(u)) u = absUrl(u);
    var local = u.indexOf(location.origin) === 0;
    if (/\.(mp4|webm|ogg|mov)($|\?)/i.test(u)) return { video: u };
    if (/\.(jpe?g|png|webp|gif)($|\?)/i.test(u)) return { image: u };
    if ((m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/i.exec(u))) return { src: 'https://www.youtube-nocookie.com/embed/' + m[1] + '?rel=0&autoplay=1', tall: /shorts\//i.test(u) };
    if ((m = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(u))) return { src: 'https://player.vimeo.com/video/' + m[1] + '?autoplay=1' };
    if (/facebook\.com\/.+\/(videos|reel|posts)\/|facebook\.com\/(watch|reel|share\/[rv])|fb\.watch\//i.test(u)) return { src: 'https://www.facebook.com/plugins/video.php?show_text=false&autoplay=1&href=' + encodeURIComponent(u), tall: /reel|share\/r/i.test(u) };
    if ((m = /tiktok\.com\/@[\w.-]+\/video\/(\d+)/i.exec(u))) return { src: 'https://www.tiktok.com/embed/v2/' + m[1], tall: true };
    if ((m = /instagram\.com\/(p|reel|tv)\/([\w-]+)/i.exec(u))) return { src: 'https://www.instagram.com/' + m[1] + '/' + m[2] + '/embed', tall: true };
    if ((m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{10,})/i.exec(u))) return { src: 'https://drive.google.com/file/d/' + m[1] + '/preview' };
    if ((m = /drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/i.exec(u))) return { src: 'https://drive.google.com/embeddedfolderview?id=' + m[1] + '#grid' };
    if ((m = /docs\.google\.com\/forms\/d\/e\/([\w-]{10,})/i.exec(u))) return { src: 'https://docs.google.com/forms/d/e/' + m[1] + '/viewform?embedded=true' };
    if ((m = /docs\.google\.com\/(document|spreadsheets|presentation)\/d\/(?!e\/)([\w-]{10,})/i.exec(u))) return { src: 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/preview' };
    if ((m = /docs\.google\.com\/(document|spreadsheets|presentation)\/d\/e\/([\w-]{10,})/i.exec(u))) return { src: 'https://docs.google.com/' + m[1] + '/d/e/' + m[2] + (m[1] === 'presentation' ? '/embed' : '/pubhtml?widget=true&headers=false') };
    if ((m = /canva\.com\/design\/([\w-]+)\/([\w-]+\/)?/i.exec(u))) return { src: 'https://www.canva.com/design/' + m[1] + '/' + (m[2] || '') + 'view?embed' };
    if ((m = /(?:view\.genially\.com|genial\.ly)\/([\w-]{10,})/i.exec(u))) return { src: 'https://view.genially.com/' + m[1] };
    if (/(sharepoint\.com|onedrive\.live\.com)/i.test(u)) return { src: u.indexOf('embed') > -1 ? u : u + (u.indexOf('?') > -1 ? '&' : '?') + 'action=embedview' };
    if (/\.pdf($|\?)/i.test(u)) return local ? { src: u } : { src: 'https://docs.google.com/viewer?embedded=true&url=' + encodeURIComponent(u) };
    if (/\.(docx?|xlsx?|pptx?)($|\?)/i.test(u)) return { src: 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(u) };
    return null;
  }
  function frameHtml(r, title) {
    if (r.video) return '<video src="' + esc(r.video) + '" controls autoplay playsinline></video>';
    if (r.image) return '<img src="' + esc(r.image) + '" alt="' + esc(title) + '" style="max-width:100%;max-height:100%;margin:auto">';
    return '<iframe src="' + esc(r.src) + '" title="' + esc(title) + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowfullscreen loading="lazy"></iframe>';
  }

  /* videos: se reproducen dentro de la tarjeta */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-play]'); if (!t || t.classList.contains('playing')) return;
    var r = embed(t.getAttribute('data-play'));
    if (!r) { window.open(t.getAttribute('data-play'), '_blank', 'noopener'); return; }
    if (r.tall) t.classList.add('tall');
    t.classList.add('playing'); t.innerHTML = frameHtml(r, t.getAttribute('data-title') || 'Video');
  });

  var vw = $('#viewer');
  if (vw) {
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-view]'); if (!b) return;
      var link = b.getAttribute('data-view'), r = embed(link), box = $('.viewer-frame', vw);
      $('#viewer-t').textContent = b.getAttribute('data-title') || 'Recurso';
      $('.viewer-top a', vw).href = link;
      box.innerHTML = r ? frameHtml(r, b.getAttribute('data-title') || 'Recurso')
        : '<p class="empty">Este enlace no se puede mostrar dentro de la página. Ábrelo en su sitio con el botón de arriba.</p>';
      openDlg(vw);
    });
    var closeV = function () { $('.viewer-frame', vw).innerHTML = ''; closeDlg(vw); };
    $('[data-close]', vw).addEventListener('click', closeV);
    vw.addEventListener('click', function (e) { if (e.target === vw) closeV(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !vw.hidden) closeV(); });
    var h = /^#recurso-([\w-]+)$/.exec(location.hash);
    if (h) { var el = document.getElementById('recurso-' + h[1]); if (el) { el.classList.add('hl'); setTimeout(function () { el.classList.remove('hl'); }, 3000); } }
  }

  /* efeméride y frase del día: cambian solas a medianoche (hora de República Dominicana) */
  var hoyRD = function () {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  };
  [['#efemeride', 'efemerides.json', true], ['#frase', 'frases.json', false]].forEach(function (x) {
    var sec = $(x[0]); if (!sec) return;
    var sync = function () {
      var hoy = hoyRD();
      if (sec.getAttribute('data-date') === hoy) return;
      fetch(BASE + x[1], { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (feed) {
        var it = feed[hoy];
        if (!it && !x[2]) return;   // sin frase nueva se conserva la última
        sec.setAttribute('data-date', hoy);
        if (it) { sec.innerHTML = it.html; sec.hidden = false; } else { sec.hidden = true; sec.innerHTML = ''; }
      }).catch(function () {});
    };
    sync();
    setInterval(sync, 10 * 60 * 1000);
  });

  /* cumpleaños del personal: visible solo su día, de medianoche a medianoche (hora de República Dominicana) */
  var cumple = $$('[data-cumple]');
  if (cumple.length) {
    var syncCumple = function () {
      var hoy;
      try { hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) { return; }
      cumple.forEach(function (s) { s.hidden = s.getAttribute('data-cumple') !== hoy; });
    };
    syncCumple();
    setInterval(syncCumple, 60 * 1000);
    document.addEventListener('visibilitychange', syncCumple);
  }

  /* compartir la imagen de la efeméride o del cumpleaños */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-share-img]'); if (!b) return;
    var img = new URL(b.getAttribute('data-share-img'), location.href).href;
    var url = new URL(b.getAttribute('data-share-url') || location.href, location.href).href;
    var title = b.getAttribute('data-share-title') || document.title;
    var text = b.getAttribute('data-share-text') || 'Efeméride del día: ' + title + ' — Politécnico Juan Pablo Duarte y Díez';
    var fallback = function () { window.open('https://wa.me/?text=' + encodeURIComponent(text + ' ' + url), '_blank', 'noopener'); };
    if (navigator.share && navigator.canShare) {
      fetch(img).then(function (r) { return r.blob(); }).then(function (bl) {
        var f = new File([bl], b.hasAttribute('data-share-text') ? 'feliz-cumpleanos.jpg' : 'efemeride.jpg', { type: 'image/jpeg' });
        if (navigator.canShare({ files: [f] })) return navigator.share({ files: [f], title: title, text: text + ' ' + url });
        return navigator.share({ title: title, text: text, url: url });
      }).catch(function (er) { if (!er || er.name !== 'AbortError') fallback(); });
    } else fallback();
  });

  /* filtros del calendario de efemérides */
  var efList = $('[data-ef-list]');
  if (efList) {
    var bar = efList.parentNode.querySelector('.chips-f');
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ef]'); if (!b) return;
      var k = b.getAttribute('data-ef');
      $$('button', bar).forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      $$('.ef-row', efList).forEach(function (row) {
        var show = !k || (' ' + row.getAttribute('data-ks') + ' ').indexOf(' ' + k + ' ') > -1;
        row.hidden = !show;
        $$('li[data-k]', row).forEach(function (li) { li.hidden = !!k && li.getAttribute('data-k') !== k; });
      });
      $$('.ef-month', efList).forEach(function (m) { m.hidden = !$$('.ef-row', m).some(function (r) { return !r.hidden; }); });
    });
    var t = $('.ef-row.is-today', efList); if (t && location.hash !== '#todas') t.scrollIntoView({ block: 'center' });
  }


  /* cabecera, progreso de lectura y volver arriba */
  var headEl = $('.site-head'), prog = $('.progress'), top = $('.totop'), ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY, h = document.documentElement.scrollHeight - innerHeight;
    if (headEl) headEl.classList.toggle('scrolled', y > 40);
    if (prog) prog.style.setProperty('--p', h > 0 ? Math.min(1, y / h).toFixed(4) : 0);
    if (top) { top.hidden = false; top.classList.toggle('show', y > 700); }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
  if (top) top.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

  /* aparición suave de secciones y conteo de cifras */
  var reduceMo = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function countUp(el) {
    var n = +el.getAttribute('data-count') || 0, t0 = null;
    if (reduceMo || n < 2) { el.textContent = n; return; }
    el.textContent = '0';
    requestAnimationFrame(function step(t) {
      t0 = t0 || t; var k = Math.min(1, (t - t0) / 1600); k = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(n * k); if (k < 1) requestAnimationFrame(step);
    });
  }
  if ('IntersectionObserver' in window && !reduceMo) {
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in'); io.unobserve(en.target);
        $$('[data-count]', en.target).forEach(countUp);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    $$('.sec-head,.card,.prog,.album,.lg,.person,.stat,.vcard,.acc-card,.acc-intro,.acc-login,.portrait,.welcome blockquote,.history,.teamfig,.mv,.agenda li,.faq details,.clist li,.res,.steps li,.map,.fr-box,.itiles a').forEach(function (el) {
      var sibs = el.parentNode ? Array.prototype.indexOf.call(el.parentNode.children, el) : 0;
      el.classList.add('rv'); el.style.transitionDelay = (Math.min(sibs, 5) * 80) + 'ms';
      io.observe(el);
    });
    $$('.rv').forEach(function (el) { el.addEventListener('transitionend', function () { el.style.transitionDelay = ''; }, { once: true }); });
  } else {
    $$('[data-count]').forEach(function (el) { el.textContent = el.getAttribute('data-count'); });
  }

  /* conteo anónimo de visitas: un identificador al azar por navegador, sin nombres ni IP */
  var me = document.querySelector('script[data-sb]');
  if (me && /\.github\.io$/.test(location.hostname) && !navigator.webdriver && window.fetch) {
    try {
      if (!localStorage.getItem('jpd-novis')) {
        var vid = localStorage.getItem('jpd-vid');
        if (!vid) { vid = ''; var rb = crypto.getRandomValues(new Uint8Array(12)); for (var ri = 0; ri < rb.length; ri++) vid += ('0' + rb[ri].toString(16)).slice(-2); localStorage.setItem('jpd-vid', vid); }
        var ref = ''; try { ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; } catch (e) {}
        if (ref === location.hostname) ref = '';
        fetch(me.getAttribute('data-sb') + '/rest/v1/rpc/registrar_visita', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', apikey: me.getAttribute('data-k') },
          body: JSON.stringify({ p_ruta: location.pathname.replace(/index\.html$/, ''), p_visitante: vid, p_origen: ref || null, p_movil: matchMedia('(max-width: 767px)').matches }) }).catch(function () {});
      }
    } catch (e) {}
  }

  /* instalar como app y funcionamiento sin conexión */
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register(BASE + 'sw.js').catch(function () {}); });
  }
})();
