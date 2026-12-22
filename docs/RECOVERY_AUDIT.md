# Auditoría de recuperación de RawPose

La base es `origin/main` en `da5397a`. Se revisaron los 55 commits alcanzables desde las ramas remotas, 12 ramas, dos tags y dos publicaciones. GitHub resolvió ocho PR históricos. Las referencias de esta tabla corresponden al inventario anterior a la integración.

| Rama remota | HEAD | Exclusivos main/rama | Decisión |
| --- | --- | --- | --- |
| `main` | `da5397a` | 0/0 | Base publicable más reciente. Incluye HUD Pro, biblioteca Material 3, transformaciones, accesibilidad y los workflows originales. |
| `feat/rawpose-camera2-adaptive` | `d1a584b` | 0/18 | Prototipo Camera2 con mayor alcance. Se recuperó la prioridad de la trasera pública y el criterio que separa enumeración y apertura. Sus propios documentos dejan pendiente la validación del encuadre, los controles y el ciclo de vida. |
| `experiment/rawpose-camera2-integration` | `4404535` | 0/17 | Captura JPEG y vista Camera2 paralelas, con correcciones de encuadre. Quedan en investigación. Se mantiene un solo propietario de cámara en la integración. |
| `experiment/rawpose-scene-hdr` | `18415a8` | 0/10 | Conservado como experimento A/B. Depende de un parche sobre VisionCamera, preferencias por proceso y verificación física de resultados. Se recuperó la comprobación de modos y claves Camera2 para diagnóstico. |
| `fix/rawpose-android-camera` | `465187c` | 0/7 | Recuperación incremental del límite de resolución, reintento conservador y aislamiento de sesiones. |
| `fix/rawpose-android-capabilities` | `f3ea8de` | 0/8 | Recuperado el módulo Expo de inventario, ampliado con orientación, formatos, resoluciones, RAW, zoom digital y exportación de eventos de sesión. |
| `fix/rawpose-android-hdr` | `13f496e` | 0/9 | Recuperada la distinción entre Ultra HDR de salida y las capacidades anunciadas. |
| `feat/truegrain-film-engine` | `3aec921` | 0/6 | Recuperado el nombre visible y la idea del selector. El motor experimental y el cambio de identificador quedan fuera de esta integración. |
| `feat/reference-transform-accessibility-hdr-ci` | `ca35989` | 9/0 | Integrada por PR #1. Revisada la geometría de referencia y preservados sus controles accesibles y comparación. |
| `fix/preserve-overlay-state-a11y-hdr-ci` | `4ea5555` | 21/11 | PR #2 cerrado. Implementación paralela de comparación, gestos, estado, etiquetas HDR y CI. Las prestaciones equivalentes viven en main. Se conserva la invocación no interactiva de Expo Doctor. |
| `experiment/pro-camera-hud` | `ca3e07e` | 3/0 | Integrada por PR #4. Se mantiene como base de la interfaz. |
| `feat/ui-redesign` | `1c6da44` | 5/0 | Integrada por PR #3 y antecesora del PR #4. Se mantienen la biblioteca y la geometría de comparación. |

## Versiones, PR y validación de partida

- Las publicaciones de GitHub son `v0.1.0` (`c719276`) y `v0.2.0` (`da5397a`). Ambas se publicaron como PoseGhost. La segunda ofrece un APK ARM64 y `SHA256SUMS`.
- En `main`, Expo, npm y el lockfile declaran 0.2.0. Android usa `com.poseghost.app` y código 2. iOS usa `com.poseghost.app` y el esquema explícito es `poseghost`. Los candidatos posteriores usan `com.rawpose.app` y versiones 0.3.0–0.5.0. La rama de estabilización usa 0.2.1/código 3, conserva los identificadores de la última publicación y usa RawPose como nombre de app y `rawpose` como slug y nombre npm. El repositorio es `cognitivee/truegrain`.
- PR #1, #3 y #4 fusionados. PR #2 cerrado sin fusionar. PR #5 (Film Engine), #6 (arranque Android), #7 (Camera2) y #8 (adaptativa) estaban abiertos. En la rama adaptativa, el APK histórico compiló y el workflow Validate falló. El último Validate revisado de `main` fallaba en Expo Doctor, después de pasar TypeScript y ESLint. El repo no tenía un comando `npm test` en `main`.
- La pila de partida usa Expo SDK 58, React Native 0.88 y VisionCamera 5.2.5. Se alinearon las versiones de paquetes que Expo Doctor marcaba incompatibles, dentro del mismo SDK. La configuración Babel redundante dependía de que npm ubicara el preset en la raíz. Metro usa el preset administrado por Expo y CI comprueba la exportación. El Android generado se reconstruye con prebuild. La publicación existente de Actions sigue condicionada a un push a `main` con un commit de release.
- La rama con más funcionalidades de cámara en desarrollo es la adaptativa. La base funcional respaldada por una publicación es `main`. Un APK compilado da evidencia de compilación, mientras que los resultados previos del Edge 60 pertenecen a candidatos anteriores.

[Historial de PR](https://github.com/cognitivee/truegrain/pulls?q=is%3Apr) · [Releases](https://github.com/cognitivee/truegrain/releases) · [Validate histórico de main](https://github.com/cognitivee/truegrain/actions/runs/46988414670) · [APK histórico de la rama adaptativa](https://github.com/cognitivee/truegrain/actions/runs/47611097918)

## Motor TrueGrain

El commit `82d8777` introduce tres LUT, un renderizador en vivo con Skia y una ruta separada de exportación JPEG SDR. Agrega `@shopify/react-native-skia` y `react-native-vision-camera-skia`, y modifica vista previa, controles, assets y comparación. La ruta de exportación espera un JPEG SDR local, requiere decodificación y nueva codificación, y amplía la matriz de compatibilidad con HDR, EXIF, rendimiento y memoria. Sus pruebas experimentales son material para una evaluación posterior. Antes de la integración hacen falta medidas en dispositivos, consistencia de color y orientación, comportamiento bajo memoria limitada y preservación del original al aplicar recetas.
