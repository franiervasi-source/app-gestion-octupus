ALTER TABLE "clientes" ADD COLUMN "nombre_applysys" text;--> statement-breakpoint
-- Nombres de APPLYSYS de los clientes ya copiados (antes se pasaban en cada copia)
UPDATE clientes SET nombre_applysys = v.applysys FROM (VALUES
  ('AMX (CLARO)PQ', 'Claro'),
  ('EDENOR', 'Edenor'),
  ('REDOO SRL', 'Redoo'),
  ('URBANO EXPRESS ARGENTINA', 'Urbano'),
  ('ENACOM', 'ENACOM'),
  ('LIFE SEGUROS DE PERSONAS', 'Life Seguros'),
  ('LOGISTICA TRANSPALLETS S.', 'Transpallet'),
  ('GRUPO ANDINO SA', 'Grupo Andino'),
  ('ALIMENTOS FRANSRO SRL', 'Alimentos Fransro'),
  ('SECRETARIA DE INNOVACION,', 'Secretaría de innovación'),
  ('WINEROD SRL', 'Grupo del Pilar - Winerod'),
  ('SIDRAS DEL VALLE', 'Del Valle - Bodegas Cuvillier'),
  ('SIGMA AGRO S.A', 'Sigma Agro'),
  ('BUYANOR SOCIEDAD ANONIMA', 'Buyanor')
) AS v(applysys, nombre) WHERE clientes.nombre = v.nombre AND clientes.nombre_applysys IS NULL;
