-- Trazabilidad y auditoría de fondos de inversión y cheques.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fondos','fondos_operaciones','fondos_valores','cheques'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE fondos_operaciones ADD CONSTRAINT fondos_operaciones_tipo CHECK (tipo IN ('suscripcion','rescate'));
--> statement-breakpoint
ALTER TABLE cheques ADD CONSTRAINT cheques_tipo CHECK (tipo IN ('recibido','emitido'));
