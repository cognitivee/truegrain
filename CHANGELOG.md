# Changelog

## 0.2.1 — Candidato de estabilización

- RawPose es el nombre visible de la app. Se conservan los identificadores de la versión pública 0.2.0.
- Selección inicial trasera, conmutación serializada, disponibilidad de flash y lente basada en la cámara real, zoom acotado por sesión y reintento conservador de arranque en Android.
- El disparador espera que la sesión abra y entregue un cuadro. La cámara del sistema toma el control tras liberar la sesión de RawPose.
- El HUD distingue la configuración de Ultra HDR de los modos Camera2 que anuncia el equipo. Se conserva la ruta JPEG convencional.
- Diagnóstico ADB bajo demanda con inventario Camera2, características de las cámaras, fases de sesión y latencia observada.
- Se conservan el HUD Pro, la biblioteca de referencias Material 3 y los gestos y controles accesibles del overlay. La colocación permanece proporcional al cambiar el tamaño del visor y la comparación guarda una copia al disparar.
- Paquetes actualizados a las versiones esperadas por Expo SDK 58. Se añadieron pruebas JS de lógica y componentes, pruebas JVM del diagnóstico y un APK debug como artefacto de CI. Metro usa el preset Babel provisto por Expo y CI valida el bundle Android.

## 0.2.0

- Publicación histórica de PoseGhost con HUD Pro, biblioteca de referencias Material 3 y comparación con posición de referencia conservada.
