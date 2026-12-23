import { HistoricosCompras, HistoricosVentas } from './paginas/Historicos';
import { Sueldos } from './paginas/compras/Sueldos';
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Estructura } from './componentes/Estructura';
import { ProveedorSesion } from './lib/sesion';
import { Auditoria } from './paginas/admin/Auditoria';
import { Roles } from './paginas/admin/Roles';
import { Sociedades } from './paginas/admin/Sociedades';
import { Usuarios } from './paginas/admin/Usuarios';
import { Inicio } from './paginas/Inicio';
import { CambiarClave } from './paginas/ingreso/CambiarClave';
import { Ingresar } from './paginas/ingreso/Ingresar';
import { SegundoFactor } from './paginas/ingreso/SegundoFactor';
import { Modulo } from './paginas/Modulo';
import { Caja } from './paginas/caja/Caja';
import { Cheques } from './paginas/caja/Cheques';
import { Fondos } from './paginas/caja/Fondos';
import { Cuentas } from './paginas/caja/Cuentas';
import { Movimientos } from './paginas/caja/Movimientos';
import { Rubros } from './paginas/caja/Rubros';
import { Compras } from './paginas/compras/Compras';
import { CuentaCorrienteProveedor } from './paginas/compras/CuentaCorrienteProveedor';
import { FacturasRecibidas } from './paginas/compras/FacturasRecibidas';
import { IvaCompras } from './paginas/compras/IvaCompras';
import { Pagos } from './paginas/compras/Pagos';
import { Proveedores } from './paginas/compras/Proveedores';
import { RetencionesPracticadas } from './paginas/compras/RetencionesPracticadas';
import { Comercial } from './paginas/comercial/Comercial';
import { Cotizador } from './paginas/comercial/Cotizador';
import { Forecast } from './paginas/comercial/Forecast';
import { Matriz } from './paginas/comercial/Matriz';
import { Pipeline } from './paginas/comercial/Pipeline';
import { CargaHoras, ListaProyectos, MargenReal, Proyectos, TableroProyectos } from './paginas/proyectos/Proyectos';
import { Configuracion } from './paginas/contabilidad/Configuracion';
import { Contabilidad } from './paginas/contabilidad/Contabilidad';
import { DatosErp } from './paginas/contabilidad/DatosErp';
import { IvaVentas } from './paginas/contabilidad/IvaVentas';
import { LibroDiario } from './paginas/contabilidad/LibroDiario';
import { Mayor } from './paginas/contabilidad/Mayor';
import { PlanDeCuentas } from './paginas/contabilidad/PlanDeCuentas';
import { SumasYSaldos } from './paginas/contabilidad/SumasYSaldos';
import { Legajos } from './paginas/rrhh/Legajos';
import { Licencias } from './paginas/rrhh/Licencias';
import { Novedades } from './paginas/rrhh/Novedades';
import { Rrhh } from './paginas/rrhh/Rrhh';
import { Clientes } from './paginas/ventas/Clientes';
import { Cobros } from './paginas/ventas/Cobros';
import { Recibo } from './paginas/ventas/Recibo';
import { Comprobantes } from './paginas/ventas/Comprobantes';
import { CuentaCorriente } from './paginas/ventas/CuentaCorriente';
import { PlanFacturacion } from './paginas/ventas/PlanFacturacion';
import { Proyectada } from './paginas/ventas/Proyectada';
import { Retenciones } from './paginas/ventas/Retenciones';
import { Ventas } from './paginas/ventas/Ventas';

// La pantalla de tipo de cambio trae la librería de gráficos: se carga recién cuando se abre.
const EerrGestion = lazy(() => import('./paginas/gestion/Eerr').then((m) => ({ default: m.EerrGestion })));
const Accionistas = lazy(() => import('./paginas/gestion/Accionistas').then((m) => ({ default: m.Accionistas })));
const TipoCambio = lazy(() => import('./paginas/admin/TipoCambio').then((m) => ({ default: m.TipoCambio })));

export function App() {
  return (
    <Routes>
      <Route path="/ingresar" element={<Ingresar />} />
      <Route path="/ingresar/2fa" element={<SegundoFactor />} />
      <Route path="/ingresar/clave" element={<CambiarClave />} />
      <Route path="/recibo/:id" element={<ProveedorSesion><Recibo /></ProveedorSesion>} />
      <Route
        element={
          <ProveedorSesion>
            <Estructura />
          </ProveedorSesion>
        }
      >
        <Route index element={<Inicio />} />
        <Route path="m/:codigo" element={<Modulo />} />
        <Route path="compras" element={<Compras />}>
          <Route index element={<FacturasRecibidas />} />
          <Route path="pagos" element={<Pagos />} />
          <Route path="historicos" element={<HistoricosCompras />} />
          <Route path="sueldos" element={<Sueldos />} />
          <Route path="cuenta-corriente" element={<CuentaCorrienteProveedor />} />
          <Route path="iva" element={<IvaCompras />} />
          <Route path="retenciones" element={<RetencionesPracticadas />} />
          <Route path="proveedores" element={<Proveedores />} />
        </Route>
        <Route path="rrhh" element={<Rrhh />}>
          <Route index element={<Legajos />} />
          <Route path="licencias" element={<Licencias />} />
          <Route path="novedades" element={<Novedades />} />
        </Route>
        <Route path="comercial" element={<Comercial />}>
          <Route index element={<Pipeline />} />
          <Route path="forecast" element={<Forecast />} />
          <Route path="cotizador" element={<Cotizador />} />
          <Route path="matriz" element={<Matriz />} />
        </Route>
        <Route path="proyectos" element={<Proyectos />}>
          <Route index element={<TableroProyectos />} />
          <Route path="horas" element={<CargaHoras />} />
          <Route path="margen" element={<MargenReal />} />
          <Route path="lista" element={<ListaProyectos />} />
        </Route>
        <Route path="caja" element={<Caja />}>
          <Route index element={<Movimientos />} />
          <Route path="cheques" element={<Cheques />} />
          <Route path="fondos" element={<Fondos />} />
          <Route path="cuentas" element={<Cuentas />} />
          <Route path="rubros" element={<Rubros />} />
        </Route>
        <Route path="gestion" element={<Suspense fallback={<p className="text-texto-suave">Cargando…</p>}><EerrGestion /></Suspense>} />
        <Route path="gestion/accionistas" element={<Suspense fallback={<p className="text-texto-suave">Cargando…</p>}><Accionistas /></Suspense>} />
        <Route path="contabilidad" element={<Contabilidad />}>
          <Route index element={<LibroDiario />} />
          <Route path="mayor" element={<Mayor />} />
          <Route path="sumas-y-saldos" element={<SumasYSaldos />} />
          <Route path="iva-ventas" element={<IvaVentas />} />
          <Route path="plan" element={<PlanDeCuentas />} />
          <Route path="erp" element={<DatosErp />} />
          <Route path="configuracion" element={<Configuracion />} />
        </Route>
        <Route path="ventas" element={<Ventas />}>
          <Route index element={<PlanFacturacion />} />
          <Route path="comprobantes" element={<Comprobantes />} />
          <Route path="cobros" element={<Cobros />} />
          <Route path="historicos" element={<HistoricosVentas />} />
          <Route path="cuenta-corriente" element={<CuentaCorriente />} />
          <Route path="proyectada" element={<Proyectada />} />
          <Route path="retenciones" element={<Retenciones />} />
          <Route path="clientes" element={<Clientes />} />
        </Route>
        <Route path="admin/usuarios" element={<Usuarios />} />
        <Route path="admin/roles" element={<Roles />} />
        <Route path="admin/sociedades" element={<Sociedades />} />
        <Route path="admin/tipo-cambio" element={<Suspense fallback={<p className="text-texto-suave">Cargando…</p>}><TipoCambio /></Suspense>} />
        <Route path="admin/auditoria" element={<Auditoria />} />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  );
}
