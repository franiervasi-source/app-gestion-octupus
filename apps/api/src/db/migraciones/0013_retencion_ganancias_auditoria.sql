-- Trazabilidad y auditoría de las tablas de la RG 830.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['regimenes_ganancias','escalas_ganancias'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
