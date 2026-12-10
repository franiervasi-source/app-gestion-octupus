-- Trazabilidad y auditoría de contabilidad. Las líneas de un asiento registrado no se modifican:
-- un error se corrige con un contraasiento, como en el libro diario en papel.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cuentas','cuentas_automaticas','asientos','asientos_lineas','cierres_contables'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION lineas_inmutables() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Las líneas de un asiento no se modifican: se anula con un contraasiento' USING ERRCODE = 'OC003';
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER asientos_lineas_inmutables BEFORE UPDATE OR DELETE ON asientos_lineas FOR EACH ROW EXECUTE FUNCTION lineas_inmutables();
--> statement-breakpoint
ALTER TABLE asientos ADD CONSTRAINT asientos_anula_a FOREIGN KEY (anula_a) REFERENCES asientos(id);
--> statement-breakpoint
ALTER TABLE asientos_lineas ADD CONSTRAINT asientos_lineas_importe CHECK (debe >= 0 AND haber >= 0 AND (debe = 0) <> (haber = 0));
