# Compilación y pruebas Android en Windows

## Herramientas

Instala Node.js 22 actualizado, JDK 21, Android Studio y las herramientas de línea de comandos recientes. Usa el Android SDK de Android Studio. El wrapper descarga Gradle y las herramientas Java adicionales que solicite el proyecto.

En PowerShell, desde el repositorio:

```powershell
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$sdkmanager = Join-Path $env:ANDROID_HOME 'cmdline-tools\latest\bin\sdkmanager.bat'
$adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'
& $sdkmanager --licenses
& $sdkmanager 'platform-tools' 'platforms;android-37.0' 'build-tools;37.0.0' 'build-tools;36.0.0' 'ndk;27.1.12297006' 'cmake;3.22.1'

npm ci
npm run typecheck
npm run lint
npm test
npx --yes expo-doctor
npx expo prebuild --platform android --clean --no-install
Push-Location android
.\gradlew.bat :rawpose-camera-diagnostics:testDebugUnitTest --no-daemon
.\gradlew.bat :app:assembleDebug -PreactNativeArchitectures=arm64-v8a --no-daemon
Pop-Location
```

La prueba Gradle anterior corre en JVM. Usa el informe HTML en `modules/rawpose-camera-diagnostics/android/build/reports/tests/testDebugUnitTest/index.html`. Para otra arquitectura, comprueba `& $adb shell getprop ro.product.cpu.abi` y ajusta el parámetro `reactNativeArchitectures`.

## Instalar por ADB

Activa la depuración USB, conecta el teléfono, acepta la clave del equipo y comprueba que ADB indique `device`. Si hay varios equipos, añade `-s SERIAL` después de `$adb` en cada comando.

```powershell
& $adb devices -l
& $adb install -r '.\android\app\build\outputs\apk\debug\app-debug.apk'
& $adb reverse tcp:8081 tcp:8081
npx expo start --dev-client --localhost --port 8081
```

Abre RawPose y selecciona el servidor local en el Dev Client. GitHub Actions ofrece el APK de depuración en el artefacto `rawpose-debug-arm64-v8a`. Puedes evitar Metro con el APK standalone `rawpose-test-arm64-v8a` del mismo workflow, o compilarlo con `.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon` desde `android`. El APK standalone está en `android\app\build\outputs\apk\release\app-release.apk`. Ambos usan la firma de depuración configurada por el proyecto. Un APK previo con el mismo application ID y una firma distinta requiere una instalación de prueba aparte o desinstalación deliberada tras respaldar los datos.

## Matriz de pruebas físicas

1. En una instalación limpia, importa una referencia y concede permiso. La cámara trasera debe abrir primero si existe. Niega el permiso en otra sesión, concédelo desde Ajustes y verifica el regreso al visor.
2. Alterna frontal y trasera rápidamente, incluyendo durante el estado de apertura. Prueba la cámara del sistema y su cancelación. Verifica que cada visor funcione después de volver.
3. Pasa la app a segundo plano y vuelve. Repite con otra app usando la cámara o con el acceso de cámara deshabilitado. Comprueba el reintento manual y el fallback.
4. Prueba cada entrada trasera visible y el rango de zoom con la referencia bloqueada. Haz pruebas en un teléfono con traseras independientes, uno con cámara lógica y uno con auxiliares privados.
5. Cambia opacidad, espejo, escala, rotación y posición. Dispara, vuelve de la comparación, cambia la cámara y verifica que el overlay conserve su estado. Guarda y comparte un JPEG de cada cámara.
6. Contrasta el Edge 60 con la [regresión documentada](DEVICE_COMPATIBILITY.md). En otro dispositivo con Ultra HDR verifica que el HUD refleja la configuración negociada y usa un visor con soporte de gain maps para inspeccionar el archivo.
7. Revisa TalkBack en el selector, el zoom ajustable, el estado HDR, el disparador y el slider de comparación.

## Exportar diagnóstico

Desde la pantalla de cámara, reproduce el problema y pulsa **Diagnostics**. A continuación:

```powershell
& $adb logcat -d -v raw -s 'RawPoseCamera:I' '*:S' | Set-Content -Encoding utf8 '.\rawpose-camera.jsonl'
```

El informe exporta un evento `device`, eventos `camera` y `resolutions`, los eventos de sesión retenidos y un marcador `export-complete`. Si se hacen varias exportaciones, usa el bloque que va desde el último evento `device` al marcador final. Comparte ese archivo junto a los pasos de reproducción. La validación local de esta rama usa fixtures y pruebas JVM. El entorno Cloud no tiene un teléfono conectado ni aceleración KVM.

## Candidato Camera2 0.3.0

Extrae el artefacto standalone del PR de Camera2. `BUILD_INFO.txt` identifica la ejecución, el commit de la rama y el checkout de CI. `SHA256SUMS` identifica el archivo resultante. El candidato usa `com.poseghost.app`, mientras que los APK Camera2 experimentales históricos usaban `com.rawpose.app`.

Abre una referencia, pulsa **Try Camera2** y comprueba primero una cámara pública. En **Camera2 options**, **Scan additional inputs** abre el inventario experimental. Selecciona individualmente un candidato para verificar preview y JPEG. **Use VisionCamera** vuelve al motor predeterminado. Prueba orientación y guardado en galería por separado de la captura en caché.

Para recuperar metadatos de ambos motores, usa el comando de [la matriz Camera2](CAMERA2_VALIDATION.md) después de reproducir. Para identificar un APK histórico, desde PowerShell:

```powershell
$aapt = Join-Path $env:ANDROID_HOME 'build-tools\37.0.0\aapt.exe'
& $aapt dump badging '.\experimental.apk' | Select-String '^package:'
Get-FileHash '.\experimental.apk' -Algorithm SHA256
```
