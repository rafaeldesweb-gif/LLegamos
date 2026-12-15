# Arquitectura propuesta

## Capas

- Presentación: pantallas de bienvenida, selección de zona, mapas offline, paradas, alarma y ajustes.
- Dominio: cálculo de distancia, ETA, filtrado GPS e histéresis de alarmas.
- Persistencia: SQLite/Drift con migraciones y relaciones entre regiones, paradas y recorridos.
- Mapas: MapLibre Native con paquetes vectoriales MBTiles/PMTiles y estilo local.
- Paquetes: manifiesto versionado, descarga reanudable, mirrors HTTPS, SHA-256 y firma Ed25519.
- Adaptadores nativos: Fused Location Provider/foreground service en Android y Core Location/notificaciones locales en iOS.

## Actualización segura

La versión activa se conserva hasta que el paquete nuevo pase validación de tamaño, SHA-256, firma y esquema. Una actualización fallida no debe borrar el paquete anterior. La aplicación puede informar de cambios de calles, rutas o paradas a partir del diff del manifiesto.

## Fuente de datos

Los datos OSM deben generarse y distribuirse respetando ODbL y su atribución. Las rutas de transporte se incorporan desde fuentes GTFS u otra fuente legal con licencia compatible. No se debe usar el servidor público de teselas de OSM como almacenamiento offline.
