# Privacidad local de LLEGAMOS

LLEGAMOS está diseñado para funcionar sin registro, correo, teléfono, contraseña, publicidad ni analítica.

- La ubicación se procesa localmente para escoger una zona y, en la aplicación completa, calcular la alarma.
- La aplicación no debe enviar coordenadas a servidores externos.
- Las regiones offline, paradas, recorridos y configuraciones deben permanecer en el almacenamiento privado de la aplicación.
- El usuario debe poder borrar todos los datos desde Ajustes.
- La versión web de esta entrega guarda únicamente el estado de demo en `localStorage`; no es todavía el almacenamiento privado cifrado de una aplicación nativa.
- La ubicación en segundo plano, las notificaciones, el sonido y la vibración dependen de permisos y restricciones de Android/iOS. No se debe prometer ejecución ilimitada si el usuario fuerza el cierre o desactiva permisos.

Antes de una publicación se debe realizar una auditoría de permisos, dependencias, logs y paquetes importados, y añadir una pantalla de borrado completo.
