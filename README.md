<p align="center">
  <img src="public/icons/logo-256.png" alt="Logo de Cebador: un mate con una planilla" width="120" />
</p>

<h1 align="center">Cebador</h1>

<p align="center">
  Cuestionarios para clientes, pensados para el celular. Vos armás las preguntas, le mandás un código a cada cliente
  y él responde con texto, opciones, fotos, audios y videos, a su ritmo.
</p>

<p align="center">
  <a href="LICENSE">Licencia MIT</a> · Next.js en Cloudflare Workers · D1 · R2 · Brevo
</p>

<p align="center">
  <a href="https://github.com/Facundo-Gauna/Cebador/actions/workflows/ci.yml"><img src="https://github.com/Facundo-Gauna/Cebador/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
</p>

---

## Qué es

Cebador es una app web para relevar información de clientes antes de un trabajo. Funciona en dos partes:

- **El panel** (`/admin`), para 2 o 3 administradores. Ahí se arman las plantillas de preguntas, se cargan los clientes,
  se genera un código para cada uno y se ven las respuestas, con fotos, audios y videos, y se bajan en PDF.
- **El portal del cliente** (`/r`). El cliente entra con el link o el código que le mandaste, acepta el aviso de
  consentimiento y responde una parte por pantalla. Todo se guarda solo: puede cerrar y seguir otro día.

Está pensado para costar **cero pesos** con los planes gratuitos de Cloudflare y Brevo mientras el uso sea razonable.

## Funciones

**Para el cliente**

- Entra con un código de 12 caracteres (`XXXX-XXXX-XXXX`) o directo con el link, que ya lo trae.
- Ve un aviso de consentimiento antes de empezar. Se guarda el texto exacto que aceptó, con fecha, hora y dispositivo.
- Responde una parte por pantalla, con barra de avance y botones grandes (44 px) pensados para el pulgar.
- Las respuestas se guardan solas. Mientras no llegan al servidor quedan también en el celular, así que no se pierden
  si se corta internet, se cierra la pestaña o vence la sesión: se suben solas cuando vuelve a entrar.
- El botón atrás del celular vuelve a la parte anterior en vez de salir del cuestionario.
- Las fotos se achican en el celular antes de subir (WebP, lado máximo 2048 px). Los audios y videos se graban en la
  misma página, con poco peso. Las subidas se retoman si se corta la conexión, aunque cierre la pestaña.
- Antes de enviar ve qué le falta. Después de enviar ya no puede cambiar nada, salvo que lo reabras.
- Ve tu nombre, tu logo y tu color en los botones, si los cargaste en **Ajustes**.
- Las preguntas que no son obligatorias dicen "Opcional". Los textos largos crecen a medida que escribe.

**Tipos de pregunta**

Texto corto, texto largo, número, opción única, opción múltiple, sí o no, deslizador, ranking (arrastrando o con
flechas), fecha, audio, fotos, video y bloques de solo contenido. Cada pregunta puede ser obligatoria u opcional, tener
texto de ayuda, imágenes, un video subido o uno de YouTube, y mostrarse solo según respuestas anteriores
(es igual, no es igual, contiene, mayor, menor). Una pregunta o una parte entera puede tener varias reglas, y mostrarse
cuando se cumplen todas o cuando se cumple alguna.

**Para los administradores**

- Entrada sin contraseña: el mail y un código de 6 números que llega en el momento.
- Editor de plantillas con arrastrar y soltar, vista previa como celular y versiones. Cada cliente recibe una copia de
  la versión publicada, así que cambiar una plantilla no toca los cuestionarios ya mandados.
- El código de cada cliente se puede volver a ver, revocar, extender o reabrir. Mensaje listo para WhatsApp o mail.
- Si un código se filtró, **Cambiar código** genera uno nuevo: el anterior, su link y las sesiones abiertas con él dejan
  de funcionar, y las respuestas se mantienen.
- Recordatorio para quien no terminó: arma el mensaje con el link y el código, y lo mandás vos por WhatsApp o mail.
  Cebador nunca le escribe solo al cliente; solo anota cuántos recordatorios preparaste.
- Seguimiento de cada cuestionario: etapa (nuevo, revisando, presupuestado, ganado, perdido) y notas internas que el
  cliente no ve. La lista se puede filtrar por etapa.
- Respuestas en texto (Markdown) para copiar o descargar, listas para armar un presupuesto o pasarle a una IA. Las
  preguntas que no aplicaban quedan plegadas en el panel y fuera del PDF y del texto.
- Plantillas que se exportan e importan como archivo (`.cebador.json`). Una plantilla nueva arranca con una parte y
  una pregunta.
- Aviso por mail a los administradores cuando un cliente envía.
- PDF con todas las respuestas y las fotos, armado en el navegador.
- Medidor del espacio usado en R2, con aviso al 80 % de los 10 GB gratis.
- Se puede instalar como app (PWA). La ayuda para instalar aparece solo en el panel.
- Accesible con lector de pantalla: cada respuesta lee su pregunta, su ayuda y el error si lo hay.
- Tu marca en el portal: nombre del negocio, logo y color de los botones, con vista previa y aviso si el color hace
  que el texto se lea mal.

**Para todos**

- Modo claro, oscuro o automático, que sigue al celular o la compu. Se cambia con el botón de arriba (🌓, ☀️, 🌙) o,
  en el panel, desde **Ajustes**. La elección queda guardada en cada dispositivo.

**Seguridad y privacidad**

- Los códigos se guardan cifrados (AES-GCM) y se buscan por una huella HMAC. Nunca se guardan en texto plano.
- Límite de intentos: 5 códigos equivocados en 15 minutos por IP, y 200 por hora en total.
- La sesión del cliente es una cookie firmada, HttpOnly, de 30 días, atada al código con el que entró.
- La sesión del panel dura 30 días y se renueva sola cada día que lo usás. Si la sesión sigue abierta, la página de
  ingreso te lleva directo al panel.
- Los mails con el código de ingreso al panel tienen límite: 3 enviados cada 15 minutos por dirección y 6 por IP, para
  que nadie gaste tu cupo de Brevo. En tu compu, sin `BREVO_API_KEY`, no hay límite porque los códigos solo salen en la
  consola.
- Cabeceras de seguridad: HSTS, `X-Frame-Options`, `nosniff` y una política de contenido que impide incrustar la app.
- Los archivos van en un bucket privado de R2, con links firmados que duran 5 minutos.
- No se guarda la IP ni la ubicación del cliente. De la IP solo queda una huella, un día, para el límite de intentos.
- Las respuestas quedan hasta que un administrador las borra. Al borrar se eliminan también los archivos, y el código
  queda como registro revocado.
- Una tarea diaria limpia sesiones vencidas, intentos viejos y subidas que quedaron a medias.

## Conectar Cebador a Claude (MCP)

Cebador tiene un servidor [MCP](https://modelcontextprotocol.io) en `/mcp`, para que Claude u otro modelo lea y
escriba tus clientes, cuestionarios y plantillas desde cualquier proyecto.

1. En Claude, agregá un conector personalizado con la dirección `https://TU-DOMINIO/mcp`.
2. Se abre Cebador: entrás con tu mail y el código de 6 números, como siempre.
3. Elegís qué le dejás hacer a esa conexión:
   - **Leer** (tildado de entrada): clientes, cuestionarios, respuestas, plantillas y archivos.
   - **Escribir**: crear y editar clientes, asignar plantillas, armar borradores, reabrir o revocar códigos, subir
     imágenes y videos, y preparar el mail con el código.
   - **Borrar** (alto riesgo, apagado de entrada): respuestas, clientes sin cuestionarios, plantillas e imágenes o
     videos que nada usa. Cada borrado pide dos pasos: la herramienta muestra qué se borraría y una clave que vence
     en 5 minutos, y recién `confirmar_borrado` borra.

Reglas que el MCP respeta siempre:

- El modelo nunca ve el código completo de un cliente, solo los últimos 4 caracteres.
- Los mails con el código solo se preparan: aparecen en el cuestionario, en el panel, y los mandás vos con **Mandar**.
- Las plantillas publicadas no se editan: el modelo las copia como borrador. Publicar sigue siendo solo desde el panel.
- Si el cliente aceptó un aviso que no menciona IA (la casilla "Este aviso incluye el uso de IA" del editor), el
  modelo recibe solo el texto de sus respuestas, sin fotos, audios ni videos. Las plantillas nuevas ya traen esa línea.
- Las fotos llegan dentro de la respuesta; los audios y videos, como un link de 5 minutos.
- Cada herramienta que usa una conexión queda registrada (tabla `mcp_log`). En **Ajustes > Conexiones** ves cada
  conexión con sus permisos y su último uso, y la podés revocar: pierde el acceso enseguida.

Los tokens duran una hora y se renuevan hasta 30 días. El OAuth lo hace Better Auth (`@better-auth/mcp`).

## Plantillas de ejemplo

En `plantillas/` hay dos plantillas listas para relevar proyectos de software:

- **Relevamiento para un proyecto de software a medida:** el negocio, el problema (con capturas y audio), qué
  necesita, funciones, plazos y presupuesto. Tiene preguntas que aparecen según lo que contesta el cliente.
- **Pedido de cambios en un sistema existente:** para clientes que ya tienen el sistema. Si eligen "algo anda mal",
  aparecen las preguntas para reportar el error con pasos, capturas y video.

`npm run plantillas:cargar` las suma al panel como borrador, con ids nuevos, así que podés correrlo más de una vez.
Para sumar una plantilla propia, guardá su JSON en esa carpeta. También podés usar **Importar archivo** en la página
de plantillas del panel, con cualquiera de estos archivos o uno que hayas exportado.

## Tecnología

| Parte | Qué se usa |
| --- | --- |
| App | [Next.js 16](https://nextjs.org) (App Router, TypeScript) y Tailwind CSS 4 |
| Servidor | [Cloudflare Workers](https://developers.cloudflare.com/workers/) con [OpenNext](https://opennext.js.org/cloudflare) |
| Base de datos | [Cloudflare D1](https://developers.cloudflare.com/d1/) (SQLite) con [Drizzle ORM](https://orm.drizzle.team) |
| Archivos | [Cloudflare R2](https://developers.cloudflare.com/r2/), subidas directas desde el navegador con URLs firmadas |
| Entrada de admins | [Better Auth](https://www.better-auth.com) con código por mail |
| MCP | [@modelcontextprotocol/server](https://github.com/modelcontextprotocol/typescript-sdk) y OAuth con [@better-auth/mcp](https://www.better-auth.com/docs/plugins/mcp) |
| Mails | [Brevo](https://www.brevo.com) (plan gratis, 300 mails por día) |
| PDF | [@react-pdf/renderer](https://react-pdf.org), en el navegador |
| Pruebas | [Vitest](https://vitest.dev) |

## Estructura

```
src/
  app/            páginas (/, /r, /admin/...) y rutas de la API (/api/...)
  components/     interfaz: portal del cliente, panel, editor de plantillas, PDF
  db/schema.ts    tablas de D1
  lib/            lógica compartida: tipos de pregunta, validación, códigos, subidas
  server/         lógica del servidor: login, códigos, almacenamiento, mails, limpieza
  server/mcp/     herramientas del servidor MCP (leer, escribir, subir, borrar)
migrations/       SQL de la base de datos
plantillas/       plantillas de ejemplo para relevar proyectos de software
scripts/          alta de administradores, carga de plantillas e íconos
worker.ts         entrada del Worker (agrega la tarea diaria)
wrangler.jsonc    configuración de Cloudflare
```

## Desarrollo local

Necesitás Node.js 22 o más nuevo. No hace falta ninguna cuenta para probarlo en tu computadora: D1 y R2 se simulan, y
los mails se muestran en la consola.

```bash
git clone https://github.com/Facundo-Gauna/Cebador.git
cd Cebador
npm install

# 1. Variables: crea .dev.vars y completa las 4 claves secretas
npm run claves

# 2. Base de datos local
npm run db:migrate:local

# 3. Tu usuario de administrador
npm run admin:add -- vos@ejemplo.com "Tu Nombre"

# 4. (Opcional) Plantillas de ejemplo
npm run plantillas:cargar

# 5. Arrancar
npm run dev
```

Abrí <http://localhost:3000/admin>, poné tu mail y buscá el código de 6 números en la consola.

`npm run claves` solo completa las claves vacías: si ya tenías `.dev.vars`, no toca las que tienen valor. Si falta
alguna, la app lo dice con el nombre de la línea que hay que completar.

Para probarlo como corre en Cloudflare, cambiá `APP_URL` a `http://localhost:8787` en `.dev.vars` y corré
`npm run preview`.

### Probar desde el celular

Con la compu y el celu en el mismo Wi-Fi:

1. Buscá la IP local de tu compu (por ejemplo `192.168.0.15`).
2. En `.dev.vars`, poné `APP_URL=http://192.168.0.15:3000` y reiniciá `npm run dev`.
3. Abrí esa misma dirección en la compu y en el celu. Cada dirección guarda su sesión aparte: si entraste al panel por
   `localhost` y después abrís la IP, te pide el código otra vez.

En `http` los navegadores no dejan usar la cámara ni el micrófono, así que grabar audio o video desde el celu no anda. Elegir fotos y videos de la galería sí. Para probar todo, incluida la grabación, podés abrir un túnel `https` temporal con
[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/),
que no pide cuenta: corré `cloudflared tunnel --url http://localhost:3000`, poné la dirección `https://….trycloudflare.com` que te muestra en `APP_URL`, reiniciá `npm run dev` y abrí esa dirección. Mientras el túnel esté abierto, cualquiera con el link puede entrar.

Comandos útiles:

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run preview` | Arma el Worker y lo corre localmente con Wrangler |
| `npm test` | Pruebas |
| `npm run typecheck` | Revisión de tipos |
| `npm run lint` | ESLint |
| `npm run db:generate` | Genera una migración nueva después de cambiar `src/db/schema.ts` |
| `npm run admin:add -- mail "Nombre" [--remote]` | Agrega un administrador |
| `npm run plantillas:cargar [-- nombre] [--remote]` | Carga las plantillas de `plantillas/` como borrador |

## Publicar en Cloudflare

Todo entra en los planes gratuitos. Cloudflare puede pedir una tarjeta para activar R2, aunque no cobra mientras no
pases los 10 GB.

1. **Cuenta y login.** Creá una cuenta en Cloudflare y corré `npx wrangler login`.
2. **Base de datos.** Corré `npx wrangler d1 create cebador` y copiá el `database_id` que te devuelve en
   `wrangler.jsonc`, en lugar de los ceros.
3. **Bucket de archivos.** Activá R2 en el panel de Cloudflare y corré `npx wrangler r2 bucket create cebador-archivos`.
4. **Primer despliegue.** Corré `npm run deploy`. Al final aparece tu dirección, del estilo
   `https://cebador.TU-SUBDOMINIO.workers.dev`.
5. **CORS del bucket.** En `docs/r2-cors.json`, poné tu dirección en `origins` y corré
   `npx wrangler r2 bucket cors set cebador-archivos --file docs/r2-cors.json`. Sin esto el navegador no puede subir
   archivos.
6. **Token de R2.** En el panel de Cloudflare, en R2, entrá a *Manage API tokens* y creá un token con permiso
   *Object Read & Write* solo para `cebador-archivos`. Guardá el *Access Key ID*, el *Secret Access Key* y tu
   *Account ID*.
7. **Brevo.** Creá una cuenta gratis, verificá el mail remitente en *Senders* y creá una API key en
   *SMTP & API*.
8. **Variables secretas.** Cargá cada una con `npx wrangler secret put NOMBRE`:

   | Variable | Valor |
   | --- | --- |
   | `APP_URL` | Tu dirección, sin barra al final |
   | `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
   | `CODE_ENCRYPTION_KEY` | `openssl rand -base64 32` |
   | `CODE_HMAC_KEY` | `openssl rand -base64 32` |
   | `SESSION_SIGNING_KEY` | `openssl rand -base64 32` |
   | `BREVO_API_KEY` | La API key de Brevo |
   | `BREVO_SENDER_EMAIL` | El remitente que verificaste |
   | `BREVO_SENDER_NAME` | `Cebador` o el nombre que quieras |
   | `R2_ACCOUNT_ID` | Tu Account ID de Cloudflare |
   | `R2_ACCESS_KEY_ID` | Del token de R2 |
   | `R2_SECRET_ACCESS_KEY` | Del token de R2 |
   | `R2_BUCKET_NAME` | `cebador-archivos` |

   Guardá las tres claves de códigos en un lugar seguro y **no las cambies nunca**: si cambian, los códigos ya
   mandados dejan de funcionar.
9. **Tablas y primer administrador.**

   ```bash
   npm run db:migrate:remote
   npm run admin:add -- vos@ejemplo.com "Tu Nombre" --remote
   npm run plantillas:cargar -- --remote   # opcional: plantillas de ejemplo
   ```

10. **Despliegue final.** Corré `npm run deploy` otra vez y entrá a `/admin`.

Los demás administradores se agregan desde **Ajustes** en el panel.

### Publicar con GitHub Actions

Después del primer despliegue a mano, GitHub puede publicar solo cada vez que subís cambios a `main`.

1. Asegurate de haber subido `wrangler.jsonc` con tu `database_id` (paso 2).
2. En Cloudflare, en *My Profile > API Tokens*, creá un token con la plantilla **Edit Cloudflare Workers** y agregale
   el permiso **Account · D1 · Edit**.
3. En GitHub, en *Settings > Secrets and variables > Actions*, cargá dos secretos:
   - `CLOUDFLARE_API_TOKEN`: el token del paso anterior.
   - `CLOUDFLARE_ACCOUNT_ID`: tu Account ID, que aparece en el panel de Cloudflare.
4. Listo. Cuando el chequeo de CI pasa en `main`, el paso **Deploy to Cloudflare** del mismo flujo aplica las
   migraciones de la base y publica ese mismo commit. También lo podés correr a mano desde la pestaña *Actions*,
   en **CI > Run workflow** sobre `main`. Los pull requests, incluidos los de forks, nunca llegan a publicar ni ven
   las claves de Cloudflare.

Los secretos de la app (los del paso 8) siguen viviendo en Cloudflare: GitHub no los necesita.

### Límites de los planes gratuitos

- **Workers:** 100.000 pedidos por día.
- **D1:** 5 GB y 5 millones de lecturas por día.
- **R2:** 10 GB guardados. Cebador avisa al llegar al 80 %. Un cuestionario puede ocupar hasta 100 MB.
- **Brevo:** 300 mails por día.

## Variables de entorno

Están todas explicadas en [`.env.example`](.env.example). Localmente van en `.dev.vars`, que nunca se sube al
repositorio. En Cloudflare se cargan como secretos. Si `BREVO_API_KEY` está vacía, los mails se muestran en la consola.
Si las variables `R2_*` están vacías, los archivos pasan por el Worker en vez de ir directo a R2, lo que sirve solo
para desarrollo.

## Integración continua

En cada push y pull request, GitHub Actions corre el lint, el chequeo de tipos, las pruebas y el build completo de
Cloudflare (`.github/workflows/ci.yml`). Si los flujos todavía están en `setup/github-workflows/`, seguí los pasos de
[ese README](setup/github-workflows/README.md) para activarlos. Dependabot abre una vez por semana los pedidos
para actualizar dependencias y acciones.

## Contribuir

¡Bienvenido! Para proponer un cambio:

1. Abrí un *issue* contando qué querés mejorar o qué falla.
2. Hacé un *fork* y una rama nueva.
3. Antes de mandar el *pull request*, corré `npm run typecheck`, `npm run lint` y `npm test`.
4. Si cambiás la base de datos, editá `src/db/schema.ts` y generá la migración con `npm run db:generate`.

El código y los comentarios van en inglés. Los textos que ve la gente van en español rioplatense.

## Licencia

[MIT](LICENSE). Podés usarlo, cambiarlo y compartirlo libremente.
