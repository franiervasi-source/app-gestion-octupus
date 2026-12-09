import { ReactNode } from 'react';
import { Marca } from '../../componentes/Marca';

/** Marco de las pantallas de ingreso: panel de tinta a la izquierda y formulario a la derecha. */
export function MarcoIngreso({ titulo, bajada, children }: { titulo: string; bajada?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="hidden flex-col justify-between bg-tinta p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <Marca claro />
          <span className="text-lg font-semibold">Octupus</span>
        </div>
        <div className="max-w-md">
          <p className="text-[34px] font-semibold leading-tight tracking-tight">La operación y los números de la compañía, en un solo lugar.</p>
          <p className="mt-4 text-white/70">Argentina y México hoy, Colombia después. Cada cambio queda registrado con su autor.</p>
        </div>
        <p className="text-sm text-white/50">Acceso solo para personas autorizadas. El ingreso requiere segundo factor.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <Marca />
            <span className="text-lg font-semibold text-tinta">Octupus</span>
          </div>
          <h1>{titulo}</h1>
          {bajada && <p className="mt-2 text-texto-suave">{bajada}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </section>
    </div>
  );
}
