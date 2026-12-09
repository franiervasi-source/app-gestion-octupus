import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Aviso, Boton, Campo, Entrada, mensajeDeError } from '../../componentes/ui';
import { api } from '../../lib/api';
import { MarcoIngreso } from './Marco';

export function CambiarClave() {
  const navegar = useNavigate();
  const qc = useQueryClient();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const coincide = nueva === repetida;
  const m = useMutation({
    mutationFn: () => api('/auth/cambiar-clave', { cuerpo: { actual, nueva }, silencioso: true }),
    onSuccess: async () => {
      // Se descarta la sesión en memoria: el inicio la vuelve a pedir ya con la clave cambiada
      qc.removeQueries();
      navegar('/', { replace: true });
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (coincide) m.mutate();
  };
  return (
    <MarcoIngreso titulo="Elegí tu clave" bajada="Al menos 12 caracteres. Una frase corta que recuerdes es más segura que una palabra con símbolos.">
      <form onSubmit={enviar} className="space-y-4">
        {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
        <Campo etiqueta="Clave actual" ayuda="La temporal que te dieron, si es tu primer ingreso.">
          <Entrada type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} autoFocus />
        </Campo>
        <Campo etiqueta="Clave nueva" ayuda={`${nueva.length} de 12 caracteres como mínimo`}>
          <Entrada type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} />
        </Campo>
        <Campo etiqueta="Repetí la clave nueva" error={repetida && !coincide ? 'Las claves no coinciden' : undefined}>
          <Entrada type="password" autoComplete="new-password" value={repetida} onChange={(e) => setRepetida(e.target.value)} />
        </Campo>
        <Boton type="submit" className="w-full" ocupado={m.isPending} disabled={!actual || nueva.length < 12 || !coincide}>
          Guardar clave
        </Boton>
      </form>
    </MarcoIngreso>
  );
}
