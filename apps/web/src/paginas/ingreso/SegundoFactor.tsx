import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Aviso, Boton, Campo, Entrada, mensajeDeError } from '../../componentes/ui';
import { api } from '../../lib/api';
import { rutaDePaso, type Yo } from '../../lib/sesion';
import { MarcoIngreso } from './Marco';

/** Segundo factor: código por email, o alta y verificación de la app autenticadora. */
export function SegundoFactor() {
  const navegar = useNavigate();
  const qc = useQueryClient();
  const yo = useQuery({ queryKey: ['yo'], queryFn: () => api<Yo>('/auth/yo', { silencioso: true }), retry: false });
  const [codigo, setCodigo] = useState('');
  const [codigosRecuperacion, setCodigosRecuperacion] = useState<string[] | null>(null);
  // Código por email: se puede pedir otro a los 60 segundos
  const [espera, setEspera] = useState(60);
  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);
  const reenviar = useMutation({
    mutationFn: () => api<{ email: string }>('/auth/2fa/reenviar', { metodo: 'POST', silencioso: true }),
    onSuccess: () => {
      setEspera(60);
      setCodigo('');
      enviar.reset();
    },
  });

  const alta = useQuery({
    queryKey: ['2fa-alta'],
    queryFn: () => api<{ secreto: string; qr: string }>('/auth/2fa/alta', { metodo: 'POST', silencioso: true }),
    enabled: yo.data?.paso === 'alta_2fa',
    staleTime: Infinity,
    retry: false,
  });

  const enviar = useMutation<{ codigosRecuperacion?: string[]; ok?: boolean }>({
    mutationFn: () =>
      yo.data?.paso === 'alta_2fa'
        ? api<{ codigosRecuperacion: string[] }>('/auth/2fa/confirmar', { cuerpo: { codigo }, silencioso: true })
        : api<{ ok: boolean }>('/auth/2fa/verificar', { cuerpo: { codigo }, silencioso: true }),
    onSuccess: async (r) => {
      if (r.codigosRecuperacion) setCodigosRecuperacion(r.codigosRecuperacion);
      else seguir();
    },
  });

  async function seguir() {
    qc.removeQueries({ queryKey: ['yo'] });
    const y = await qc.fetchQuery({ queryKey: ['yo'], queryFn: () => api<Yo>('/auth/yo', { silencioso: true }) });
    navegar(y.paso === 'listo' ? '/' : rutaDePaso(y.paso), { replace: true });
  }

  if (yo.isError) {
    navegar('/ingresar', { replace: true });
    return null;
  }
  if (!yo.data) return null;

  if (codigosRecuperacion) {
    return (
      <MarcoIngreso titulo="Guardá tus códigos de recuperación" bajada="Sirven para entrar si perdés el celular. Cada uno se usa una sola vez y no se vuelven a mostrar.">
        <ul className="grid grid-cols-2 gap-2 rounded border border-linea bg-white p-4 font-medium tracking-wide tabular-nums">
          {codigosRecuperacion.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="mt-4 flex gap-2">
          <Boton variante="secundario" onClick={() => navigator.clipboard?.writeText(codigosRecuperacion.join('\n'))}>
            Copiar
          </Boton>
          <Boton onClick={seguir}>Ya los guardé</Boton>
        </div>
      </MarcoIngreso>
    );
  }

  const esAlta = yo.data.paso === 'alta_2fa';
  const esEmail = yo.data.paso === 'codigo_email';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    enviar.mutate();
  };

  return (
    <MarcoIngreso
      titulo={esEmail ? 'Revisá tu correo' : esAlta ? 'Activá el segundo factor' : 'Código de verificación'}
      bajada={
        esEmail
          ? `Te mandamos un código de 6 números a ${yo.data.email}. Vence en 10 minutos. Si no lo ves, buscalo en correo no deseado.`
          : esAlta
            ? 'Escaneá el código con Google Authenticator, Microsoft Authenticator o similar, y escribí los 6 números que muestra.'
            : 'Escribí los 6 números de tu app autenticadora, o un código de recuperación.'
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {esAlta && (
          <div className="rounded border border-linea bg-white p-4">
            {alta.data ? (
              <>
                <img src={alta.data.qr} alt="Código QR para la app autenticadora" className="mx-auto h-44 w-44" />
                <p className="mt-3 text-center text-sm text-texto-suave">
                  ¿No podés escanear? Cargá esta clave a mano:
                  <span className="mt-1 block break-all font-medium text-texto">{alta.data.secreto}</span>
                </p>
              </>
            ) : (
              <p className="text-center text-sm text-texto-suave">{alta.isError ? mensajeDeError(alta.error) : 'Generando el código…'}</p>
            )}
          </div>
        )}
        {enviar.isError && <Aviso tipo="error">{mensajeDeError(enviar.error)}</Aviso>}
        {reenviar.isError && <Aviso tipo="error">{mensajeDeError(reenviar.error)}</Aviso>}
        {reenviar.isSuccess && !enviar.isError && <Aviso tipo="ok">Te mandamos un código nuevo. El anterior ya no sirve.</Aviso>}
        <Campo etiqueta="Código">
          <Entrada inputMode={esAlta || esEmail ? 'numeric' : 'text'} autoComplete="one-time-code" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoFocus maxLength={11} />
        </Campo>
        <Boton type="submit" className="w-full" ocupado={enviar.isPending} disabled={codigo.replace(/\s/g, '').length < 6}>
          {esAlta ? 'Activar' : 'Verificar'}
        </Boton>
        {esEmail && (
          <Boton type="button" variante="texto" className="w-full" disabled={espera > 0} ocupado={reenviar.isPending} onClick={() => reenviar.mutate()}>
            {espera > 0 ? `Pedir otro código en ${espera} s` : 'Mandarme otro código'}
          </Boton>
        )}
        <Boton type="button" variante="texto" onClick={() => api('/auth/salir', { metodo: 'POST', silencioso: true }).finally(() => navegar('/ingresar'))}>
          Ingresar con otro usuario
        </Boton>
      </form>
    </MarcoIngreso>
  );
}
