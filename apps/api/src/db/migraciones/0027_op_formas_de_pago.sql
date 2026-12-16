CREATE TABLE IF NOT EXISTS "pagos_medios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pago_id" uuid NOT NULL,
	"forma" text NOT NULL,
	"cuenta_tesoreria_id" uuid NOT NULL,
	"importe" numeric(18, 2) NOT NULL,
	"acreditacion" date,
	"numero_cheque" text,
	"comentario" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
ALTER TABLE "proveedores" ADD COLUMN "retencion_motivo" text;--> statement-breakpoint
ALTER TABLE "proveedores" ADD COLUMN "retencion_definida_por" uuid;--> statement-breakpoint
ALTER TABLE "proveedores" ADD COLUMN "retencion_definida_el" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pagos_medios" ADD CONSTRAINT "pagos_medios_pago_id_pagos_id_fk" FOREIGN KEY ("pago_id") REFERENCES "public"."pagos"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pagos_medios" ADD CONSTRAINT "pagos_medios_cuenta_tesoreria_id_cuentas_tesoreria_id_fk" FOREIGN KEY ("cuenta_tesoreria_id") REFERENCES "public"."cuentas_tesoreria"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "proveedores" ADD CONSTRAINT "proveedores_retencion_definida_por_usuarios_id_fk" FOREIGN KEY ("retencion_definida_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TRIGGER pagos_medios_trazabilidad BEFORE INSERT OR UPDATE ON pagos_medios FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad();--> statement-breakpoint
CREATE TRIGGER pagos_medios_auditoria AFTER INSERT OR UPDATE OR DELETE ON pagos_medios FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
-- Los pagos que ya había salieron de una sola cuenta: quedan como una transferencia por lo pagado
INSERT INTO pagos_medios (pago_id, forma, cuenta_tesoreria_id, importe, acreditacion, comentario)
SELECT id, 'transferencia', cuenta_tesoreria_id, pagado, fecha, 'Orden de pago a proveedor'
FROM pagos WHERE cuenta_tesoreria_id IS NOT NULL AND pagado > 0 AND NOT historico;
