/** Tokens de diseño de la app. Ver docs/diseno.md. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'] },
      colors: {
        tinta: { DEFAULT: '#2B2470', 700: '#211B5A', 600: '#352D86', 100: '#E9E7F6', 50: '#F4F3FB' },
        papel: '#FAFBFC',
        superficie: '#F1F3F6',
        linea: '#DDE2E8',
        texto: { DEFAULT: '#18202B', suave: '#566173' },
        positivo: { DEFAULT: '#1E7A4C', fondo: '#E6F4EC' },
        negativo: { DEFAULT: '#B42318', fondo: '#FDECEA' },
        atencion: { DEFAULT: '#9A5B00', fondo: '#FFF4DE' },
      },
      borderRadius: { DEFAULT: '6px', lg: '10px' },
    },
  },
  plugins: [],
};
