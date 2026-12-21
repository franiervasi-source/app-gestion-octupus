-- El asiento de cierre y el de apertura del ejercicio se pueden borrar al deshacer el cierre (por ejemplo, para repetir
-- la copia de APPLYSYS). Las demás líneas siguen siendo inmutables: se anulan con un contraasiento.
CREATE OR REPLACE FUNCTION lineas_inmutables() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM asientos a WHERE a.id = OLD.asiento_id AND a.origen IN ('applysys', 'cierre', 'apertura')) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Las líneas de un asiento no se modifican: se anula con un contraasiento' USING ERRCODE = 'OC003';
END $$ LANGUAGE plpgsql;
