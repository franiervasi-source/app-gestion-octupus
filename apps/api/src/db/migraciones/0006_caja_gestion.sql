CREATE TABLE IF NOT EXISTS "cuentas_tesoreria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text DEFAULT 'banco' NOT NULL,
	"moneda" varchar(3) DEFAULT 'ARS' NOT NULL,
	"cuenta_contable_id" uuid,
	"saldo_inicial" numeric(18, 2) DEFAULT '0' NOT NULL,
	"fecha_saldo_inicial" date,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "movimientos_tesoreria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"cuenta_tesoreria_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"concepto" text NOT NULL,
	"detalle" text,
	"importe" numeric(18, 2) NOT NULL,
	"rubro_id" uuid,
	"clasificado_por" text,
	"nota" text,
	"origen" text DEFAULT 'manual' NOT NULL,
	"clave_importacion" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "reglas_rubro" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"patron" text NOT NULL,
	"signo" text DEFAULT 'ambos' NOT NULL,
	"rubro_id" uuid NOT NULL,
	"prioridad" integer DEFAULT 100 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "rubros_gestion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"categoria" text NOT NULL,
	"subcategoria" text NOT NULL,
	"orden" integer DEFAULT 100 NOT NULL,
	"excluir_del_resultado" boolean DEFAULT false NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cuentas_tesoreria" ADD CONSTRAINT "cuentas_tesoreria_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cuentas_tesoreria" ADD CONSTRAINT "cuentas_tesoreria_moneda_monedas_codigo_fk" FOREIGN KEY ("moneda") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cuentas_tesoreria" ADD CONSTRAINT "cuentas_tesoreria_cuenta_contable_id_cuentas_id_fk" FOREIGN KEY ("cuenta_contable_id") REFERENCES "public"."cuentas"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "movimientos_tesoreria" ADD CONSTRAINT "movimientos_tesoreria_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "movimientos_tesoreria" ADD CONSTRAINT "movimientos_tesoreria_cuenta_tesoreria_id_cuentas_tesoreria_id_fk" FOREIGN KEY ("cuenta_tesoreria_id") REFERENCES "public"."cuentas_tesoreria"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "movimientos_tesoreria" ADD CONSTRAINT "movimientos_tesoreria_rubro_id_rubros_gestion_id_fk" FOREIGN KEY ("rubro_id") REFERENCES "public"."rubros_gestion"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reglas_rubro" ADD CONSTRAINT "reglas_rubro_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reglas_rubro" ADD CONSTRAINT "reglas_rubro_rubro_id_rubros_gestion_id_fk" FOREIGN KEY ("rubro_id") REFERENCES "public"."rubros_gestion"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "cuentas_tesoreria_nombre" ON "cuentas_tesoreria" USING btree ("sociedad_id",lower("nombre"));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "movimientos_tesoreria_fecha" ON "movimientos_tesoreria" USING btree ("sociedad_id","fecha");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "movimientos_tesoreria_clave" ON "movimientos_tesoreria" USING btree ("cuenta_tesoreria_id","clave_importacion");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "rubros_gestion_nombre" ON "rubros_gestion" USING btree (lower("categoria"),lower("subcategoria"));