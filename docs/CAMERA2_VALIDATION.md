# Validación de Camera2 y procedencia del APK

## Pruebas físicas aportadas por el propietario

Motor Camera2 experimental en Motorola Edge 60, con el paquete `com.rawpose.app` y versión visible 0.5.0 según el propietario. El APK ofrecía escaneo de IDs adicionales y los perfiles Original, Chrome, Portrait 400 y Gold. Esta evidencia corresponde al APK experimental descrito y queda separada de las pruebas del PR #9 y del candidato de esta rama.

| ID | Posición indicada | Focal | Preview | JPEG |
| --- | --- | --- | --- | --- |
| 0 | Trasera | 5,6 mm | OK | OK |
| 1 | Frontal | 3,1 mm | OK | OK |
| 2 | Trasera | 1,8 mm | OK | OK |
| 3 | Trasera | 7,1 mm | OK | OK |
| 4 | Trasera lógica | 5,6 mm | OK | OK |

El propietario confirmó también los cambios repetidos de cámara y el cierre y reapertura. Los IDs 2, 3 y 4 estaban fuera del inventario habitual en ese equipo. El resultado documenta que el APK experimental pudo abrirlos con Camera2 en ese teléfono. La topología y las garantías de acceso pueden ser distintas en otro dispositivo o actualización.

## Trazabilidad histórica

| Referencia | Versión / código | Evidencia en el repositorio |
| --- | --- | --- |
| `390bb11` en `experiment/rawpose-camera2-integration` | 0.4.2 / 10 | Corrigió la compilación del ciclo de vida Camera2. El historial menciona pruebas anteriores de la versión 0.4.2. |
| `4404535` en `experiment/rawpose-camera2-integration` | 0.4.3 / 11 | Primer candidato de esa rama con la corrección de encuadre. Incluye vista Camera2 separada, escaneo acotado y recetas; la selección de motor dura todo el proceso. |
| `d1a584b` en `feat/rawpose-camera2-adaptive` | 0.5.0 / 12 | Candidato histórico más cercano. Incluye descubrimiento, encuadre adaptativo y perfiles heredados. La compilación por push `47609571913` activaba la ruta experimental. La compilación del PR `47611097918` usaba los flags convencionales. |
| `82d8777` en la historia de `feat/truegrain-film-engine` | 0.3.0 experimental | Introdujo LUT y exportación SDR con Skia y tres recetas además de Original. Las ramas 0.4.x y 0.5.0 heredan esos cambios. |
| `0943fd3` en PR #9 | 0.2.1 / 3, `com.poseghost.app` | HUD/overlay unificados, sesiones serializadas VisionCamera/CameraX y diagnóstico de solo lectura. Base de la integración actual. |

El número de versión y las funciones apuntan a la rama 0.5.0, pero no identifican un binario de forma única. Para confirmar procedencia se necesita el APK, su SHA-256 o un enlace inequívoco a la ejecución que lo produjo. El badging permite contrastar nombre, paquete y código. El SHA-256 debe coincidir con el del artefacto o su manifiesto. Los artefactos candidatos nuevos incluyen `BUILD_INFO.txt` y `SHA256SUMS`.

[Build histórico 0.5.0 por push](https://github.com/cognitivee/truegrain/actions/runs/47609571913) · [Build histórico 0.4.3](https://github.com/cognitivee/truegrain/actions/runs/47602600320) · [PR #9](https://github.com/cognitivee/truegrain/pull/9)

## Matriz para el candidato 0.3.0

Antes de promover Camera2, registrar modelo, Android, motor, paquete, versionCode y hash del APK. Comparar en el mismo teléfono con VisionCamera y con el APK experimental anterior si está disponible.

| Dispositivo o caso | Comprobaciones de aceptación |
| --- | --- |
| Motorola Edge 60 | Probar el inventario público primero. Lanzar **Scan additional inputs** con el visor en primer plano y comprobar 0–4 cuando estén disponibles. Para cada entrada registrar características, apertura, primer frame, JPEG, retorno de comparación y guardado real en galería. |
| Pixel o cámara lógica pública | Verificar que los miembros del grupo no se dupliquen en el selector principal y comprobar el zoom continuo y el encuadre a ambos extremos. |
| Samsung o Xiaomi con auxiliares restringidos | Probar inventario público, escaneo explícito, rechazo de un candidato y regreso seguro a VisionCamera. Registrar la topología efectiva en lugar de asumir disponibilidad según marca. |
| Dispositivo con una sola cámara | Apertura, captura, regreso de comparación y controles ocultos si no existe otra entrada. |
| Todos los equipos | Cambiar Android Camera2 ↔ VisionCamera sin reiniciar, cambiar rápido de sensor, probar primer plano/segundo plano, revocar permiso, bloquear pantalla, usar la cámara del sistema y repetir captura rápida. Confirmar que un cambio espera el cierre real del motor anterior. |
| Óptica y composición | Frontal/trasera, JPEG vertical y teléfono rotado, espejo, campo de visión del visor frente al JPEG, escala y rotación de la referencia. Repetir enfoque por toque con el overlay bloqueado, en centro y esquinas, con y sin zoom. |
| Controles automáticos | AF continuo, solicitud de bloqueo AF/AE, compensación EV y flash off/auto/on; linterna y resolución solo cuando se anuncien. Probar cada combinación con JPEG y revisión. |
| HDR | Probar JPEG convencional y petición Scene HDR separados. Comparar el resultado reportado por Camera2 y la imagen obtenida. Para Ultra HDR usar VisionCamera cuando su sesión lo admita y verificar gain map con un visor apropiado. Evaluar Extensions como sesión separada en hardware compatible. |

Los fixtures y pruebas JVM verifican políticas de selección, evidencia, geometría y exclusión. El hardware real sigue siendo el criterio para orientación, crop, controles, degradación del proveedor y HDR.

```powershell
adb logcat -d -v raw -s 'RawPoseCamera2:I' 'RawPoseCamera:I' '*:S' | Set-Content -Encoding utf8 '.\rawpose-camera2.jsonl'
```
