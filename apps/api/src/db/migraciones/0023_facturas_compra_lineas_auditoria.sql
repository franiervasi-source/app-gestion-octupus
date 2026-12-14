-- Auditoría y trazabilidad de las líneas y percepciones de las facturas de compra
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['facturas_compra_lineas','facturas_compra_percepciones'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- Las facturas cargadas antes de las líneas quedan con una línea con su cuenta de gasto (o la del proveedor)
INSERT INTO facturas_compra_lineas (factura_id, orden, cuenta_id, tipo_iva, alicuota, importe, iva)
SELECT f.id, 1, coalesce(f.cuenta_gasto_id, p.cuenta_gasto_id), 'gravado', CASE WHEN f.neto > 0 THEN round(f.iva / f.neto * 100 / 0.5) * 0.5 ELSE 0 END, f.neto, f.iva
FROM facturas_compra f JOIN proveedores p ON p.id = f.proveedor_id
WHERE f.neto > 0 AND coalesce(f.cuenta_gasto_id, p.cuenta_gasto_id) IS NOT NULL;
--> statement-breakpoint
INSERT INTO facturas_compra_lineas (factura_id, orden, cuenta_id, tipo_iva, alicuota, importe, iva)
SELECT f.id, 2, coalesce(f.cuenta_gasto_id, p.cuenta_gasto_id), 'no_gravado', 0, f.no_gravado, 0
FROM facturas_compra f JOIN proveedores p ON p.id = f.proveedor_id
WHERE f.no_gravado > 0 AND coalesce(f.cuenta_gasto_id, p.cuenta_gasto_id) IS NOT NULL;
