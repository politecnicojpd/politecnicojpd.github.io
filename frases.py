"""Frase del día: alterna versículo, cita de autor y frase del Politécnico.

El banco está en data/frases.json; las que se escriben en el panel («Frase del día») llegan en site.json → phrases.
Una frase del panel con fecha se publica ese día; sin fecha, entra en la rotación.
Los versículos son de la Reina-Valera 1909 (dominio público).
"""
import datetime
import html
import json
from pathlib import Path

ROOT = Path(__file__).parent
KIND = {'versiculo': ('Versículo del día', 'book'), 'cita': ('Frase del día', 'quote'), 'jpd': ('Frase del día', 'quote')}
CENTRO = 'Politécnico JPD'
INICIO = datetime.date(2026, 12, 25)


def e(s):
    return html.escape(str(s or ''), quote=True)


class Frases:
    def __init__(self, propias=(), modo='todas'):
        banco = json.loads((ROOT / 'data' / 'frases.json').read_text(encoding='utf-8'))
        self.fechas = {}
        for p in propias:
            if not (p.get('text') or '').strip():
                continue
            k = p.get('kind') if p.get('kind') in KIND else 'jpd'
            f = {'t': p['text'].strip(), 'a': (p.get('author') or '').strip() or CENTRO, 'k': k}
            if p.get('date'):
                self.fechas[p['date']] = f
            else:
                banco.append(f)
        orden = {'sin-versiculos': ('cita', 'jpd'), 'versiculos': ('versiculo',)}.get(modo, ('versiculo', 'cita', 'jpd'))
        self.grupos = [g for g in ([x for x in banco if x['k'] == k] for k in orden) if g]

    def del_dia(self, d):
        if d.isoformat() in self.fechas:
            return self.fechas[d.isoformat()]
        n, m = (d - INICIO).days, len(self.grupos)
        g = self.grupos[n % m]
        return g[(n // m) % len(g)]


def interior(d, f, u, ic, ich):
    rot, icono = KIND[f['k']]
    img = u(f'frases/img/{d.isoformat()}.jpg')
    texto = f'«{f["t"]}» — {f["a"]}'
    return f'''<div class="wrap fr-in">
  <p class="kicker k-ic">{ich(icono)}<span>{rot}</span></p>
  <blockquote class="{'fr-l' if len(f['t']) > 95 else ''}">{e(f['t'])}</blockquote>
  <p class="fr-a">{e(f['a'])}</p>
  <p class="fr-act"><button class="btn" type="button" data-share-img="{img}" data-share-name="frase-del-dia.jpg" data-share-title="{rot}" data-share-url="{u('frases/')}" data-share-text="{e(texto)}">{ic('wa')} Compartir</button><a class="btn ghost-d" href="{img}" download="frase-{d.isoformat()}.jpg">Descargar imagen</a><a class="link" href="{u('frases/')}">Frases anteriores {ic('arrow')}</a></p>
</div>'''


def seccion(fr, d, u, ic, ich):
    return f'<section class="frase" id="frase" data-date="{d.isoformat()}" aria-label="Frase del día">{interior(d, fr.del_dia(d), u, ic, ich)}</section>'


def imagen(d, f, logo, dst):
    """Tarjeta de 1080 px con los cuarteles de la bandera, para WhatsApp y Facebook."""
    from PIL import Image, ImageDraw
    from efemerides import _fonts, _wrap
    F, W, C = _fonts(), 1080, 18
    azul, rojo, tinta = '#002d62', '#ce1126', '#0c1f3f'
    im = Image.new('RGB', (W, W), '#ffffff')
    dr = ImageDraw.Draw(im)
    m = W // 2
    dr.rectangle((0, 0, m - C // 2, 168), fill=azul); dr.rectangle((m + C // 2, 0, W, 168), fill=rojo)
    dr.rectangle((0, W - 128, m - C // 2, W), fill=rojo); dr.rectangle((m + C // 2, W - 128, W, W), fill=azul)
    dr.ellipse((m - 112, 56, m + 112, 280), fill='#ffffff')
    if logo and Path(logo).is_file():
        k = 3
        lg = Image.open(logo).convert('RGB').resize((192 * k, 192 * k), Image.LANCZOS)
        mk = Image.new('L', lg.size, 0); ImageDraw.Draw(mk).ellipse((0, 0, lg.width - 1, lg.height - 1), fill=255)
        im.paste(lg.resize((192, 192), Image.LANCZOS), (m - 96, 72), mk.resize((192, 192), Image.LANCZOS))
    dr.text((m, 326), KIND[f['k']][0], font=F['ss'](36), fill=rojo, anchor='mm')
    for s in (74, 66, 58, 51, 45, 40):
        ls = _wrap(dr, f['t'], F['sb'](s), 880)
        if len(ls) * s * 1.24 <= 440:
            break
    alto = len(ls) * s * 1.24
    y = 372 + (450 - alto) / 2
    for ln in ls:
        dr.text((m, y), ln, font=F['sb'](s), fill=tinta, anchor='ma'); y += s * 1.24
    dr.rectangle((m - 36, 846, m - 5, 850), fill=azul); dr.rectangle((m + 5, 846, m + 36, 850), fill=rojo)
    s = 38
    while dr.textlength(f['a'], font=F['ss'](s)) > 900:
        s -= 2
    dr.text((m, 890), f['a'], font=F['ss'](s), fill=azul, anchor='mm')
    dr.text((m // 2, W - 64), 'Politécnico Juan Pablo Duarte y Díez', font=F['ss'](27), fill='#ffffff', anchor='mm')
    dr.text((m + m // 2, W - 64), 'politecnicojpd.github.io', font=F['ss'](27), fill='#ffffff', anchor='mm')
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, quality=88, optimize=True)


def construir(fr, hoy, page, u, ic, ich, out, logo, fdate):
    """Página con las últimas 30, imágenes y los próximos 7 días para que la portada cambie a medianoche."""
    feed, filas = {}, ''
    for i in range(8):
        d = hoy + datetime.timedelta(days=i)
        feed[d.isoformat()] = {'html': interior(d, fr.del_dia(d), u, ic, ich)}
        imagen(d, fr.del_dia(d), logo, out / 'frases' / 'img' / f'{d.isoformat()}.jpg')
    for i in range(1, 31):
        d = hoy - datetime.timedelta(days=i)
        if d < INICIO:
            break
        f = fr.del_dia(d)
        filas += f'<li>{ich(KIND[f["k"]][1])}<div><p class="fr-t">{e(f["t"])}</p><p class="fr-m"><b>{e(f["a"])}</b> <time datetime="{d.isoformat()}">{fdate(d.isoformat())}</time></p></div></li>'
    ant = f'<section class="band"><div class="wrap"><h2 class="h-group">Publicadas antes</h2><ul class="fr-list">{filas}</ul></div></section>' if filas else ''
    body = f'''<section class="band page-top fr-top"><div class="wrap"><div class="sec-head"><div><p class="kicker">Frase del día</p><h1>Una idea para cada día</h1><p class="lead">Un versículo, una cita o una frase de nuestro centro, cada mañana.</p></div></div></div></section>
{seccion(fr, hoy, u, ic, ich)}{ant}'''
    page('frases/', 'Frase del día', body, cur='', crumbs=[('Frase del día', '')])
    (out / 'frases.json').write_text(json.dumps(feed, ensure_ascii=False), encoding='utf-8')
