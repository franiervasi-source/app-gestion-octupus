import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Aviso, Boton, Campo, Entrada, mensajeDeError } from '../../componentes/ui';
import { api } from '../../lib/api';
import { rutaDePaso } from '../../lib/sesion';
import { MarcoIngreso } from './Marco';

export function Ingresar() {
  const navegar = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setOcupado(true);
    try {
      const r = await api<{ paso: string }>('/auth/ingresar', { cuerpo: { email, clave }, silencioso: true });
      qc.removeQueries();
      navegar(rutaDePaso(r.paso));
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <MarcoIngreso titulo="Ingresar" bajada="Con tu email de la empresa y tu clave.">
      <form onSubmit={enviar} className="space-y-4" noValidate>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <Campo etiqueta="Email">
          <Entrada type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Campo>
        <Campo etiqueta="Clave">
          <Entrada type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required />
        </Campo>
        <Boton type="submit" className="w-full" ocupado={ocupado} disabled={!email || !clave}>
          Continuar
        </Boton>
        <p className="text-sm text-texto-suave">¿Olvidaste la clave? Pedile a un administrador que la restablezca.</p>
      </form>
    </MarcoIngreso>
  );
}
