/**
 * Cliente de la API. Manda la cookie de sesión, el encabezado X-Octupus
 * (protección CSRF) y la sociedad elegida (X-Sociedad).
 */
export class ErrorApi extends Error {
  constructor(
    public estado: number,
    mensaje: string,
    public paso?: string,
    public errores?: { campo: string; mensaje: string }[],
  ) {
    super(mensaje);
  }
}

let sociedadActual: string | null = null;
export const fijarSociedad = (id: string | null) => {
  sociedadActual = id;
};

/** Se llama cuando la API dice que la sesión venció o falta un paso (2FA, cambio de clave). */
let alPerderSesion: (paso?: string) => void = () => {};
export const alPerderSesionHacer = (fn: (paso?: string) => void) => {
  alPerderSesion = fn;
};

export async function api<T>(ruta: string, opciones: { metodo?: string; cuerpo?: unknown; silencioso?: boolean } = {}): Promise<T> {
  const metodo = opciones.metodo ?? (opciones.cuerpo !== undefined ? 'POST' : 'GET');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (metodo !== 'GET') {
    headers['X-Octupus'] = '1';
    headers['Content-Type'] = 'application/json';
  }
  if (sociedadActual) headers['X-Sociedad'] = sociedadActual;
  const r = await fetch(`/api${ruta}`, { method: metodo, headers, credentials: 'include', body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : metodo !== 'GET' ? '{}' : undefined });
  const texto = await r.text();
  const datos = texto ? JSON.parse(texto) : null;
  if (!r.ok) {
    const err = new ErrorApi(r.status, datos?.mensaje ?? 'No se pudo completar la operación', datos?.paso, datos?.errores);
    if (!opciones.silencioso && (r.status === 401 || (r.status === 403 && datos?.paso))) alPerderSesion(datos?.paso);
    throw err;
  }
  return datos as T;
}
