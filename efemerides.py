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
import hashlib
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


FOTOS = ROOT / 'efem'   # una foto por fecha: efem/MM-DD.jpg (el crédito va guardado dentro del archivo)


SIN_FOTO = {'01-21'}   # fechas que siempre usan la tarjeta azul, por decisión del centro


def foto_de(md):
    f = FOTOS / f'{md}.jpg'
    return f if md not in SIN_FOTO and f.is_file() else None


def make_photo_card(d, items, logo_path, out_path, foto):
    """Tarjeta con foto a toda la imagen, degradado azul y texto centrado."""
    from PIL import Image, ImageDraw
    W = 1080
    F = _fonts()
    src = Image.open(foto)
    credit = (src.info.get('comment') or b'').decode('utf-8', 'ignore')
    im = src.convert('RGB').resize((W, W), Image.LANCZOS)
    mask = Image.new('L', (1, W))
    mask.putdata([int(255 * min(1, (y - 430) / 400) ** 1.15 * .97) if y > 430 else int(160 * max(0, 1 - y / 220)) for y in range(W)])
    im = Image.composite(Image.new('RGB', (W, W), NAVY), im, mask.resize((W, W)))
    dr = ImageDraw.Draw(im)
    x = items[0]
    if logo_path and Path(logo_path).is_file():
        big = 400   # se dibuja grande y se reduce, para que el borde quede suave
        lg = Image.open(logo_path).convert('RGB').resize((368, 368), Image.LANCZOS)
        disc = Image.new('RGB', (big, big), WHITE)
        ring = Image.new('L', (368, 368), 0)
        ImageDraw.Draw(ring).ellipse((0, 0, 367, 367), fill=255)
        disc.paste(lg, (16, 16), ring)
        edge = Image.new('L', (big, big), 0)
        ImageDraw.Draw(edge).ellipse((0, 0, big - 1, big - 1), fill=255)
        im.paste(disc.resize((100, 100), Image.LANCZOS), (48, 44), edge.resize((100, 100), Image.LANCZOS))
    dr.text((166, 62), 'Politécnico Juan Pablo Duarte y Díez', font=F['sb'](28), fill=WHITE)
    dr.text((166, 98), 'Quisqueya · San Pedro de Macorís', font=F['ss'](24), fill=(225, 233, 248))
    ft, tl, size = _fit(dr, x['t'], F['xb'], W - 130, [72, 66, 60, 54, 48], 3)
    fd = F['rg'](30)
    dl = _wrap(dr, x.get('d') or '', fd, W - 170)
    if len(dl) > 3:
        dl = dl[:3]
        dl[-1] = dl[-1].rstrip('.,;') + '…'
    lh = int(size * 1.12)
    y = W - 92 - len(dl) * 40 - 18 - len(tl) * lh - 66

    def center(t, yy, f, fill):
        dr.text(((W - dr.textlength(t, font=f)) / 2, yy), t, font=f, fill=fill)
    center(f'{d.day} DE {MES[d.month - 1].upper()}', y, F['xb'](34), WHITE)
    dr.rectangle((W // 2 - 190, y + 48, W // 2 + 190, y + 52), fill=(226, 38, 66))
    y += 68
    for ln in tl:
        center(ln, y, ft, WHITE)
        y += lh
    y += 16
    for ln in dl:
        center(ln, y, fd, (216, 227, 246))
        y += 40
    if credit:
        fc = F['rg'](20)
        dr.text((W - 40 - dr.textlength(credit, font=fc), W - 54), credit, font=fc, fill=(178, 194, 224))
    dr.rectangle((0, W - 14, W // 2 - 8, W), fill=(0, 45, 125))
    dr.rectangle((W // 2 - 8, W - 14, W // 2 + 8, W), fill=WHITE)
    dr.rectangle((W // 2 + 8, W - 14, W, W), fill=RED)
    im.save(out_path, quality=86, optimize=True, progressive=True)


def make_image(d, items, logo_path, out_path, site_label):
    foto = foto_de(d.strftime('%m-%d'))
    if foto:
        try:
            return make_photo_card(d, items, logo_path, out_path, foto)
        except Exception as ex:   # foto dañada: se usa la tarjeta de siempre
            print('foto de efeméride omitida', foto.name, ex)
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
        big = 496   # se dibuja grande, recortado en círculo, y se reduce para un borde suave
        lg = Image.open(logo_path).convert('RGB').resize((456, 456), Image.LANCZOS)
        disc = Image.new('RGB', (big, big), WHITE)
        ring = Image.new('L', (456, 456), 0)
        ImageDraw.Draw(ring).ellipse((0, 0, 455, 455), fill=255)
        disc.paste(lg, (20, 20), ring)
        edge = Image.new('L', (big, big), 0)
        ImageDraw.Draw(edge).ellipse((0, 0, big - 1, big - 1), fill=255)
        img.paste(disc.resize((124, 124), Image.LANCZOS), (78, 78), edge.resize((124, 124), Image.LANCZOS))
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


def img_url(u, md):
    f = foto_de(md)
    v = hashlib.sha1(f.read_bytes()).hexdigest()[:8] if f else ('azul' if md in SIN_FOTO else '')
    return u(f'efemerides/img/{md}.jpg') + (f'?v={v}' if v else '')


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
    img = img_url(u, md)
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
        img = img_url(u, md)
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


# ---------------- herramienta para agregar fotos ----------------
def main(argv):
    """python efemerides.py pendientes [N]
    python efemerides.py foto MM-DD origen.jpg "Crédito" [x0,y0,x1,y1] [relleno_arriba]"""
    if argv[:1] == ['pendientes']:
        n = int(argv[1]) if len(argv) > 1 else 12
        for d, items in Efemerides(dt.date.today()).window(back=0):
            if n and f'{d:%m-%d}' not in SIN_FOTO and not foto_de(f'{d:%m-%d}'):
                n -= 1
                print(f'{d:%m-%d}', '|', items[0].get('k'), '|', items[0]['t'], '|', items[0].get('d') or '-')
        return
    if argv[:1] == ['foto'] and len(argv) >= 4:
        from PIL import Image, ImageFilter, ImageOps
        md, src, credit = argv[1:4]
        dt.datetime.strptime('2028-' + md, '%Y-%m-%d')
        im = Image.open(src).convert('RGB')
        if len(argv) > 4 and argv[4]:
            im = im.crop(tuple(int(v) for v in argv[4].split(',')))
        pad = int(argv[5]) if len(argv) > 5 else 0
        if pad:   # extiende solo el fondo hacia arriba, para dejar sitio al nombre del centro
            ext = ImageOps.flip(im.crop((0, 0, im.width, max(4, pad // 2)))).resize((im.width, pad)).filter(ImageFilter.GaussianBlur(4))
            big = Image.new('RGB', (im.width, im.height + pad))
            big.paste(ext, (0, 0))
            big.paste(im, (0, pad))
            im = big
        side = min(im.size)
        im = im.crop(((im.width - side) // 2, 0, (im.width - side) // 2 + side, side)).resize((1080, 1080), Image.LANCZOS)
        FOTOS.mkdir(exist_ok=True)
        im.save(FOTOS / f'{md}.jpg', quality=88, optimize=True, comment=credit.encode('utf-8'))
        for d, items in Efemerides(dt.date.today()).window(back=0):
            if f'{d:%m-%d}' == md:
                site = json.loads((ROOT / 'data' / 'site.json').read_text(encoding='utf-8'))['site']
                logo = next(iter((ROOT / 'img').glob(str(site.get('logo', '')).split('/')[-1].split('.')[0].split(':')[-1] + '*')), None)
                out = ROOT.parent / f'tarjeta-{md}.jpg'
                make_photo_card(d, items, logo, out, FOTOS / f'{md}.jpg')
                print('vista previa:', out)
        return
    print(main.__doc__)


if __name__ == '__main__':
    import sys
    main(sys.argv[1:])
