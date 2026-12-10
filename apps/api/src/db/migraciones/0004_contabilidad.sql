CREATE TABLE IF NOT EXISTS "asientos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"ejercicio" integer NOT NULL,
	"numero" integer NOT NULL,
	"fecha" date NOT NULL,
	"descripcion" text NOT NULL,
	"origen" text DEFAULT 'manual' NOT NULL,
	"origen_id" uuid,
	"anula_a" uuid,
	"anulado" boolean DEFAULT false NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "asientos_lineas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asiento_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	"cuenta_id" uuid NOT NULL,
	"debe" numeric(18, 2) DEFAULT '0' NOT NULL,
	"haber" numeric(18, 2) DEFAULT '0' NOT NULL,
	"detalle" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cierres_contables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"cerrado_hasta" date NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid,
	CONSTRAINT "cierres_contables_sociedad_id_unique" UNIQUE("sociedad_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cuentas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text NOT NULL,
	"imputable" boolean DEFAULT true NOT NULL,
	"rubro_gestion" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cuentas_automaticas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"clave" text NOT NULL,
	"cuenta_id" uuid NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "asientos" ADD CONSTRAINT "asientos_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "asientos_lineas" ADD CONSTRAINT "asientos_lineas_asiento_id_asientos_id_fk" FOREIGN KEY ("asiento_id") REFERENCES "public"."asientos"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "asientos_lineas" ADD CONSTRAINT "asientos_lineas_cuenta_id_cuentas_id_fk" FOREIGN KEY ("cuenta_id") REFERENCES "public"."cuentas"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cierres_contables" ADD CONSTRAINT "cierres_contables_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cuentas" ADD CONSTRAINT "cuentas_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cuentas_automaticas" ADD CONSTRAINT "cuentas_automaticas_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cuentas_automaticas" ADD CONSTRAINT "cuentas_automaticas_cuenta_id_cuentas_id_fk" FOREIGN KEY ("cuenta_id") REFERENCES "public"."cuentas"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "asientos_numero" ON "asientos" USING btree ("sociedad_id","ejercicio","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "asientos_fecha" ON "asientos" USING btree ("sociedad_id","fecha");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "asientos_origen" ON "asientos" USING btree ("origen","origen_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "asientos_lineas_asiento" ON "asientos_lineas" USING btree ("asiento_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "asientos_lineas_cuenta" ON "asientos_lineas" USING btree ("cuenta_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "cuentas_sociedad_codigo" ON "cuentas" USING btree ("sociedad_id","codigo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "cuentas_automaticas_clave" ON "cuentas_automaticas" USING btree ("sociedad_id","clave");