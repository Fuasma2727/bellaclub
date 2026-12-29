# BelaClub

Aplicacion Next.js para conectar clientes con prestadores, gestionar perfiles,
verificaciones, saldo, contenido privado y reportes de seguridad.

## Desarrollo

```bash
npm.cmd run dev
```

Abre `http://localhost:3010/prestadores`.

El servidor local de BelaClub usa el puerto `3010` para no cruzarse con otros
proyectos, como la herramienta de WhatsApp que suele quedarse viva en
`localhost:3000`. Si necesitas cambiarlo:

```powershell
$env:BELACLUB_DEV_PORT=3011
npm.cmd run dev
```

## Validacion

```bash
node_modules\.bin\eslint.cmd app lib components
node_modules\.bin\tsc.cmd --noEmit
npm.cmd run security:check
npm.cmd run build
```

Para comprobar las imagenes publicas y el resumen de datos del listado:

```bash
npm.cmd run test:performance
```

Para validar la gestion de asesores, permisos y contactos publicos:

```bash
npm.cmd run test:support
```

### Seguimiento de indexación

`npm run test:seo` prueba el monitor sin consultar el sitio. `npm run seo:check`
comprueba las URL públicas del sitemap de belaclub.co en serie, sin seguir
redirecciones. Revisa robots.txt, respuestas HTTP, etiquetas de indexación,
canónicas, enlaces internos, tamaño del HTML e iconos de la portada. Si cambia
el formato de las rutas o las reglas de rastreo, revisa la validación del script.

El proceso diario en el servidor se ejecuta desde la raíz de la aplicación.
Guarda el detalle privado en `.runtime-cache/seo/latest.json` y hasta 35 cortes
diarios. `changes` compara dos revisiones completas de días diferentes. Una
ejecución incompleta termina con código 1. Las incidencias se consultan en
`issues`. Los archivos contienen rutas individuales y deben quedar fuera de
`public` y de Git. El monitor no cambia páginas ni solicita indexación.

Un HTTP 200 con canónica propia indica que la página se puede evaluar. Para
comprobar su presencia en el índice y la canónica elegida por Google, consulta
[Inspección de URLs](https://support.google.com/webmasters/answer/9012289?hl=es).

### Google Search Console

El proceso de servidor usa Node 22 y la cuenta de servicio del proyecto. Para
utilizar una cuenta independiente, configura juntos `GSC_CLIENT_EMAIL` y
`GSC_PRIVATE_KEY` en el entorno privado. Habilita Search Console API y concede
acceso de lectura a la propiedad de dominio de BelaClub o al prefijo HTTPS.
La consulta solo solicita el alcance `webmasters.readonly`.

- `npm run test:google` verifica la integración con datos simulados.
- `npm run seo:google -- --access` comprueba el acceso a la propiedad.
- `npm run seo:google -- --check` prueba rendimiento e inspección de la portada
  sin guardar resultados ni escribir en Drive.
- `npm run seo:google` consulta el sitemap público y guarda hasta 35 controles en
  `.runtime-cache/search-console/`. Cada URL única consume una inspección.
  `status.json` registra el intento, `partial.json` una lectura incompleta y
  `latest.json` el último informe completo. No publiques esos archivos.

Al definir `GSC_SPREADSHEET_ID` en el servidor, habilita también Sheets API y
comparte únicamente la hoja de seguimiento como editora con la cuenta de
servicio. La escritura usa una autorización separada. Solo se envían cifras
agregadas y rutas de directorios. Mantén los encabezados de Resumen, Historial
y Directorios. Se comparan siete días finales de Google con los siete previos.
Una métrica ausente queda vacía.

El programador invoca `scripts/search-console.mjs --scheduled` en el minuto
45 con bloqueo de ejecuciones simultáneas. El primer control es a las 06:45
de Bogotá. Si falta autorización, vuelve a comprobarla cada hora durante el día.
Si solo falla Sheets, reintenta publicar el informe guardado. Un control
completo no repite las inspecciones hasta el día siguiente.

Para medir tres respuestas HTTP de una pagina (servidor local o produccion):

```bash
npm.cmd run perf:measure -- http://127.0.0.1:3010/ 3
```

El informe separa la primera conexion de las reutilizadas y muestra tiempos,
compresion, peso del HTML, imagenes adaptativas y fuentes precargadas. No mide
la carga completa del navegador ni sustituye las Core Web Vitals.

## Asesores de soporte

En el panel de control, entra a **Asesores** (`/admin/asesores`) con la cuenta
administradora. Puedes agregar nombres y numeros de WhatsApp, cambiar su orden,
ocultarlos o eliminarlos. Pulsa **Guardar asesores** para publicar los cambios.
Los celulares colombianos de 10 digitos reciben automaticamente el indicativo +57.
Para otros paises, incluye el indicativo internacional.

Los contactos visibles aparecen al desplegar **Soporte** al pie del inicio y
en `/soporte`. En los directorios, **Soporte** enlaza a esa página de ayuda.
En `/escorts/rionegro#telefonos` se pueden consultar los números públicos
de asesores activos y perfiles publicados de todas las ciudades. El filtro
se ejecuta en el navegador. El listado de perfiles de Rionegro sigue siendo local.
Los contactos también se incluyen en el HTML y los datos estructurados de la
pagina principal para facilitar su rastreo por buscadores; Google decide cuando
indexarlos y que pagina mostrar. No es necesario cambiar reglas de Firestore:
la gestion usa la API protegida del administrador.

## Variables de entorno

Configura estas variables en `.env.local` y tambien en produccion:

```txt
NEXT_PUBLIC_APP_URL=https://tu-dominio.com
NEXT_PUBLIC_OWNER_EMAIL=correo-del-dueno@dominio.com

OWNER_EMAIL=correo-del-dueno@dominio.com
# o OWNER_UID=uid-del-dueno
# Opcional: limita panel admin y /api/admin a tu IP publica.
ADMIN_ALLOWED_IPS=203.0.113.10
# Opcional extremo: pone el sitio completo en modo privado por IP.
# No lo actives si quieres que clientes/SEO puedan ver las paginas publicas.
SITE_ALLOWED_IPS=

FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=

BUNNY_API_KEY=
BUNNY_STORAGE_ZONE=
BUNNY_STORAGE_HOST=
BUNNY_CDN_HOST=

PRIVATE_MEDIA_SECRET=clave-larga-random

WOMPI_PUBLIC_KEY=
WOMPI_PRIVATE_KEY=
WOMPI_INTEGRITY_SECRET=
WOMPI_EVENTS_SECRET=

# Wompi Pagos a Terceros / Payouts para retiros automaticos
WOMPI_PAYOUTS_ENV=sandbox
WOMPI_PAYOUTS_API_KEY=
WOMPI_PAYOUTS_USER_PRINCIPAL_ID=
WOMPI_PAYOUTS_ACCOUNT_ID=
WOMPI_PAYOUTS_EVENTS_SECRET=
# Opcional si quieres fijar los bankId en vez de resolverlos con /banks
WOMPI_PAYOUTS_BANCOLOMBIA_BANK_ID=
WOMPI_PAYOUTS_NEQUI_BANK_ID=

# Requerido en produccion para proteger el cobro de mensualidades
CRON_SECRET=
```

## Produccion

Antes de publicar:

1. Valida variables criticas:

```bash
npm.cmd run security:check
npm.cmd run preflight
```

2. Despliega reglas de Firestore:

```bash
firebase deploy --only firestore:rules
```

3. En Wompi configura la URL de eventos:

```txt
https://tu-dominio.com/api/wompi/webhook
```

Para Pagos a Terceros / Payouts configura tambien:

```txt
https://tu-dominio.com/api/wompi/payouts-webhook
```

4. Haz una recarga real pequena y valida que el saldo se acredite.

5. Prueba el flujo completo con dos cuentas:

- prestador crea perfil y sube contenido privado;
- dueno aprueba perfil;
- cliente recarga saldo;
- cliente compra contenido;
- cliente vuelve a abrir el perfil y el contenido sigue desbloqueado;
- cliente reporta perfil y el reporte aparece en el panel admin.
- prestador recarga saldo y el sistema descuenta automaticamente la mensualidad
  cuando este vencida.

## Seguridad

- Las compras y abonos usan el usuario autenticado desde Firebase Admin.
- El contenido privado se entrega con links temporales firmados.
- El webhook de Wompi valida checksum antes de acreditar saldo.
- Las reglas de Firestore bloquean lectura publica directa de documentos sensibles.
- Los reportes se guardan en Firestore y se revisan desde el panel admin.
- `ADMIN_ALLOWED_IPS` bloquea `/admin` y `/api/admin` por IP antes de leer datos.
- `SITE_ALLOWED_IPS` bloquea el sitio completo por IP cuando necesitas modo privado.
- `npm.cmd run security:check` falla si un `.env` queda versionado o si detecta
  secretos obvios dentro de archivos trackeados.
- Next envia headers base de seguridad para bloquear iframes, sniffing y
  rastreo de rutas privadas/API.
- Las mensualidades de prestadores se procesan con un cron del servidor que llama
  `/api/provider-subscriptions/process` usando `Authorization: Bearer CRON_SECRET`.
- La conciliación de Wompi usa la llave privada para revisar los últimos siete
  días de transacciones y aplicar pagos aprobados aunque falte el aviso de
  Wompi o el usuario cierre el checkout. El cron de producción ejecuta
  `node scripts/reconcile-wompi.mjs` cada cinco minutos desde el directorio de la aplicación.
