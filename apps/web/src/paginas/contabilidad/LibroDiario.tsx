import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useMemo, useState } from "react";
import {
  Aviso,
  Boton,
  Campo,
  Dialogo,
  Encabezado,
  Entrada,
  Insignia,
  mensajeDeError,
  Selector,
  Paginador,
  usePaginas,
} from "../../componentes/ui";
import {
  BarraFiltros,
  FiltroOpciones,
  useFiltros,
} from "../../componentes/Filtros";
import { api } from "../../lib/api";
import { csvNumero, descargarCsv } from "../../lib/exportar";
import { fecha, numero } from "../../lib/formato";
import { useSesion } from "../../lib/sesion";
import { type Cuenta, hoy, primerDiaDelAnio } from "./Contabilidad";

interface Asiento {
  id: string;
  numero: number;
  fecha: string;
  descripcion: string;
  origen: string;
  anulado: boolean;
  lineas: {
    cuentaId: string;
    codigo: string;
    cuenta: string;
    debe: string;
    haber: string;
    detalle: string | null;
  }[];
}
const ORIGEN: Record<string, string> = {
  manual: "Manual",
  comprobante: "Ventas",
  cobro: "Cobro",
  factura_compra: "Compras",
  pago: "Pago",
  anulacion: "Anulación",
  applysys: "APPLYSYS",
};

export function LibroDiario() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const [r, setR] = useState({ desde: primerDiaDelAnio(), hasta: hoy() });
  const [nuevo, setNuevo] = useState(false);
  const diario = useQuery({
    queryKey: ["conta-diario", sociedad?.id, r],
    queryFn: () =>
      api<Asiento[]>(`/contabilidad/diario?desde=${r.desde}&hasta=${r.hasta}`),
  });
  const refrescar = () =>
    qc.invalidateQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith("conta"),
    });
  const pendientes = useMutation({
    mutationFn: () =>
      api<{ comprobantes: number; cobros: number }>(
        "/contabilidad/contabilizar-pendientes",
        { cuerpo: {} },
      ),
    onSuccess: refrescar,
  });
  const anular = useMutation({
    mutationFn: (id: string) =>
      api(`/contabilidad/asientos/${id}/anular`, { cuerpo: {} }),
    onSuccess: refrescar,
  });
  // Búsqueda como en APPLYSYS: texto libre (descripción, detalle, cuenta, número, importe), cuenta y origen
  const b = useFiltros();
  const [cuenta, setCuenta] = useState("");
  const [origen, setOrigen] = useState("");
  const cuentasUsadas = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of diario.data ?? [])
      for (const l of a.lineas) m.set(l.cuentaId, `${l.codigo} ${l.cuenta}`);
    return [...m.entries()].sort((x, y) => x[1].localeCompare(y[1]));
  }, [diario.data]);
  const asientos = (diario.data ?? []).filter(
    (a) =>
      (!origen || a.origen === origen) &&
      (!cuenta || a.lineas.some((l) => l.cuentaId === cuenta)) &&
      b.pasa(
        null,
        a.numero,
        a.descripcion,
        ...a.lineas.flatMap((l) => [
          l.codigo,
          l.cuenta,
          l.detalle,
          Number(l.debe)
            ? `${numero(l.debe)} ${l.debe} ${l.debe.replace(".", ",")}`
            : null,
          Number(l.haber)
            ? `${numero(l.haber)} ${l.haber} ${l.haber.replace(".", ",")}`
            : null,
        ]),
      ),
  );
  // De a 100 asientos por página, como las grillas de APPLYSYS
  const pag = usePaginas(asientos, 100);
  const tot = asientos.reduce(
    (a, x) => a + x.lineas.reduce((s, l) => s + Number(l.debe), 0),
    0,
  );

  const exportar = () =>
    descargarCsv(
      `libro-diario-${sociedad?.codigo}-${r.desde}-a-${r.hasta}.csv`,
      [
        [
          "Asiento",
          "Fecha",
          "Descripción",
          "Código",
          "Cuenta",
          "Debe",
          "Haber",
          "Detalle",
        ],
        ...asientos.flatMap((a) =>
          a.lineas.map((l) => [
            a.numero,
            a.fecha,
            a.descripcion,
            l.codigo,
            l.cuenta,
            csvNumero(l.debe),
            csvNumero(l.haber),
            l.detalle ?? "",
          ]),
        ),
      ],
    );

  return (
    <>
      <Encabezado
        titulo="Libro diario"
        descripcion="Todos los asientos en orden, numerados por ejercicio. Las facturas y los cobros de Ventas se contabilizan solos; los errores se corrigen con un contraasiento."
        acciones={
          <>
            <Boton
              variante="secundario"
              onClick={exportar}
              disabled={!diario.data?.length}
            >
              Descargar
            </Boton>
            {puede("contabilidad:editar") && (
              <Boton onClick={() => setNuevo(true)}>Nuevo asiento</Boton>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Desde">
          <Entrada
            type="date"
            value={r.desde}
            onChange={(e) => setR({ ...r, desde: e.target.value })}
          />
        </Campo>
        <Campo etiqueta="Hasta">
          <Entrada
            type="date"
            value={r.hasta}
            onChange={(e) => setR({ ...r, hasta: e.target.value })}
          />
        </Campo>
        {puede("contabilidad:editar") && (
          <Boton
            variante="texto"
            ocupado={pendientes.isPending}
            onClick={() => pendientes.mutate()}
          >
            Contabilizar comprobantes pendientes
          </Boton>
        )}
        <p className="ml-auto text-sm tabular-nums text-texto-suave">
          {asientos.length} asientos · total debe {numero(tot)}
        </p>
      </div>
      <BarraFiltros
        f={b}
        sinPeriodo
        placeholder="Descripción, razón social, cuenta, número o importe"
      >
        <FiltroOpciones
          etiqueta="Cuenta"
          valor={cuenta}
          alCambiar={setCuenta}
          todas="Todas las cuentas"
          opciones={cuentasUsadas}
        />
        <FiltroOpciones
          etiqueta="Origen"
          valor={origen}
          alCambiar={setOrigen}
          todas="Todos los orígenes"
          opciones={Object.entries(ORIGEN)}
        />
      </BarraFiltros>
      {pendientes.data && (
        <div className="mb-4">
          <Aviso tipo="ok">
            Se contabilizaron {pendientes.data.comprobantes} comprobantes y{" "}
            {pendientes.data.cobros} cobros que no tenían asiento.
          </Aviso>
        </div>
      )}
      {(anular.isError || diario.isError) && (
        <div className="mb-4">
          <Aviso tipo="error">
            {mensajeDeError(anular.error ?? diario.error)}
          </Aviso>
        </div>
      )}
      {!asientos.length ? (
        <div className="rounded border border-dashed border-linea px-6 py-10 text-center text-texto-suave">
          {diario.data?.length
            ? "Ningún asiento coincide con la búsqueda."
            : "No hay asientos en estas fechas."}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded border border-linea bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-linea bg-superficie/60 text-left text-texto-suave">
                  <th className="px-3 py-2 font-medium">Cuenta</th>
                  <th className="px-3 py-2 font-medium">Detalle</th>
                  <th className="px-3 py-2 text-right font-medium">Debe</th>
                  <th className="px-3 py-2 text-right font-medium">Haber</th>
                </tr>
              </thead>
              {pag.visibles.map((a) => (
                <tbody
                  key={a.id}
                  className="border-b border-linea last:border-0"
                >
                  <tr className="bg-tinta-50/50">
                    <td colSpan={4} className="px-3 py-1.5">
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold tabular-nums">
                          N.º {a.numero}
                        </span>
                        <span className="tabular-nums">{fecha(a.fecha)}</span>
                        <span
                          className={
                            a.anulado ? "line-through text-texto-suave" : ""
                          }
                        >
                          {a.descripcion}
                        </span>
                        <Insignia
                          tono={
                            a.origen === "anulacion"
                              ? "atencion"
                              : a.origen === "manual"
                                ? "neutro"
                                : "tinta"
                          }
                        >
                          {ORIGEN[a.origen] ?? a.origen}
                        </Insignia>
                        {a.anulado && (
                          <Insignia tono="negativo">Anulado</Insignia>
                        )}
                        {a.origen === "manual" &&
                          !a.anulado &&
                          puede("contabilidad:aprobar") && (
                            <button
                              type="button"
                              className="ml-auto text-xs text-negativo hover:underline"
                              onClick={() => anular.mutate(a.id)}
                            >
                              Anular con contraasiento
                            </button>
                          )}
                      </span>
                    </td>
                  </tr>
                  {a.lineas.map((l, i) => (
                    <tr key={i}>
                      <td
                        className={`px-3 py-1 ${Number(l.haber) > 0 ? "pl-10" : ""}`}
                      >
                        <span className="tabular-nums text-texto-suave">
                          {l.codigo}
                        </span>{" "}
                        {l.cuenta}
                      </td>
                      <td className="px-3 py-1 text-texto-suave">
                        {l.detalle}
                      </td>
                      <td className="px-3 py-1 text-right tabular-nums">
                        {Number(l.debe) ? numero(l.debe) : ""}
                      </td>
                      <td className="px-3 py-1 text-right tabular-nums">
                        {Number(l.haber) ? numero(l.haber) : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          <Paginador
            pagina={pag.pagina}
            paginas={pag.paginas}
            total={pag.total}
            alCambiar={pag.alCambiar}
          />
        </>
      )}
      <Dialogo
        abierto={nuevo}
        titulo="Nuevo asiento"
        alCerrar={() => setNuevo(false)}
        ancho="max-w-3xl"
      >
        <FormAsiento
          alListo={() => {
            refrescar();
            setNuevo(false);
          }}
        />
      </Dialogo>
    </>
  );
}

function FormAsiento({ alListo }: { alListo: () => void }) {
  const cuentas = useQuery({
    queryKey: ["conta-cuentas"],
    queryFn: () => api<Cuenta[]>("/contabilidad/cuentas"),
  });
  const imputables = (cuentas.data ?? []).filter(
    (c) => c.imputable && c.activo,
  );
  const [cab, setCab] = useState({ fecha: hoy(), descripcion: "" });
  const vacia = () => ({ cuentaId: "", debe: "", haber: "", detalle: "" });
  const [lineas, setLineas] = useState([vacia(), vacia()]);
  const n = (v: string) => Number(v.replace(",", ".")) || 0;
  const debe = lineas.reduce((a, l) => a + n(l.debe), 0);
  const haber = lineas.reduce((a, l) => a + n(l.haber), 0);
  const dif = Math.round((debe - haber) * 100) / 100;
  const cambiar = (
    i: number,
    k: "cuentaId" | "debe" | "haber" | "detalle",
    v: string,
  ) =>
    setLineas((ls) =>
      ls.map((l, j) =>
        j === i
          ? {
              ...l,
              [k]: v,
              ...(k === "debe" && v ? { haber: "" } : {}),
              ...(k === "haber" && v ? { debe: "" } : {}),
            }
          : l,
      ),
    );
  const m = useMutation({
    mutationFn: () =>
      api("/contabilidad/asientos", {
        cuerpo: {
          ...cab,
          lineas: lineas
            .filter((l) => l.cuentaId)
            .map((l) => ({
              cuentaId: l.cuentaId,
              debe: n(l.debe),
              haber: n(l.haber),
              detalle: l.detalle || null,
            })),
        },
      }),
    onSuccess: alListo,
  });

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        m.mutate();
      }}
      className="space-y-4"
    >
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid gap-3 sm:grid-cols-4">
        <Campo etiqueta="Fecha">
          <Entrada
            type="date"
            value={cab.fecha}
            onChange={(e) => setCab({ ...cab, fecha: e.target.value })}
            required
          />
        </Campo>
        <div className="sm:col-span-3">
          <Campo etiqueta="Descripción">
            <Entrada
              value={cab.descripcion}
              onChange={(e) => setCab({ ...cab, descripcion: e.target.value })}
              required
              placeholder="Ej. Liquidación de sueldos de noviembre"
            />
          </Campo>
        </div>
      </div>
      <div className="space-y-2">
        {lineas.map((l, i) => (
          <div key={i} className="grid grid-cols-12 gap-2">
            <Selector
              className="col-span-12 sm:col-span-5"
              value={l.cuentaId}
              onChange={(e) => cambiar(i, "cuentaId", e.target.value)}
              aria-label={`Cuenta de la línea ${i + 1}`}
            >
              <option value="">Cuenta</option>
              {imputables.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.codigo} {c.nombre}
                </option>
              ))}
            </Selector>
            <Entrada
              className="col-span-4 sm:col-span-2 text-right"
              inputMode="decimal"
              placeholder="Debe"
              value={l.debe}
              onChange={(e) => cambiar(i, "debe", e.target.value)}
              aria-label={`Debe de la línea ${i + 1}`}
            />
            <Entrada
              className="col-span-4 sm:col-span-2 text-right"
              inputMode="decimal"
              placeholder="Haber"
              value={l.haber}
              onChange={(e) => cambiar(i, "haber", e.target.value)}
              aria-label={`Haber de la línea ${i + 1}`}
            />
            <Entrada
              className="col-span-4 sm:col-span-3"
              placeholder="Detalle"
              value={l.detalle}
              onChange={(e) => cambiar(i, "detalle", e.target.value)}
              aria-label={`Detalle de la línea ${i + 1}`}
            />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <button
          type="button"
          className="text-tinta hover:underline"
          onClick={() => setLineas([...lineas, vacia()])}
        >
          Agregar línea
        </button>
        <span className="tabular-nums">
          Debe {numero(debe)} · Haber {numero(haber)}
          {dif !== 0 ? (
            <span className="ml-2 text-negativo">Diferencia {numero(dif)}</span>
          ) : (
            debe > 0 && <span className="ml-2 text-positivo">Balanceado</span>
          )}
        </span>
      </div>
      <div className="flex justify-end">
        <Boton
          type="submit"
          disabled={dif !== 0 || debe === 0}
          ocupado={m.isPending}
        >
          Registrar asiento
        </Boton>
      </div>
    </form>
  );
}
