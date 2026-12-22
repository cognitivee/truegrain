# Roadmap de RawPose

## Prioridad inmediata

- Validar el candidato 0.3.0 con la [matriz Camera2](docs/CAMERA2_VALIDATION.md) y correlacionar el APK histórico del Edge 60 con su build cuando esté disponible.
- Medir el cambio entre motores con incertidumbre de cierre, y verificar JPEG, geometría, controles y comportamiento de HDR en dispositivos físicos.

- Validar en hardware el Edge 60 y al menos dos configuraciones adicionales: cámara lógica con zoom por debajo de 1× y varias entradas traseras independientes.
- Medir tiempos y recuperación por dispositivo, orientación, retorno de segundo plano, consistencia de encuadre entre visor y captura, y exportación de JPEG en la galería.
- Validar por separado en iOS la ruta de cámara y comparación sobre hardware.

## Siguiente etapa

- Evaluar HDR de escena con el experimento A/B y metadatos de resultado. Medir exposición, detalle, latencia y consistencia con flash. Mantener identificación de sesión y resultado por separado.
- Revisar la activación de Camera Extensions cuando VisionCamera pueda enlazarlas mediante una API soportada. Verificar gain map de JPEG_R antes de etiquetar fotos exportadas.
- Evaluar etiquetas ópticas basadas en datos fiables y controles físicos explícitos únicamente si se puede garantizar la compatibilidad de streams, la captura y una vía de recuperación.
- Medir el motor TrueGrain con archivos SDR, preservar el original y probar orientación, color y memoria. Decidir su integración por separado.
- Diseñar RAW/DNG solo para dispositivos y configuraciones donde el backend pueda producir y verificar el archivo.

## Distribución

- Acordar la política de firmas y de identidad de una futura publicación antes de migrar instalaciones existentes o adoptar el application ID de los candidatos.
