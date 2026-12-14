import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { alPerderSesionHacer, api, ErrorApi, fijarSociedad } from './api';

export interface Yo {
  id: string;
  email: string;
  nombre: string;
  paso: 'alta_2fa' | 'verificar_2fa' | 'codigo_email' | 'cambiar_clave' | 'listo';
  permisos: Record<string, string[]>;
}
export interface ModuloMenu {
  codigo: string;
  nombre: string;
  descripcion: string;
  estado: 'disponible' | 'en_construccion';
  permisos: string[];
}
export interface Sociedad {
  id: string;
  codigo: string;
  razonSocial: string;
  nombreCorto: string;
  pais: string;
  identificacionFiscal: string | null;
  monedaFuncional: string;
  activa: boolean;
}

interface ValorSesion {
  yo: Yo;
  modulos: ModuloMenu[];
  sociedades: Sociedad[];
  sociedad: Sociedad | null; // null = todas (vista consolidada)
  elegirSociedad: (id: string | null) => void;
  puede: (permiso: string) => boolean;
  salir: () => Promise<void>;
}

const Contexto = createContext<ValorSesion | null>(null);
export const useSesion = () => {
  const v = useContext(Contexto);
  if (!v) throw new Error('useSesion fuera de ProveedorSesion');
  return v;
};

export const rutaDePaso = (paso?: string) => (paso === 'alta_2fa' || paso === 'verificar_2fa' || paso === 'codigo_email' ? '/ingresar/2fa' : paso === 'cambiar_clave' ? '/ingresar/clave' : '/ingresar');

/** Carga quién es el usuario, su menú y las sociedades. Si falta algún paso del ingreso, lo manda ahí. */
export function ProveedorSesion({ children }: { children: ReactNode }) {
  const navegar = useNavigate();
  const qc = useQueryClient();
  const [sociedadId, setSociedadId] = useState<string | null>(() => localStorageSeguro('sociedad'));

  useEffect(() => {
    alPerderSesionHacer((paso) => {
      qc.clear();
      navegar(rutaDePaso(paso), { replace: true });
    });
  }, [navegar, qc]);

  const yo = useQuery({ queryKey: ['yo'], queryFn: () => api<Yo>('/auth/yo', { silencioso: true }), retry: false });
  const listo = yo.data?.paso === 'listo';
  const modulos = useQuery({ queryKey: ['navegacion'], queryFn: () => api<ModuloMenu[]>('/auth/navegacion'), enabled: listo });
  const sociedades = useQuery({ queryKey: ['sociedades'], queryFn: () => api<Sociedad[]>('/sociedades'), enabled: listo });

  useEffect(() => {
    if (yo.error instanceof ErrorApi) navegar('/ingresar', { replace: true });
    else if (yo.data && yo.data.paso !== 'listo') navegar(rutaDePaso(yo.data.paso), { replace: true });
  }, [yo.data, yo.error, navegar]);

  const sociedad = sociedades.data?.find((s) => s.id === sociedadId) ?? null;
  // Se fija en el render (no en un efecto) para que las consultas de las pantallas hijas ya salgan con la sociedad
  fijarSociedad(sociedadId && (!sociedades.data || sociedad) ? sociedadId : null);

  const valor = useMemo<ValorSesion | null>(() => {
    if (!yo.data || !listo || !modulos.data || !sociedades.data) return null;
    const permisos = yo.data.permisos;
    return {
      yo: yo.data,
      modulos: modulos.data,
      sociedades: sociedades.data.filter((s) => s.activa),
      sociedad,
      elegirSociedad: (id) => {
        setSociedadId(id);
        guardarLocal('sociedad', id);
        fijarSociedad(id); // antes de volver a pedir los datos
        qc.invalidateQueries({ predicate: (q) => !['yo', 'navegacion', 'sociedades'].includes(String(q.queryKey[0])) });
      },
      puede: (p) => !!permisos['*']?.includes(p) || (sociedad ? !!permisos[sociedad.id]?.includes(p) : Object.values(permisos).some((ps) => ps.includes(p))),
      salir: async () => {
        await api('/auth/salir', { metodo: 'POST' }).catch(() => undefined);
        qc.clear();
        navegar('/ingresar', { replace: true });
      },
    };
  }, [yo.data, listo, modulos.data, sociedades.data, sociedad, qc, navegar]);

  if (!valor) return <div className="grid min-h-screen place-items-center text-texto-suave">Cargando…</div>;
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

function localStorageSeguro(k: string): string | null {
  try {
    return localStorage.getItem(`octupus.${k}`);
  } catch {
    return null;
  }
}
function guardarLocal(k: string, v: string | null) {
  try {
    if (v) localStorage.setItem(`octupus.${k}`, v);
    else localStorage.removeItem(`octupus.${k}`);
  } catch {
    /* sin almacenamiento: se usa la vista consolidada */
  }
}
