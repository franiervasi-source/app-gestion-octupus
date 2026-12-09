/** Íconos de línea de cada módulo (24×24, trazo de 1,75). */
const trazos: Record<string, string> = {
  gestion: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  ventas: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5',
  contratos: 'M4 6h16v14H4zM8 3v6M16 3v6M4 11h16M8 15h3',
  caja: 'M3 7h18v12H3zM3 11h18M7 15h3M17 3l-4 4M7 3l4 4',
  compras: 'M4 4h2l2.4 11h9.6l2-8H7.2M10 20a1 1 0 1 0 0 .01M17 20a1 1 0 1 0 0 .01',
  comercial: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  proyectos: 'M4 5h7v6H4zM13 5h7v14h-7zM4 13h7v6H4z',
  rrhh: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-5-5.5',
  maestros: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12h2M3 12h2M12 3v2M12 19v2M17 7l1.5-1.5M5.5 18.5 7 17M17 17l1.5 1.5M5.5 5.5 7 7',
  asistente: 'M4 5h16v11H9l-5 4zM9 10h.01M12 10h.01M15 10h.01',
  usuarios: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6',
  roles: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  sociedades: 'M3 21h18M5 21V8l7-5 7 5v13M9 21v-5h6v5M9 11h.01M15 11h.01',
  'tipo-cambio': 'M4 8h13l-3-3M20 16H7l3 3',
  auditoria: 'M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
};

export function Icono({ nombre, className = 'h-6 w-6' }: { nombre: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={trazos[nombre] ?? trazos.maestros} />
    </svg>
  );
}
