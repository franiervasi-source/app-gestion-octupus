# Reglas para quien trabaje en este repo (personas o agentes)

## Presupuesto de nube: tope de 10 USD por mes
- El gasto en AWS no puede superar **10 USD por mes**. Subir ese tope, modificar el presupuesto `octupus-tope-10-usd`, sus avisos o su acción automática requiere **autorización explícita por escrito de Juan Ignacio (juanignacio@octupus.com)**.
- Cualquier cambio de infraestructura que sume costo debe traer su estimación en el PR y entrar en el tope.
- El rol de despliegue de GitHub (`octupus-github-despliegue`) tiene prohibido tocar el presupuesto, la facturación y sus propios límites. Si el gasto real llega a 10 USD, AWS le aplica la política `octupus-freno-gasto` y deja de poder crear recursos. Ver `infra/scripts/configurar-cuenta.sh` y `docs/runbooks/costos.md`.

## Forma de trabajo
- Ramas `tipo/modulo-descripcion`, pull request con la CI en verde, commits en castellano (Conventional Commits).
- Cada cambio trae sus tests. Las reglas de negocio dudosas se preguntan antes de programarlas y quedan en `docs/reglas-de-negocio.md`.
- Secretos nunca en el repo.
