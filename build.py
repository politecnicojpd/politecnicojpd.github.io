#!/usr/bin/env python3
"""Genera el sitio estático del Politécnico Juan Pablo Duarte y Díez.

Lee data/site.json y las fotos de img/, y escribe el sitio completo en _site/.
Uso:  python3 build.py            (usa la dirección configurada en data/site.json)
      BASE=/ python3 build.py     (para probarlo en la raíz de un servidor local)
"""
import base64
import json, os, re, shutil, html, datetime, hashlib, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / '_site'
D = json.loads((ROOT / 'data' / 'site.json').read_text(encoding='utf-8'))
S = D['site']
CFG = D.get('config', {})
SITE_NAME = D.get('config', {}).get('siteName', 'Politécnico JPD Quisqueya')  # nombre que Google muestra encima del resultado
BASE = os.environ.get('BASE', CFG.get('base', '/'))
if not BASE.endswith('/'):
    BASE += '/'
URL = os.environ.get('SITE_URL', CFG.get('url', '')).rstrip('/')
try:
    from zoneinfo import ZoneInfo
    TODAY = datetime.datetime.now(ZoneInfo('America/Santo_Domingo')).date()  # hora de la República Dominicana
except Exception:
    TODAY = datetime.date.today()
if os.environ.get('HOY'):  # para probar otra fecha: HOY=2027-02-27 python3 build.py
    TODAY = datetime.date.fromisoformat(os.environ['HOY'])
import efemerides as EFM
import frases as FRA
from iconos import svg as il, chip as ich, fino, bloque, dentro
EF = EFM.Efemerides(TODAY)
FR = FRA.Frases(D.get('phrases', []), S.get('fraseModo') or 'todas')
FRASE = S.get('frase') != 'no'   # se oculta desde el panel, «Personalización»
MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
       'septiembre', 'octubre', 'noviembre', 'diciembre']
MESC = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
KIND = {'clases': 'Clases', 'feriado': 'Feriado sin docencia', 'receso': 'Receso escolar',
        'calificaciones': 'Entrega de calificaciones', 'evaluacion': 'Evaluaciones', 'otro': 'Calendario escolar'}
DISENO = S.get('design') if S.get('design') in ('clasico', 'academico', 'elegante', 'bandera') else 'ilustrado'   # se elige en el panel, «Personalización»
DISENO_PAG = DISENO
KICK = {'Mensaje de la dirección': 'quote', 'Nuestra historia': 'history', 'Orgullo duartiano': 'trophy', 'Frase del día': 'quote', 'Oferta académica': 'grad', 'Actualidad': 'mega',
        'Galería': 'photo', 'Videos': 'play', 'Agenda': 'cal', 'Admisiones': 'form', 'Contacto': 'pin', 'Familias y estudiantes': 'help',
        'Voces de nuestra comunidad': 'chat', 'Plataforma JPD Digital': 'pc', 'Año escolar': 'cal', 'Calendario escolar': 'cal', 'Nuestra gente': 'team', 'Documentos': 'folder', 'Error 404': 'compass'}
VAL_IC = {'respeto': 'respeto', 'amor': 'amor', 'equidad': 'equidad', 'oportunidad': 'oportunidad', 'responsabilidad': 'responsabilidad', 'calidad': 'calidad', 'innovacion': 'innovacion', 'solidaridad': 'solidaridad'}


def guess(t, reglas, otro):
    """Elige el icono por las palabras del texto, para que lo nuevo que se escriba en el panel también tenga el suyo."""
    t = slug(t)
    return next((k for r, k in reglas if re.search(r, t)), otro)


def fac_ic(t):
    return guess(t, [('informat|comput', 'pc'), ('laborat|cienc', 'flask'), ('aula', 'room'), ('enferm|salud', 'health'), ('comedor|cocina|cafet', 'food'), ('cancha|deport', 'ball'), ('verde|jardin|patio', 'tree'), ('bibliot', 'book'), ('admin|direcc|oficin', 'building')], 'school')


def stat_ic(t):
    return guess(t, [('docent', 'teacher'), ('personal|integrant|equipo', 'team'), ('estudiant', 'grad'), ('seccion', 'users'), ('aula', 'room'), ('logro|premio', 'trophy'), ('foto', 'photo')], 'star')


def prog_ic(t):
    return guess(t, [('electric', 'plug'), ('digital|steam|robot|informat', 'robot'), ('optativ', 'compass')], 'book')


def doc_ic(t):
    return guess(t, [('foto', 'camera'), ('cedula|identidad', 'idcard'), ('nota|record|certific', 'exam')], 'doc')


def fecha_ic(t, k=''):
    return guess(t, [('navid', 'pine'), ('santo|senora|corpus|reyes', 'church'), ('duarte|independ|constituc|restaura|bandera', 'flag')],
                 {'clases': 'backpack', 'feriado': 'flag', 'receso': 'beach', 'calificaciones': 'chart', 'evaluacion': 'exam'}.get(k, 'star'))


GROUPS = [('gestion', 'Equipo de gestión'), ('apoyo', 'Orientación y apoyo'), ('docente', 'Cuerpo docente')]


def e(s):
    return html.escape(str(s if s is not None else ''), quote=True)


def u(path=''):
    """Dirección dentro del sitio."""
    return BASE + path.lstrip('/')


def absu(path=''):
    return (URL + '/' + path.lstrip('/')) if URL else u(path)


def pdate(s):
    try:
        return datetime.date.fromisoformat(str(s)[:10])
    except Exception:
        return None


def fdate(s):
    d = pdate(s)
    return f'{d.day} de {MES[d.month - 1]} de {d.year}' if d else ''


def fmonth(s):
    d = pdate(s)
    return f'{MES[d.month - 1]} {d.year}' if d else ''


def paras(t):
    return ''.join(f'<p>{e(p)}</p>' for p in re.split(r'\n+', str(t or '')) if p.strip())


def slug(s):
    s = s.lower()
    for a, b in zip('áéíóúüñ', 'aeiouun'):
        s = s.replace(a, b)
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:60] or 'item'


# ---------- imágenes ----------
IMG_OK = set()


def img_name(ref):
    """Convierte una referencia (id de foto o nombre de archivo) en el nombre del archivo en img/."""
    if not ref:
        return ''
    ref = str(ref)
    if ref.startswith('http'):
        return ref
    if (ROOT / 'img' / ref).is_file():
        return ref
    for ext in ('.jpg', '.jpeg', '.png', '.webp'):
        if (ROOT / 'img' / (ref + ext)).is_file():
            return ref + ext
    return ''


def img(ref, thumb=False):
    n = img_name(ref)
    if not n:
        return ''
    if n.startswith('http'):
        return n
    IMG_OK.add(n)
    return u(('img/t/' if thumb else 'img/') + n)


def photos(lst):
    return [p for p in (lst or []) if img_name(p)]


LOGO = img(S.get('logo')) or ''


_VAR = {}


def abrir_foto(n):
    """La foto original de img/, sin recomprimir y con la orientación correcta."""
    from PIL import Image, ImageOps
    return ImageOps.exif_transpose(Image.open(ROOT / 'img' / n)).convert('RGB')


def lienzo_movil(im, prop=1.56):
    """Versión para celulares de una foto muy panorámica: se ve entera, de lado a lado. Lo que falta de alto se
    completa prolongando, desenfocados, su propio borde superior e inferior; así no se corta a nadie a los lados."""
    from PIL import Image, ImageFilter, ImageOps
    w, h = im.size
    alto = round(w / prop)
    arriba = round((alto - h) * .52)
    abajo = alto - h - arriba
    fondo = Image.new('RGB', (w, alto))
    fondo.paste(ImageOps.flip(im.crop((0, 0, w, arriba))), (0, 0))
    fondo.paste(ImageOps.flip(im.crop((0, h - abajo, w, h))), (0, arriba + h))
    fondo.paste(im, (0, arriba))
    fondo = fondo.filter(ImageFilter.GaussianBlur(w / 60))
    f = max(6, w // 40)   # la unión entre la foto y su prolongación se funde en unos pocos píxeles
    masc = Image.new('L', (w, h), 255)
    for y in range(f):
        v = round(255 * y / f)
        masc.paste(v, (0, y, w, y + 1)); masc.paste(v, (0, h - 1 - y, w, h - y))
    fondo.paste(im, (0, arriba), masc)
    return fondo


def variantes(n, anchos, modo=''):
    """Copias en AVIF y WebP de una foto, una por ancho, en img/v/. Devuelve {tipo: srcset}; vacío si no se puede.
    modo: '' = nunca más ancha que la original · 'h' = portada en la PC (admite ampliarla) · 'm' = lienzo para celulares."""
    clave = (n, tuple(anchos), modo)
    if clave in _VAR:
        return _VAR[clave]
    _VAR[clave] = res = {}
    if not n or n.startswith('http') or Path(n).suffix.lower() == '.svg':
        return res
    try:
        from PIL import Image, ImageFilter, features
        im = abrir_foto(n)
        if modo == 'm':
            im = lienzo_movil(im)
        ws = sorted({w for w in anchos if modo == 'h' or w < im.width} | ({im.width} if im.width <= max(anchos) else set()))
        (OUT / 'img' / 'v').mkdir(parents=True, exist_ok=True)
        for tipo, ext, q in (('image/avif', 'avif', 64), ('image/webp', 'webp', 82)):
            if not features.check(ext):
                continue
            partes = []
            for w in ws:
                f = OUT / 'img' / 'v' / f'{Path(n).stem}-{modo}{w}.{ext}'
                if not f.is_file():
                    c = im if w == im.width else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
                    if w > im.width:
                        c = c.filter(ImageFilter.UnsharpMask(radius=2, percent=70, threshold=3))
                    c.save(f, quality=q, **({'speed': 6} if ext == 'avif' else {'method': 5}))
                partes.append(f'{u("img/v/" + f.name)} {w}w')
            res[tipo] = ', '.join(partes)
    except (ImportError, OSError, ValueError) as ex:
        print('Aviso: no se pudieron preparar las versiones de', n, ex)
        res.clear()
    return res


def fuentes(v, sizes, media=''):
    m = f' media="{media}"' if media else ''
    return ''.join(f'<source type="{t}"{m} srcset="{ss}" sizes="{sizes}">' for t, ss in v.items())


def hero_pic(ref, attrs, mosaico=False):
    """Foto de portada con versiones por pantalla. sizes calcula el ancho real que ocupa al llenar el recuadro
    (object-fit: cover), que en fotos panorámicas es mayor que el ancho de la pantalla."""
    base, n = img(ref), img_name(ref)
    simple = f'<img src="{base}" {attrs}>'
    if n.startswith('http'):
        return simple
    try:
        im = abrir_foto(n)
    except (ImportError, OSError):
        return simple
    r = im.width / im.height
    if mosaico:
        return f'<picture>{fuentes(variantes(n, (640, 960, 1600)), f"{round(max(620 * r, 700))}px")}{simple}</picture>'
    if hero_chica(im):
        movil = fuentes(variantes(n, (640, 960, 1600)), f'(max-width: 760px) {round(max(100, 64 * r))}vw, {round(max(620 * r, 700))}px')
        return f'<picture>{movil}{simple}</picture>'
    if r > 1.9:
        movil = fuentes(variantes(n, (640, 960, 1440), 'm'), '100vw', '(max-width: 1000px)')
    else:   # los celulares nunca descargan una copia ampliada
        movil = fuentes(variantes(n, (640, 960, 1440)), f'{round(max(100, 64 * r))}vw', '(max-width: 760px)')
    grande = (1280, 1920) if im.width < 1600 else (1280, 1920, 2400)
    pc = fuentes(variantes(n, grande, 'h' if im.width < 1600 else ''), f'max(100vw, {round(620 * r)}px)')
    big = OUT / 'img' / 'h' / (Path(n).stem + '.jpg')
    resp = f'<img src="{base}" srcset="{base} {min(im.width, 1600)}w, {u("img/h/" + big.name)} 1920w" sizes="100vw" {attrs}>' if big.is_file() and im.width < 1600 else simple
    return f'<picture>{movil}{pc}{resp}</picture>'


def fotos_adaptables(html):
    """En la portada, cada foto de las secciones ofrece WebP en varios tamaños; el JPG queda para navegadores antiguos."""
    def cambia(m):
        n = m.group(2)
        if n == img_name(S.get('logo')):
            return m.group(0)
        v = {t: x for t, x in variantes(n, (480, 800, 1280)).items() if t == 'image/webp'}
        return f'<picture>{fuentes(v, "auto, (max-width: 760px) 92vw, 640px")}{m.group(0)}</picture>' if v else m.group(0)
    return re.sub(r'<img src="' + re.escape(u('img/')) + r'(t/)?([^"/]+)"[^>]* loading="lazy">', cambia, html)


def hero_chica(im):
    """Foto de portada pequeña y casi cuadrada: en la PC se muestra completa sobre azul marino, sin ampliarla."""
    return im.width < 1200 and im.width < im.height * 1.25


def hero_slide(i, h):
    fit = False
    try:
        from PIL import Image
        fit = hero_chica(Image.open(OUT / 'img' / img_name(h['img'])))
    except (ImportError, OSError):
        pass
    cl = 'slide' + (' on' if i == 0 else '') + (' fit' if fit else '')
    # «extra»: dos fotos más que, solo en la PC, forman un mosaico con la principal
    extra = [x for x in (h.get('extra') or [])[:2] if img_name(x)] if fit else []
    mos = ''
    if len(extra) == 2:
        cl += ' mos'
        mos = ''.join(hero_pic(x, 'class="mx" alt="" loading="lazy" decoding="async"', True) for x in extra)
    prio = 'fetchpriority="high"' if i == 0 else 'decoding="async"'
    fotos = mos + hero_pic(h['img'], f'alt="{e(h.get("cap", ""))}" style="object-position:50% {hero_pos(h)}%" {prio}')
    # solo la primera foto se descarga al abrir; las demás esperan en <template> y site.js las prepara antes de su turno
    return f'<div class="{cl}">{fotos if i == 0 else "<template>" + fotos + "</template>"}</div>'


def hero_pos(h):
    """Altura del encuadre de una foto de portada (0 arriba, 100 abajo); sin «pos», algo por encima del centro."""
    try:
        return max(0, min(100, int(h.get('pos', 30))))
    except (TypeError, ValueError):
        return 30


def make_images():
    try:
        from PIL import Image, ImageOps
    except ImportError:
        Image = None
    (OUT / 'img' / 't').mkdir(parents=True, exist_ok=True)
    for f in sorted((ROOT / 'img').iterdir()):
        if not f.is_file() or f.suffix.lower() not in ('.jpg', '.jpeg', '.png', '.webp'):
            continue
        dst, th = OUT / 'img' / f.name, OUT / 'img' / 't' / f.name
        if Image is None:
            shutil.copy2(f, dst); shutil.copy2(f, th); continue
        try:
            im = ImageOps.exif_transpose(Image.open(f))
            if im.mode not in ('RGB', 'L'):
                im = im.convert('RGB')
            big = im.copy(); big.thumbnail((1600, 1600))
            kw = {'quality': 84, 'optimize': True, 'progressive': True} if f.suffix.lower() in ('.jpg', '.jpeg') else {}
            big.save(dst, **kw)
            sm = im.copy(); sm.thumbnail((640, 640))
            sm.save(th, **kw)
        except Exception:
            shutil.copy2(f, dst); shutil.copy2(f, th)
    # fotos de la portada: versión grande aparte (img/h/); las pequeñas se amplían con un enfoque suave
    if Image is not None:
        from PIL import ImageFilter
        (OUT / 'img' / 'h').mkdir(parents=True, exist_ok=True)
        for n in {img_name(h.get('img')) for h in S.get('heroImgs', [])}:
            if not n or n.startswith('http') or not (ROOT / 'img' / n).is_file():
                continue
            try:
                im = ImageOps.exif_transpose(Image.open(ROOT / 'img' / n)).convert('RGB')
                if hero_chica(im):
                    continue
                if im.width < 1600:
                    im = im.resize((1920, round(im.height * 1920 / im.width)), Image.LANCZOS)
                    im = im.filter(ImageFilter.UnsharpMask(radius=2, percent=70, threshold=3))
                else:
                    im.thumbnail((2400, 2400), Image.LANCZOS)
                im.save(OUT / 'img' / 'h' / (Path(n).stem + '.jpg'), quality=82, optimize=True, progressive=True)
            except Exception as ex:
                print('Aviso: no se pudo preparar la foto de portada', n, ex)
    # iconos de la app a partir del sello
    if Image is not None and S.get('logo') and img_name(S['logo']) and not img_name(S['logo']).startswith('http'):
        src = Image.open(ROOT / 'img' / img_name(S['logo'])).convert('RGB')
        # icono JPD (Google, pestaña y acceso directo): legible en pequeño; el sello queda para el resto del portal
        from PIL import ImageDraw, ImageFont
        ico = Image.new('RGB', (1024, 1024), (11, 42, 91)); d = ImageDraw.Draw(ico)
        d.rectangle((0, 740, 1024, 1024), fill=(206, 17, 38)); d.rectangle((0, 690, 1024, 740), fill=(255, 255, 255))
        d.text((512, 430), 'JPD', font=ImageFont.truetype(str(ROOT / 'fonts' / 'LibreFranklin-ExtraBold.ttf'), 390), fill=(255, 255, 255), anchor='mm')
        def square(size):
            return ico.resize((size, size), Image.LANCZOS)
        for size in (192, 512):
            square(size).save(OUT / f'icon-{size}.png')
        for size in (48, 96, 144):
            square(size).save(OUT / f'favicon-{size}.png')
        square(96).save(OUT / 'favicon.png')
        square(256).save(OUT / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
        sq = Image.new('RGB', (600, 600), (255, 255, 255)); lg = src.copy(); lg.thumbnail((560, 560), Image.LANCZOS)
        sq.paste(lg, ((600 - lg.width) // 2, (600 - lg.height) // 2)); sq.save(OUT / 'logo.png')


# ---------- datos derivados ----------
NEWS = sorted(D.get('news', []), key=lambda n: n.get('date', ''), reverse=True)
CATS = []
for n in NEWS:
    if n.get('cat') and n['cat'] not in CATS:
        CATS.append(n['cat'])
ALBUMS = []
for a in D.get('albums', []):
    if photos(a.get('photos')):
        ALBUMS.append({'id': a['id'], 'title': a['title'], 'date': a.get('date', ''), 'photos': photos(a['photos']), 'news': ''})
for n in NEWS:
    ph = photos(n.get('photos'))
    if len(ph) >= 3 and not any(x['id'] == n['id'] for x in ALBUMS):
        ALBUMS.append({'id': n['id'], 'title': n['title'], 'date': n.get('date', ''), 'photos': ph, 'news': n['id']})
ALBUMS.sort(key=lambda a: a['date'], reverse=True)
DOCS = sorted(D.get('docs', []), key=lambda x: x.get('date', ''), reverse=True)
STAFF = D.get('staff', [])


def upcoming():
    items = []
    for ev in D.get('events', []):
        d = pdate(ev.get('date'))
        if d and d >= TODAY:
            items.append({'date': ev['date'], 'title': ev['title'], 'sub': ' · '.join(x for x in (ev.get('time'), ev.get('place')) if x), 'k': 'evento'})
    for c in D.get('calendar', []):
        d, end = pdate(c.get('date')), pdate(c.get('end')) or pdate(c.get('date'))
        if d and end and end >= TODAY:
            sub = KIND.get(c.get('kind'), '')
            if c.get('end') and c['end'] != c['date']:
                sub += f' · hasta el {fdate(c["end"])}'
            items.append({'date': c['date'], 'title': c['title'], 'sub': sub, 'now': d < TODAY or (d == TODAY and end > d), 'k': c.get('kind')})
    items.sort(key=lambda x: x['date'])
    return items


def href_quick(h):
    m = {'#calendario': 'calendario/', '#documentos': 'recursos/', '#noticias': 'noticias/',
         '#galeria': 'galeria/', '#equipo': 'equipo/'}
    if h in m:
        return u(m[h])
    if h.startswith('#'):
        return u('') + h
    return h


# ---------- piezas comunes ----------
ICONS = {
    'phone': '<path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.6a1 1 0 0 1-.25 1z"/>',
    'mail': '<path d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v.4l8 5 8-5V7H4zm16 2.75-7.5 4.7a1 1 0 0 1-1 0L4 9.75V17h16z"/>',
    'pin': '<path d="M12 2a7 7 0 0 1 7 7c0 5.2-7 13-7 13S5 14.2 5 9a7 7 0 0 1 7-7zm0 4.5A2.5 2.5 0 1 0 12 11.5 2.5 2.5 0 0 0 12 6.5z"/>',
    'clock': '<path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm1 3v4.6l3.2 1.9-1 1.7L11 12.7V7z"/>',
    'fb': '<path d="M14 8V6.5c0-.8.2-1.3 1.4-1.3H17V2.2C16.7 2.1 15.7 2 14.6 2 12.2 2 10.6 3.4 10.6 6.1V8H8v3.3h2.6V22H14V11.3h2.7L17.1 8z"/>',
    'home': '<path d="M12 3 2 11.5l1.3 1.5L5 11.6V21h5v-6h4v6h5v-9.4l1.7 1.4 1.3-1.5z"/>',
    'search': '<path d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/>',
    'menu': '<path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/>',
    'close': '<path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/>',
    'arrow': '<path d="M13.2 5.3 20 12l-6.8 6.7-1.4-1.4 4.3-4.3H4v-2h12.1l-4.3-4.3z"/>',
    'cal': '<path d="M7 2h2v2h6V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3zm12 8H5v9h14zM5 6v2h14V6z"/>',
    'doc': '<path d="M6 2h8l6 6v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zm7 1.5V9h5.5zM8 13v2h8v-2zm0 4v2h8v-2z"/>',
    'news': '<path d="M4 4h14a1 1 0 0 1 1 1v2h2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1zm13 2H5v12h12zm2 3v9h.01V9zM7 8h8v3H7zm0 5h8v1.5H7zm0 3h5v1.5H7z"/>',
    'users': '<path d="M9 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0 2c3.3 0 7 1.6 7 4.5V20H2v-2.5C2 14.6 5.7 13 9 13zm8-2a3 3 0 1 0 0-6v6zm1.5 2.2c1.9.7 3.5 2 3.5 4.3V20h-4v-2.5c0-1.7-.7-3.1-1.9-4.1z"/>',
    'pen': '<path d="m14.1 4.9 5 5L8 21H3v-5zm1.4-1.4 1.8-1.8a1 1 0 0 1 1.4 0l3.6 3.6a1 1 0 0 1 0 1.4l-1.8 1.8z"/>',
    'wa': '<path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/>',
    'link': '<path d="M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a3 3 0 1 1 4.2 4.2l-2 2-1.4-1.4 2-2a1 1 0 1 0-1.4-1.4L12 13.4a1 1 0 0 1-1.4 0zm2.8-2.8a1 1 0 0 1 0 1.4l-3.5 3.5a3 3 0 0 1-4.2-4.2l2-2 1.4 1.4-2 2a1 1 0 1 0 1.4 1.4L12 10.6a1 1 0 0 1 1.4 0z"/>',
    'access': '<path d="M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm9 7h-6v13h-2v-6h-2v6H9V9H3V7h18z"/>',
    'play': '<path d="M8 5v14l11-7z"/>',
    'lock': '<path d="M12 2a5 5 0 0 1 5 5v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v3h6V7a3 3 0 0 0-3-3zm0 9a2 2 0 0 0-1 3.7V19h2v-2.3A2 2 0 0 0 12 13z"/>',
    'grad': '<path d="M12 3 1 9l11 6 9-4.9V17h2V9zM5 13.2V17c0 1.7 3.1 4 7 4s7-2.3 7-4v-3.8l-7 3.8z"/>',
    'brief': '<path d="M9 3h6a2 2 0 0 1 2 2v2h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3V5a2 2 0 0 1 2-2zm0 4h6V5H9zm-5 4v8h16v-8h-6v2h-4v-2z"/>',
    'shield': '<path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5zm-1.2 13.6-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/>',
    'video': '<path d="M4 5h12a2 2 0 0 1 2 2v2.5l4-2.5v10l-4-2.5V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
    'up': '<path d="M12 4 4.6 11.4 6 12.8l5-5V20h2V7.8l5 5 1.4-1.4z"/>',
    'ext': '<path d="M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
}


def ic(name, cls='ic'):
    return f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g class="gi">{ICONS[name]}</g>{fino(name, 24)}</svg>'


NAV = [('', 'Inicio'), ('#nosotros', 'Nosotros'), ('#oferta', 'Oferta académica'), ('noticias/', 'Noticias'),
       ('galeria/', 'Galería'), ('calendario/', 'Calendario'), ('recursos/', 'Recursos'), ('#contacto', 'Contacto')]

NAV_IC = {'': 'home', '#nosotros': 'school', '#oferta': 'grad', 'noticias/': 'news', 'galeria/': 'photo', 'calendario/': 'cal', 'recursos/': 'folder', '#contacto': 'mail'}


def nav_html(cur):
    out = []
    for p, label in NAV:
        h = u('') + p if p.startswith('#') else u(p)
        on = ' aria-current="page"' if (p == cur) else ''
        out.append(f'<a href="{h}"{on}>{il(NAV_IC.get(p, "star"))}{label}</a>')
    return ''.join(out)


def alert_html():
    a = S.get('alert') or {}
    if not a.get('text'):
        return ''
    until = pdate(a.get('until'))
    if until and until < TODAY:
        return ''
    link = f' <a href="{e(a["url"])}">Más información</a>' if a.get('url') else ''
    return f'<div class="alertbar" role="status"><div class="wrap">{e(a["text"])}{link}</div></div>'


def asistente_html():
    if S.get('assistant') == 'no':
        return ''
    return f'''<button class="as-btn" type="button" id="as-btn" aria-expanded="false" aria-controls="as" aria-label="Abrir el asistente de ayuda">{il("chat", "ic", "")}<span>Ayuda</span></button>
<section class="as" id="as" role="dialog" aria-label="Asistente del portal" hidden>
  <header>{il("bot", "ic", "")}<div><b>Asistente del portal</b><small>Respuestas automáticas con la información del centro</small></div><button type="button" data-as-x aria-label="Cerrar el asistente">{il("close", "ic", "")}</button></header>
  <div class="as-log" aria-live="polite" tabindex="0" aria-label="Conversación"></div>
  <form><input type="text" maxlength="200" placeholder="Escribe tu pregunta" aria-label="Escribe tu pregunta" autocomplete="off"><button type="submit" aria-label="Enviar">{il("send", "ic", "")}</button></form>
  <p class="as-n">No escribas datos personales, notas ni contraseñas.</p>
</section>
<script src="{u("assets/ayuda.js")}?v={VER}" data-src="{u("ayuda.json")}" defer></script>'''


def con_csp(doc, tipo):
    """Política de seguridad de contenido: el navegador solo ejecuta los scripts del propio portal."""
    en_linea = [m.group(2) for m in re.finditer(r'<script([^>]*)>(.*?)</script>', doc, re.S) if 'src=' not in m.group(1) and 'ld+json' not in m.group(1)]
    hs = ' '.join(sorted({"'sha256-" + base64.b64encode(hashlib.sha256(x.encode('utf-8')).digest()).decode() + "'" for x in en_linea}))
    sb = SUPABASE_URL + ' ' + SUPABASE_URL.replace('https:', 'wss:')
    conecta, marcos = {'admin': ('https://api.github.com', "'none'"), 'acceso': (sb, "'none'"), 'publica': (sb, "'self' https:")}[tipo]
    csp = (f"default-src 'self'; script-src 'self' {hs}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; "
           f"img-src 'self' https: data: blob:; media-src 'self' https: blob:; connect-src 'self' {conecta}; frame-src {marcos}; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests")
    tag = f'<meta http-equiv="Content-Security-Policy" content="{csp}">'
    return doc.replace('<!--CSP-->', tag, 1) if '<!--CSP-->' in doc else doc.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + tag, 1)


def page(path, title, body, *, cur='', desc='', image='', kind='website', extra_head='', crumbs=None, full_title=''):
    full = full_title or (title if title == S['name'] else f'{title} · {S["name"]}')
    desc = desc or S.get('tagline', '')
    image = image or (img((S.get('heroImgs') or [{}])[0].get('img')) if S.get('heroImgs') else LOGO)
    img_abs = (URL + image[len(BASE) - 1:]) if (URL and image.startswith(BASE)) else image
    canon = absu(path)
    crumb = ''
    if crumbs:
        parts = [f'<a href="{u("")}">Inicio</a>'] + [f'<a href="{h}">{e(t)}</a>' if h else f'<span aria-current="page">{e(t)}</span>' for t, h in crumbs]
        crumb = '<nav class="crumbs" aria-label="Ruta de navegación"><div class="wrap">' + '<span class="sep">/</span>'.join(parts) + '</div></nav>'
    year = TODAY.year
    body = re.sub(r'<p class="kicker">([^<]+)</p>', lambda m: f'<p class="kicker k-ic">{ich(KICK[m.group(1)])}<span>{m.group(1)}</span></p>' if m.group(1) in KICK else m.group(0), body)
    quick = ''.join(f'<li><a href="{e(href_quick(q["href"]))}">{e(q["label"])}</a></li>' for q in S.get('quick', []))
    ext = ''.join(f'<li><a href="{e(l["url"])}" rel="noopener" target="_blank">{e(l["label"])}</a></li>' for l in D.get('links', []))
    doc = f'''<!doctype html>
<html lang="es-DO" class="{dict(ilustrado="t-il", clasico="t-cl", academico="t-ac", elegante="t-el", bandera="t-ac t-ba")[DISENO_PAG]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(full)}</title>
<meta name="description" content="{e(desc[:300])}">
<link rel="canonical" href="{e(canon)}">
<meta name="theme-color" content="#0b2a5c">
<meta property="og:site_name" content="{e(SITE_NAME)}">
<meta name="application-name" content="{e(SITE_NAME)}">
<meta name="apple-mobile-web-app-title" content="{e(SITE_NAME)}">
<meta property="og:locale" content="es_DO">
<meta property="og:type" content="{kind}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc[:300])}">
<meta property="og:url" content="{e(canon)}">
<meta property="og:image" content="{e(img_abs)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{u("favicon.ico")}" sizes="any">
<link rel="icon" type="image/png" sizes="48x48" href="{u("favicon-48.png")}">
<link rel="icon" type="image/png" sizes="96x96" href="{u("favicon-96.png")}">
<link rel="icon" type="image/png" sizes="144x144" href="{u("favicon-144.png")}">
<link rel="apple-touch-icon" href="{u("icon-192.png")}">
<link rel="manifest" href="{u("manifest.webmanifest")}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Alegreya:ital,wght@0,400..700;1,400..600&family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400&family=Fraunces:ital,opsz,wght@0,9..144,400..600;1,9..144,400..600&family=Libre+Franklin:wght@600;700;800&family=Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{u("assets/site.css")}?v={VER}">
<script>(function(m){{if(m){{var c=document.documentElement.classList;c.remove('t-il','t-cl','t-ac','t-el','t-ba');c.add('t-'+{{clasico:'cl',ilustrado:'il',academico:'ac',elegante:'el',bandera:'ac'}}[m[1]]);if(m[1]=='bandera')c.add('t-ba')}}}})(location.search.match(/[?&]diseno=(clasico|ilustrado|academico|elegante|bandera)/));try{{var p=JSON.parse(localStorage.getItem('jpd-a11y')||'{{}}');if(p.big)document.documentElement.classList.add('big');if(p.hc)document.documentElement.classList.add('hc')}}catch(e){{}}</script>
{extra_head}
</head>
<body data-base="{BASE}">
<a class="skip" href="#contenido">Saltar al contenido</a>
<div class="progress" aria-hidden="true"><span></span></div>
{alert_html()}
<div class="topbar" role="region" aria-label="Contacto y accesibilidad"><div class="wrap">
  <span class="tb-l">Ministerio de Educación · {e(S.get("regional", ""))} · Distrito Educativo {e(S.get("district", ""))}</span>
  <span class="tb-r">
    {f'<a href="tel:{e(re.sub(r"[^0-9+]", "", S["phone"]))}">{ic("phone")}<span>{e(S["phone"])}</span></a>' if S.get("phone") else ''}
    {f'<a class="tb-mail" href="mailto:{e(S["email"])}">{ic("mail")}<span>{e(S["email"])}</span></a>' if S.get("email") else ''}
    {f'<a href="{e(S["facebook"])}" rel="noopener" target="_blank" aria-label="Facebook del centro">{ic("fb")}</a>' if S.get("facebook") else ''}
    <button class="tb-btn" type="button" data-a11y aria-haspopup="true">{ic("access")}<span>Accesibilidad</span></button>
  </span>
</div>
<div class="a11y" hidden><div class="wrap">
  <button type="button" data-big aria-pressed="false">Letra más grande</button>
  <button type="button" data-hc aria-pressed="false">Alto contraste</button>
</div></div>
</div>
<header class="site-head"><div class="wrap">
  <a class="brand" href="{u("")}">
    <img src="{LOGO}" alt="" width="58" height="58">
    <span><b>{e(S["name"])}</b><small>{e(S.get("sub", ""))}</small></span>
  </a>
  <nav class="nav" id="nav" aria-label="Principal">{nav_html(cur)}</nav>
  <button class="icon-btn" type="button" data-search aria-label="Buscar en el sitio">{ic("search")}</button>
  <a class="btn-acc" href="{u("acceso/")}" aria-label="Acceso institucional">{ic("lock")}<span>Acceso</span></a>
  <button class="icon-btn menu-btn" type="button" data-menu aria-controls="nav" aria-expanded="false" aria-label="Abrir menú">{ic("menu")}</button>
</div></header>
{crumb}
<main id="contenido">
{body}
</main>
<footer class="site-foot">
  <div class="wrap foot-grid">
    <div class="foot-id">
      <img src="{LOGO}" alt="Sello del {e(S["name"])}" width="84" height="84" loading="lazy">
      <div><b>{e(S["name"])}</b><p>{e(S.get("modality", ""))} · Centro {e(S.get("sector", "")).lower()}<br>{e(S.get("regional", ""))} · Distrito {e(S.get("district", ""))}</p>
      <p class="motto">«{e(S.get("motto", ""))}»<br><span>— {e(S.get("mottoBy", ""))}</span></p></div>
    </div>
    <div><h2>Contacto</h2><ul class="foot-contact">
      <li>{ic("pin")}<span>{e(S.get("address", ""))}</span></li>
      {f'<li>{ic("phone")}<a href="tel:{e(re.sub(r"[^0-9+]", "", S["phone"]))}">{e(S["phone"])}</a></li>' if S.get("phone") else ''}
      {f'<li>{ic("mail")}<a href="mailto:{e(S["email"])}">{e(S["email"])}</a></li>' if S.get("email") else ''}
      <li>{ic("clock")}<span>{e(S.get("hours", ""))}</span></li>
    </ul></div>
    <div><h2>Accesos rápidos</h2><ul>{quick}<li><a href="{u("videos/")}">Videos</a></li><li><a href="{u("acceso/")}">Acceso institucional</a></li><li><a href="{u("efemerides/")}">Efemérides</a></li><li><a href="{u("equipo/")}">Nuestro equipo</a></li>{f'<li><a href="{u("cuadro-de-honor/")}">Cuadro de honor</a></li>' if HONORS else ""}</ul></div>
    <div><h2>Enlaces de interés</h2><ul>{ext}</ul></div>
  </div>
  <div class="foot-bar"><div class="wrap">
    <span>© {year} {e(S["name"])}. Todos los derechos reservados.</span>
  </div></div>
</footer>
<nav class="tabbar" aria-label="Accesos del celular">
  <a href="{u("")}">{ic("home", "ic nil")}{il("home")}<span>Inicio</span></a>
  <a href="{u("noticias/")}">{ic("news", "ic nil")}{il("news")}<span>Noticias</span></a>
  <a href="{u("calendario/")}">{ic("cal", "ic nil")}{il("cal")}<span>Calendario</span></a>
  <a href="{u("recursos/")}">{ic("doc", "ic nil")}{il("doc")}<span>Recursos</span></a>
  <a href="{u("")}#contacto">{ic("phone", "ic nil")}{il("phone")}<span>Contacto</span></a>
</nav>
<div class="search" id="search" hidden role="dialog" aria-modal="true" aria-label="Buscar en el sitio">
  <div class="search-box">
    <div class="search-row">{ic("search")}<input type="search" placeholder="Buscar noticias, fechas, recursos…" aria-label="Buscar" autocomplete="off"><button class="icon-btn" type="button" data-close aria-label="Cerrar">{ic("close")}</button></div>
    <ul class="search-res" aria-live="polite"></ul>
  </div>
</div>
<div class="lb" id="lb" hidden role="dialog" aria-modal="true" aria-label="Visor de fotos">
  <button class="lb-x" type="button" data-close aria-label="Cerrar">{ic("close")}</button>
  <button class="lb-prev" type="button" aria-label="Foto anterior">{ic("arrow", "ic r180")}</button>
  <figure><img alt=""><figcaption></figcaption></figure>
  <button class="lb-next" type="button" aria-label="Foto siguiente">{ic("arrow")}</button>
</div>
<button class="totop" type="button" aria-label="Volver arriba" hidden>{ic("up")}</button>
{asistente_html()}
<script src="{u("assets/site.js")}?v={VER}" data-sb="{SUPABASE_URL}" data-k="{SUPABASE_KEY}" defer></script>
</body>
</html>'''
    dst = OUT / path / 'index.html' if not path.endswith('.html') else OUT / path
    dst.parent.mkdir(parents=True, exist_ok=True)
    doc = doc.replace('<a class="skip"', bloque(doc) + '\n<a class="skip"', 1)
    doc = con_csp(doc, 'acceso' if path == 'acceso/' else 'publica')
    dst.write_text(doc, encoding='utf-8')
    SITEMAP.append(path)


SITEMAP = []
VER = ''


def head(kicker, title, lead='', more=''):
    return f'''<div class="sec-head"><div><p class="kicker">{e(kicker)}</p><h2>{title}</h2>{f'<p class="lead">{lead}</p>' if lead else ''}</div>{more}</div>'''


def news_card(n, feat=False, tone=''):
    ph = photos(n.get('photos'))
    pic = f'<img src="{img(ph[0], not feat)}" alt="" loading="lazy">' if ph else f'<span class="noimg"><img src="{LOGO}" alt="" loading="lazy"></span>'
    count = f'<span class="count">{len(ph)} fotos</span>' if len(ph) > 1 else ''
    return f'''<article class="card news{' feat' if feat else ''}{tone}" data-cat="{e(n.get("cat", ""))}">
  <a href="{u("noticias/" + n["id"] + "/")}"><div class="ph">{pic}{count}</div>
  <div class="bd"><p class="meta"><span class="cat">{e(n.get("cat", ""))}</span><time datetime="{e(n.get("date", ""))}">{fdate(n.get("date"))}</time></p>
  <h3>{e(n["title"])}</h3><p>{e(n.get("summary", ""))}</p></div></a>
</article>'''


def album_card(a, big=False):
    return f'''<a class="album{' big' if big else ''}" href="{u("galeria/" + a["id"] + "/")}">
  <img src="{img(a["photos"][0], not big)}" alt="" loading="lazy">
  <span><b>{e(a["title"])}</b><small>{len(a["photos"])} fotos · {fmonth(a["date"])}</small></span></a>'''


def date_box(s):
    d = pdate(s)
    if not d:
        return ''
    return f'<span class="dbox"><b>{d.day}</b><span>{MESC[d.month - 1]}</span></span>'


NOW_TAG = ' <span class="now-tag">En curso</span>'


def agenda_list(items, limit=6):
    if not items:
        return '<p class="empty">No hay actividades próximas registradas.</p>'
    return '<ul class="agenda">' + ''.join(
        f'<li>{date_box(it["date"])}{ich(fecha_ic(it["title"], it.get("k")), "c-" + str(it.get("k") or "otro"))}<div><h3>{e(it["title"])}{NOW_TAG if it.get("now") else ""}</h3>{f"<p>{e(it["sub"])}</p>" if it["sub"] else ""}</div></li>'
        for it in items[:limit]) + '</ul>'


VIDEOS = sorted(D.get('videos', []), key=lambda x: x.get('date', ''), reverse=True)


def stats():
    out = []
    for line in S.get('stats', []) or []:
        m = re.match(r'\s*(\d+)\s*\|\s*(.+)', line or '')
        if m:
            n, lbl = int(m.group(1)), m.group(2).strip()
            if lbl.lower() == 'docentes':  # se cuenta sola según la sección Equipo del panel
                n = len({s['name'].strip().lower() for s in STAFF if s.get('group') == 'docente' and s.get('name')}) or n
            out.append((n, lbl))
    if out:
        return out
    fotos = len({ph for a in ALBUMS for ph in a.get('photos', [])})
    logros = len([n for n in NEWS if n.get('cat') == 'Logros'])
    return [(len(STAFF), 'Integrantes del equipo'), (len(D.get('programs', [])), 'Rutas de formación'),
            (logros, 'Logros publicados'), (fotos, 'Fotos de nuestra comunidad')]


def yt_id(url):
    m = re.search(r'(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|embed/|live/)|youtu\.be/)([\w-]{6,})', url or '')
    return m.group(1) if m else ''


PLATFORM = [('youtu', 'YouTube'), ('facebook.com', 'Facebook'), ('fb.watch', 'Facebook'), ('tiktok.com', 'TikTok'), ('instagram.com', 'Instagram'),
            ('vimeo.com', 'Vimeo'), ('drive.google', 'Google Drive'), ('sharepoint.com', 'OneDrive'), ('1drv.ms', 'OneDrive'), ('onedrive', 'OneDrive')]


def platform(url):
    for k, v in PLATFORM:
        if k in (url or '').lower():
            return v
    return 'Video'


def video_card(v):
    url = v.get('url', '')
    yid = yt_id(url)
    poster = img(v['img'], True) if img_name(v.get('img')) else (f'https://i.ytimg.com/vi/{yid}/hqdefault.jpg' if yid else '')
    pic = f'<img src="{e(poster)}" alt="" loading="lazy">' if poster else f'<span class="vph"><img src="{LOGO}" alt="" loading="lazy"></span>'
    return f'''<article class="vcard" id="video-{e(v.get("id", ""))}"><div class="vthumb" data-play="{e(url)}" data-title="{e(v.get("title", ""))}">{pic}
<button type="button" class="vplay" aria-label="Reproducir: {e(v.get("title", ""))}">{ic("play")}</button><span class="vsrc">{platform(url)}</span></div>
<div class="vbd">{f'<time datetime="{e(v.get("date", ""))}">{fdate(v.get("date"))}</time>' if v.get("date") else ''}<h3>{e(v.get("title", ""))}</h3>{f'<p>{e(v["desc"])}</p>' if v.get("desc") else ''}</div></article>'''


ACCESS = [('grad', 'Estudiantes', 'Consulta tus calificaciones y recibe los mensajes del centro.'),
          ('users', 'Familias', 'Sigue las calificaciones de tus hijos y comunícate con el centro.'),
          ('pen', 'Docentes', 'Consulta tus secciones, abre el Registro Digital y conversa en la sala docente.'),
          ('brief', 'Personal administrativo', 'Consulta de calificaciones, mensajes del centro y sala del personal.')]


def access_cards():
    return ''.join(f'''<a class="acc-card" href="{u("acceso/")}#{slug(t)}"><span class="acc-ic">{ic(i, "ic nil")}{il({"Estudiantes": "grad", "Familias": "family", "Docentes": "teacher"}.get(t, "admin"))}</span><b>{e(t)}</b><small>{e(d)}</small><span class="acc-go">Ingresar {ic("arrow")}</span></a>''' for i, t, d in ACCESS)


def access_section():
    return f'''<section class="band access nil" id="plataforma"><div class="wrap">
  <div class="acc-intro"><p class="kicker">Plataforma JPD Digital</p><h2>Tu espacio <em>institucional</em></h2>
  <p class="lead">Estudiantes, familias, docentes y personal entran con su correo a los servicios internos del centro.</p></div>
  <div class="acc-grid">{access_cards()}</div>
</div></section>'''


# ---------- cuadro de honor y testimonios ----------
# Solo se publican las fichas con autorización confirmada en el panel.
PERIODS = {'p1': '1.er período', 'p2': '2.º período', 'p3': '3.er período', 'p4': '4.º período', 'final': 'Final de año'}
PER_ORD = list(PERIODS)
PLACES = {'1': 'Primer lugar', '2': 'Segundo lugar', '3': 'Tercer lugar'}
HONORS = [h for h in D.get('honors', []) if h.get('auth') == 'si' and h.get('name')]
TESTI = [t for t in D.get('testimonials', []) if t.get('auth') == 'si' and t.get('quote') and t.get('name')]
NOINDEX = '<meta name="robots" content="noindex">'  # los nombres de estudiantes no deben salir en buscadores
LAUREL = '<svg class="laurel" viewBox="0 0 120 60" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M52 56C28 52 14 34 16 8"/><path d="M68 56c24-4 38-22 36-48"/></g><g fill="currentColor">' + ''.join(
    f'<ellipse cx="{x}" cy="{y}" rx="7" ry="3" transform="rotate({r} {x} {y})"/><ellipse cx="{120 - x}" cy="{y}" rx="7" ry="3" transform="rotate({-r} {120 - x} {y})"/>'
    for x, y, r in ((11, 12, 70), (22, 14, 115), (12, 25, 55), (26, 26, 105), (19, 37, 40), (34, 37, 90), (30, 48, 22), (45, 46, 75))) + '</g></svg>'


def honor_periods():
    ks = {(h.get('year', ''), h.get('period', 'p1')) for h in HONORS}
    return sorted(ks, key=lambda k: (k[0], PER_ORD.index(k[1]) if k[1] in PER_ORD else 0), reverse=True)


def honor_of(k):
    return sorted((h for h in HONORS if (h.get('year', ''), h.get('period', 'p1')) == k), key=lambda h: (h.get('place') or '9', h.get('grade', ''), h['name']))


def portrait(x):
    n = img_name(x.get('img'))
    return f'<img src="{img(n)}" alt="Foto de {e(x["name"])}" loading="lazy">' if n else f'<span class="ini" aria-hidden="true">{e("".join(w[0] for w in x["name"].split()[:2]))}</span>'


def honor_card(h, top=False, tag='h3'):
    pl = h.get('place') if h.get('place') in PLACES else ''
    return f'''<article class="hn{f" top p{pl}" if top and pl else ""}">
  <div class="hn-pic">{portrait(h)}{f'<span class="hn-medal" aria-hidden="true">{pl}</span>' if pl else ''}</div>
  <p class="hn-tag">{e(PLACES.get(pl) or h.get("award") or "Mención de honor")}</p>
  <{tag}>{e(h["name"])}</{tag}><p class="hn-gr">{e(h.get("grade", ""))}</p>
  {f'<p class="hn-aw">{e(h["award"])}</p>' if pl and h.get("award") else ''}{f'<p class="hn-av"><b>{e(h["avg"])}</b> promedio</p>' if h.get("avg") else ''}
  {f'<p class="hn-tx">{e(h["text"])}</p>' if h.get("text") else ''}
</article>'''


def honor_home():
    if not HONORS:
        return ''
    k = honor_periods()[0]
    cards = ''.join(honor_card(h, True) for h in honor_of(k)[:3])
    return f'''<section class="band honor" id="honor" data-nosnippet><div class="wrap">
  <div class="hn-head">{LAUREL}<p class="hn-k">{e(PERIODS.get(k[1], ""))} · {e(k[0])}</p><h2>Cuadro de <em>honor</em></h2><p class="lead">Reconocemos la constancia, el esfuerzo y los logros de nuestros estudiantes.</p></div>
  <div class="hn-podium">{cards}</div>
  <p class="hn-more"><a class="btn hn-btn" href="{u("cuadro-de-honor/")}">Ver el cuadro completo {ic("arrow")}</a></p>
</div></section>'''


def build_honors():
    ks = honor_periods()
    paths = {k: 'cuadro-de-honor/' if i == 0 else f'cuadro-de-honor/{slug(k[0] + " " + k[1])}/' for i, k in enumerate(ks)}
    for k in ks:
        hs = honor_of(k)
        top = [h for h in hs if h.get('place') in PLACES]
        rest = [h for h in hs if h.get('place') not in PLACES]
        pod = f'<div class="hn-podium">{"".join(honor_card(h, True, "h2") for h in top)}</div>' if top else ''
        grid = f'<div class="hn-sub"><h2>Menciones de <em>honor</em></h2></div><div class="hn-grid">{"".join(honor_card(h) for h in rest)}</div>' if rest else ''
        tabs = '<nav class="hn-tabs" aria-label="Períodos">' + ''.join(f'<a href="{u(paths[x])}"{" aria-current=\"page\"" if x == k else ""}>{e(PERIODS.get(x[1], ""))} <small>{e(x[0])}</small></a>' for x in ks) + '</nav>' if len(ks) > 1 else ''
        body = f'''<section class="band honor page"><div class="wrap">
  <div class="hn-head">{LAUREL}<p class="hn-k">{e(PERIODS.get(k[1], ""))} · Año escolar {e(k[0])}</p><h1>Cuadro de <em>honor</em></h1><p class="lead">Reconocemos la constancia, el esfuerzo y los logros de nuestros estudiantes.</p></div>
  {tabs}{pod}</div></section>
<section class="band hn-rest"><div class="wrap">{grid}
  <p class="hn-close">«{e(S.get("motto", ""))}»<span>{e(S.get("mottoBy", ""))}</span></p></div></section>'''
        page(paths[k], f'Cuadro de honor · {PERIODS.get(k[1], "")} {k[0]}', body, cur='#nosotros', extra_head=NOINDEX, crumbs=[('Cuadro de honor', '')],
             desc='Cuadro de honor del ' + S['name'])
        SITEMAP.remove(paths[k])


def testi_section():
    if not TESTI:
        return ''
    cards = ''.join(f'''<figure class="ts"><blockquote>{e(t["quote"])}</blockquote><figcaption><span class="ts-pic">{portrait(t)}</span><span><b>{e(t["name"])}</b><small>{e(" · ".join(x for x in (t.get("kind"), t.get("detail")) if x))}</small></span></figcaption></figure>''' for t in TESTI[:6])
    return f'''<section class="band testi" id="testimonios"><div class="wrap">{head("Voces de nuestra comunidad", "Lo que dicen de <em>nosotros</em>")}<div class="ts-grid n{min(len(TESTI), 6)}">{cards}</div></div></section>'''


# ---------- cumpleaños del personal ----------
# La página solo lleva las tarjetas de hoy; el portal se publica poco después de medianoche y site.js las oculta al terminar el día (hora de RD).
CUMPLE_MSG = 'Gracias por tu entrega a nuestra comunidad educativa. ¡Que Dios te bendiga y tengas un feliz día!'
CONFETI = [(4, 16, 20, 'g'), (4, 72, -35, 'r'), (14, 34, 50, 'n'), (19, 84, 15, 'g'), (30, 9, -20, 'n'), (44, 92, 40, 'r'), (57, 7, 25, 'g'),
           (68, 90, -30, 'g'), (78, 12, 60, 'r'), (85, 78, -15, 'n'), (91, 30, 35, 'g'), (96, 58, -50, 'r')]


def birthdays_today():
    """Pregunta a la base privada quién cumple hoy. La lista completa no está en el repositorio."""
    try:
        if os.environ.get('CUMPLES'):  # para probar: CUMPLES='[{"id":"x","name":"Nombre","role":"Docente"}]' python3 build.py
            out = json.loads(os.environ['CUMPLES'])
        elif not os.environ.get('GITHUB_ACTIONS'):
            return []
        else:
            rq = urllib.request.Request(SUPABASE_URL + '/rest/v1/rpc/cumples_hoy', data=b'{}', headers={'apikey': SUPABASE_KEY, 'Content-Type': 'application/json'})
            out = json.loads(urllib.request.urlopen(rq, timeout=20).read())
        return [b for b in out if isinstance(b, dict) and b.get('name')]
    except Exception as x:  # si la base no responde, el portal se publica igual
        print('::warning::No se pudieron consultar los cumpleaños de hoy:', type(x).__name__)
        return []


def birthday_photo(b):
    """Usa la foto de la ficha y, si no tiene, la de la misma persona en Equipo."""
    if img_name(b.get('img')):
        return b['img']
    return next((s['img'] for s in STAFF if s.get('name', '').strip().lower() == b['name'].strip().lower() and img_name(s.get('img'))), '')


def birthday_section():
    out = ''
    d, bs = TODAY, birthdays_today()
    if bs:
        conf = ''.join(f'<i class="c{c}" style="left:{x}%;top:{y}%;--r:{r}deg;--d:{-(n % 6)}s"></i>' for n, (x, y, r, c) in enumerate(CONFETI))
        cards = ''
        for b in bs:
            pic = f'cumple/{d.strftime("%m%d")}-{slug(b.get("id") or b["name"])}.jpg'
            cards += f'''<article class="cu">
  <div class="cu-pic">{portrait({"name": b["name"], "img": birthday_photo(b)})}</div>
  <div class="cu-tx"><p class="cu-k">Hoy celebramos</p><h2>¡Feliz <em>cumpleaños</em>!</h2>
    <p class="cu-n">{e(b["name"])}</p>{f'<p class="cu-r">{e(b["role"])}</p>' if b.get("role") else ''}
    <p class="cu-m">{e(b.get("msg") or CUMPLE_MSG)}</p>
    <p class="cu-f">Familia del {e(S["name"])}</p>
    <p class="cu-a"><button class="btn" type="button" data-share-img="{u(pic)}?v={VER}" data-share-url="{u("")}" data-share-title="¡Feliz cumpleaños, {e(b["name"])}!" data-share-text="¡Feliz cumpleaños, {e(b["name"])}! — {e(S["name"])}">{ic("wa")} Compartir</button><a class="btn ghost-d" href="{u(pic)}?v={VER}" download="{slug("feliz-cumpleanos-" + b["name"])}.jpg">Descargar tarjeta</a></p></div>
</article>'''
            birthday_card(b, OUT / pic)
        out += f'<section class="cumple" data-cumple="{d.isoformat()}" aria-label="Cumpleaños de hoy" data-nosnippet hidden><div class="cu-conf" aria-hidden="true">{conf}</div><div class="wrap">{cards}</div></section>'
    return out


def birthday_card(b, dst):
    """Tarjeta cuadrada de 1080 px para WhatsApp y Facebook."""
    try:
        from PIL import Image, ImageDraw, ImageOps
    except ImportError:
        return
    F = EFM._fonts()
    navy, gold, red, ink = '#0b2a5c', '#c9962a', '#c8102e', '#535c6b'
    W = 1080
    im = Image.new('RGB', (W, W), '#fbf8f0')
    dr = ImageDraw.Draw(im)
    dr.rectangle((30, 30, W - 31, W - 31), outline=gold, width=4)
    dr.rectangle((44, 44, W - 45, W - 45), outline='#e6cf98', width=2)
    for x, y, r, c in CONFETI + [(100 - x, 100 - y, -r, c) for x, y, r, c in CONFETI]:
        px, py = 80 + x * 9.2, 80 + y * 9.2
        if 190 < px < 890 or py > 680:
            continue
        t = Image.new('RGBA', (60, 60), (0, 0, 0, 0))
        ImageDraw.Draw(t).rounded_rectangle((17, 25, 43, 35), 3, fill={'g': gold, 'r': red, 'n': navy}[c])
        t = t.rotate(r, resample=Image.BICUBIC)
        im.paste(t, (int(px) - 30, int(py) - 30), t)

    def mid(y, text, font, fill):
        dr.text(((W - dr.textlength(text, font=font)) / 2, y), text, font=font, fill=fill)
    mid(92, 'HOY CELEBRAMOS', F['ss'](30), '#8a6410')
    mid(132, '¡Feliz cumpleaños!', F['xb'](82), navy)
    n = img_name(birthday_photo(b))
    if n and not n.startswith('http'):
        ph = ImageOps.exif_transpose(Image.open(ROOT / 'img' / n)).convert('RGB')  # completa, en su proporción original
        z = min(640 / ph.width, 416 / ph.height)
        ph = ph.resize((round(ph.width * z), round(ph.height * z)), Image.LANCZOS)
        w, h = ph.size
    else:
        w, h = 333, 416
        ph = Image.new('RGB', (w, h), navy)
        ini, f = ''.join(p[0] for p in b['name'].split()[:2]), F['xb'](120)
        ImageDraw.Draw(ph).text((w / 2, h / 2), ini, font=f, fill='#e5b13a', anchor='mm')
    x0, y0, k = (W - w) // 2, 260 + (416 - h) // 2, 3
    dr.rounded_rectangle((x0 - 14, y0 - 14, x0 + w + 13, y0 + h + 13), 34, fill='#ffffff', outline=gold, width=5)
    mask = Image.new('L', (w * k, h * k), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w * k - 1, h * k - 1), 22 * k, fill=255)
    im.paste(ph, (x0, y0), mask.resize((w, h), Image.LANCZOS))

    def lines(text, mk, sizes, width, most):
        for s in sizes:
            ls = EFM._wrap(dr, text, mk(s), width)
            if len(ls) <= most:
                break
        return s, ls[:most]
    y = 706
    s, ls = lines(b['name'], F['xb'], (54, 48, 42, 36), 860, 1)
    for ln in ls:
        mid(y, ln, F['xb'](s), navy); y += int(s * 1.22)
    if b.get('role'):
        mid(y + 2, b['role'], F['ss'](32), red); y += 46
    s, ls = lines(b.get('msg') or CUMPLE_MSG, F['rg'], (32, 29, 26, 23), 800, 4)
    y += 16
    for ln in ls:
        mid(y, ln, F['rg'](s), ink); y += int(s * 1.28)
    mid(980, S['name'], F['sb'](25), navy)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, quality=90, optimize=True)


# ---------- páginas ----------
def build_index():
    heros = [h for h in S.get('heroImgs', []) if img_name(h.get('img'))]
    slides = ''.join(hero_slide(i, h) for i, h in enumerate(heros))
    dots = ''.join(f'<button type="button" aria-label="Foto {i + 1}: {e(h.get("cap", ""))}"{" aria-current=\"true\"" if i == 0 else ""}></button>' for i, h in enumerate(heros))
    caps = json.dumps([h.get('cap', '') for h in heros], ensure_ascii=False)
    hero = f'''<section class="hero" aria-label="Portada">
  <div class="slides" data-caps='{e(caps)}'>{slides}</div>
  <div class="hero-copy"><div class="wrap"><div>
    <p class="slogan">{e(S.get("slogan", ""))}</p>
    <h1>{re.sub(r"^(Politécnico) (.+)$", r"\1 <span class='h1-b'>\2</span>", e(S["name"]))}</h1>
    <p class="tag">{e(S.get("tagline", ""))}</p>
    <div class="ctas"><a class="btn" href="#admisiones">{il("form")}Inscripciones</a><a class="btn ghost" href="#nosotros">{il("school")}Conoce el centro</a></div>
  </div></div></div>
  <p class="ac hero-lema"><q>{e(S.get("motto", ""))}</q><span>{e(S.get("mottoBy", ""))}</span></p>
  <img class="ac hero-sello" src="{LOGO}" alt="" width="150" height="150">
  <a class="hero-scroll" href="#inicio-datos" aria-label="Ir al contenido"><span></span></a>
  <div class="hero-cap"><span class="cap-t">{e(heros[0].get("cap", "") if heros else "")}</span><span class="dots">{dots}</span></div>
</section>'''
    facts = f'''<section class="facts" id="inicio-datos" aria-label="Datos del centro"><div class="wrap">
  <div>{ich("grad")}<b>{e(S.get("modality", ""))}</b><span>Modalidad educativa</span></div>
  <div>{ich("plug")}<b>{e(S.get("highlight", ""))}</b><span>{e(S.get("highlightSub", ""))}</span></div>
  <div>{ich("school")}<b>Centro {e(S.get("sector", "")).lower()}</b><span>{e(S.get("regional", ""))}</span></div>
  <div>{ich("pin")}<b>Código {e(S.get("code", ""))}</b><span>Distrito {e(S.get("district", ""))} · Quisqueya, San Pedro de Macorís</span></div>
</div></section>'''
    qicons = ['pen', 'cal', 'doc', 'news', 'phone']
    quick = '<section class="quick nil" aria-label="Accesos rápidos"><div class="wrap qgrid">' + ''.join(
        f'<a href="{e(href_quick(q["href"]))}">{ic(qicons[i % len(qicons)])}<span><b>{e(q["label"])}</b><small>{e(q.get("sub", ""))}</small></span></a>'
        for i, q in enumerate(S.get('quick', []))) + '</div></section>'
    # diseño ilustrado: accesos con iconos y tres paneles bajo la portada
    tiles = [('Oferta académica', '#oferta', 'book'), ('Inscripciones', '#admisiones', 'form'), ('Calendario escolar', u('calendario/'), 'cal'), ('Recursos y documentos', u('recursos/'), 'folder'),
             ('Nuestro equipo', u('equipo/'), 'team'), ('Nuestros logros', '#logros' if any(n.get('cat') == 'Logros' for n in NEWS) else u('noticias/'), 'trophy'), ('Galería de fotos', u('galeria/'), 'photo'), ('Preguntas frecuentes', '#preguntas', 'help')]
    itiles = '<section class="il itiles" aria-label="Accesos principales"><div class="wrap"><div>' + ''.join(f'<a href="{h}">{il(i)}<b>{t}</b></a>' for t, h, i in tiles) + '</div></div></section>'
    pn = ''.join(f'''<li><a href="{u("noticias/" + n["id"] + "/")}"><img src="{img(photos(n.get("photos"))[0], i > 0) if photos(n.get("photos")) else LOGO}" alt="" loading="lazy"><span><time datetime="{e(n.get("date", ""))}">{fdate(n.get("date"))}</time><b>{e(n["title"])}</b>{f'<small>{e(n["summary"])}</small>' if i == 0 and n.get("summary") else ""}</span></a></li>''' for i, n in enumerate(NEWS[:4]))
    qa = ''.join(f'<a href="{u("acceso/")}#{slug(t)}">{ich(k)}<b>{t}</b><small>{d}</small></a>' for t, k, d in [('Estudiantes', 'grad', 'Notas y avisos'), ('Docentes', 'teacher', 'Registro y mensajes'), ('Familias', 'family', 'Seguimiento de sus hijos'), ('Personal administrativo', 'admin', 'Gestión del centro')])
    panels = f'''<section class="il ipan" aria-label="Noticias, fechas y accesos"><div class="wrap">
  <div class="ip ip-n"><header>{il("mega")}<h2>Noticias recientes</h2><a href="{u("noticias/")}">Ver todas {ic("arrow")}</a></header><ul>{pn}</ul></div>
  <div class="ip ip-f"><header>{il("cal")}<h2>Próximas fechas</h2><a href="{u("calendario/")}">Calendario {ic("arrow")}</a></header>{agenda_list(upcoming(), 4)}</div>
  <div class="ip-a"><div class="ip-at"><h2>Plataforma JPD Digital</h2><p>Entra con tu cuenta a los servicios internos del centro.</p></div><div class="iqa">{qa}</div></div>
</div></section>'''
    welcome = f'''<section class="band welcome"><div class="wrap">
  <figure class="portrait"><img src="{img(S.get("directorImg"))}" alt="{e(S.get("director", ""))}" loading="lazy"></figure>
  <div><p class="kicker">Mensaje de la dirección</p>
  <blockquote>{e(S.get("directorMsg", ""))}</blockquote>
  <p class="who"><b>{e(S.get("director", ""))}</b><span>{e(S.get("directorRole", ""))} del {e(S["name"])}</span></p></div>
</div></section>'''
    values = ''.join(f'<li>{il(VAL_IC.get(slug(v), "star"))}{e(v)}</li>' for v in S.get('values', []))
    about = f'''<section class="band about" id="nosotros"><div class="wrap">
  <div class="history">{head("Nuestra historia", "Quiénes <em>somos</em>")}{paras(S.get("history"))}
    <ul class="values nil" aria-label="Valores">{values}</ul></div>
  <div><figure class="teamfig"><img src="{img(S.get("teamImg"))}" alt="" loading="lazy"><figcaption>{e(S.get("teamCap", ""))}</figcaption><ul class="values il" aria-label="Valores">{values}</ul></figure>
    <div class="mv"><div><h3>{ich("target")}Misión</h3><p>{e(S.get("mission", ""))}</p></div><div><h3>{ich("eye")}Visión</h3><p>{e(S.get("vision", ""))}</p></div>{f'<div class="mv-wide"><h3>{ich("bulb")}Filosofía</h3><p>{e(S["philosophy"])}</p></div>' if S.get("philosophy") else ''}</div>
    {f'<div class="facil"><h3>Nuestras instalaciones</h3><ul>{"".join(f"<li>{il(fac_ic(x))}{e(x)}</li>" for x in S["facilities"])}</ul></div>' if S.get("facilities") else ''}
    <p class="more"><a class="link" href="{u("equipo/")}">Conoce a nuestro equipo {ic("arrow")}</a></p></div>
</div></section>'''
    logros_n = [n for n in NEWS if n.get('cat') == 'Logros'][:4]
    logros = ''
    if logros_n:
        cards = ''.join(f'''<a class="lg" href="{u("noticias/" + n["id"] + "/")}"><div class="ph"><img src="{img(photos(n.get("photos"))[0], True) if photos(n.get("photos")) else LOGO}" alt="" loading="lazy"></div>
<h3>{e(n["title"])}</h3><p>{e(n.get("summary", ""))}</p><span class="d">{fdate(n.get("date"))}</span></a>''' for n in logros_n)
        logros = f'''<section class="band logros" id="logros"><div class="wrap">{head("Orgullo duartiano", "Logros <em>recientes</em>", "Proyectos, premios y reconocimientos de nuestros estudiantes y docentes.", f'<a class="link light" href="{u("noticias/")}?cat=Logros">Ver todos los logros {ic("arrow")}</a>')}<div class="lgrid">{cards}</div></div></section>'''
    progs = ''.join(f'''<article class="prog"><div class="ph"><img src="{img(p.get("img"), True) or LOGO}" alt="" loading="lazy"></div>
<div class="bd">{ich(prog_ic(p["name"]))}<p class="lvl">{e(p.get("level", ""))}</p><h3>{e(p["name"])}</h3><p>{e(p.get("desc", ""))}</p>
<ul class="chips">{''.join(f"<li>{e(s)}</li>" for s in p.get("skills", []))}</ul></div></article>''' for p in D.get('programs', []))
    oferta = f'''<section class="band" id="oferta"><div class="wrap">{head("Oferta académica", "Formación general y <em>técnico-profesional</em>", e(S.get("progIntro", "")))}<div class="pgrid">{progs}</div></div></section>'''
    lat = NEWS[:6]
    ncards = ''.join(news_card(n, i == 0) for i, n in enumerate(lat))
    news = f'''<section class="band tint nil" id="noticias"><div class="wrap">{head("Actualidad", "Noticias del <em>centro</em>", "", f'<a class="link" href="{u("noticias/")}">Todas las noticias {ic("arrow")}</a>')}<div class="ngrid">{ncards}</div></div></section>'''
    alb = ''.join(album_card(a, i == 0) for i, a in enumerate(ALBUMS[:5]))
    gal = f'''<section class="band" id="galeria"><div class="wrap">{head("Galería", "Momentos de nuestra <em>comunidad</em>", "", f'<a class="link" href="{u("galeria/")}">Ver todos los álbumes {ic("arrow")}</a>')}<div class="agrid">{alb}</div></div></section>''' if ALBUMS else ''
    adm = D.get('admissions', {})
    steps = ''.join(f'<li>{il(("building", "folder", "check")[min(i, 2)])}{e(s)}</li>' for i, s in enumerate(adm.get('steps', [])))
    docs = ''.join(f'<li>{il(doc_ic(s))}{e(s)}</li>' for s in adm.get('docs', []))
    two = f'''<section class="band two"><div class="wrap">
  <div id="agenda" class="nil">{head("Agenda", "Próximas <em>fechas</em>", "", f'<a class="link" href="{u("calendario/")}">Calendario completo {ic("arrow")}</a>')}{agenda_list(upcoming())}</div>
  <div id="admisiones">{head("Admisiones", "Inscripciones")}
    {f'<p class="notice">{e(adm["note"])}</p>' if adm.get("note") else ''}
    <ol class="steps">{steps}</ol>
    <h3 class="h-sm">Documentos requeridos</h3><ul class="docs">{docs}</ul>
    <p class="more"><a class="btn" href="#contacto">Contactar a secretaría</a></p></div>
</div></section>'''
    faq = ''.join(f'<details><summary>{il("help")}{e(q["q"])}</summary><p>{e(q["a"])}</p></details>' for q in D.get('faq', []))
    faqs = f'''<section class="band tint" id="preguntas"><div class="wrap narrow">{head("Familias y estudiantes", "Preguntas <em>frecuentes</em>")}<div class="faq">{faq}</div></div></section>''' if faq else ''
    mapq = re.sub(r'\s+', '+', S.get('name', '') + ' ' + 'Quisqueya San Pedro de Macorís')
    contact = f'''<section class="band contact" id="contacto"><div class="wrap">
  <div>{head("Contacto", "Visítanos o <em>escríbenos</em>")}
    <ul class="clist">
      <li>{ic("pin", "ic nil")}{il("pin")}<div><b>Dirección</b><span>{e(S.get("address", ""))}</span></div></li>
      {f'<li>{ic("phone", "ic nil")}{il("phone")}<div><b>Teléfono</b><a href="tel:{e(re.sub(r"[^0-9+]", "", S["phone"]))}">{e(S["phone"])}</a></div></li>' if S.get("phone") else ''}
      {f'<li>{ic("mail", "ic nil")}{il("mail")}<div><b>Correo</b><a href="mailto:{e(S["email"])}">{e(S["email"])}</a></div></li>' if S.get("email") else ''}
      <li>{ic("clock", "ic nil")}{il("clock")}<div><b>Horario</b><span>{e(S.get("hours", ""))}</span></div></li>
      {f'<li>{ic("fb", "ic nil")}{il("fb")}<div><b>Facebook</b><a href="{e(S["facebook"])}" rel="noopener" target="_blank">Síguenos en Facebook</a></div></li>' if S.get("facebook") else ''}
    </ul>
    <p class="more"><a class="btn" href="{e(S.get("mapUrl", "#"))}" rel="noopener" target="_blank">Cómo llegar</a></p></div>
  <div class="map"><iframe title="Mapa de ubicación del centro" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://www.google.com/maps?q={e(mapq)}&amp;output=embed"></iframe></div>
</div></section>'''
    site_abs = absu('')
    ld_org = {"@context": "https://schema.org", "@type": ["HighSchool", "EducationalOrganization"], "@id": site_abs + "#centro",
              "name": S['name'],
              "alternateName": [SITE_NAME, "Politécnico Juan Pablo Duarte", "Politécnico Juan Pablo Duarte y Diez", "Politécnico JPD",
                                "Liceo Juan Pablo Duarte", "Politécnico Duarte Quisqueya"],
              "url": site_abs, "logo": absu('logo.png'), "image": absu('logo.png'),
              "description": S.get('tagline', ''), "slogan": S.get('slogan', ''),
              "telephone": S.get('phone'), "email": S.get('email'),
              "address": {"@type": "PostalAddress", "streetAddress": "San Carlos c/25 #76", "addressLocality": "Quisqueya",
                          "addressRegion": "San Pedro de Macorís", "addressCountry": "DO"},
              "areaServed": "Quisqueya, San Pedro de Macorís", "sameAs": [S['facebook']] if S.get('facebook') else []}
    ld_site = {"@context": "https://schema.org", "@type": "WebSite", "name": SITE_NAME,
               "alternateName": [S['name'], "Politécnico Juan Pablo Duarte", "Politécnico JPD"], "url": site_abs,
               "inLanguage": "es-DO", "publisher": {"@id": site_abs + "#centro"}}
    extra = ''.join(f'<script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>' for x in (ld_org, ld_site))
    efem = (FRA.seccion(FR, TODAY, il) if FRASE else '') + EFM.home_section(EF, u, ic)
    ribbon_items = [p['name'] for p in D.get('programs', [])] + S.get('values', [])
    ribbon_one = ''.join(f'<span>{e(t)}</span>' for t in ribbon_items)
    ribbon = f'<div class="ribbon" aria-hidden="true"><div class="ribbon-track">{ribbon_one}{ribbon_one}</div></div>' if ribbon_items else ''
    st = ''.join(f'<div class="stat">{ich(stat_ic(lbl))}<b data-count="{n}">{n}</b><span>{e(lbl)}</span></div>' for n, lbl in stats())
    statband = f'<section class="statband" aria-label="El centro en cifras"><div class="wrap">{st}</div></section>' if st else ''
    vids = f'''<section class="band dark" id="videos"><div class="wrap">{head("Videos", "Míralo en <em>movimiento</em>", "Actividades, proyectos y momentos de nuestra comunidad educativa.", f'<a class="link light" href="{u("videos/")}">Todos los videos {ic("arrow")}</a>')}<div class="vgrid">{''.join(video_card(v) for v in VIDEOS[:3])}</div></div></section>''' if VIDEOS else ''
    def orden(d):
        return hero + fotos_adaptables(secciones(d))

    def secciones(d):
        if d in ('ilustrado', 'elegante', 'bandera'):   # hoy en el centro → quiénes somos → qué se estudia e inscripción → vida escolar → ayuda y contacto
            return itiles + panels + birthday_section() + news + efem + welcome + about + statband + facts + ribbon + quick + oferta + two + honor_home() + logros + vids + gal + testi_section() + access_section() + faqs + contact
        return itiles + panels + facts + ribbon + quick + birthday_section() + efem + welcome + about + statband + honor_home() + logros + oferta + news + vids + gal + testi_section() + access_section() + two + faqs + contact
    body = orden(DISENO)
    page('', S['name'], body, cur='', extra_head=extra, full_title=f'{S["name"]} | Quisqueya, San Pedro de Macorís',
         desc=f'Sitio oficial del {S["name"]}, centro educativo público de Quisqueya, San Pedro de Macorís (Distrito 05-08, MINERD). Bachillerato técnico, noticias, calendario escolar, inscripciones y contacto.')
    global DISENO_PAG   # vista previa de cada diseño para el panel; no sale en buscadores ni en el mapa del sitio
    for d in ('ilustrado', 'elegante', 'bandera', 'academico', 'clasico'):
        DISENO_PAG = d
        page(f'vista/{d}/', S['name'], orden(d), cur='', extra_head=NOINDEX)
        SITEMAP.remove(f'vista/{d}/')
    DISENO_PAG = DISENO


def build_news():
    chips = '<div class="chips-f" role="group" aria-label="Filtrar por categoría"><button type="button" aria-pressed="true" data-f="">Todas</button>' + \
        ''.join(f'<button type="button" aria-pressed="false" data-f="{e(c)}">{e(c)}</button>' for c in CATS) + '</div>'
    cards = ''.join(news_card(n) for n in NEWS)
    body = f'''<section class="band page-top"><div class="wrap">
  <div class="sec-head"><div><p class="kicker">Actualidad</p><h1>Noticias</h1><p class="lead">Actividades, logros y avisos del {e(S["name"])}.</p></div>{chips}</div>
  <h2 class="vh">Listado de noticias</h2>
  <div class="ngrid list" data-filter>{cards}</div>
  <p class="empty" data-none hidden>No hay noticias en esta categoría.</p>
</div></section>'''
    page('noticias/', 'Noticias', body, cur='noticias/', crumbs=[('Noticias', '')])
    for i, n in enumerate(NEWS):
        ph = photos(n.get('photos'))
        lead = f'<figure class="art-lead"><img src="{img(ph[0])}" alt="" data-lb="art" data-i="0"></figure>' if ph else ''
        gal = ''
        if len(ph) > 1:
            gal = '<div class="art-gal" aria-label="Fotos">' + ''.join(
                f'<button type="button" data-lb="art" data-i="{j}" data-src="{img(p)}" aria-label="Ver foto {j + 1} de {len(ph)}"><img src="{img(p, True)}" alt="" loading="lazy"></button>'
                for j, p in enumerate(ph)) + '</div>'
        lb = json.dumps([img(p) for p in ph])
        src = f'<p class="src"><a href="{e(n["source"])}" rel="noopener" target="_blank">{ic("fb")} Ver la publicación original</a></p>' if n.get('source') else ''
        link = absu(f'noticias/{n["id"]}/')
        rel = [x for x in NEWS if x['id'] != n['id'] and x.get('cat') == n.get('cat')][:3] or [x for x in NEWS if x['id'] != n['id']][:3]
        body = f'''<article class="band article"><div class="wrap art-grid">
  <div class="art-main" data-photos='{e(lb)}'>
    <p class="meta"><a class="cat" href="{u("noticias/")}?cat={e(n.get("cat", ""))}">{e(n.get("cat", ""))}</a><time datetime="{e(n.get("date", ""))}">{fdate(n.get("date"))}</time></p>
    <h1>{e(n["title"])}</h1>
    {f'<p class="art-sum">{e(n["summary"])}</p>' if n.get("summary") else ''}
    {lead}
    <div class="prose">{paras(n.get("body"))}</div>
    {gal}{src}
    <div class="share"><span>Compartir</span>
      <a href="https://wa.me/?text={e(html.escape(n["title"]))}%20{e(link)}" rel="noopener" target="_blank" aria-label="Compartir por WhatsApp">{ic("wa")}</a>
      <a href="https://www.facebook.com/sharer/sharer.php?u={e(link)}" rel="noopener" target="_blank" aria-label="Compartir en Facebook">{ic("fb")}</a>
      <button type="button" data-copy="{e(link)}" aria-label="Copiar enlace">{ic("link")}</button>
    </div>
  </div>
  <div class="art-side"><h2>Más noticias</h2>{''.join(news_card(x) for x in rel)}<p><a class="link" href="{u("noticias/")}">Todas las noticias {ic("arrow")}</a></p></div>
</div></article>'''
        page(f'noticias/{n["id"]}/', n['title'], body, cur='noticias/', desc=n.get('summary', ''),
             image=img(ph[0]) if ph else '', kind='article', crumbs=[('Noticias', u('noticias/')), (n['title'], '')])


def build_gallery():
    body = f'''<section class="band page-top"><div class="wrap">
  <div class="sec-head"><div><p class="kicker">Galería</p><h1>Álbumes de fotos</h1><p class="lead">Actos, proyectos y celebraciones de nuestra comunidad educativa.</p></div></div>
  <div class="agrid all">{''.join(album_card(a) for a in ALBUMS)}</div>
</div></section>'''
    page('galeria/', 'Galería', body, cur='galeria/', crumbs=[('Galería', '')])
    for a in ALBUMS:
        lb = json.dumps([img(p) for p in a['photos']])
        grid = ''.join(f'<button type="button" data-lb="alb" data-i="{j}" data-src="{img(p)}" aria-label="Ver foto {j + 1} de {len(a["photos"])}"><img src="{img(p, True)}" alt="" loading="lazy"></button>' for j, p in enumerate(a['photos']))
        more = f'<p><a class="link" href="{u("noticias/" + a["news"] + "/")}">Leer la noticia {ic("arrow")}</a></p>' if a.get('news') else ''
        body = f'''<section class="band page-top"><div class="wrap" data-photos='{e(lb)}'>
  <div class="sec-head"><div><p class="kicker">Álbum · {fdate(a["date"])}</p><h1>{e(a["title"])}</h1><p class="lead">{len(a["photos"])} fotografías</p></div>{more}</div>
  <div class="pgal">{grid}</div>
</div></section>'''
        page(f'galeria/{a["id"]}/', a['title'], body, cur='galeria/', image=img(a['photos'][0]),
             desc=f'Álbum de fotos: {a["title"]}', crumbs=[('Galería', u('galeria/')), (a['title'], '')])


def build_calendar():
    cal = sorted(D.get('calendar', []), key=lambda c: c.get('date', ''))
    evs = sorted(D.get('events', []), key=lambda c: c.get('date', ''))
    data = [{'t': c['title'], 'd': c['date'], 'e': c.get('end') or '', 'k': c.get('kind', 'otro')} for c in cal] + \
           [{'t': ev['title'], 'd': ev['date'], 'e': '', 'k': 'evento', 's': ' · '.join(x for x in (ev.get('time'), ev.get('place')) if x)} for ev in evs]
    groups = {}
    for it in sorted(data, key=lambda x: x['d']):
        groups.setdefault(it['d'][:7], []).append(it)
    lst = ''
    for m, its in groups.items():
        lst += f'<h3 class="h-month">{fmonth(m + "-01").capitalize()}</h3><ul class="agenda">' + ''.join(
            f'<li class="k-{e(it["k"])}">{date_box(it["d"])}{ich(fecha_ic(it["t"], it["k"]), "c-" + it["k"])}<div><h3>{e(it["t"])}{NOW_TAG if it["e"] and it["e"] != it["d"] and pdate(it["d"]) <= TODAY <= pdate(it["e"]) else ""}</h3><p>{e(KIND.get(it["k"], "Actividad del centro"))}{" · hasta el " + fdate(it["e"]) if it["e"] and it["e"] != it["d"] else ""}{" · " + e(it.get("s")) if it.get("s") else ""}</p></div></li>'
            for it in its) + '</ul>'
    legend = ''.join(f'<span class="lg-i k-{k}">{v}</span>' for k, v in list(KIND.items())[:5]) + '<span class="lg-i k-evento">Actividad del centro</span>'
    pdf = f'<a class="btn ghost-d" href="{e(S["calUrl"])}" rel="noopener" target="_blank">{ic("doc")} Calendario oficial del MINERD (PDF)</a>' if S.get('calUrl') else ''
    pdf = f'<span class="head-acts"><a class="btn" href="{u("efemerides/")}">{ic("cal")} Efemérides</a>{pdf}</span>'
    body = f'''<section class="band page-top"><div class="wrap">
  <div class="sec-head"><div><p class="kicker">Año escolar</p><h1>Calendario escolar</h1><p class="lead">Fechas del año escolar y actividades del centro.</p></div>{pdf}</div>
  <div class="calwrap">
    <div class="cal" data-cal='{e(json.dumps(data, ensure_ascii=False))}'>
      <div class="cal-top"><button type="button" class="icon-btn" data-prev aria-label="Mes anterior">{ic("arrow", "ic r180")}</button><h2 aria-live="polite"></h2><button type="button" class="icon-btn" data-next aria-label="Mes siguiente">{ic("arrow")}</button></div>
      <div class="cal-grid" role="group" aria-label="Días del mes"></div>
      <div class="legend">{legend}</div>
    </div>
    <div class="cal-list">{lst}</div>
  </div>
</div></section>'''
    page('calendario/', 'Calendario escolar', body, cur='calendario/', crumbs=[('Calendario escolar', '')])


def build_staff():
    secs = ''
    for g, label in GROUPS:
        ppl = [s for s in STAFF if s.get('group') == g]
        if not ppl:
            continue
        cards = ''.join(f'''<li class="person"><span class="av">{f'<img src="{img(s["img"], True)}" alt="" loading="lazy">' if img_name(s.get("img")) else f'<span>{e("".join(w[0] for w in s["name"].split()[:2]))}</span>'}</span><b>{e(s["name"])}</b><small>{e(s.get("role", ""))}</small></li>''' for s in ppl)
        secs += f'<h2 class="h-group">{ich({"gestion": "building", "apoyo": "amor"}.get(g, "teacher"))}{label}</h2><ul class="people">{cards}</ul>'
    body = f'''<section class="band page-top"><div class="wrap">
  <div class="sec-head"><div><p class="kicker">Nuestra gente</p><h1>Equipo del centro</h1><p class="lead">Directivos, orientadores, personal de apoyo y docentes que acompañan cada día a nuestros estudiantes.</p></div></div>
  {secs}
</div></section>'''
    page('equipo/', 'Nuestro equipo', body, cur='#nosotros', crumbs=[('Nuestro equipo', '')])


def build_resources():
    if DOCS:
        cats = []
        for d in DOCS:
            if d.get('cat') and d['cat'] not in cats:
                cats.append(d['cat'])
        chips = '<div class="chips-f" role="group" aria-label="Filtrar"><button type="button" aria-pressed="true" data-f="">Todos</button>' + ''.join(f'<button type="button" aria-pressed="false" data-f="{e(c)}">{e(c)}</button>' for c in cats) + '</div>' if len(cats) > 1 else ''
        items = ''
        for d in DOCS:
            link = d.get('url') or (u('files/' + d['file']) if d.get('file') else '')
            items += f'''<li class="res" id="recurso-{e(d["id"])}" data-cat="{e(d.get("cat", ""))}">{ic("doc", "ic big nil")}{ich("doc")}<div><p class="meta"><span class="cat">{e(d.get("cat", ""))}</span>{f'<time>{fdate(d.get("date"))}</time>' if d.get("date") else ''}</p>
<h3>{e(d["title"])}</h3>{f'<p>{e(d["desc"])}</p>' if d.get("desc") else ''}
<p class="res-acts"><button type="button" class="btn sm" data-view="{e(link)}" data-title="{e(d["title"])}">Ver aquí</button><a class="btn sm ghost-d" href="{e(link)}" rel="noopener" target="_blank">Abrir {ic("ext")}</a></p></div></li>'''
        content = f'{chips}<ul class="reslist" data-filter>{items}</ul><p class="empty" data-none hidden>No hay recursos en esta categoría.</p>'
    else:
        content = '<p class="empty">Pronto publicaremos aquí circulares, formularios, guías y otros documentos del centro.</p>'
    links = ''.join(f'<li><a href="{e(l["url"])}" rel="noopener" target="_blank">{e(l["label"])} {ic("ext")}</a></li>' for l in D.get('links', []))
    body = f'''<section class="band page-top"><div class="wrap">
  <div class="sec-head"><div><p class="kicker">Documentos</p><h1>Recursos</h1><p class="lead">Circulares, formularios, videos y materiales para familias, estudiantes y docentes.</p></div></div>
  {content}
  <h2 class="h-group">{ich("web")}Enlaces de interés</h2><ul class="links">{links}</ul>
</div></section>
<div class="viewer" id="viewer" hidden role="dialog" aria-modal="true" aria-labelledby="viewer-t">
  <div class="viewer-box"><div class="viewer-top"><h2 id="viewer-t"></h2><a class="btn sm ghost-d" target="_blank" rel="noopener">Abrir en su sitio {ic("ext")}</a><button class="icon-btn" type="button" data-close aria-label="Cerrar">{ic("close")}</button></div>
  <div class="viewer-frame"></div></div>
</div>'''
    page('recursos/', 'Recursos', body, cur='recursos/', crumbs=[('Recursos', '')])


def build_videos():
    if VIDEOS:
        content = f'<div class="vgrid all">{"".join(video_card(v) for v in VIDEOS)}</div>'
    else:
        content = '<p class="empty">Pronto publicaremos aquí los videos de nuestras actividades.</p>'
    body = f'''<section class="band page-top"><div class="wrap">
  <div class="sec-head"><div><p class="kicker">Videos</p><h1>Míralo en <em>movimiento</em></h1><p class="lead">Videos de actividades, proyectos y reconocimientos, desde YouTube, Facebook, TikTok, Instagram, Google Drive u OneDrive, sin salir del portal.</p></div></div>
  {content}
</div></section>'''
    page('videos/', 'Videos', body, cur='videos/', crumbs=[('Videos', '')])


def build_access():
    body = f'''<section class="band page-top access-page"><div class="wrap">
  <div class="sec-head"><div><p class="kicker">Plataforma JPD Digital</p><h1>Acceso <em>institucional</em></h1>
  <p class="lead">Área privada para estudiantes, familias, docentes y personal del centro. Entra con tu correo y contraseña, o con un código que llega a tu correo.</p></div></div>
  <div id="jpd-app" class="jpd-app" data-url="{SUPABASE_URL}" data-key="{SUPABASE_KEY}" aria-live="polite"><p class="jp-load">Cargando…</p>
    <noscript><p>Para entrar al área privada necesitas activar JavaScript en tu navegador.</p></noscript></div>
  <ul class="acc-feats light"><li>{ic("shield")}<span><b>Seguro</b>Tu contraseña se guarda cifrada y nadie del centro puede verla.</span></li>
  <li>{ic("lock")}<span><b>Privado</b>Cada estudiante y su familia ven únicamente sus calificaciones.</span></li>
  <li>{ic("doc")}<span><b>Conectado</b>Las notas provienen del Registro Digital que los docentes trabajan en OneDrive.</span></li></ul>
</div></section>
<script src="{u("assets/vendor/supabase.js")}?v={VER}" defer></script>
<script>window.JPD_IC={json.dumps({k: dentro(k) for k in PRIV_IC})}</script>
<script src="{u("assets/acceso.js")}?v={VER}" defer></script>'''
    page('acceso/', 'Acceso institucional', body, cur='acceso/', crumbs=[('Acceso institucional', '')], desc='Área privada del Politécnico Juan Pablo Duarte y Díez para estudiantes, familias, docentes y personal.')


PRIV_IC = ['home', 'users', 'userplus', 'report', 'grad', 'family', 'inbox', 'chat', 'chart', 'admin', 'log', 'user', 'news', 'star', 'cal', 'photo', 'play', 'medal', 'quote', 'folder', 'book', 'team', 'cake', 'help',
           'form', 'web', 'school', 'alert', 'progress', 'bulb', 'exam', 'eye', 'check', 'link', 'palette']


SUPABASE_URL = 'https://raxytyzcvmwbwljgabdp.supabase.co'
SUPABASE_KEY = 'sb_publishable_3QamKCij8hv3Fekn46_xzw_4zhKG4X-'   # clave pública: la seguridad la dan las reglas por fila


MS_LOGO = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="#f25022" d="M2 2h9.5v9.5H2z"/><path fill="#7fba00" d="M12.5 2H22v9.5h-9.5z"/><path fill="#00a4ef" d="M2 12.5h9.5V22H2z"/><path fill="#ffb900" d="M12.5 12.5H22V22h-9.5z"/></svg>'


def build_404():
    body = f'''<section class="band page-top"><div class="wrap narrow center">
  <p class="kicker">Error 404</p><h1>No encontramos esa página</h1>
  <p class="lead">Es posible que el enlace haya cambiado. Puedes volver al inicio o buscar lo que necesitas.</p>
  <p><a class="btn" href="{u("")}">Ir al inicio</a> <button class="btn ghost-d" type="button" data-search>Buscar</button></p>
</div></section>'''
    page('404.html', 'Página no encontrada', body)
    SITEMAP.remove('404.html')


def build_ayuda():
    """Lo que sabe el asistente. Sale del contenido del portal, así que se actualiza al editar el panel."""
    adm = D.get('admissions', {})
    acc, tel, cor = u('acceso/'), S.get('phone', ''), S.get('email', '')
    plat = ['Abrir la plataforma', acc]
    con = ['Ver contacto', u('') + '#contacto']
    lst = lambda xs: '\n'.join('• ' + x for x in xs)
    pro = D.get('programs', [])
    E = [
        ['Horario', 'horario hora abren abierto cierra cierran jornada entrada salida atienden atencion temprano', f'Horario del centro: {S.get("hours", "")}', [con]],
        ['Ubicación', 'donde ubicacion direccion llegar queda mapa ubicado localizar', f'Estamos en {S.get("address", "")}.', [['Cómo llegar', S.get('mapUrl') or u('') + '#contacto']]],
        ['Teléfono y correo', 'telefono llamar correo email contacto contactar comunicar comunicarme numero secretaria escribir facebook redes', f'Teléfono: {tel}\nCorreo: {cor}\nTambién puedes escribirnos por la página de Facebook del centro.', [con] + ([['Facebook', S['facebook']]] if S.get('facebook') else [])],
        ['Cómo inscribirse', 'inscripcion inscribir inscribo inscribirme matricula admision cupo cupos entrar nuevo ingreso requisito requisitos pasos', lst(adm.get('steps', [])) + ('\n' + adm['note'] if adm.get('note') else ''), [['Ver inscripciones', u('') + '#admisiones']]],
        ['Documentos para inscribirse', 'documento documentos papeles requisito requisitos acta nacimiento fotos cedula llevar inscripcion inscribir necesito', 'Para la inscripción se piden:\n' + lst(adm.get('docs', [])), [['Ver inscripciones', u('') + '#admisiones']]],
        ['Oferta académica', 'oferta carrera carreras tecnico tecnica bachillerato estudiar especialidad electricidad electrica instalaciones programa programas optativa steam robotica ofrecen', 'El centro ofrece:\n' + lst(p['name'] + (f' ({p["level"]})' if p.get('level') else '') for p in pro), [['Ver la oferta', u('') + '#oferta']]],
        ['Misión, visión y valores', 'mision vision valores filosofia principios', f'Misión: {S.get("mission", "")}\nVisión: {S.get("vision", "")}\nValores: {", ".join(S.get("values", []))}.', [['Conoce el centro', u('') + '#nosotros']]],
        ['Historia del centro', 'historia fundacion fundado inauguracion inaugurado antes liceo origen', (S.get('history', '').split('\n') + ['', ''])[1] or S.get('history', ''), [['Leer la historia', u('') + '#nosotros']]],
        ['Dirección del centro', 'directora director dirige quien autoridad', f'{S.get("directorRole", "Dirección")}: {S.get("director", "")}.', [['Ver el equipo', u('equipo/')]]],
        ['Equipo y docentes', 'docente docentes profesor profesora profesores maestro maestra maestros equipo personal orientacion orientadora psicologa', 'En la página del equipo están la gestión, la orientación y todos los docentes con su área.', [['Ver el equipo', u('equipo/')]]],
        ['Instalaciones', 'instalaciones laboratorio laboratorios comedor cancha aulas biblioteca espacios', 'El centro cuenta con:\n' + lst(S.get('facilities', [])), [['Conoce el centro', u('') + '#nosotros']]],
        ['Datos oficiales', 'codigo distrito regional sigerd modalidad publico privado sector', f'Código {S.get("code", "")}, Distrito {S.get("district", "")}, {S.get("regional", "")}. Centro {S.get("sector", "").lower()}, modalidad {S.get("modality", "")}.', []],
        ['Ver las calificaciones', 'nota notas calificacion calificaciones hijo hija boletin promedio ver consultar publicada puntuacion', 'Las calificaciones se ven en la plataforma, con tu correo. Cada estudiante y su familia ven solo las suyas.\nEl guion (—) indica que esa nota aún no se ha publicado; no es un cero. Yo no tengo acceso a las notas.', [plat]],
        ['Entrar a la plataforma', 'entrar acceder acceso ingresar plataforma sesion cuenta usuario jpd digital iniciar login', '1. Abre «Acceso».\n2. Escribe tu correo y tu contraseña, o pide un código a tu correo.\n3. Pulsa «Entrar».\nSi es tu primera vez, pulsa «Solicitar acceso».', [plat]],
        ['Olvidé mi contraseña', 'olvide olvido contrasena clave recuperar perdi cambiar restablecer codigo enlace', 'En la página de acceso, pulsa «¿Olvidaste tu contraseña?», o entra con un código que llega a tu correo. Nunca compartas tu contraseña.', [plat]],
        ['Solicitar una cuenta', 'solicitar solicitud crear cuenta registrar registrarme registro primera acceso padre madre tutor', 'En la página de acceso, pulsa «Solicitar acceso» y completa tus datos. La administración revisa cada solicitud antes de aprobarla.', [plat]],
        ['Corregir una nota', 'corregir error equivocada equivocado mal incorrecta nota reclamo reclamar revisar', 'Si crees que una nota tiene un error, habla con el docente de la asignatura o con la secretaría. Los docentes la corrigen en el Registro Digital (Excel), no en el portal.', [con]],
        ['Marcar un estudiante retirado', 'retirado retirados retirar reactivar abandono marcar', 'Es solo para el personal: en «Mis secciones» o «Consultar notas», abre al estudiante y pulsa «Marcar como retirado». Si regresa, pulsa «Reactivar». No borra sus notas.', [plat]],
        ['Noticias', 'noticia noticias novedades actualidad ultimo avisos aviso', ('Lo más reciente:\n' + lst(n['title'] for n in NEWS[:3])) if NEWS else 'Las novedades del centro están en Noticias.', [['Ver noticias', u('noticias/')]]],
        ['Fotos y videos', 'foto fotos galeria album albumes video videos imagen imagenes', 'Las fotos de las actividades están en la Galería y los videos en su propia página.', [['Ver galería', u('galeria/')], ['Ver videos', u('videos/')]]],
        ['Recursos', 'recurso recursos descargar guia guias formulario formularios circular pdf material', 'Los documentos y enlaces útiles del centro se publican en Recursos.', [['Ver recursos', u('recursos/')]]],
        ['Efemérides', 'efemeride efemerides conmemora celebra', 'Cada día publicamos la efeméride del calendario escolar.', [['Ver efemérides', u('efemerides/')]]],
        *([['Frase del día', 'frase frases versiculo biblia motivacion cita pensamiento', 'Cada día publicamos un versículo, una cita o una frase del centro.', [['Ver la frase de hoy', u('') + '#frase']]]] if FRASE else []),
        ['Letra y contraste', 'letra grande contraste accesibilidad leer vista tamano', 'Arriba, en «Accesibilidad», puedes agrandar la letra o activar el alto contraste.', []],
        ['Necesito ayuda personal', 'acoso bullying maltrato violencia agreden pegan amenaza miedo triste deprimido suicidio morir matarme abuso', 'Lo que cuentas es importante y no tienes que resolverlo a solas. Habla hoy con un adulto de confianza o con el equipo de orientación del centro. Si hay peligro ahora mismo, llama al 9-1-1.', [con]],
    ]
    E += [[q['q'], q['q'], q['a'], [['Ver preguntas frecuentes', u('') + '#preguntas']]] for q in D.get('faq', [])]
    cal = [{'t': c['title'], 'd': c['date'], 'e': c.get('end') or '', 'k': c.get('kind', '')} for c in D.get('calendar', []) if c.get('date')] + \
          [{'t': x['title'], 'd': x['date'], 'e': '', 'k': 'evento'} for x in D.get('events', []) if x.get('date')]
    (OUT / 'ayuda.json').write_text(json.dumps({'e': [x for x in E if x[2].strip()], 'cal': sorted(cal, key=lambda c: c['d']), 'curl': u('calendario/'), 'buscar': u('search.json'),
                                                'no': f'No encontré esa respuesta en el portal. Puedes escribirla con otras palabras o comunicarte con el centro: {tel} · {cor}', 'con': con}, ensure_ascii=False), encoding='utf-8')


def build_extras():
    # índice de búsqueda
    idx = [{'t': n['title'], 's': n.get('summary', ''), 'u': u(f'noticias/{n["id"]}/'), 'k': 'Noticia', 'd': fdate(n.get('date'))} for n in NEWS]
    idx += [{'t': c['title'], 's': KIND.get(c.get('kind'), ''), 'u': u('calendario/'), 'k': 'Calendario', 'd': fdate(c.get('date'))} for c in D.get('calendar', [])]
    idx += [{'t': ev['title'], 's': ev.get('place', ''), 'u': u('calendario/'), 'k': 'Agenda', 'd': fdate(ev.get('date'))} for ev in D.get('events', [])]
    idx += [{'t': d['title'], 's': d.get('desc', ''), 'u': u(f'recursos/#recurso-{d["id"]}'), 'k': 'Recurso', 'd': fdate(d.get('date'))} for d in DOCS]
    idx += [{'t': v['title'], 's': v.get('desc', ''), 'u': u(f'videos/#video-{v.get("id", "")}'), 'k': 'Video', 'd': fdate(v.get('date'))} for v in VIDEOS]
    idx += [{'t': a['title'], 's': f'{len(a["photos"])} fotos', 'u': u(f'galeria/{a["id"]}/'), 'k': 'Álbum', 'd': fdate(a.get('date'))} for a in ALBUMS]
    idx += [{'t': s['name'], 's': s.get('role', ''), 'u': u('equipo/'), 'k': 'Equipo', 'd': ''} for s in STAFF]
    idx += [{'t': q['q'], 's': q['a'], 'u': u('') + '#preguntas', 'k': 'Pregunta frecuente', 'd': ''} for q in D.get('faq', [])]
    idx += [{'t': p['name'], 's': p.get('desc', ''), 'u': u('') + '#oferta', 'k': 'Oferta académica', 'd': ''} for p in D.get('programs', [])]
    for d, its in EF.window(back=0, ahead=366):
        idx += [{'t': x['t'], 's': x.get('d', ''), 'u': u(f'efemerides/{d.strftime("%m-%d")}/'), 'k': 'Efeméride', 'd': fdate(d.isoformat())} for x in its]
    (OUT / 'search.json').write_text(json.dumps(idx, ensure_ascii=False), encoding='utf-8')
    build_ayuda()
    man = {"name": S['name'], "short_name": "JPD Quisqueya", "lang": "es-DO", "start_url": BASE, "scope": BASE,
           "display": "standalone", "background_color": "#ffffff", "theme_color": "#0b2a5c",
           "description": S.get('tagline', ''),
           "icons": [{"src": u("icon-192.png"), "sizes": "192x192", "type": "image/png"},
                     {"src": u("icon-512.png"), "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]}
    (OUT / 'manifest.webmanifest').write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding='utf-8')
    sw = (ROOT / 'assets' / 'sw.js').read_text(encoding='utf-8').replace('__VER__', VER).replace('__BASE__', BASE)
    (OUT / 'sw.js').write_text(sw, encoding='utf-8')
    if URL:
        sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + \
             ''.join(f'  <url><loc>{e(absu(p))}</loc></url>\n' for p in SITEMAP) + '</urlset>\n'
        (OUT / 'sitemap.xml').write_text(sm, encoding='utf-8')
        (OUT / 'robots.txt').write_text(f'User-agent: *\nAllow: /\nDisallow: {BASE}admin/\nSitemap: {URL}/sitemap.xml\n', encoding='utf-8')
    (OUT / '.nojekyll').write_text('', encoding='utf-8')


def main():
    global VER
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    h = hashlib.sha1()
    for f in ('assets/site.css', 'assets/site.js', 'assets/sw.js', 'assets/acceso.js', 'assets/ayuda.js', 'admin/index.html', 'assets/vendor/xlsx.full.min.js', 'iconos.py', 'data/site.json', 'data/efemerides.json', 'data/frases.json', 'frases.py', 'build.py', 'efemerides.py'):
        h.update((ROOT / f).read_bytes())
    VER = h.hexdigest()[:8]
    shutil.copytree(ROOT / 'assets', OUT / 'assets', ignore=shutil.ignore_patterns('sw.js'))
    shutil.copytree(ROOT / 'admin', OUT / 'admin')
    adm = OUT / 'admin' / 'index.html'
    adm.write_text(con_csp(adm.read_text(encoding='utf-8'), 'admin'), encoding='utf-8')
    if (ROOT / 'files').is_dir():
        shutil.copytree(ROOT / 'files', OUT / 'files')
    for f in ROOT.glob('google*.html'):
        shutil.copy2(f, OUT / f.name)
    make_images()
    build_index(); build_news(); build_gallery(); build_calendar(); build_staff(); build_honors(); build_resources(); build_videos(); build_access(); build_404()
    logo = ROOT / 'img' / img_name(S.get('logo')) if img_name(S.get('logo')) and not img_name(S.get('logo')).startswith('http') else None
    EFM.build_pages(EF, page, u, ic, OUT, logo, (URL.replace('https://', '') if URL else 'politecnicojpd.github.io'), absu)
    if FRASE:
        FRA.construir(FR, TODAY, il, OUT)
    build_extras()
    print(f'Sitio generado en {OUT} · {len(SITEMAP)} páginas · {len(IMG_OK)} fotos en uso · versión {VER}')


if __name__ == '__main__':
    main()
