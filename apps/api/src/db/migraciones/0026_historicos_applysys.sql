ALTER TABLE "cobros" ADD COLUMN "historico" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "comprobantes" ADD COLUMN "historico" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "facturas_compra" ADD COLUMN "historico" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pagos" ADD COLUMN "historico" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Las líneas de un asiento siguen siendo inmutables, salvo las de la copia de APPLYSYS: se reemplazan al volver a copiar
CREATE OR REPLACE FUNCTION lineas_inmutables() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM asientos a WHERE a.id = OLD.asiento_id AND a.origen = 'applysys') THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Las líneas de un asiento no se modifican: se anula con un contraasiento' USING ERRCODE = 'OC003';
END $$ LANGUAGE plpgsql;
