ALTER TABLE "clientes" ADD COLUMN "recibe_fce" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "motivo_sin_fce" text;--> statement-breakpoint
ALTER TABLE "comprobantes" ADD COLUMN "fce" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Las facturas del punto de venta 0007 son FCE MiPyME, y sus clientes las reciben
UPDATE comprobantes SET fce = true WHERE numero LIKE '0007-%';
--> statement-breakpoint
UPDATE clientes SET recibe_fce = true WHERE id IN (SELECT cliente_id FROM comprobantes WHERE fce);
