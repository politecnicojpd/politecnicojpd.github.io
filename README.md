# Portal del Politécnico Juan Pablo Duarte y Díez

Sitio web oficial del centro (Quisqueya, San Pedro de Macorís · Distrito Educativo 05-08).

- **Ver la web:** https://jonatanaacevedo-cloud.github.io/politecnico-jpd/
- **Editar contenido:** https://jonatanaacevedo-cloud.github.io/politecnico-jpd/admin/

## Cómo funciona

- Todo el contenido está en `data/site.json` y las fotos en `img/`.
- Al guardar un cambio (desde el panel de administración o aquí en GitHub), la acción
  «Publicar el portal» ejecuta `build.py`, que genera las páginas en `_site/` y las publica en GitHub Pages.
- También se vuelve a publicar cada día para que la agenda y los avisos vencidos se actualicen solos.

## Dominio propio

Si el centro compra un dominio (por ejemplo `politecnicojpd.edu.do`), en `data/site.json` cambia
`config.base` a `/` y `config.url` a la nueva dirección, y configura el dominio en **Settings › Pages**.
