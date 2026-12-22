# RawPose

[English](README.md) · [Español](README.es.md) · [中文](README.zh.md) · [Português](README.pt.md)

Aplicativo de câmera offline que sobrepõe uma imagem de referência semitransparente à visualização ao vivo da câmera para alinhar poses e enquadramentos antes do disparo. Tudo roda localmente no aparelho: sem conta, sem nuvem e sem uploads.

[**Baixar o último APK publicado (PoseGhost 0.2.0, ARM64)**](https://github.com/cognitivee/truegrain/releases/latest) · [Todas as versões](https://github.com/cognitivee/truegrain/releases)


## Capturas de tela

<p align="center">
  <img src="docs/screenshots/import.png" width="30%" alt="Biblioteca de referências" />
  <img src="docs/screenshots/camera.png" width="30%" alt="Câmera ao vivo" />
  <img src="docs/screenshots/compare.png" width="30%" alt="Comparação" />
</p>

A biblioteca de referências acompanha as cores do sistema Android em aparelhos compatíveis; a câmera mantém tons neutros, com uma régua de opacidade graduada e resposta tátil discreta.

---

## Instalação e uso

### Instalar no Android
1. Baixe o [APK](https://github.com/cognitivee/truegrain/releases/latest) no celular.
2. Permita a instalação de fontes desconhecidas quando solicitado pelo navegador ou gerenciador de arquivos.
3. Abra o app e conceda acesso à câmera e às fotos. O APK histórico aparece como **PoseGhost**.

**Requisitos:** Android 7.0+, CPU `arm64`. O tamanho do APK varia por versão (é necessário espaço adicional para instalar).

### Como funciona
1. **Escolha uma referência:** Selecione uma foto da galeria ou use uma das quatro ilustrações originais de poses.
2. **Ajuste a sobreposição:** Arraste para mover, faça pinça para escalar e gire com dois dedos para rotacionar. Use o botão **espelhar** para fotos tiradas no espelho ou **reset** se a imagem sair da tela.
3. **Regule a opacidade:** Reduza o controle deslizante (5%–95%) até conseguir se ver atrás do guia e **trave** a camada para evitar toques acidentais e liberar a pinça para o zoom da câmera.
4. **Capture e compare:** A câmera traseira abre primeiro quando disponível. Flash, seleção de câmeras traseiras, zoom e Ultra HDR dependem do dispositivo e da sessão negociada. Se a prévia falhar, use o botão da câmera do sistema. O comparador mantém a posição e o espelhamento da referência na captura.

> **Dica:** Se o pipeline de câmera do seu aparelho apresentar problemas com a câmera personalizada, toque em **câmera nativa** na barra superior para delegar a captura ao aplicativo de câmera do sistema.

---

## Desenvolvimento

### Stack técnica
- **Framework:** Expo SDK 58, React Native 0.88 (somente New Architecture)
- **Câmera:** `react-native-vision-camera` 5.2.5 + `react-native-vision-camera-worklets`
- **Animações e gestos:** `react-native-reanimated` 4.7, `react-native-gesture-handler` 3.3, `react-native-worklets` 0.13 (transformações a 60 fps na thread de UI)
- **Navegação e mídia:** React Navigation 7 (native stack), `expo-image-picker`, `expo-media-library`, `expo-sharing`
- **UI:** Tema escuro próprio (`StyleSheet` + tokens em `src/theme`), `phosphor-react-native`, fontes Geist

### Estrutura do projeto

```text
App.tsx                        Providers raiz e Native Stack (Import -> Camera -> Compare)
src/
├── assets/samples.ts          Silhuetas de referência incluídas (PNG 1080×1350)
├── components/
│   ├── BeforeAfterSlider.tsx  Comparador antes/depois com Reanimated
│   ├── CameraControls.tsx     Obturador, opacidade, flash, espelho, trava, reset, troca de câmera
│   ├── GhostOverlay.tsx       Worklets simultâneos de arrasto, pinça focal e rotação
│   ├── GridOverlay.tsx        Guias da regra dos terços
│   ├── OpacitySlider.tsx      Controle de opacidade da camada (5%–95%)
│   └── TopToolbar.tsx         Voltar, HDR, grade e câmera nativa
├── hooks/useProCamera.ts      Permissões, ciclo da sessão, resolução negociada, HDR e captura
├── screens/                   ImportScreen, CameraScreen, CompareScreen
├── theme/                     Paleta de cores, tokens e tema de navegação
└── types/                     Parâmetros de rotas e tipos de câmera/mídia
```

### Pré-requisitos
**O Expo Go não é suportado** porque o `react-native-vision-camera` exige módulos nativos.

- **Node.js:** 22+ (`.nvmrc` incluído)
- **Android:** JDK 17–21, Android SDK 36, NDK `27.1.12297006`
- **iOS:** Xcode 16+, CocoaPods e um dispositivo físico

```bash
sdkmanager "platforms;android-36" "build-tools;36.0.0" "ndk;27.1.12297006"
```

### Execução local

```bash
npm ci
npx expo prebuild        # Gera os projetos nativos android/ e ios/
npm run android          # Compila e instala o dev client
npm start                # Inicia o Metro bundler
```

### Scripts

| Comando | Descrição |
| --- | --- |
| `npm start` | Inicia o Metro para o build de desenvolvimento |
| `npm run android` / `npm run ios` | Compila e instala o app nativo |
| `npm run prebuild` | Regera as pastas nativas a partir do `app.json` |
| `npm run typecheck` | Verificação de tipos (`tsc --noEmit`) |
| `npm run lint` | Executa o ESLint |
| `npm run assets` | Regera ícones, grão e ilustrações de poses (requer Python 3 + Pillow) |

### Gerando o APK de release
O `npx expo prebuild` assina a variante `release` com a debug keystore para permitir a instalação direta nos aparelhos:

```bash
npx expo prebuild
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Caminho de saída: `android/app/build/outputs/apk/release/app-release.apk`.

### Build na nuvem
O GitHub Actions executa TypeScript, ESLint, testes de regressão, Expo Doctor e testes JVM do Android. O [workflow de APK de teste](https://github.com/cognitivee/truegrain/actions/workflows/build-android.yml) gera APKs ARM64 independentes e de depuração; baixe o ZIP na seção Artifacts da execução bem-sucedida (disponível por sete dias). Builds de teste usam assinatura de debug e não são versões oficiais.

[Arquitetura da câmera e compatibilidade](docs/CAMERA_ARCHITECTURE.md) · [Testes no Windows com ADB](docs/TESTING_ANDROID.md)

---

## Notas de implementação

### API do VisionCamera v5
O projeto usa o VisionCamera v5, cuja API muda em relação aos tutoriais da v4:
- A resolução é negociada com `usePhotoOutput({ targetResolution })` + `constraints` em vez de `useCameraFormat`.
- O HDR é ativado via `constraints={[{ photoHDR: true }]}` em vez da prop `photoHdr`.
- As capturas passam por `photoOutput.capturePhotoToFile(...)` e retornam `PhotoFile.filePath` sem o prefixo `file://` (normalizado em `useProCamera.ts`).
- `react-native-vision-camera-worklets` é obrigatório para animar `zoom` com um `SharedValue` do Reanimated.

### Correções específicas
- **Rotação EXIF:** `capturePhotoToFile` pode retornar um bitmap na horizontal com `orientation: 'right'`. `useProCamera.ts` inverte largura e altura para que fotos verticais se ajustem à tela de comparação sem barras pretas.
- **Coordenadas de toque no Android:** Ao arrastar um slider, o Android reporta `locationX` relativo à view filha sob o dedo, causando saltos ao passar pelo indicador. `OpacitySlider` calcula a posição usando `pageX` menos a origem da trilha medida com `measureInWindow`.

### Permissões e limitações
- **Permissões:** Usa `CAMERA` e `READ_MEDIA_IMAGES` (Android) / `NSCameraUsageDescription` e `NSPhotoLibrary*UsageDescription` (iOS). O microfone é omitido porque não há gravação de vídeo.
- **Limitações:** Apenas foto (sem vídeo, RAW ou rajada); Ultra HDR depende da sessão de foto negociada; o APK compila apenas para `arm64-v8a`; iOS está configurado, mas não testado em hardware físico.
- **Verificação:** Testado em um Motorola Edge 60 (Android) na resolução 4096×3072 (`npm run typecheck`, `npm run lint`).

## Contribuição e licença

Pull requests são bem-vindos — leia o [CONTRIBUTING.md](./CONTRIBUTING.md) antes de abrir um.  
Licenciado sob **MIT**. Ícones e ilustrações de poses são gerados por `scripts/generate-assets.py`, sem assets de terceiros.
