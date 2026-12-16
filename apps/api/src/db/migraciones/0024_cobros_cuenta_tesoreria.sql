ALTER TABLE "cobros" ADD COLUMN "cuenta_tesoreria_id" uuid;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cobros" ADD CONSTRAINT "cobros_cuenta_tesoreria_id_cuentas_tesoreria_id_fk" FOREIGN KEY ("cuenta_tesoreria_id") REFERENCES "public"."cuentas_tesoreria"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
-- Los cobros cargados con el nombre del banco escrito a mano quedan vinculados a esa cuenta, si coincide
UPDATE cobros c SET cuenta_tesoreria_id = t.id
FROM cuentas_tesoreria t
WHERE c.cuenta_tesoreria_id IS NULL AND t.sociedad_id = c.sociedad_id AND lower(trim(c.cuenta)) = lower(t.nombre);
