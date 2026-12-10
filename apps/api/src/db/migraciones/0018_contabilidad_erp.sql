CREATE TABLE IF NOT EXISTS "erp_cuentas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"descripcion" text NOT NULL,
	"tipo" text NOT NULL,
	"categoria" text,
	"subcategoria" text,
	"orden" integer DEFAULT 100 NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "erp_importaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"archivo" text,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"filas" integer NOT NULL,
	"total_debe" numeric(18, 2),
	"total_haber" numeric(18, 2),
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "erp_iva" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"libro" text NOT NULL,
	"fecha" date NOT NULL,
	"comprobante" text,
	"letra" text,
	"numero" text,
	"razon_social" text,
	"condicion_iva" text,
	"cuit" text,
	"gravado" numeric(18, 2) DEFAULT '0' NOT NULL,
	"no_gravado" numeric(18, 2) DEFAULT '0' NOT NULL,
	"iva" numeric(18, 2) DEFAULT '0' NOT NULL,
	"ret_iva" numeric(18, 2) DEFAULT '0' NOT NULL,
	"perc_iva" numeric(18, 2) DEFAULT '0' NOT NULL,
	"otros" numeric(18, 2) DEFAULT '0' NOT NULL,
	"total" numeric(18, 2) DEFAULT '0' NOT NULL,
	"importacion_id" uuid NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "erp_lineas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"asiento" integer NOT NULL,
	"cuenta_codigo" text NOT NULL,
	"debe" numeric(18, 2) DEFAULT '0' NOT NULL,
	"haber" numeric(18, 2) DEFAULT '0' NOT NULL,
	"tipo" text,
	"concepto" text,
	"comprobante" text,
	"numero" text,
	"departamento" text,
	"razon_social" text,
	"importacion_id" uuid NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "erp_cuentas" ADD CONSTRAINT "erp_cuentas_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "erp_importaciones" ADD CONSTRAINT "erp_importaciones_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "erp_iva" ADD CONSTRAINT "erp_iva_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "erp_lineas" ADD CONSTRAINT "erp_lineas_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "erp_cuentas_codigo" ON "erp_cuentas" USING btree ("sociedad_id","codigo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "erp_iva_fecha" ON "erp_iva" USING btree ("sociedad_id","libro","fecha");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "erp_lineas_fecha" ON "erp_lineas" USING btree ("sociedad_id","fecha");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "erp_lineas_cuenta" ON "erp_lineas" USING btree ("sociedad_id","cuenta_codigo");