# Diseño de la interfaz

Pensada para dos públicos: el equipo que la usa todos los días y socios o inversores que entran una vez al mes.

- **Tipografía**: IBM Plex Sans (incluida en la app, no depende de Google Fonts). Cifras tabulares en toda la app para que los números se alineen en columnas.
- **Color**: tinta índigo `#2B2470` como único color de marca (menú lateral y acciones principales). Fondo blanco frío `#FAFBFC`. Verde `#1E7A4C` y rojo `#B42318` solo para positivo y negativo; ámbar `#9A5B00` para avisos.
- **Estructura estilo SAP Fiori**: barra superior fija con la marca, el botón Inicio, el selector de sociedad y el menú del usuario. La pantalla inicial es un tablero de mosaicos agrupados (Gestión, Ventas y clientes, Finanzas, Operación, Configuración, Administración) con un buscador; cada mosaico lleva a una aplicación y algunos muestran un dato vivo (cotización del día, usuarios activos). Dentro de cada aplicación, una barra de migas indica dónde estás y permite volver.
- **Agregar una aplicación**: sumarla en `apps/web/src/lib/aplicaciones.tsx` con su ruta, grupo, permiso e ícono.
- **Textos**: castellano rioplatense, en oraciones, sin mayúsculas sostenidas. Los botones dicen lo que hacen ("Guardar roles", "Revertir"). Los errores dicen qué pasó y cómo seguir.
- **Accesibilidad**: foco visible en todo, diálogos nativos (Escape cierra), respeta "reducir movimiento" y funciona en celular.

Los tokens viven en `apps/web/tailwind.config.js`.
