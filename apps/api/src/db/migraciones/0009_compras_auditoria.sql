-- Trazabilidad y auditoría de compras y pagos.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['proveedores','facturas_compra','pagos','pagos_aplicaciones'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE facturas_compra ADD CONSTRAINT facturas_compra_tipo CHECK (tipo IN ('FC','NC','ND'));
--> statement-breakpoint
ALTER TABLE facturas_compra ADD CONSTRAINT facturas_compra_aplica_a FOREIGN KEY (aplica_a) REFERENCES facturas_compra(id);
