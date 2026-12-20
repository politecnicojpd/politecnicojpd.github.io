"""Efemérides del día para el portal del Politécnico Juan Pablo Duarte y Díez.

Lee data/efemerides.json (calendario escolar del MINERD) y produce:
  - la sección «Efeméride del día» de la portada,
  - la página /efemerides/ con el calendario completo,
  - una página y una imagen (1080×1080) por cada día con efeméride, lista para compartir,
  - efemerides.json, que la portada usa para cambiar de efeméride justo a medianoche.
El portal se vuelve a publicar cada mañana, así que la efeméride aparece sola el día que corresponde.
"""
import calendar
import datetime as dt
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
       'septiembre', 'octubre', 'noviembre', 'diciembre']
DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
CATS = {  # clave: (etiqueta, color de acento, orden de importancia)
    'patria': ('Fecha patria', '#c8102e', 0),
    'educacion': ('Educación', '#2f6fd6', 1),
    'personaje': ('Personaje ilustre', '#b8862b', 2),
    'religiosa': ('Festividad', '#7a4fb3', 3),
    'sociedad': ('Sociedad y cultura', '#1f8a6b', 4),
    'ambiente': ('Medio ambiente', '#3f9a3a', 5),
    'internacional': ('Día internacional', '#5b6b85', 6),
}
NAVY, NAVY2, RED, WHITE = (11, 42, 92), (6, 22, 52), (200, 16, 46), (255, 255, 255)


def e(s):
    return html.escape(str(s if s is not None else ''), quote=True)


def easter(y):
    a = y % 19; b = y // 100; c = y % 100; d = b // 4; ee = b % 4; f = (b + 8) // 25
    g = (b - f + 1) // 3; h = (19 * a + b - d - g + 15) % 30; i = c // 4; k = c % 4
    l = (32 + 2 * ee + 2 * i - h - k) % 7; m = (a + 11 * h + 22 * l) // 451
    mo = (h + l - 7 * m + 114) // 31; da = ((h + l - 7 * m + 114) % 31) + 1
    return dt.date(y, mo, da)


def last_weekday(y, m, wd):
    last = dt.date(y, m, calendar.monthrange(y, m)[1])
    return last - dt.timedelta((last.weekday() - wd) % 7)


def movable_date(rule, y):
    if rule.startswith('easter'):
        return easter(y) + dt.timedelta(int(rule[6:]))
    _, wd, mm = rule.split('-')
    return last_weekday(y, int(mm), {'mon': 0, 'tue': 1, 'wed': 2, 'thu': 3, 'fri': 4, 'sat': 5, 'sun': 6}[wd])


def fdate(d):
    return f'{d.day} de {MES[d.month - 1]}'


def fdate_long(d):
    return f'{DIA[d.weekday()]} {d.day} de {MES[d.month - 1]} de {d.year}'


class Efemerides:
    def __init__(self, today):
        self.today = today
        self.data = json.loads((ROOT / 'data' / 'efemerides.json').read_text(encoding='utf-8'))
        self.by_md = {}
        for x in self.data.get('fijas', []):
            self.by_md.setdefault(x['md'], []).append(x)

    def items(self, d):
        out = list(self.by_md.get(d.strftime('%m-%d'), []))
        for x in self.data.get('moviles', []):
            if movable_date(x['rule'], d.year) == d:
                out.append(x)
        out.sort(key=lambda x: CATS.get(x.get('k'), CATS['internacional'])[2])
        return out

    def window(self, back=30, ahead=366):
        """Días con efeméride, de hace `back` días a `ahead` días, sin repetir mes-día."""
        seen, res = set(), []
        for n in range(-back, ahead):
            d = self.today + dt.timedelta(n)
            md = d.strftime('%m-%d')
            if md in seen:
                continue
            it = self.items(d)
            if it:
                seen.add(md)
                res.append((d, it))
        return res


# ---------------- imagen 1080×1080 ----------------
def _fonts():
    from PIL import ImageFont
    f = ROOT / 'fonts'
    return {
        'xb': lambda s: ImageFont.truetype(str(f / 'LibreFranklin-ExtraBold.ttf'), s),
        'sb': lambda s: ImageFont.truetype(str(f / 'LibreFranklin-SemiBold.ttf'), s),
        'rg': lambda s: ImageFont.truetype(str(f / 'SourceSans3-Regular.ttf'), s),
        'ss': lambda s: ImageFont.truetype(str(f / 'SourceSans3-SemiBold.ttf'), s),
        'it': lambda s: ImageFont.truetype(str(f / 'SourceSans3-Italic.ttf'), s),
    }


def _wrap(draw, text, font, width):
    words, lines, cur = text.split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if draw.textlength(t, font=font) <= width:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def _fit(draw, text, maker, width, sizes, max_lines):
    for s in sizes:
        f = maker(s)
        ls = _wrap(draw, text, f, width)
        if len(ls) <= max_lines:
            return f, ls, s
    f = maker(sizes[-1])
    ls = _wrap(draw, text, f, width)[:max_lines]
    ls[-1] = ls[-1].rstrip('.,;') + '…'
    return f, ls, sizes[-1]


def _hex(c):
    c = c.lstrip('#')
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def make_image(d, items, logo_path, out_path, site_label):
    from PIL import Image, ImageDraw, ImageFilter
    W = H = 1080
    F = _fonts()
    main = items[0]
    accent = _hex(CATS.get(main.get('k'), CATS['internacional'])[1])
    # fondo: degradado diagonal azul marino + brillo suave (sin bordes duros)
    big = Image.linear_gradient('L').resize((W * 2, H * 2)).rotate(-40, resample=Image.BICUBIC)
    mask = big.crop((W // 2, H // 2, W // 2 + W, H // 2 + H))
    img = Image.composite(Image.new('RGB', (W, H), NAVY2), Image.new('RGB', (W, H), NAVY), mask)
    glow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(glow).ellipse((520, -320, 1400, 480), fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(170))
    img = Image.composite(Image.new('RGB', (W, H), (52, 96, 170)), img, glow)
    dr = ImageDraw.Draw(img)
    # marco fino y franja tricolor inferior (azul, blanco, rojo)
    dr.rectangle((36, 36, W - 37, H - 37), outline=(70, 100, 150), width=2)
    dr.rectangle((0, H - 22, W // 2 - 8, H), fill=(0, 45, 125))
    dr.rectangle((W // 2 - 8, H - 22, W // 2 + 8, H), fill=WHITE)
    dr.rectangle((W // 2 + 8, H - 22, W, H), fill=RED)
    # encabezado: sello + nombre del centro
    if logo_path and Path(logo_path).is_file():
        lg = Image.open(logo_path).convert('RGBA')
        lg.thumbnail((112, 112), Image.LANCZOS)
        disc = Image.new('RGBA', (124, 124), (0, 0, 0, 0))
        ImageDraw.Draw(disc).ellipse((0, 0, 123, 123), fill=(255, 255, 255, 255))
        disc.alpha_composite(lg, ((124 - lg.width) // 2, (124 - lg.height) // 2))
        img.paste(disc, (78, 78), disc)
    dr.text((224, 96), 'POLITÉCNICO JUAN PABLO DUARTE Y DÍEZ', font=F['sb'](26), fill=WHITE)
    dr.text((224, 134), 'Quisqueya · San Pedro de Macorís', font=F['rg'](26), fill=(190, 205, 232))
    dr.text((W - 78 - dr.textlength('EFEMÉRIDE', font=F['sb'](22)), 60), 'EFEMÉRIDE', font=F['sb'](22), fill=(255, 170, 182))
    # fecha grande
    day = str(d.day)
    fday = F['xb'](250)
    dr.text((72, 236), day, font=fday, fill=WHITE)
    dx = 72 + dr.textlength(day, font=fday) + 26
    dr.text((dx, 300), MES[d.month - 1].upper(), font=F['xb'](64), fill=WHITE)
    dr.text((dx + 2, 380), str(d.year), font=F['rg'](40), fill=(190, 205, 232))
    # contenido anclado abajo: categoría, título y texto
    X, MAXW, BOTTOM = 78, W - 156, H - 140
    ft, tlines, tsize = _fit(dr, main['t'], F['xb'], MAXW, [72, 64, 58, 52, 46], 3)
    th = int(tsize * 1.14) * len(tlines)
    desc = main.get('d') or ''
    others = [x['t'] for x in items[1:]]
    top_min = 520  # debajo de la fecha
    avail = BOTTOM - top_min - 56 - th - 22
    block = []  # (texto, fuente, color, alto)
    if desc:
        for size in (34, 31, 28):
            fd = F['rg'](size); lh = int(size * 1.32)
            dl = _wrap(dr, desc, fd, MAXW)
            if len(dl) * lh <= avail:
                block = [(ln, fd, (214, 224, 242), lh) for ln in dl]; break
        if not block:
            fd = F['rg'](28); lh = 37; n = max(1, avail // lh)
            dl = _wrap(dr, desc, fd, MAXW)[:n]; dl[-1] = dl[-1].rstrip('.,;') + '…'
            block = [(ln, fd, (214, 224, 242), lh) for ln in dl]
    if others and avail - sum(b[3] for b in block) > 90:
        if block:
            block.append(('', F['rg'](10), WHITE, 14))
        block.append(('También hoy', F['ss'](26), (255, 170, 182), 38))
        fo = F['rg'](29)
        left = avail - sum(b[3] for b in block)
        for o in others[:max(1, left // 40)]:
            block.append((_wrap(dr, '•  ' + o, fo, MAXW)[0], fo, (214, 224, 242), 40))
    bh = sum(b[3] for b in block)
    y = BOTTOM - bh - (22 if block else 0) - th - 56
    dr.rectangle((X, y, X + 90, y + 8), fill=accent)
    cat = CATS.get(main.get('k'), CATS['internacional'])[0].upper()
    dr.text((X + 112, y - 12), cat, font=F['sb'](24), fill=(205, 216, 236))
    y += 44
    for ln in tlines:
        dr.text((X, y), ln, font=ft, fill=WHITE); y += int(tsize * 1.14)
    y += 22
    for t, f, col, lh in block:
        if t:
            dr.text((X, y), t, font=f, fill=col)
        y += lh
    # pie
    dr.text((78, H - 104), site_label, font=F['ss'](26), fill=(170, 188, 220))
    txt = '«Formando técnicos competentes»'
    f2 = F['it'](26)
    dr.text((W - 78 - dr.textlength(txt, font=f2), H - 104), txt, font=f2, fill=(170, 188, 220))
    img.save(out_path, quality=84, optimize=True, progressive=True)


# ---------------- HTML ----------------
def chip(k):
    lab, col, _ = CATS.get(k, CATS['internacional'])
    return f'<span class="ef-chip" style="--c:{col}">{e(lab)}</span>'


def home_section(ef, u, ic):
    d = ef.today
    items = ef.items(d)
    if not items:
        return f'<section class="efem" id="efemeride" data-date="{d.isoformat()}" hidden></section>'
    return f'<section class="efem" id="efemeride" data-date="{d.isoformat()}" aria-label="Efeméride del día">{home_inner(d, items, u, ic)}</section>'


def home_inner(d, items, u, ic):
    md = d.strftime('%m-%d')
    main = items[0]
    others = ''.join(f'<li>{chip(x.get("k"))}<span class="ef-title">{e(x["t"])}</span></li>' for x in items[1:])
    img = u(f'efemerides/img/{md}.jpg')
    return f'''<div class="wrap efem-grid">
  <a class="efem-pic" href="{u(f"efemerides/{md}/")}"><img src="{img}" alt="Efeméride del {fdate(d)}: {e(main["t"])}" width="1080" height="1080" loading="lazy"></a>
  <div class="efem-txt">
    <p class="kicker"><span>Efeméride del día · <time datetime="{d.isoformat()}">{fdate_long(d)}</time></span></p>
    {chip(main.get("k"))}
    <h2>{e(main["t"])}</h2>
    {f'<p class="lead">{e(main["d"])}</p>' if main.get("d") else ''}
    {f'<div class="efem-also"><h3>También hoy</h3><ul>{others}</ul></div>' if others else ''}
    <p class="efem-acts">
      <button class="btn" type="button" data-share-img="{img}" data-share-title="{e(main["t"])}" data-share-url="{u(f"efemerides/{md}/")}">{ic("wa")} Compartir</button>
      <a class="btn ghost-d" href="{img}" download="efemeride-{md}.jpg">Descargar imagen</a>
      <a class="link" href="{u("efemerides/")}">Calendario de efemérides {ic("arrow")}</a>
    </p>
  </div>
</div>'''


def build_pages(ef, page, u, ic, out, logo_path, site_label, absu):
    win = ef.window()
    (out / 'efemerides' / 'img').mkdir(parents=True, exist_ok=True)
    feed = {}
    for d, items in win:
        md = d.strftime('%m-%d')
        try:
            make_image(d, items, logo_path, out / 'efemerides' / 'img' / f'{md}.jpg', site_label)
        except Exception as ex:  # sin Pillow o sin fuentes: la página funciona igual, sin imagen
            print('imagen de efeméride omitida', md, ex)
        feed[d.isoformat()] = {'html': home_inner(d, items, u, ic)}
        main = items[0]
        lst = ''.join(f'''<article class="ef-item">{chip(x.get("k"))}<h2>{e(x["t"])}</h2>{f'<p>{e(x["d"])}</p>' if x.get("d") else ''}</article>''' for x in items)
        img = u(f'efemerides/img/{md}.jpg')
        prev_next = ''
        body = f'''<section class="band page-top"><div class="wrap ef-day">
  <figure class="ef-day-pic"><img src="{img}" alt="Efeméride del {fdate(d)}" width="1080" height="1080"></figure>
  <div>
    <p class="kicker"><span>Efeméride · <time datetime="{d.isoformat()}">{fdate_long(d)}</time></span></p>
    {lst}
    <p class="efem-acts">
      <button class="btn" type="button" data-share-img="{img}" data-share-title="{e(main["t"])}" data-share-url="{u(f"efemerides/{md}/")}">{ic("wa")} Compartir</button>
      <a class="btn ghost-d" href="{img}" download="efemeride-{md}.jpg">Descargar imagen</a>
    </p>
    <p><a class="link" href="{u("efemerides/")}">Ver todas las efemérides {ic("arrow")}</a></p>
    {prev_next}
  </div>
</div></section>'''
        page(f'efemerides/{md}/', f'{main["t"]} · {fdate(d)}', body, cur='calendario/', image=img,
             desc=(main.get('d') or f'Efeméride del {fdate(d)} según el calendario escolar del MINERD.'),
             kind='article', crumbs=[('Efemérides', u('efemerides/')), (fdate(d).capitalize(), '')])
    (out / 'efemerides.json').write_text(json.dumps(feed, ensure_ascii=False), encoding='utf-8')

    # página con todas las efemérides, mes a mes, desde el mes actual
    months = {}
    for d, items in ef.window(back=0, ahead=366):
        months.setdefault((d.year, d.month), []).append((d, items))
    filt = '<div class="chips-f" role="group" aria-label="Filtrar efemérides"><button type="button" aria-pressed="true" data-ef="">Todas</button>' + \
        ''.join(f'<button type="button" aria-pressed="false" data-ef="{k}">{e(v[0])}</button>' for k, v in sorted(CATS.items(), key=lambda kv: kv[1][2])) + '</div>'
    blocks = ''
    for (y, m), days in sorted(months.items()):
        rows = ''
        for d, items in days:
            md = d.strftime('%m-%d')
            today = ' is-today' if d == ef.today else ''
            ks = ' '.join(sorted({x.get('k', 'internacional') for x in items}))
            its = ''.join(f'<li data-k="{e(x.get("k"))}">{chip(x.get("k"))}<span class="ef-title">{e(x["t"])}</span></li>' for x in items)
            rows += f'''<li class="ef-row{today}" data-ks="{ks}"><a class="ef-date" href="{u(f"efemerides/{md}/")}"><b>{d.day}</b><span>{DIA[d.weekday()][:3]}</span></a><ul>{its}</ul></li>'''
        blocks += f'<section class="ef-month"><h2>{MES[m - 1].capitalize()} {y}</h2><ul class="ef-list">{rows}</ul></section>'
    src = ef.data.get('fuenteUrl')
    body = f'''<section class="band page-top"><div class="wrap">
  <div class="sec-head"><div><p class="kicker">Calendario escolar</p><h1>Efemérides</h1>
  <p class="lead">Fechas patrias, educativas y conmemorativas del año escolar, según el calendario oficial del Ministerio de Educación. Cada día, la efeméride correspondiente aparece en la portada.</p></div></div>
  {filt}
  <div class="ef-months" data-ef-list>{blocks}</div>
  <p class="ef-src">Fuente: <a href="{e(src)}" rel="noopener" target="_blank">{e(ef.data.get("fuente", ""))}</a></p>
</div></section>'''
    page('efemerides/', 'Efemérides', body, cur='calendario/', crumbs=[('Efemérides', '')],
         desc='Efemérides patrias, educativas y conmemorativas del año escolar dominicano, según el calendario del MINERD.')
    return win
