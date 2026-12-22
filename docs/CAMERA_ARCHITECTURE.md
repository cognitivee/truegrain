# Arquitectura de cámara

## Vista previa, captura y navegación

RawPose mantiene VisionCamera 5.2.5 y su integración CameraX en Android. La pantalla conserva el HUD Pro y monta una vista previa compatible con la superposición (TextureView en Android). El hook utiliza las API de sesión de VisionCamera para ligar una vista previa y una salida de foto al mismo dispositivo. En iOS conserva el backend de VisionCamera sobre AVFoundation.

La cola serializa apertura, configuración, captura y cierre. Cada intento invalida sus propios callbacks cuando cambia la cámara, el modo, el foco de navegación o el estado de primer plano. VisionCamera usa un proveedor CameraX global en esta versión. Antes de configurar otra sesión se espera el cierre y la desvinculación de la anterior. El disparador requiere configuración, apertura y evento de vista previa. Android puede reintentar una vez con salida de menor resolución y sin HDR cuando falla el arranque. La primera configuración sesga hacia hasta 12 MP y el segundo intento hacia hasta 4 MP, dentro de los tamaños publicados. Si el conjunto queda vacío por el límite se elige el menor tamaño reportado. CameraX negocia el tamaño final.

La cámara del sistema es un fallback de captura mediante Expo Image Picker. RawPose libera su sesión antes de lanzarla. La opacidad, el espejo, el bloqueo y la transformación de la referencia viven en la pantalla, fuera del ciclo de vida de la cámara. El contexto de comparación se copia al disparar. Las fotos de la cámara del sistema pueden tener un campo de visión distinto; su comparación usa la referencia guardada sin inferir el recorte de la cámara del sistema.

## Inventario, cámaras lógicas y zoom

- El selector usa las entradas de foto independientes que expone VisionCamera mediante CameraX. Se prefiere la trasera predeterminada de CameraX cuando su posición coincide. Se usa la frontal como alternativa inicial si es la única disponible. Con varias entradas traseras se muestran opciones numeradas y se identifica una entrada lógica como automática.
- Camera2 aporta inventario mediante `CameraManager.getCameraIdList()` y `CameraCharacteristics`. Se detecta `REQUEST_AVAILABLE_CAPABILITIES_LOGICAL_MULTI_CAMERA` antes de consultar `getPhysicalCameraIds()`. Los miembros físicos internos aportan datos al diagnóstico. La posibilidad de leer sus características no garantiza que se puedan abrir. `OutputConfiguration.setPhysicalCameraId()` requiere una configuración de salidas Camera2 explícita y validación de combinaciones de streams y del JPEG. No se usa en la sesión CameraX existente.
- La interfaz y el control de zoom usan el rango efectivo de `CameraController`. El informe Camera2 incluye `CONTROL_ZOOM_RATIO_RANGE`, compatibilidad con la clave `CONTROL_ZOOM_RATIO` desde API 30 y `SCALER_AVAILABLE_MAX_DIGITAL_ZOOM`. CameraX aplica la política de zoom admitida por el dispositivo. Se parte del valor válido más próximo a 1×. Para ampliar se bloquea la referencia y se usa el gesto de pinza o los ajustes de accesibilidad.

## HDR

| Modalidad | Detección | Comportamiento |
| --- | --- | --- |
| Ultra HDR/JPEG_R | Camera2 enumera JPEG_R desde API 34. VisionCamera/CameraX debe además anunciar capacidad de la salida de foto. | Se solicita `photoHDR` según soporte del backend y el HUD indica *Applying*, *Configured* o *Inactive*. La confirmación es de sesión. La app no etiqueta archivos individuales como Ultra HDR sin comprobar su gain map. |
| HDR por Camera Extensions | Se consulta la extensión HDR del dispositivo en Camera2 desde API 31. | Se informa su disponibilidad de hardware en el HUD y el diagnóstico. VisionCamera 5.2.5 puede enumerar extensiones, pero su API de constraints no permite activarlas para la sesión. |
| HDR por escena | Se comprueba la escena HDR, `CONTROL_MODE_USE_SCENE_MODE` y ambas claves de petición. | Se anuncia como capacidad del dispositivo no disponible en la captura de RawPose. El experimento conservado en Git permite estudiar la petición y el resultado de captura en hardware. |
| HDR por software | Sin ruta de procesamiento de HDR en la integración. | Se captura un JPEG estándar. El motor TrueGrain aplica recetas de color SDR y no es un sustituto de HDR. |
| Sin modalidad disponible | CameraX no ofrece HDR de foto y Camera2 carece de alternativa anunciada. | El HUD muestra HDR N/A y la foto estándar sigue disponible. |

La app no aplica filtros faciales ni recetas al JPEG. El ISP del fabricante controla reducción de ruido, exposición, color, nitidez, fusión y selección automática de sensores cuando corresponde. La imagen puede incorporar esos ajustes del dispositivo. La característica Camera2 RAW se registra solo como capacidad. La captura de esta versión exporta JPEG.

## Diagnóstico

El módulo Expo consulta Camera2 y escribe JSONL en el tag `RawPoseCamera` al pulsar **Diagnostics**. La aplicación conserva los últimos 64 eventos de sesión en memoria. Los tiempos corresponden a hitos observados por la app desde que comienza el intento, e incluyen el tiempo de entrega del callback de CameraX a JavaScript. En Android, la vista compatible informa el primer cuadro visible mediante el estado `STREAMING`. Los errores se clasifican por fase (configuración, apertura o preview) y motivo acotado. El informe incluye modelo, versión, inventario y capacidades, y omite imágenes, rutas de archivo, mensajes de error sin procesar, números de serie e identificadores personales. Consulta [las instrucciones de captura](TESTING_ANDROID.md).
