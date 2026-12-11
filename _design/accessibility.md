# Patrones accesibles compartidos

- Navegación móvil: botón con estado expandido; al abrir, el foco entra al menú y Tab permanece en él. Cerrar, Escape o tocar el fondo devuelve el foco al botón. Seguir un enlace cierra el menú; al pasar a escritorio se restablece la navegación lateral. El enlace de la sección actual indica `aria-current`.
- Modal: diálogo nativo con título asociado, foco inicial en Cerrar, fondo inerte y cierre con Escape, Cerrar o fondo; al desmontar, devuelve el foco al control anterior si sigue conectado. El contenido puede desplazarse en pantallas bajas. La superficie y su encabezado fijo usan el token opaco `--panel-strong`; el fondo oscurecido permanece separado.
- Los controles tienen foco visible lima. Las acciones destructivas usan rojo oscuro con texto blanco; el rojo de alerta se mantiene para texto y acentos sobre superficies oscuras.
- Los estilos de título y descripción del panel se limitan a su encabezado: los párrafos y títulos de contenido conservan sus propias variantes.
- El preview histórico es una referencia visual, no una demostración interactiva de estos estados; la implementación compartida es la fuente de comportamiento.
