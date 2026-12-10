-- Tenencia que ya existía cuando se empezó a llevar un fondo (no mueve bancos)
ALTER TABLE fondos_operaciones DROP CONSTRAINT fondos_operaciones_tipo;
ALTER TABLE fondos_operaciones ADD CONSTRAINT fondos_operaciones_tipo CHECK (tipo IN ('suscripcion','rescate','saldo_inicial'));
