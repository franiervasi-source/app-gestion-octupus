-- Trazabilidad y auditoría de proyectos, horas y comercial.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['unidades_negocio','proyectos','horas_contratadas','capacidad','horas_imputadas','perfiles_costo','oportunidades','propuestas','propuestas_lineas'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
