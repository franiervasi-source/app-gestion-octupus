CREATE TABLE IF NOT EXISTS "escalas_ganancias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escala" text NOT NULL,
	"vigente_desde" date NOT NULL,
	"desde" numeric(18, 2) NOT NULL,
	"hasta" numeric(18, 2),
	"fijo" numeric(18, 2) NOT NULL,
	"porcentaje" numeric(7, 4) NOT NULL,
	"fuente" text NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "regimenes_ganancias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" integer NOT NULL,
	"concepto" text NOT NULL,
	"alicuota_inscripto" numeric(7, 4),
	"escala" text,
	"alicuota_no_inscripto" numeric(7, 4) NOT NULL,
	"minimo_no_sujeto" numeric(18, 2) DEFAULT '0' NOT NULL,
	"retencion_minima_inscripto" numeric(18, 2) DEFAULT '240' NOT NULL,
	"retencion_minima_no_inscripto" numeric(18, 2) DEFAULT '240' NOT NULL,
	"vigente_desde" date NOT NULL,
	"fuente" text NOT NULL,
	"verificado" boolean DEFAULT false NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
ALTER TABLE "pagos" ADD COLUMN "regimen_ganancias" integer;--> statement-breakpoint
ALTER TABLE "pagos" ADD COLUMN "base_ganancias" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "pagos" ADD COLUMN "calculo_ganancias" jsonb;--> statement-breakpoint
ALTER TABLE "proveedores" ADD COLUMN "regimen_ganancias" integer;--> statement-breakpoint
ALTER TABLE "proveedores" ADD COLUMN "inscripto_ganancias" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "proveedores" ADD COLUMN "exclusion_ganancias_hasta" date;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "escalas_ganancias_tramo" ON "escalas_ganancias" USING btree ("escala","vigente_desde","desde");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "regimenes_ganancias_vigencia" ON "regimenes_ganancias" USING btree ("codigo","concepto","vigente_desde");