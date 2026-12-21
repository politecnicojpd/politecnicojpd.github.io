# Portal del Politécnico Juan Pablo Duarte y Díez

Sitio web oficial del centro (Quisqueya, San Pedro de Macorís · Distrito Educativo 05-08).

- **Ver la web:** https://politecnicojpd.github.io/
- **Editar contenido:** https://politecnicojpd.github.io/admin/

## Cómo funciona

- Todo el contenido está en `data/site.json` y las fotos en `img/`.
- Al guardar un cambio (desde el panel de administración o aquí en GitHub), la acción
  «Publicar el portal» ejecuta `build.py`, que genera las páginas en `_site/` y las publica en GitHub Pages.
- También se vuelve a publicar cada día para que la agenda y los avisos vencidos se actualicen solos.

## Dominio propio

Si el centro compra un dominio (por ejemplo `politecnicojpd.edu.do`), en `data/site.json` cambia
`config.url` a la nueva dirección, y configura el dominio en **Settings › Pages**.

## Llave de acceso para administradores
El panel /admin/ no aparece en el sitio público. Solo entran cuentas con permiso de escritura en este repositorio.
1. Con una cuenta de la organización, abre https://github.com/settings/personal-access-tokens/new y en Resource owner elige politecnicojpd.
2. Repository access: Only select repositories › politecnicojpd.github.io.
3. Permissions › Contents: Read and write. Genera la llave y pégala en /admin/.
