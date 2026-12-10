-- Trazabilidad y auditoría (con reversión) para las tablas de ventas y cobranzas.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clientes','servicios','cuotas','comprobantes','cuotas_comprobantes','cobros','cobros_aplicaciones'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE comprobantes ADD CONSTRAINT comprobantes_tipo CHECK (tipo IN ('FC','NC','ND'));
--> statement-breakpoint
ALTER TABLE comprobantes ADD CONSTRAINT comprobantes_aplica_a FOREIGN KEY (aplica_a) REFERENCES comprobantes(id);
