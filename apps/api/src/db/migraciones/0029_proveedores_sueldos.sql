ALTER TABLE "proveedores" ADD COLUMN "sueldos" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Los tres proveedores de sueldos de APPLYSYS
UPDATE proveedores SET sueldos = true WHERE upper(regexp_replace(nombre, '\s+', ' ', 'g')) IN ('SUELDOSPQ', 'CARGAS SOCIALES PQ', 'AFIP RET GCIAS PQ');
