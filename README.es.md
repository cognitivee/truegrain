# RawPose

[English](README.md) · [Español](README.es.md) · [中文](README.zh.md) · [Português](README.pt.md)

Aplicación de cámara offline que superpone una imagen de referencia semitransparente sobre la vista previa en vivo para alinear poses y encuadres antes de tomar la foto. Todo funciona de forma local en el teléfono: sin cuentas, sin nube y sin subir archivos.

El nombre RawPose alude a un aspecto sin retoques, no al formato RAW. Original conserva la imagen que entrega la cámara sin suavizar la piel en la app; el dispositivo aún puede procesarla.

[Versiones históricas de Android](https://github.com/cognitivee/truegrain/releases)

## Capturas

<p align="center">
  <img src="docs/screenshots/import.png" width="30%" alt="Biblioteca de referencias" />
  <img src="docs/screenshots/camera.png" width="30%" alt="Cámara en vivo" />
  <img src="docs/screenshots/compare.png" width="30%" alt="Comparación" />
</p>

La biblioteca de referencias adopta los colores del sistema Android en dispositivos compatibles; la cámara mantiene tonos neutros, con una regla de opacidad graduada y respuesta háptica discreta.

---

## Instalación y uso

Usa **Open camera** para fotografiar directamente o elige una referencia opcional de la biblioteca. El visor mantiene sus tonos neutros y puedes guardar o compartir desde la revisión en ambos modos.

### Vista previa del motor de película

Original es la opción inicial y usa directamente el archivo de cámara. Chrome, Portrait 400 y Gold comparten el mismo sombreador SDR en el visor Skia y la exportación JPEG a resolución completa. Las recetas desactivan el HDR por hardware. Puedes usar el visor nativo y conservar la exportación con receta. La cámara del sistema y los fallos de exportación conservan Original. El rendimiento de GPU y la equivalencia de color siguen pendientes de validación en dispositivos. El identificador de la app es `com.rawpose.app`.

**Requisitos:** Android 7.0+, CPU `arm64`. El tamaño del APK varía según la versión (se necesita espacio adicional para instalar).

### Cómo funciona
1. **Elige una referencia:** Selecciona una foto de tu galería o usa una de las cuatro ilustraciones provisionales de poses.
2. **Ajusta la guía:** Arrastra para mover, pellizca para escalar y gira con dos dedos para rotar. Usa el botón **espejo** para fotos tomadas frente a un espejo, o **reset** si la imagen se sale de pantalla.
3. **Regula la opacidad:** Baja el deslizador (5%–95%) hasta verte detrás de la guía y **bloquea** la capa para evitar movimientos accidentales y liberar el gesto de pellizco para el zoom de la cámara.
4. **Captura y compara:** Captura a la resolución negociada por la cámara (con flash, cuadrícula de tercios, cambio de cámara frontal/trasera y HDR por hardware si el equipo lo soporta). Si usas una referencia, revisa el resultado con el deslizador antes/después para guardarlo o compartirlo. El comparador conserva la posición, escala, rotación y espejo de la referencia al capturar.

> **Nota:** Si el pipeline de cámara de tu teléfono da problemas con la vista personalizada, usa el botón de **cámara nativa** en la barra superior para tomar la foto con la app de cámara del sistema.

---

## Desarrollo

### Stack técnico
- **Framework:** Expo SDK 58, React Native 0.88 (solo New Architecture)
- **Cámara:** `react-native-vision-camera` 5.2.5 + `react-native-vision-camera-worklets` · Skia 2.14.0 + `react-native-vision-camera-skia` 5.2.5
- **Animaciones y gestos:** `react-native-reanimated` 4.7, `react-native-gesture-handler` 3.3, `react-native-worklets` 0.13
- **Navegación y medios:** React Navigation 7 (native stack), `expo-image-picker`, `expo-media-library`, `expo-sharing`
- **UI:** Tema oscuro propio (`StyleSheet` + tokens en `src/theme`), `phosphor-react-native`, fuentes Geist

### Estructura del proyecto

```text
App.tsx                        Providers raíz y Native Stack (Import -> Camera -> Compare)
src/
├── assets/samples.ts          Siluetas de referencia incluidas (PNG 1080×1440)
├── components/
│   ├── BeforeAfterSlider.tsx  Comparador antes/después con Reanimated
│   ├── CameraControls.tsx     Obturador, opacidad, flash, espejo, bloqueo, reset, cambio de cámara
│   ├── GhostOverlay.tsx       Worklets simultáneos de paneo, pellizco focal y rotación
│   ├── GridOverlay.tsx        Guías de regla de tercios
│   ├── OpacitySlider.tsx      Control de opacidad de la capa (5%–95%)
│   └── TopToolbar.tsx         Volver, HDR, cuadrícula y cámara nativa
├── hooks/useProCamera.ts      Permisos, resolución máxima, HDR y captura
├── screens/                   ImportScreen, CameraScreen, CompareScreen
├── theme/                     Paleta de colores, tokens y tema de navegación
└── types/                     Parámetros de rutas y tipos de cámara/medios
```

### Requisitos previos
**Expo Go no es compatible** porque `react-native-vision-camera` requiere módulos nativos.

- **Node.js:** 22+ (`.nvmrc` incluido)
- **Android:** JDK 17–21, Android SDK 36, NDK `27.1.12297006`
- **iOS:** Xcode 16+, CocoaPods y un dispositivo físico

```bash
sdkmanager "platforms;android-36" "build-tools;36.0.0" "ndk;27.1.12297006"
```

### Ejecución local

```bash
npm ci
npx expo prebuild        # Genera los proyectos nativos android/ e ios/
npm run android          # Compila e instala el dev client
npm start                # Inicia Metro bundler
```

### Scripts

| Comando | Descripción |
| --- | --- |
| `npm start` | Inicia Metro para el build de desarrollo |
| `npm run android` / `npm run ios` | Compila e instala la app nativa |
| `npm run prebuild` | Regenera las carpetas nativas desde `app.json` |
| `npm run typecheck` | Comprobación de tipos (`tsc --noEmit`) |
| `npm run lint` | Ejecuta ESLint |
| `npm run assets` | Regenera iconos y grano (requiere Python 3 + Pillow) |

### Compilar el APK de release
`npx expo prebuild` firma la variante `release` con el keystore de debug para poder instalarla directamente en cualquier dispositivo:

```bash
npx expo prebuild
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Ruta de salida: `android/app/build/outputs/apk/release/app-release.apk`.

### Compilación en la nube
GitHub Actions ejecuta TypeScript, ESLint y Expo Doctor. El [workflow de APK de prueba](https://github.com/cognitivee/truegrain/actions/workflows/build-android.yml) genera un APK ARM64 independiente; descarga el ZIP desde Artifacts de la ejecución exitosa (disponible durante siete días). Los builds de prueba usan firma de debug y no son versiones oficiales.

---

## Notas de implementación

### API de VisionCamera v5
El proyecto usa VisionCamera v5, cuya API cambia respecto a los tutoriales de v4:
- La resolución se negocia con `usePhotoOutput({ targetResolution })` + `constraints` en lugar de `useCameraFormat`.
- El HDR se activa mediante `constraints={[{ photoHDR: true }]}` y no con la prop `photoHdr`.
- Las capturas pasan por `photoOutput.capturePhotoToFile(...)` y devuelven `PhotoFile.filePath` sin prefijo `file://` (normalizado en `useProCamera.ts`).
- `react-native-vision-camera-worklets` es obligatorio para controlar `zoom` con un `SharedValue` de Reanimated.

### Correcciones específicas
- **Rotación EXIF:** `capturePhotoToFile` puede devolver un bitmap horizontal con `orientation: 'right'`. `useProCamera.ts` intercambia ancho y alto para que las fotos verticales encajen en la pantalla de comparación sin bandas negras.
- **Coordenadas táctiles en Android:** Al arrastrar un slider, Android reporta `locationX` respecto a la vista hija bajo el dedo, provocando saltos al pasar sobre el tirador. `OpacitySlider` calcula la posición usando `pageX` menos el origen de la pista medido con `measureInWindow`.

### Permisos y limitaciones
- **Permisos:** Usa `CAMERA` y `READ_MEDIA_IMAGES` (Android) / `NSCameraUsageDescription` y `NSPhotoLibrary*UsageDescription` (iOS). No solicita micrófono porque no graba video.
- **Limitaciones:** Solo fotografía (sin video, RAW ni ráfaga); el HDR depende de que el hardware reporte `supportsPhotoHDR`; el APK solo compila para `arm64-v8a`; iOS está configurado pero sin probar en hardware real.

## Contribuir y licencia

Los pull requests son bienvenidos; revisa [CONTRIBUTING.md](./CONTRIBUTING.md) antes de abrir uno.  
Licencia **MIT**. El script genera los iconos y el grano. Las referencias de pose se mantienen por separado.
