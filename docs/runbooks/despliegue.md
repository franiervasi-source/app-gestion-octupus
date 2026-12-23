# Despliegue en AWS (Lightsail)

Cuenta 831738147571 (info@octupuscloud.com), plan Paid. Tope de 10 USD por mes (ver `costos.md`).

## Ya hecho (09/12/2026)
- `infra/scripts/configurar-cuenta.sh` en CloudShell: presupuesto, avisos, freno y rol `octupus-github-despliegue` para GitHub (OIDC, sin claves).

## Una sola vez
1. **Rama `main`** en GitHub, creada desde `feat/base-plataforma`, como rama por defecto y protegida.
2. **Entornos en GitHub** (Settings → Environments): `desarrollo` y `produccion` (este con revisores obligatorios). En la configuración del repo, variable `AWS_ROL_DESPLIEGUE` = `arn:aws:iam::831738147571:role/octupus-github-despliegue`.
3. **Servidores**: correr el flujo **Infraestructura** (Actions → Infraestructura → Run workflow) y aprobarlo. Crea los dos servidores, sus IPs fijas, el firewall, los secretos, el repositorio de imágenes y los avisos. Al terminar muestra las dos direcciones provisorias.
4. **Confirmar el email de SNS** que llega a juanignacio@octupus.com (avisos de caída).
5. **Primera publicación**: Actions → Desplegar → Run workflow → entorno `produccion` (o crear un tag `vAAAA.MM.N` sobre `main`). Producción va al principal; desarrollo, al respaldo.
6. **Primer administrador** (Systems Manager → Fleet Manager → octupus-principal → Run command, o desde CloudShell):
   ```bash
   aws ssm send-command --document-name AWS-RunShellScript --targets Key=tag:Rol,Values=principal \
     --parameters commands='["cd /opt/octupus && docker compose exec -T -e SEED_ADMIN_EMAIL=persona@octupus.com app node api/dist/db/semilla.js"]'
   ```
   La clave temporal aparece en la salida del comando.

## Dominio propio (gestion.octupus.com, decidido el 23/12/2026)
Mientras no se active, la app responde en direcciones provisorias del tipo `3-4-5-6.sslip.io` (con HTTPS). El flujo **Dominio propio** de GitHub lo hace en dos pasos (`infra/lightsail/dominio.sh`):
1. **paso = zona**: crea en Lightsail la zona `gestion.octupus.com` con los registros A (`gestion.octupus.com` → principal, `dev.gestion.octupus.com` → respaldo) y muestra en su registro los **4 NS**. No cambia nada para los usuarios.
2. Quien administra el DNS de octupus.com (Leandro Moure o Cristian Hisas) carga esos 4 registros **NS** con nombre `gestion`. No toca el correo ni la web de octupus.com.
3. **paso = activar**: verifica que `gestion.octupus.com` ya resuelva al principal y cambia `/octupus/produccion/dominio`, `/octupus/desarrollo/dominio` y `/octupus/zona-dns`. Si los NS todavía no se propagaron, avisa y no cambia nada.
4. Publicar con **Desplegar** en desarrollo y en producción: los servidores toman el dominio y sacan su certificado HTTPS. Desde ahí el vigía cambia el DNS solo si cae el principal. La dirección sslip.io deja de usarse.

Costo: 0 USD. La zona DNS de Lightsail no se cobra (hasta 6 zonas y 3 millones de consultas por mes).

## Cada versión
- Merge a `main` → desarrollo (servidor de respaldo).
- Tag `vAAAA.MM.N` → espera aprobación y publica producción (servidor principal).
- Las migraciones de la base se aplican solas al arrancar la app.

## Correo de los códigos de ingreso (SES)
- El flujo **Infraestructura** crea en SES el dominio `octupus.com` y la dirección de avisos, y muestra en su registro los 3 registros **CNAME de DKIM** para el DNS de octupus.com.
- Para habilitar a una persona nueva mientras el dominio no esté verificado: flujo **Verificar mail** de GitHub con su mail de octupus.com (le llega un mail de Amazon con un link para confirmar). Sin costo.
- Mientras el dominio no esté verificado, los mails salen desde la dirección de avisos (`/octupus/<entorno>/MAIL_FROM`), que se verifica con el link que manda AWS. SES arranca en modo prueba: solo manda a direcciones o dominios verificados. Para mandar a correos de otros dominios (por ejemplo, el estudio contable) hay que pedir la salida del modo prueba en la consola de SES.
- La app usa las credenciales temporales del servidor (`/root/.aws/credentials`, renovadas por Systems Manager), copiadas cada 10 minutos a `/opt/octupus/aws/credentials` para el usuario de la app.
- Si el envío falla, nadie con código por email puede ingresar. Para destrabar a un administrador: Systems Manager → Run command en el principal → `docker compose exec -T db psql -U octupus -c "update usuarios set segundo_factor='totp', mfa_activo=false where email='...'"`; en el próximo ingreso da de alta la app autenticadora.

## Copia de 2026 desde APPLYSYS (hasta el pase)
Se hace desde la app, en Contabilidad › Datos del ERP (permiso contabilidad:aprobar, sociedad Pizquiz):
1. **Libro diario:** en APPLYSYS, Libro Diario con Desde 01/01/2026 y Hasta hoy, botón de Excel. Subirlo en "Subir archivos" e importarlo (reemplaza el rango de fechas; tiene que decir que cuadra).
2. **Comprobantes a Pagar:** en APPLYSYS, Proveedores › Comprobantes a Pagar, Desde dos años atrás (el máximo que acepta) hasta hoy, botón de Excel. Subirlo en "Copiar APPLYSYS a la contabilidad" y controlar que el total sea igual al pie de la grilla.
3. **Cartera de proveedores (opcional):** el Excel de la cartera; completa CUIT, razón social, IVA, plazo e inscripción en Ganancias de los proveedores sin CUIT.
4. Tildar "Reemplaza la copia anterior" y "Copiar a la contabilidad". La app reusa de la copia anterior el plan de cuentas completo, el nombre de APPLYSYS de cada cliente y los saldos de clientes al 31/12/2025.
5. **Verificar:** el debe y el haber que informa contra el total del libro diario de APPLYSYS; el saldo de cada cliente contra su Resumen de Cuenta y de cada proveedor (incluidos los de la pestaña Sueldos) contra Comprobantes a Pagar. Si aparecen "clientes nuevos", revisar que no sean uno existente con otro nombre.
6. Después de la última copia (31/12/2026): Contabilidad › Configuración y cierre › "Cerrar ejercicio" 2026 (cierre y apertura como APPLYSYS). Si hay que volver a copiar, antes "Deshacer cierre".

La primera copia (16/12) se hizo por API con el plan de APPLYSYS (grid.xlsx) y los saldos de clientes al 31/12/2025; quedaron guardados. Por API sigue disponible `POST /api/contabilidad/copiar-applysys` con `aPagarHoy` y, opcionales, `plan`, `clientes`, `saldosIniciales` y `proveedoresCartera`.

## Pase a la app (31/12/2026 y 01/01/2027)
APPLYSYS lo maneja el equipo de Pizquiz: nadie más entra a cargar ni a cerrar allá.

**31/12, después del cierre de APPLYSYS**
1. Francisco Iervasi pasa los Excel exportados de APPLYSYS: libro diario 2026 completo (01/01 al 31/12), Comprobantes a Pagar (desde dos años atrás hasta el 31/12) y la cartera de proveedores si hubo altas.
2. Copia final en la app (pasos de la sección anterior) y control: debe = haber = total del libro diario de APPLYSYS; saldo de proveedores = total de Comprobantes a Pagar; saldos de clientes contra su Resumen de Cuenta.
3. Si el diario de APPLYSYS no trae su propio asiento de cierre al 31/12: Contabilidad › Configuración y cierre › "Cerrar ejercicio" 2026.
4. Respaldo completo de la base antes de empezar a operar: correr `respaldo-base.sh` en el servidor principal (además de los automáticos) y anotar la carpeta que crea.

**01/01/2027 (o el primer día hábil)**
5. Tipo de cambio BNA divisa vendedor del 31/12 cargado (lo usan las facturas del 02/01).
6. Las facturas se siguen emitiendo fuera de la app y se registran en ella con su CAE (la emisión desde la app queda para más adelante, decisión del 23/12/2026).
7. Desde ese día todo se carga en la app; APPLYSYS queda solo para consulta.
