-- Auditoría y trazabilidad automáticas.
-- La app indica quién hace el cambio con set_config('app.usuario_id', ..., true)
-- dentro de la transacción. Los triggers completan creado_por y modificado_por
-- y guardan en "auditoria" el antes y el después de cada fila.

-- 1) Completa creado_por / modificado_por / modificado_el.
CREATE OR REPLACE FUNCTION poner_trazabilidad() RETURNS trigger AS $$
DECLARE
  v_usuario uuid := nullif(current_setting('app.usuario_id', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.creado_por := coalesce(NEW.creado_por, v_usuario);
    NEW.modificado_por := coalesce(NEW.modificado_por, v_usuario);
  ELSE
    NEW.creado_el := OLD.creado_el;
    NEW.creado_por := OLD.creado_por;
    NEW.modificado_el := now();
    NEW.modificado_por := v_usuario;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint

-- 2) Registra el cambio. Los argumentos del trigger son columnas que no se guardan (claves, secretos).
CREATE OR REPLACE FUNCTION auditar() RETURNS trigger AS $$
DECLARE
  v_excluir text[] := coalesce(TG_ARGV, ARRAY[]::text[]);
  v_antes jsonb;
  v_despues jsonb;
  v_id text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_antes := to_jsonb(OLD) - v_excluir; END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_despues := to_jsonb(NEW) - v_excluir; END IF;
  -- Un UPDATE que solo toca columnas excluidas o de trazabilidad no se registra
  IF TG_OP = 'UPDATE' AND (v_antes - 'modificado_el' - 'modificado_por') = (v_despues - 'modificado_el' - 'modificado_por') THEN
    RETURN NEW;
  END IF;
  v_id := coalesce(v_despues ->> 'id', v_antes ->> 'id', v_despues ->> 'codigo', v_antes ->> 'codigo');
  INSERT INTO auditoria (tabla, registro_id, accion, antes, despues, usuario_id, ip, revierte_a)
  VALUES (
    TG_TABLE_NAME, v_id, TG_OP, v_antes, v_despues,
    nullif(current_setting('app.usuario_id', true), '')::uuid,
    nullif(current_setting('app.ip', true), ''),
    nullif(current_setting('app.revierte_a', true), '')::int
  );
  RETURN coalesce(NEW, OLD);
END $$ LANGUAGE plpgsql;
--> statement-breakpoint

-- 3) La auditoría no se puede modificar ni borrar.
CREATE OR REPLACE FUNCTION auditoria_inmutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'La auditoría no se puede modificar ni borrar';
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER auditoria_inmutable BEFORE UPDATE OR DELETE ON auditoria FOR EACH ROW EXECUTE FUNCTION auditoria_inmutable();
--> statement-breakpoint

-- 4) Triggers por tabla.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sociedades','accionistas','participaciones','cotizaciones','usuarios','roles'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION poner_trazabilidad()', t || '_trazabilidad', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['monedas','sociedades','accionistas','participaciones','tipos_cotizacion','cotizaciones','roles','roles_permisos','asignaciones_rol'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION auditar()', t || '_auditoria', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- En usuarios no se guardan la clave ni los datos de seguridad que cambian en cada ingreso.
CREATE TRIGGER usuarios_auditoria AFTER INSERT OR UPDATE OR DELETE ON usuarios FOR EACH ROW
  EXECUTE FUNCTION auditar('hash_clave', 'mfa_secreto_cifrado', 'intentos_fallidos', 'bloqueado_hasta', 'ultimo_ingreso');
--> statement-breakpoint

-- 5) Revertir un cambio: genera un cambio nuevo (también auditado) que deja el registro como estaba.
--    Si el registro cambió después, no revierte salvo que se fuerce.
CREATE OR REPLACE FUNCTION revertir_cambio(p_auditoria_id bigint, p_forzar boolean DEFAULT false) RETURNS bigint AS $$
DECLARE
  a auditoria%ROWTYPE;
  v_pk text;
  v_actual jsonb;
  v_cols text;
  v_nuevo bigint;
BEGIN
  SELECT * INTO a FROM auditoria WHERE id = p_auditoria_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe el cambio %', p_auditoria_id USING ERRCODE = 'P0002';
  END IF;
  IF a.tabla NOT IN ('monedas','sociedades','accionistas','participaciones','tipos_cotizacion','cotizaciones','usuarios','roles','roles_permisos','asignaciones_rol') THEN
    RAISE EXCEPTION 'Los cambios de la tabla % no se pueden revertir', a.tabla USING ERRCODE = 'OC001';
  END IF;
  IF a.revierte_a IS NOT NULL THEN
    RAISE EXCEPTION 'Este cambio ya es una reversión; para deshacerla revertí el cambio original de nuevo' USING ERRCODE = 'OC001';
  END IF;
  IF NOT p_forzar AND EXISTS (SELECT 1 FROM auditoria x WHERE x.tabla = a.tabla AND x.registro_id = a.registro_id AND x.id > a.id) THEN
    RAISE EXCEPTION 'El registro tuvo cambios posteriores. Revertí esos primero o forzá la reversión.' USING ERRCODE = 'OC002';
  END IF;

  v_pk := CASE WHEN a.tabla IN ('monedas', 'tipos_cotizacion') THEN 'codigo' ELSE 'id' END;
  EXECUTE format('SELECT to_jsonb(t) FROM %I t WHERE t.%I::text = $1', a.tabla, v_pk) INTO v_actual USING a.registro_id;
  PERFORM set_config('app.revierte_a', a.id::text, true);

  IF a.accion = 'INSERT' THEN
    IF v_actual IS NULL THEN
      RAISE EXCEPTION 'El registro ya no existe' USING ERRCODE = 'OC002';
    ELSIF v_actual ? 'activo' THEN
      EXECUTE format('UPDATE %I SET activo = false WHERE %I::text = $1', a.tabla, v_pk) USING a.registro_id;
    ELSIF v_actual ? 'activa' THEN
      EXECUTE format('UPDATE %I SET activa = false WHERE %I::text = $1', a.tabla, v_pk) USING a.registro_id;
    ELSE
      EXECUTE format('DELETE FROM %I WHERE %I::text = $1', a.tabla, v_pk) USING a.registro_id;
    END IF;
  ELSIF a.accion = 'UPDATE' THEN
    SELECT string_agg(format('%I = r.%I', k, k), ', ') INTO v_cols
      FROM jsonb_object_keys(a.antes) k
     WHERE k NOT IN (v_pk, 'creado_el', 'creado_por', 'modificado_el', 'modificado_por');
    IF v_cols IS NOT NULL THEN
      EXECUTE format('UPDATE %I t SET %s FROM jsonb_populate_record(NULL::%I, $2) r WHERE t.%I::text = $1', a.tabla, v_cols, a.tabla, v_pk)
        USING a.registro_id, a.antes;
    END IF;
  ELSE
    IF v_actual IS NOT NULL THEN
      RAISE EXCEPTION 'El registro ya existe de nuevo' USING ERRCODE = 'OC002';
    END IF;
    EXECUTE format('INSERT INTO %I SELECT * FROM jsonb_populate_record(NULL::%I, $1)', a.tabla, a.tabla) USING a.antes;
  END IF;

  PERFORM set_config('app.revierte_a', '', true);
  SELECT max(id) INTO v_nuevo FROM auditoria WHERE revierte_a = a.id;
  RETURN v_nuevo;
END $$ LANGUAGE plpgsql;
