/** Isotipo: un pulpo trazado con una línea. */
export function Marca({ claro = false }: { claro?: boolean }) {
  const c = claro ? '#fff' : '#2B2470';
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
      <circle cx="16" cy="12" r="6" fill="none" stroke={c} strokeWidth="2.4" />
      <path d="M10 18c-1 4-3 6-5 7M14 19c0 3-1 6-2 8M18 19c0 3 1 6 2 8M22 18c1 4 3 6 5 7" stroke={c} strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}
