CREATE TABLE IF NOT EXISTS "codigos_ingreso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sesion_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"hash" text NOT NULL,
	"intentos" integer DEFAULT 0 NOT NULL,
	"expira_el" timestamp with time zone NOT NULL,
	"usado_el" timestamp with time zone,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "segundo_factor" text DEFAULT 'email' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "codigos_ingreso" ADD CONSTRAINT "codigos_ingreso_sesion_id_sesiones_id_fk" FOREIGN KEY ("sesion_id") REFERENCES "public"."sesiones"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "codigos_ingreso" ADD CONSTRAINT "codigos_ingreso_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "codigos_ingreso_sesion" ON "codigos_ingreso" USING btree ("sesion_id");--> statement-breakpoint
-- Quien ya dio de alta la app autenticadora la sigue usando; el resto recibe el código por email
UPDATE "usuarios" SET "segundo_factor" = 'totp' WHERE "mfa_activo" = true;
