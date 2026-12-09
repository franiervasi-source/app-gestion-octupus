# Restaurar la base a un momento anterior

Para errores que la reversión de la auditoría no alcanza a cubrir (por ejemplo, una importación masiva equivocada).

1. Elegir el momento exacto anterior al error (hora UTC).
2. Restaurar en una base **nueva** (nunca sobre la actual):
   ```bash
   aws rds restore-db-instance-to-point-in-time --source-db-instance-identifier octupus-produccion \
     --target-db-instance-identifier octupus-restaurada --restore-time 2027-03-15T14:05:00Z \
     --db-subnet-group-name <grupo de subredes> --vpc-security-group-ids <sg de la base>
   ```
3. Comparar o copiar los datos necesarios desde `octupus-restaurada` a la base de producción.
4. Borrar `octupus-restaurada` al terminar (cuesta lo mismo que la base principal mientras exista).
