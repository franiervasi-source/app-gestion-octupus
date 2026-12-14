CREATE TABLE IF NOT EXISTS "facturas_compra_lineas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"factura_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	"cuenta_id" uuid NOT NULL,
	"tipo_iva" text NOT NULL,
	"alicuota" numeric(5, 2) DEFAULT '0' NOT NULL,
	"importe" numeric(18, 2) NOT NULL,
	"iva" numeric(18, 2) DEFAULT '0' NOT NULL,
	"departamento" text,
	"comentario" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "facturas_compra_percepciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"factura_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"jurisdiccion" text,
	"importe" numeric(18, 2) NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
ALTER TABLE "facturas_compra" ADD COLUMN "fecha_ddjj" date;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "facturas_compra_lineas" ADD CONSTRAINT "facturas_compra_lineas_factura_id_facturas_compra_id_fk" FOREIGN KEY ("factura_id") REFERENCES "public"."facturas_compra"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "facturas_compra_lineas" ADD CONSTRAINT "facturas_compra_lineas_cuenta_id_cuentas_id_fk" FOREIGN KEY ("cuenta_id") REFERENCES "public"."cuentas"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "facturas_compra_percepciones" ADD CONSTRAINT "facturas_compra_percepciones_factura_id_facturas_compra_id_fk" FOREIGN KEY ("factura_id") REFERENCES "public"."facturas_compra"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "facturas_compra_lineas_factura" ON "facturas_compra_lineas" USING btree ("factura_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "facturas_compra_percepciones_factura" ON "facturas_compra_percepciones" USING btree ("factura_id");