# Compatibilidad de dispositivos

| Configuración | Comportamiento esperado |
| --- | --- |
| Una cámara trasera | Arranca atrás. Sin selector de lentes adicionales. El zoom se limita al rango de la sesión. |
| Solo cámara frontal | La frontal es la única selección y sigue disponible para componer con la referencia. |
| Traseras expuestas como entradas independientes | Selector de entradas traseras mientras se usa esa posición. Cada selección abre una sesión propia y valida que entregue vista previa antes de permitir fotos. Si falla, se puede reintentar o escoger otra entrada. |
| Cámara lógica con sensores asociados | La entrada lógica se abre como unidad. CameraX puede delegar en el dispositivo el cambio de sensores al variar el zoom. Los miembros internos se enumeran en el diagnóstico. |
| Cámaras auxiliares privadas por fabricante | El selector muestra las entradas públicas que ofrece el backend. El usuario puede usar zoom y probar la cámara del sistema si necesita su modo de lentes o HDR. El acceso a esas funciones depende del fabricante. |
| Cámara ocupada, configuración rechazada o preview ausente | Reintento conservador de inicio en Android, opción de reintento manual y cámara del sistema. El diagnóstico separa apertura de entrega del primer cuadro. |

## Regresión conocida del Motorola Edge 60

El informe físico anterior describió `0` trasera, `1` frontal, zoom `[1.0, 10.0]`, HDR de escena disponible y ausencia de HDR por Extensions y JPEG_R. La prueba automatizada usa esas capacidades con la lista en orden frontal-trasera. Espera que la trasera sea la inicial, que no aparezca un selector de sensores traseros inexistentes, que el zoom se limite a 1–10× y que HDR de escena se identifique como modalidad no disponible en RawPose. El fixture aplica la misma lógica que cualquier otro inventario. Aún debe comprobarse el resultado con la versión estabilizada en el teléfono.

## Interpretación del informe Camera2

Los valores de posición son `0` (frontal), `1` (trasera) y `2` (externa). El nivel de hardware se codifica como `0` (LIMITED), `1` (FULL), `2` (LEGACY), `3` (LEVEL_3) y `4` (EXTERNAL). Los formatos se informan como valores de `ImageFormat`. Por ejemplo, JPEG es `256`, RAW_SENSOR es `32` y JPEG_R es `4101`. Un valor `null` indica una propiedad no disponible o una consulta fallida. Un ID presente como miembro físico únicamente se marca `public: false`. Los IDs de formato y tamaños describen capacidades declaradas, mientras que el evento de primer cuadro indica que una sesión concreta llegó a mostrar imagen.

## Resultado adicional y criterio de promoción

El propietario del Edge 60 informó apertura, preview, JPEG y reapertura en IDs 0, 1, 2, 3 y 4 con un APK experimental 0.5.0. Los tres últimos no aparecían en el inventario público usual. La tabla anterior describe la ruta pública y el PR #9. El candidato 0.3.0 añade la exploración bajo demanda en Android y conserva VisionCamera como predeterminado. La prueba 0.5.0 queda registrada por separado. [Origen y matriz por fabricante](CAMERA2_VALIDATION.md)
