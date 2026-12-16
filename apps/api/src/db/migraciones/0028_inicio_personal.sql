CREATE TABLE IF NOT EXISTS "pendientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"texto" text NOT NULL,
	"prioridad" text DEFAULT 'media' NOT NULL,
	"vence" date,
	"hecho" boolean DEFAULT false NOT NULL,
	"hecho_el" timestamp with time zone,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "uso_aplicaciones" (
	"usuario_id" uuid NOT NULL,
	"aplicacion" text NOT NULL,
	"visitas" integer DEFAULT 0 NOT NULL,
	"ultima_vez" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pendientes" ADD CONSTRAINT "pendientes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "uso_aplicaciones" ADD CONSTRAINT "uso_aplicaciones_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pendientes_usuario" ON "pendientes" USING btree ("usuario_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uso_aplicaciones_usuario_app" ON "uso_aplicaciones" USING btree ("usuario_id","aplicacion");--> statement-breakpoint
CREATE TRIGGER pendientes_trazabilidad BEFORE INSERT OR UPDATE ON pendientes FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad();
