CREATE TABLE IF NOT EXISTS "cobros_medios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cobro_id" uuid NOT NULL,
	"forma" text NOT NULL,
	"cuenta_tesoreria_id" uuid,
	"importe" numeric(18, 2) NOT NULL,
	"cheque_id" uuid,
	"numero_cheque" text,
	"fecha_pago" date,
	"banco" text,
	"librador" text,
	"cuit_librador" text,
	"comentario" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
ALTER TABLE "sociedades" ADD COLUMN "domicilio" text;--> statement-breakpoint
ALTER TABLE "sociedades" ADD COLUMN "ingresos_brutos" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cobros_medios" ADD CONSTRAINT "cobros_medios_cobro_id_cobros_id_fk" FOREIGN KEY ("cobro_id") REFERENCES "public"."cobros"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cobros_medios" ADD CONSTRAINT "cobros_medios_cuenta_tesoreria_id_cuentas_tesoreria_id_fk" FOREIGN KEY ("cuenta_tesoreria_id") REFERENCES "public"."cuentas_tesoreria"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cobros_medios" ADD CONSTRAINT "cobros_medios_cheque_id_cheques_id_fk" FOREIGN KEY ("cheque_id") REFERENCES "public"."cheques"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TRIGGER cobros_medios_trazabilidad BEFORE INSERT OR UPDATE ON cobros_medios FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad();--> statement-breakpoint
CREATE TRIGGER cobros_medios_auditoria AFTER INSERT OR UPDATE OR DELETE ON cobros_medios FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
-- Los cobros que ya había entraron por una sola cuenta: quedan como una transferencia por lo recibido
INSERT INTO cobros_medios (cobro_id, forma, cuenta_tesoreria_id, importe, comentario)
SELECT id, 'transferencia', cuenta_tesoreria_id, recibido, 'Recibo de cliente'
FROM cobros WHERE recibido > 0 AND NOT historico;
