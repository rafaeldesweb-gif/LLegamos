# LLEGAMOS

PWA offline-first para preparar una zona de transporte público y usarla sin cobertura. La primera entrega implementa el flujo de selección de ciudad, radio, previsualización, confirmación de descarga y la sección **Mis regiones offline**.

## Ejecutar

```bash
npm install
npm run dev
```

Para validar la compilación:

```bash
npm run build
npm test
```

La aplicación no necesita una cuenta ni un servidor para conservar el estado de la demo: las regiones se guardan en `localStorage` del dispositivo y la shell se cachea mediante el service worker. La descarga de esta primera entrega es una simulación local de un paquete validado; no inventa una conexión a una fuente GTFS ni a teselas públicas.

## Flujo implementado

1. En el primer inicio se muestra “Selecciona tu zona de transporte”.
2. Se puede usar GPS para escoger la ciudad aproximada o buscarla manualmente.
3. El radio disponible es 1, 2, 5, 10, 20, 30, 50 km o personalizado.
4. El mapa esquemático muestra el centro y el área circular, junto con superficie y estimación del paquete.
5. Se solicita confirmación explícita antes de comenzar la descarga.
6. La región descargada aparece en “Mis regiones offline” y se puede abrir como región activa, actualizar, ampliar o eliminar.
7. Se aceptan paquetes locales con extensión JSON, GeoJSON, GPX, MBTiles o PMTiles como entrada de demo. En una integración nativa, el parser debe validar el manifiesto, el hash SHA-256 y la firma Ed25519 antes de instalar el paquete.

## Límites conocidos de esta entrega

- El mapa mostrado es una previsualización vectorial local para validar interacción y responsive; aún no es un renderer MapLibre Native ni contiene un paquete OSM/GTFS real.
- La ubicación precisa sólo se usa para escoger la ciudad aproximada y no se envía a ningún servidor.
- No se puede afirmar todavía que las rutas urbanas y extraurbanas concretas de una ciudad estén incluidas: hace falta configurar una fuente legal de GTFS/OSM y el pipeline de paquetes.
- Para cumplir la especificación móvil completa, el siguiente paso es portar dominio, almacenamiento y validación de paquetes a Flutter con SQLite/Drift y adaptadores MapLibre Native para Android/iOS.

## Modelo local previsto

El estado de demo ya representa una `OfflineMap` con ciudad, centro, radio, tamaño, fechas, versión, rutas y paradas. La arquitectura completa debe añadir `FrequentStop`, `Trip`, `TrackPoint`, `AlertConfiguration`, `AppSettings` y `MapUpdateManifest`, con migraciones y almacenamiento privado de la aplicación.

## Privacidad

No se usan cuentas, analítica, anuncios ni rastreadores. La política inicial está en [`docs/PRIVACIDAD.md`](docs/PRIVACIDAD.md). El contenido de un paquete importado debe revisarse antes de distribuirlo: los datos de ubicación del usuario no deben formar parte de los logs ni enviarse a servidores.
