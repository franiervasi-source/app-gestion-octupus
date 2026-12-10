CREATE TABLE IF NOT EXISTS "facturas_compra" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"proveedor_id" uuid NOT NULL,
	"tipo" varchar(2) NOT NULL,
	"letra" varchar(1),
	"numero" text NOT NULL,
	"fecha" date NOT NULL,
	"vencimiento" date,
	"moneda" varchar(3) NOT NULL,
	"tipo_cambio" numeric(18, 6) DEFAULT '1' NOT NULL,
	"neto" numeric(18, 2) NOT NULL,
	"iva" numeric(18, 2) DEFAULT '0' NOT NULL,
	"percepcion_iva" numeric(18, 2) DEFAULT '0' NOT NULL,
	"percepcion_iibb" numeric(18, 2) DEFAULT '0' NOT NULL,
	"no_gravado" numeric(18, 2) DEFAULT '0' NOT NULL,
	"total" numeric(18, 2) NOT NULL,
	"total_local" numeric(18, 2) NOT NULL,
	"cuenta_gasto_id" uuid,
	"detalle" text,
	"aplica_a" uuid,
	"anulado" boolean DEFAULT false NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pagos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"proveedor_id" uuid NOT NULL,
	"numero" text,
	"fecha" date NOT NULL,
	"cuenta_tesoreria_id" uuid,
	"pagado" numeric(18, 2) NOT NULL,
	"ret_ganancias" numeric(18, 2) DEFAULT '0' NOT NULL,
	"ret_iva" numeric(18, 2) DEFAULT '0' NOT NULL,
	"ret_iibb" numeric(18, 2) DEFAULT '0' NOT NULL,
	"ret_suss" numeric(18, 2) DEFAULT '0' NOT NULL,
	"observaciones" text,
	"anulado" boolean DEFAULT false NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pagos_aplicaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pago_id" uuid NOT NULL,
	"factura_compra_id" uuid NOT NULL,
	"importe" numeric(18, 2) NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "proveedores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sociedad_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"razon_social" text,
	"identificacion_fiscal" text,
	"condicion_iva" text,
	"cuenta_gasto_id" uuid,
	"email" text,
	"cbu" text,
	"plazo_pago_dias" integer DEFAULT 30 NOT NULL,
	"sujeto_retencion" boolean DEFAULT false NOT NULL,
	"notas" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"modificado_el" timestamp with time zone DEFAULT now() NOT NULL,
	"modificado_por" uuid
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "facturas_compra" ADD CONSTRAINT "facturas_compra_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "facturas_compra" ADD CONSTRAINT "facturas_compra_proveedor_id_proveedores_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "facturas_compra" ADD CONSTRAINT "facturas_compra_moneda_monedas_codigo_fk" FOREIGN KEY ("moneda") REFERENCES "public"."monedas"("codigo") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "facturas_compra" ADD CONSTRAINT "facturas_compra_cuenta_gasto_id_cuentas_id_fk" FOREIGN KEY ("cuenta_gasto_id") REFERENCES "public"."cuentas"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pagos" ADD CONSTRAINT "pagos_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pagos" ADD CONSTRAINT "pagos_proveedor_id_proveedores_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cuenta_tesoreria_id_cuentas_tesoreria_id_fk" FOREIGN KEY ("cuenta_tesoreria_id") REFERENCES "public"."cuentas_tesoreria"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pagos_aplicaciones" ADD CONSTRAINT "pagos_aplicaciones_pago_id_pagos_id_fk" FOREIGN KEY ("pago_id") REFERENCES "public"."pagos"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pagos_aplicaciones" ADD CONSTRAINT "pagos_aplicaciones_factura_compra_id_facturas_compra_id_fk" FOREIGN KEY ("factura_compra_id") REFERENCES "public"."facturas_compra"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "proveedores" ADD CONSTRAINT "proveedores_sociedad_id_sociedades_id_fk" FOREIGN KEY ("sociedad_id") REFERENCES "public"."sociedades"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "proveedores" ADD CONSTRAINT "proveedores_cuenta_gasto_id_cuentas_id_fk" FOREIGN KEY ("cuenta_gasto_id") REFERENCES "public"."cuentas"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "facturas_compra_numero" ON "facturas_compra" USING btree ("proveedor_id","tipo","letra","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "facturas_compra_fecha" ON "facturas_compra" USING btree ("sociedad_id","fecha");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "proveedores_sociedad_nombre" ON "proveedores" USING btree ("sociedad_id",lower("nombre"));