-- Trazabilidad y auditoría de RRHH. Los sueldos quedan auditados con sus valores: la pantalla de auditoría
-- solo la ven administradores.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['empleados','sueldos','licencias','novedades','cierres_novedades'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE licencias ADD CONSTRAINT licencias_fechas CHECK (hasta >= desde);
--> statement-breakpoint
ALTER TABLE empleados ADD CONSTRAINT empleados_modalidad CHECK (modalidad IN ('dependencia','autonomo','exterior'));
