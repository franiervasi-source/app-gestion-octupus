CREATE TABLE IF NOT EXISTS "cierres_novedades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"periodo" varchar(7) NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "empleados" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"cuil" text,
	"fecha_ingreso" date NOT NULL,
	"fecha_egreso" date,
	"puesto" text,
	"area" text,
	"modalidad" text DEFAULT 'dependencia' NOT NULL,
	"convenio" text,
	"categoria" text,
	"email" text,
	"cbu" text,
	"obra_social" text,
	"notas" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "licencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empleado_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"anio" integer,
	"estado" text DEFAULT 'solicitada' NOT NULL,
	"nota" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "novedades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empleado_id" uuid NOT NULL,
	"periodo" varchar(7) NOT NULL,
	"dias_trabajados" integer,
	"horas_extra_50" numeric(8, 2) DEFAULT '0' NOT NULL,
	"horas_extra_100" numeric(8, 2) DEFAULT '0' NOT NULL,
	"ausencias" integer DEFAULT 0 NOT NULL,
	"adelantos" numeric(18, 2) DEFAULT '0' NOT NULL,
	"bonos" numeric(18, 2) DEFAULT '0' NOT NULL,
	"comisiones" numeric(18, 2) DEFAULT '0' NOT NULL,
	"observaciones" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sueldos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empleado_id" uuid NOT NULL,
	"vigente_desde" date NOT NULL,
	"bruto" numeric(18, 2) NOT NULL,
	"moneda" varchar(3) DEFAULT 'ARS' NOT NULL,
	"motivo" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cierres_novedades" ADD CONSTRAINT "cierres_novedades_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "empleados" ADD CONSTRAINT "empleados_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "licencias" ADD CONSTRAINT "licencias_empleado_id_empleados_id_fk" FOREIGN KEY ("empleado_id") REFERENCES "public"."empleados"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "novedades" ADD CONSTRAINT "novedades_empleado_id_empleados_id_fk" FOREIGN KEY ("empleado_id") REFERENCES "public"."empleados"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "sueldos" ADD CONSTRAINT "sueldos_empleado_id_empleados_id_fk" FOREIGN KEY ("empleado_id") REFERENCES "public"."empleados"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "sueldos" ADD CONSTRAINT "sueldos_moneda_monedas_codigo_fk" FOREIGN KEY ("moneda") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "cierres_novedades_periodo" ON "cierres_novedades" USING btree ("sociedad_id","periodo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "empleados_sociedad_nombre" ON "empleados" USING btree ("sociedad_id",lower("nombre"));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "licencias_empleado" ON "licencias" USING btree ("empleado_id","desde");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "novedades_periodo" ON "novedades" USING btree ("empleado_id","periodo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sueldos_vigencia" ON "sueldos" USING btree ("empleado_id","vigente_desde");