# Diseño de la interfaz

Pensada para dos públicos: el equipo que la usa todos los días y socios o inversores que entran una vez al mes.

- **Tipografía**: IBM Plex Sans (incluida en la app, no depende de Google Fonts). Cifras tabulares en toda la app para que los números se alineen en columnas.
- **Color**: tinta índigo `#2B2470` como único color de marca (menú lateral y acciones principales). Fondo blanco frío `#FAFBFC`. Verde `#1E7A4C` y rojo `#B42318` solo para positivo y negativo; ámbar `#9A5B00` para avisos.
- **Estructura**: menú lateral con los módulos agrupados por cómo se trabaja (Gestión, Operación, Configuración, Administración) y selector de sociedad arriba. El contenido se alinea a la izquierda, con un ancho máximo legible.
- **Textos**: castellano rioplatense, en oraciones, sin mayúsculas sostenidas. Los botones dicen lo que hacen ("Guardar roles", "Revertir"). Los errores dicen qué pasó y cómo seguir.
- **Accesibilidad**: foco visible en todo, diálogos nativos (Escape cierra), respeta "reducir movimiento" y funciona en celular.

Los tokens viven en `apps/web/tailwind.config.js`.
