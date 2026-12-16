# AGENTS.md — LLEGAMOS

## Alcance

Estas instrucciones aplican a todo el repositorio `Llegamos`. Es una PWA
offline-first construida con React/Vite que también se empaqueta como aplicación
nativa mediante Capacitor para Android e iOS.

## Terminal y rutas

- El flujo del proyecto se trabaja en Bash/Git Bash. No sustituyas los comandos
  por PowerShell salvo que el usuario lo pida expresamente.
- En Git Bash, usa rutas como `/c/Users/Rafael/Desktop/Proyectos/Llegamos`.
- Comprueba `pwd`, `git status --short` y la rama antes de editar si el estado
  del repositorio no está claro.
- Conserva cambios preexistentes y no uses `git reset --hard`, `git checkout --`
  ni borrados amplios para limpiar el árbol.

## Comandos habituales

```bash
npm install
npm run dev
npm run dev:lan
npm run build
npm test
npm run cap:sync
```

Para Android, desde Git Bash:

```bash
./android/gradlew -p android assembleRelease --no-daemon
```

El APK sin firmar se genera en:

```text
android/app/build/outputs/apk/release/app-release-unsigned.apk
```

El APK distribuible firmado, cuando se firma con una clave externa, debe quedar
en:

```text
android/app/build/outputs/apk/release/llegamos-release.apk
```

Después de cualquier cambio en frontend que deba entrar en la aplicación nativa,
ejecuta `npm run cap:sync` antes de compilar Android.

## Estructura importante

- `src/`: interfaz React, flujo de selección de región y lógica de la PWA.
- `src/styles.css`: estilos globales y responsive; en móvil hay que evitar
  desbordamientos horizontales y solapamientos del mapa.
- `public/`: manifest, service worker y recursos públicos.
- `android/`: plataforma Capacitor Android, permisos, iconos y actividad nativa.
- `ios/`: plataforma Capacitor iOS; su compilación requiere macOS/Xcode.
- `dist/`: salida generada por Vite. Puede cambiar al ejecutar `npm run build`;
  no reviertas esos cambios automáticamente si pertenecen al trabajo actual.
- `docs/`: documentación de privacidad y decisiones del proyecto.

## Responsive y mapa

- El onboarding móvil debe ajustarse al viewport disponible del dashboard sin
  scroll vertical accidental ni scroll horizontal.
- Usa unidades de viewport seguras (`svh`/`dvh` cuando corresponda), áreas
  seguras del dispositivo y reglas compactas para pantallas bajas.
- Los controles del mapa deben mantener separación, truncar textos largos y no
  solaparse con la barra de herramientas, el mapa o los mensajes de estado.
- Comprueba al menos 320×568, 360×640, 390×844 y 412×915 cuando se modifique
  este flujo. Una captura correcta no sustituye comprobar `scrollHeight` frente
  a `clientHeight` ni verificar intersecciones.

## HTTPS, ubicación y privacidad

- Toda API, geocodificador, tesela o recurso remoto de producción debe usar
  HTTPS. No introduzcas claves, tokens ni URLs privadas en el repositorio.
- La PWA web necesita un contexto seguro para las APIs de ubicación; dentro del
  APK Capacitor la ubicación usa permisos nativos de Android/iOS, pero los
  servicios remotos siguen necesitando HTTPS.
- Trata la ubicación como dato sensible: no la escribas en logs, no la envíes a
  servidores sin una necesidad explícita y conserva el alcance mínimo de los
  permisos.
- La ubicación en segundo plano, las notificaciones y el seguimiento requieren
  autorización del sistema. Android puede abrir Ajustes para conceder ubicación
  "todo el tiempo" y no todos los permisos producen un diálogo visible.
- No afirmes que el seguimiento en segundo plano funciona en un dispositivo
  real sin probarlo físicamente.

## APK, firma e instalación

- No guardes keystores, contraseñas ni credenciales dentro del repositorio.
  Usa un keystore fuera del árbol de trabajo y variables o un archivo local
  protegido que no se publique.
- Al entregar un APK firmado, verifica la firma con `apksigner verify`, calcula
  SHA-256 y proporciona el hash junto al archivo.
- El icono de la aplicación se configura en los recursos nativos de Android.
  Un gestor de archivos puede mostrar una vista genérica del archivo APK; eso no
  representa necesariamente el icono que aparecerá una vez instalada la app.
- Android no permite crear silenciosamente un acceso directo en la pantalla
  principal: la app puede solicitarlo, pero el usuario debe aprobarlo y el
  launcher puede no admitirlo.
- La descarga o instalación desde una fuente externa puede pedir "Permitir desde
  esta fuente". Explica ese paso y recomienda verificar el SHA-256.
- La compilación local y `adb` sin dispositivos conectados no equivalen a una
  validación física. Indica siempre qué parte fue verificada en dispositivo.

## Verificación antes de entregar

Como mínimo, ejecuta:

```bash
npm test
npm run build
```

Si hubo cambios nativos o de permisos:

```bash
npm run cap:sync
./android/gradlew -p android assembleRelease --no-daemon
```

Comprueba también:

- que `git diff` sólo contiene cambios relacionados;
- que no hay secretos en el diff;
- que el manifest declara únicamente los permisos necesarios;
- que la firma y el SHA-256 corresponden al APK entregado;
- que las pruebas del navegador, del build y del dispositivo se distinguen
  claramente en el informe final.

