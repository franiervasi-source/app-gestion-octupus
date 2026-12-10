CREATE TABLE IF NOT EXISTS "capacidad" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empleado_id" uuid NOT NULL,
	"periodo" date NOT NULL,
	"unidad_negocio_id" uuid,
	"tipo" text DEFAULT 'cliente' NOT NULL,
	"horas" numeric(10, 2) NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "horas_contratadas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"periodo" date NOT NULL,
	"horas" numeric(10, 2) NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "horas_imputadas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empleado_id" uuid NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"periodo" date NOT NULL,
	"horas" numeric(10, 2) NOT NULL,
	"nota" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "oportunidades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"cliente_id" uuid,
	"prospecto" text,
	"nombre" text NOT NULL,
	"unidad_negocio_id" uuid,
	"etapa" text DEFAULT 'prospecto' NOT NULL,
	"probabilidad" numeric(5, 4),
	"moneda" varchar(3) DEFAULT 'USD' NOT NULL,
	"monto_mensual" numeric(18, 2),
	"meses" integer,
	"monto_unico" numeric(18, 2),
	"fecha_cierre" date,
	"inicio_estimado" date,
	"responsable_id" uuid,
	"referencia_crm" text,
	"motivo_perdida" text,
	"notas" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "perfiles_costo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"salario" numeric(18, 2) NOT NULL,
	"porcentaje_costo_compania" numeric(7, 4) DEFAULT '0.5' NOT NULL,
	"adicional_rrhh" numeric(18, 2) DEFAULT '0' NOT NULL,
	"horas_mes" numeric(10, 2) DEFAULT '151.8' NOT NULL,
	"moneda" varchar(3) DEFAULT 'ARS' NOT NULL,
	"vigente_desde" date NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "propuestas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"oportunidad_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"estado" text DEFAULT 'borrador' NOT NULL,
	"moneda" varchar(3) DEFAULT 'USD' NOT NULL,
	"tipo_cambio" numeric(18, 6) DEFAULT '1' NOT NULL,
	"margen_objetivo" numeric(5, 4) DEFAULT '0.55' NOT NULL,
	"notas" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "propuestas_lineas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"propuesta_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	"tipo" text DEFAULT 'servicios' NOT NULL,
	"descripcion" text NOT NULL,
	"perfil_id" uuid,
	"cantidad" numeric(10, 2) DEFAULT '1' NOT NULL,
	"horas" numeric(10, 2),
	"costo_unitario" numeric(18, 4),
	"precio_unitario" numeric(18, 4),
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "proyectos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"tipo" text DEFAULT 'cliente' NOT NULL,
	"cliente_id" uuid,
	"servicio_id" uuid,
	"unidad_negocio_id" uuid,
	"detalle" text,
	"pais" text,
	"modalidad" text,
	"inicio" date,
	"fin" date,
	"horas_mensuales" numeric(10, 2),
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "unidades_negocio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"sigla" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "capacidad" ADD CONSTRAINT "capacidad_empleado_id_empleados_id_fk" FOREIGN KEY ("empleado_id") REFERENCES "public"."empleados"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "capacidad" ADD CONSTRAINT "capacidad_unidad_negocio_id_unidades_negocio_id_fk" FOREIGN KEY ("unidad_negocio_id") REFERENCES "public"."unidades_negocio"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horas_contratadas" ADD CONSTRAINT "horas_contratadas_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horas_imputadas" ADD CONSTRAINT "horas_imputadas_empleado_id_empleados_id_fk" FOREIGN KEY ("empleado_id") REFERENCES "public"."empleados"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horas_imputadas" ADD CONSTRAINT "horas_imputadas_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_unidad_negocio_id_unidades_negocio_id_fk" FOREIGN KEY ("unidad_negocio_id") REFERENCES "public"."unidades_negocio"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_moneda_monedas_codigo_fk" FOREIGN KEY ("moneda") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "oportunidades" ADD CONSTRAINT "oportunidades_responsable_id_usuarios_id_fk" FOREIGN KEY ("responsable_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "perfiles_costo" ADD CONSTRAINT "perfiles_costo_moneda_monedas_codigo_fk" FOREIGN KEY ("moneda") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "propuestas" ADD CONSTRAINT "propuestas_oportunidad_id_oportunidades_id_fk" FOREIGN KEY ("oportunidad_id") REFERENCES "public"."oportunidades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "propuestas" ADD CONSTRAINT "propuestas_moneda_monedas_codigo_fk" FOREIGN KEY ("moneda") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "propuestas_lineas" ADD CONSTRAINT "propuestas_lineas_propuesta_id_propuestas_id_fk" FOREIGN KEY ("propuesta_id") REFERENCES "public"."propuestas"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "propuestas_lineas" ADD CONSTRAINT "propuestas_lineas_perfil_id_perfiles_costo_id_fk" FOREIGN KEY ("perfil_id") REFERENCES "public"."perfiles_costo"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_servicio_id_servicios_id_fk" FOREIGN KEY ("servicio_id") REFERENCES "public"."servicios"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_unidad_negocio_id_unidades_negocio_id_fk" FOREIGN KEY ("unidad_negocio_id") REFERENCES "public"."unidades_negocio"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "capacidad_periodo" ON "capacidad" USING btree ("periodo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "horas_contratadas_periodo" ON "horas_contratadas" USING btree ("proyecto_id","periodo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "horas_imputadas_unica" ON "horas_imputadas" USING btree ("empleado_id","proyecto_id","periodo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "horas_imputadas_periodo" ON "horas_imputadas" USING btree ("periodo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "oportunidades_etapa" ON "oportunidades" USING btree ("sociedad_id","etapa");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "perfiles_costo_vigencia" ON "perfiles_costo" USING btree (lower("nombre"),"vigente_desde");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "propuestas_version" ON "propuestas" USING btree ("oportunidad_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "proyectos_codigo" ON "proyectos" USING btree ("sociedad_id",lower("codigo"));--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "unidades_negocio_nombre" ON "unidades_negocio" USING btree (lower("nombre"));