# RawPose

[English](README.md) · [Español](README.es.md) · [中文](README.zh.md) · [Português](README.pt.md)

Aplicación de cámara offline que superpone una imagen de referencia semitransparente sobre la vista previa en vivo para alinear poses y encuadres antes de tomar la foto. Todo funciona de forma local en el teléfono: sin cuentas, sin nube y sin subir archivos.

[**Descargar último APK publicado (PoseGhost 0.2.0, ARM64)**](https://github.com/cognitivee/truegrain/releases/latest) · [Todas las versiones](https://github.com/cognitivee/truegrain/releases)


## Capturas

<p align="center">
  <img src="docs/screenshots/import.png" width="30%" alt="Biblioteca de referencias" />
  <img src="docs/screenshots/camera.png" width="30%" alt="Cámara en vivo" />
  <img src="docs/screenshots/compare.png" width="30%" alt="Comparación" />
</p>

La biblioteca de referencias adopta los colores del sistema Android en dispositivos compatibles; la cámara mantiene tonos neutros, con una regla de opacidad graduada y respuesta háptica discreta.

---

## Instalación y uso

### Instalar en Android
1. Descarga el [APK](https://github.com/cognitivee/truegrain/releases/latest) desde tu teléfono.
2. Permite la instalación desde orígenes desconocidos cuando te lo pida el navegador o el gestor de archivos.
3. Abre la app y concede permisos de cámara y fotos. El APK histórico aparece como **PoseGhost**.

**Requisitos:** Android 7.0+, CPU `arm64`. El tamaño del APK varía según la versión (se necesita espacio adicional para instalar).

### Cómo funciona
1. **Elige una referencia:** Selecciona una foto de tu galería o usa una de las cuatro ilustraciones originales de poses.
2. **Ajusta la guía:** Arrastra para mover, pellizca para escalar y gira con dos dedos para rotar. Usa el botón **espejo** para fotos tomadas frente a un espejo, o **reset** si la imagen se sale de pantalla.
3. **Regula la opacidad:** Baja el deslizador (5%–95%) hasta verte detrás de la guía y **bloquea** la capa para evitar movimientos accidentales y liberar el gesto de pellizco para el zoom de la cámara.
4. **Captura y compara:** La cámara trasera abre primero si está disponible. El flash, el selector de entradas traseras, el zoom y Ultra HDR dependen del dispositivo y la sesión negociada. Si falla el visor, usa el botón de cámara del sistema. El comparador conserva la colocación y el espejo de la referencia al disparar.

> **Nota:** Si el pipeline de cámara de tu teléfono da problemas con la vista personalizada, usa el botón de **cámara nativa** en la barra superior para tomar la foto con la app de cámara del sistema.

---

## Desarrollo

### Stack técnico
- **Framework:** Expo SDK 58, React Native 0.88 (solo New Architecture)
- **Cámara:** `react-native-vision-camera` 5.2.5 + `react-native-vision-camera-worklets`
- **Animaciones y gestos:** `react-native-reanimated` 4.7, `react-native-gesture-handler` 3.3, `react-native-worklets` 0.13 (transformaciones a 60 fps en el hilo de UI)
- **Navegación y medios:** React Navigation 7 (native stack), `expo-image-picker`, `expo-media-library`, `expo-sharing`
- **UI:** Tema oscuro propio (`StyleSheet` + tokens en `src/theme`), `phosphor-react-native`, fuentes Geist

### Estructura del proyecto

```text
App.tsx                        Providers raíz y Native Stack (Import -> Camera -> Compare)
src/
├── assets/samples.ts          Siluetas de referencia incluidas (PNG 1080×1350)
├── components/
│   ├── BeforeAfterSlider.tsx  Comparador antes/después con Reanimated
│   ├── CameraControls.tsx     Obturador, opacidad, flash, espejo, bloqueo, reset, cambio de cámara
│   ├── GhostOverlay.tsx       Worklets simultáneos de paneo, pellizco focal y rotación
│   ├── GridOverlay.tsx        Guías de regla de tercios
│   ├── OpacitySlider.tsx      Control de opacidad de la capa (5%–95%)
│   └── TopToolbar.tsx         Volver, HDR, cuadrícula y cámara nativa
├── hooks/useProCamera.ts      Permisos, ciclo de sesión, resolución negociada, HDR y captura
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
| `npm run assets` | Regenera iconos, grano y ilustraciones de poses (requiere Python 3 + Pillow) |

### Compilar el APK de release
`npx expo prebuild` firma la variante `release` con el keystore de debug para poder instalarla directamente en cualquier dispositivo:

```bash
npx expo prebuild
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Ruta de salida: `android/app/build/outputs/apk/release/app-release.apk`.

### Compilación en la nube
GitHub Actions ejecuta TypeScript, ESLint, pruebas de regresión, Expo Doctor y pruebas JVM de Android. El [workflow de APK de prueba](https://github.com/cognitivee/truegrain/actions/workflows/build-android.yml) genera APK ARM64 independientes y de depuración; descarga el ZIP desde Artifacts de la ejecución exitosa (disponible durante siete días). Los builds de prueba usan firma de debug y no son versiones oficiales.

[Arquitectura de cámara y compatibilidad](docs/CAMERA_ARCHITECTURE.md) · [Pruebas en Windows con ADB](docs/TESTING_ANDROID.md)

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
- **Limitaciones:** Solo fotografía (sin video, RAW ni ráfaga); Ultra HDR depende de la sesión de foto negociada; el APK solo compila para `arm64-v8a`; iOS está configurado pero sin probar en hardware real.
- **Verificación:** Probado en un Motorola Edge 60 (Android) a resolución 4096×3072 (`npm run typecheck`, `npm run lint`).

## Contribuir y licencia

Los pull requests son bienvenidos; revisa [CONTRIBUTING.md](./CONTRIBUTING.md) antes de abrir uno.  
Licencia **MIT**. Los iconos y ilustraciones de poses se generan con `scripts/generate-assets.py`, sin recursos de terceros.
