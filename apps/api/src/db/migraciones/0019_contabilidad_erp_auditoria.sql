-- Auditoría del plan de cuentas del ERP y de cada importación. Las líneas importadas no se auditan una por una
-- (son miles por archivo): queda registrado el archivo, el rango y los totales en erp_importaciones.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['erp_cuentas','erp_importaciones'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
