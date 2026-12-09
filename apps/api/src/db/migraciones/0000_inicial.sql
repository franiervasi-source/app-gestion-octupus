CREATE TABLE IF NOT EXISTS "accionistas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "asignaciones_rol" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"rol_id" uuid NOT NULL,
	"sociedad_id" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "auditoria" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tabla" text NOT NULL,
	"registro_id" text NOT NULL,
	"accion" text NOT NULL,
	"antes" jsonb,
	"despues" jsonb,
	"usuario_id" uuid,
	"ip" text,
	"revierte_a" integer,
	"fecha" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "codigos_recuperacion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"hash" text NOT NULL,
	"usado_el" timestamp with time zone,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cotizaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fecha" date NOT NULL,
	"moneda" varchar(3) NOT NULL,
	"moneda_base" varchar(3) NOT NULL,
	"tipo" text NOT NULL,
	"valor" numeric(18, 6) NOT NULL,
	"fuente" text,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "eventos_seguridad" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"usuario_id" uuid,
	"email" text,
	"tipo" text NOT NULL,
	"detalle" text,
	"ip" text,
	"fecha" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "monedas" (
	"codigo" varchar(3) PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"simbolo" text NOT NULL,
	"decimales" integer DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "participaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"accionista_id" uuid,
	"sociedad_duena_id" uuid,
	"sociedad_poseida_id" uuid NOT NULL,
	"porcentaje" numeric(9, 6) NOT NULL,
	"vigente_desde" date NOT NULL,
	"vigente_hasta" date,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"descripcion" text,
	"es_sistema" boolean DEFAULT false NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid,
	CONSTRAINT "roles_nombre_unique" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "roles_permisos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rol_id" uuid NOT NULL,
	"permiso" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sesiones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"usuario_id" uuid NOT NULL,
	"mfa_verificada" boolean DEFAULT false NOT NULL,
	"mfa_secreto_alta" text,
	"creada_el" timestamp with time zone DEFAULT now() NOT NULL,
	"ultima_actividad" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_el" timestamp with time zone NOT NULL,
	"cerrada_el" timestamp with time zone,
	"ip" text,
	"user_agent" text,
	CONSTRAINT "sesiones_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sociedades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" text NOT NULL,
	"razon_social" text NOT NULL,
	"nombre_corto" text NOT NULL,
	"pais" varchar(2) NOT NULL,
	"identificacion_fiscal" text,
	"moneda_funcional" varchar(3) NOT NULL,
	"activa" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid,
	CONSTRAINT "sociedades_codigo_unique" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tipos_cotizacion" (
	"codigo" text PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"descripcion" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"nombre" text NOT NULL,
	"hash_clave" text NOT NULL,
	"debe_cambiar_clave" boolean DEFAULT true NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"mfa_secreto_cifrado" text,
	"mfa_activo" boolean DEFAULT false NOT NULL,
	"intentos_fallidos" integer DEFAULT 0 NOT NULL,
	"bloqueado_hasta" timestamp with time zone,
	"ultimo_ingreso" timestamp with time zone,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid,
	CONSTRAINT "usuarios_email_unique" UNIQUE("email")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "asignaciones_rol" ADD CONSTRAINT "asignaciones_rol_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "asignaciones_rol" ADD CONSTRAINT "asignaciones_rol_rol_id_roles_id_fk" FOREIGN KEY ("rol_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "asignaciones_rol" ADD CONSTRAINT "asignaciones_rol_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "codigos_recuperacion" ADD CONSTRAINT "codigos_recuperacion_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_moneda_monedas_codigo_fk" FOREIGN KEY ("moneda") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_moneda_base_monedas_codigo_fk" FOREIGN KEY ("moneda_base") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_tipo_tipos_cotizacion_codigo_fk" FOREIGN KEY ("tipo") REFERENCES "public"."tipos_cotizacion"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "participaciones" ADD CONSTRAINT "participaciones_accionista_id_accionistas_id_fk" FOREIGN KEY ("accionista_id") REFERENCES "public"."accionistas"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "participaciones" ADD CONSTRAINT "participaciones_sociedad_duena_id_sociedades_id_fk" FOREIGN KEY ("sociedad_duena_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "participaciones" ADD CONSTRAINT "participaciones_sociedad_poseida_id_sociedades_id_fk" FOREIGN KEY ("sociedad_poseida_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "roles_permisos" ADD CONSTRAINT "roles_permisos_rol_id_roles_id_fk" FOREIGN KEY ("rol_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "sociedades" ADD CONSTRAINT "sociedades_moneda_funcional_monedas_codigo_fk" FOREIGN KEY ("moneda_funcional") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "asignaciones_rol_unica" ON "asignaciones_rol" USING btree ("usuario_id","rol_id",coalesce("sociedad_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auditoria_registro" ON "auditoria" USING btree ("tabla","registro_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auditoria_fecha" ON "auditoria" USING btree ("fecha");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "cotizaciones_unica" ON "cotizaciones" USING btree ("fecha","moneda","moneda_base","tipo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cotizaciones_busqueda" ON "cotizaciones" USING btree ("moneda","moneda_base","tipo","fecha");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "eventos_seguridad_fecha" ON "eventos_seguridad" USING btree ("fecha");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "roles_permisos_unico" ON "roles_permisos" USING btree ("rol_id","permiso");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sesiones_usuario" ON "sesiones" USING btree ("usuario_id");