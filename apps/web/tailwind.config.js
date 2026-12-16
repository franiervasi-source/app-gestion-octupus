/** Tokens de diseño de la app. Ver docs/diseno.md. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'], titulo: ['Montserrat', '"IBM Plex Sans"', 'system-ui', 'sans-serif'] },
      colors: {
        // Paleta de octupus.com: azul petróleo del logo, azul noche de sus fondos oscuros y celeste de acento
        tinta: { DEFAULT: '#316074', 700: '#244B5C', 600: '#3A6F86', 100: '#DCE9EF', 50: '#EFF5F8' },
        noche: { DEFAULT: '#021E31', 600: '#0B2D45', 500: '#123A55' },
        cielo: { DEFAULT: '#4DA3D9', claro: '#A9D4EF' },
        papel: '#FAFBFC',
        superficie: '#F3F6F8',
        linea: '#DCE3E8',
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
