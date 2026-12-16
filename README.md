# LLEGAMOS

PWA offline-first para preparar una zona de transporte público y usarla sin cobertura. La primera entrega implementa el flujo de selección de ciudad, radio, previsualización sobre mapa real, confirmación de descarga y la sección **Mis regiones offline**.

## Ejecutar

```bash
npm install
npm run dev
```

Para probar la PWA desde un móvil conectado a la misma Wi‑Fi, ejecuta `npm run dev:lan` y abre la dirección `http://192.168.1.36:5173/` sustituyendo la IP por la que muestre Vite. En el móvil no debe usarse `localhost`, porque apunta al propio móvil.

Para validar la compilación:

```bash
npm run build
npm test
```

## Aplicación nativa Android/iOS

La interfaz React/Vite se puede empaquetar como aplicación nativa mediante Capacitor:

```bash
npm run cap:sync
npm run cap:open:android
# En macOS con Xcode:
npm run cap:open:ios
```

Al confirmar la primera descarga en la aplicación nativa se solicitan ubicación precisa, notificaciones y la configuración de avisos. Android incluye los permisos de ubicación en segundo plano, notificaciones, vibración, bloqueo de suspensión y servicio de ubicación; iOS incluye las descripciones de ubicación en uso y durante el recorrido.

El seguimiento nativo intenta primero `@capacitor-community/background-geolocation@2` para mantener el recorrido cuando la app está minimizada o la pantalla está bloqueada. Si ese watcher no puede iniciarse, vuelve automáticamente a `@capacitor/geolocation`. Las notificaciones locales de Capacitor son la vía principal; en web se usa el Service Worker y la API Notification como respaldo. No se usa Push Notifications para el aviso de llegada porque exigiría conexión a Internet.

Para mapas se mantienen Leaflet y las teselas de OpenStreetMap como vista previa principal. Se instalaron MapLibre GL JS y PMTiles para soportar paquetes vectoriales offline en la siguiente fase. Además, la vista puede cambiar automáticamente a un proveedor configurado si se define `VITE_MAP_TILE_BACKUP_URL` o `VITE_MAPTILER_KEY`; no se incluye ninguna clave en el repositorio. Copia `.env.example` a `.env.local` sólo si dispones de un proveedor legal y sus credenciales.

La aplicación web sigue funcionando como PWA, pero el seguimiento continuo con pantalla bloqueada no puede garantizarse dentro de un navegador. Para la versión nativa se debe compilar y probar el servicio de ubicación en segundo plano en Android Studio/Xcode y cumplir las políticas de Google Play y App Store.

La aplicación no necesita una cuenta ni un servidor para conservar el estado de la demo: las regiones se guardan en `localStorage` del dispositivo y la shell se cachea mediante el service worker. Antes de cada descarga se consulta `navigator.storage.estimate()` para usar el espacio disponible asignado por el dispositivo al almacenamiento de LLEGAMOS; si no alcanza, la descarga se bloquea. La descarga de esta primera entrega es una simulación local de un paquete validado; no inventa una conexión a una fuente GTFS ni a teselas públicas.

## Flujo implementado

1. En el primer inicio se muestra “¿Qué zona quieres descargar?”.
2. El usuario escribe una ciudad y un estado, provincia, comunidad o país; LLEGAMOS prueba primero el catálogo local y, si no encuentra la zona, realiza una búsqueda mundial puntual basada en OpenStreetMap para obtener ciudad, región, país y coordenadas.
3. Como alternativa, se puede usar la ubicación del dispositivo o importar un paquete local. La descarga no depende de un GPS válido.
3. Cada región solicitada se descarga con un radio fijo de 100 km; el área circular puede revisarse sobre el mapa real.
4. Después de descargar una región, cada usuario puede tocar una calle del mapa, asignarle un nombre y guardar su parada personal dentro de esa región.
5. Se solicita confirmación explícita antes de comenzar la descarga.
6. La región descargada aparece en “Mis regiones offline” y se puede abrir como región activa, actualizar, ampliar o eliminar.
7. Se aceptan paquetes locales con extensión JSON, GeoJSON, GPX, MBTiles o PMTiles como entrada de demo. En una integración nativa, el parser debe validar el manifiesto, el hash SHA-256 y la firma Ed25519 antes de instalar el paquete.

## Límites conocidos de esta entrega

- La previsualización usa Leaflet y teselas de OpenStreetMap con atribución para mostrar calles reales cuando existe conexión. Si se configura un proveedor legal de respaldo, cambia automáticamente cuando aparecen errores de tesela. Las paradas personales se guardan por región en el almacenamiento local. Estas teselas no son todavía el almacenamiento offline: la descarga de 100 km sigue siendo una simulación local en esta entrega; el siguiente paso es servir paquetes vectoriales OSM/GTFS propios mediante MapLibre/PMTiles y validarlos antes de instalarlos.
- La búsqueda mundial depende de conexión y usa una consulta puntual al geocodificador configurado; no es un catálogo offline mundial ni un autocompletado continuo.
- La ubicación precisa sólo se usa para escoger la ciudad aproximada y no se envía a ningún servidor.
- En una PWA el navegador expone el espacio disponible para el origen de la aplicación, no siempre el almacenamiento físico total del sistema. Para mostrar el espacio libre exacto de Android/iOS será necesario un adaptador nativo cuando se porte a Flutter o Capacitor.
- No se puede afirmar todavía que las rutas urbanas y extraurbanas concretas de una ciudad estén incluidas: hace falta configurar una fuente legal de GTFS/OSM y el pipeline de paquetes.
- El proyecto ya contiene las plataformas nativas Capacitor en `android/` e `ios/`. La compilación Android de depuración ya se valida localmente; la validación final de segundo plano requiere un dispositivo físico. iOS requiere macOS/Xcode.

## Modelo local previsto

El estado de demo ya representa una `OfflineMap` con ciudad, centro, radio, tamaño, fechas, versión, rutas y paradas. La arquitectura completa debe añadir `FrequentStop`, `Trip`, `TrackPoint`, `AlertConfiguration`, `AppSettings` y `MapUpdateManifest`, con migraciones y almacenamiento privado de la aplicación.

## Privacidad

No se usan cuentas, analítica, anuncios ni rastreadores. La política inicial está en [`docs/PRIVACIDAD.md`](docs/PRIVACIDAD.md). El contenido de un paquete importado debe revisarse antes de distribuirlo: los datos de ubicación del usuario no deben formar parte de los logs ni enviarse a servidores.
