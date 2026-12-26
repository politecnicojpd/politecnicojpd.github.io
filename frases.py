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
KIND = {'versiculo': 'Versículo del día', 'cita': 'Frase del día', 'jpd': 'Frase del día'}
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


def interior(f, il):
    return f'''<div class="wrap"><figure class="fr-box">
  <p class="fr-k">{il('quote', 'ic', '')}<span>{KIND[f['k']]}</span></p>
  <blockquote class="{'fr-l' if len(f['t']) > 95 else ''}">{e(f['t'])}</blockquote>
  <figcaption>{e(f['a'])}</figcaption>
</figure></div>'''


def seccion(fr, d, il):
    return f'<section class="frase" id="frase" data-date="{d.isoformat()}" aria-label="Frase del día">{interior(fr.del_dia(d), il)}</section>'


def construir(fr, hoy, il, out):
    """Hoy y los próximos 7 días, para que la portada cambie sola a medianoche aunque la publicación se atrase."""
    dias = [hoy + datetime.timedelta(days=i) for i in range(8)]
    (out / 'frases.json').write_text(json.dumps({d.isoformat(): {'html': interior(fr.del_dia(d), il)} for d in dias}, ensure_ascii=False), encoding='utf-8')
