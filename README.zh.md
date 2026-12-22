# RawPose

[English](README.md) · [Español](README.es.md) · [中文](README.zh.md) · [Português](README.pt.md)

一款离线相机应用，可将半透明参考图叠加在实时取景画面上，方便在拍摄前对齐姿势与构图。所有处理均在本地完成，无需账号、不联网、不上传任何照片。

[**下载最近发布的 APK（PoseGhost 0.2.0，ARM64）**](https://github.com/cognitivee/truegrain/releases/latest) · [所有版本](https://github.com/cognitivee/truegrain/releases)


## 界面截图

<p align="center">
  <img src="docs/screenshots/import.png" width="30%" alt="参考图库" />
  <img src="docs/screenshots/camera.png" width="30%" alt="实时取景" />
  <img src="docs/screenshots/compare.png" width="30%" alt="拍摄对比" />
</p>

参考图库在兼容设备上采用 Android 系统配色；取景界面保持中性色，提供带刻度的透明度调节与轻微触觉反馈。

---

## 安装与使用

### 安装到 Android
1. 在手机上下载 [APK](https://github.com/cognitivee/truegrain/releases/latest)。
2. 出现风险提示时，允许浏览器或文件管理器安装未知来源应用。
3. 打开应用并授予相机和照片权限。历史 APK 显示为 **PoseGhost**。

**系统要求：** Android 7.0+，`arm64` 处理器；APK 大小因版本而异（安装需要额外空间）。.

### 使用流程
1. **选择参考图：** 从相册选取照片，或使用应用内置的四幅原创姿势插画。
2. **调整叠加层：** 单指拖动位置，双指捏合缩放，双指旋转角度。若参考图为对镜自拍，可点击**镜像**按钮；若画面偏移过多，可点击**重置**。
3. **调节透明度：** 拖动滑块（5%–95%）以便看清取景画面中的自己；构图确认后**锁定**叠加层，避免误触并将双指缩放交给相机变焦。
4. **拍摄与对比：** 如果设备配有后置相机，应用优先使用后置相机。闪光灯、后摄切换、变焦和 Ultra HDR 取决于设备能力和协商后的会话。如果预览失败，可使用系统相机按钮。对比界面保留拍摄时参考图的位置和镜像状态。

> **提示：** 若部分机型的相机管线与自定义取景器不兼容，可点击顶部栏的**系统相机**按钮调用手机自带相机完成拍摄。

---

## 开发指南

### 技术栈
- **框架：** Expo SDK 58、React Native 0.88（仅启用 New Architecture）
- **相机：** `react-native-vision-camera` 5.2.5 + `react-native-vision-camera-worklets`
- **动画与手势：** `react-native-reanimated` 4.7、`react-native-gesture-handler` 3.3、`react-native-worklets` 0.13（UI 线程 60 fps 变换）
- **导航与媒体：** React Navigation 7 (native stack)、`expo-image-picker`、`expo-media-library`、`expo-sharing`
- **界面：** 自定义深色主题（`StyleSheet` + `src/theme` 令牌）、`phosphor-react-native`、Geist 字体

### 目录结构

```text
App.tsx                        根级 Provider 与 Native Stack (Import -> Camera -> Compare)
src/
├── assets/samples.ts          内置参考姿势插画（1080×1350 PNG）
├── components/
│   ├── BeforeAfterSlider.tsx  基于 Reanimated 的前后对比滑块
│   ├── CameraControls.tsx     快门、透明度、闪光灯、镜像、锁定、重置、前后摄切换
│   ├── GhostOverlay.tsx       并行平移、焦点缩放与旋转 worklet
│   ├── GridOverlay.tsx        三分构图辅助线
│   ├── OpacitySlider.tsx      叠加层透明度滑块（5%–95%）
│   └── TopToolbar.tsx         返回、HDR 开关、构图线开关、系统相机入口
├── hooks/useProCamera.ts      权限、会话生命周期、协商分辨率、HDR 与拍照
├── screens/                   ImportScreen、CameraScreen、CompareScreen
├── theme/                     配色、间距令牌与导航主题
└── types/                     路由参数、媒体与相机类型定义
```

### 环境要求
**不支持 Expo Go**，因为 `react-native-vision-camera` 依赖原生模块。

- **Node.js：** 22+（仓库内含 `.nvmrc`）
- **Android：** JDK 17–21、Android SDK 36、NDK `27.1.12297006`
- **iOS：** Xcode 16+、CocoaPods 及真机设备

```bash
sdkmanager "platforms;android-36" "build-tools;36.0.0" "ndk;27.1.12297006"
```

### 本地运行

```bash
npm ci
npx expo prebuild        # 生成 android/ 与 ios/ 原生工程
npm run android          # 编译并安装 dev client
npm start                # 启动 Metro 服务
```

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm start` | 启动开发版 Metro 服务 |
| `npm run android` / `npm run ios` | 编译并安装原生应用 |
| `npm run prebuild` | 根据 `app.json` 重新生成原生目录 |
| `npm run typecheck` | 运行 TypeScript 类型检查（`tsc --noEmit`） |
| `npm run lint` | 运行 ESLint |
| `npm run assets` | 重新生成图标、噪点纹理与姿势插画（需 Python 3 + Pillow） |

### 构建 Release APK
`npx expo prebuild` 默认使用 debug keystore 对 `release` 变体签名，生成后可直接安装到真机：

```bash
npx expo prebuild
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

输出路径：`android/app/build/outputs/apk/release/app-release.apk`。

### 云端构建
GitHub Actions 运行 TypeScript、ESLint、回归测试、Expo Doctor 和 Android JVM 测试。[Android 测试 APK 工作流](https://github.com/cognitivee/truegrain/actions/workflows/build-android.yml) 生成独立版及调试版 ARM64 APK；可从成功运行的 Artifacts 区域下载 ZIP（保留七天）。测试构建使用 debug 签名，并非正式发布版本。

[相机架构和兼容性](docs/CAMERA_ARCHITECTURE.md) · [Windows/ADB 测试](docs/TESTING_ANDROID.md)

---

## 实现细节

### VisionCamera v5 API 差异
本项目基于 VisionCamera v5，与网上常见的 v4 教程不兼容：
- 分辨率协商改用 `usePhotoOutput({ targetResolution })` + `constraints`，不再使用 `useCameraFormat`。
- HDR 通过 `constraints={[{ photoHDR: true }]}` 启用，而非 `photoHdr` 属性。
- 拍照调用 `photoOutput.capturePhotoToFile(...)`，返回的 `PhotoFile.filePath` 不带 `file://` 前缀（已在 `useProCamera.ts` 中处理）。
- 使用 Reanimated 的 `SharedValue` 驱动 `zoom` 时，必须安装 `react-native-vision-camera-worklets`。

### 平台问题修复
- **EXIF 方向修正：** `capturePhotoToFile` 可能返回带有 `orientation: 'right'` 标记的横向位图。`useProCamera.ts` 会自动交换宽高元数据，使竖拍成片与参考图比例一致，避免出现黑边。
- **Android 触摸坐标：** 拖动滑块时，Android 上报的 `locationX` 是相对于手指下方子视图的偏移量，经过滑块圆点时会导致数值跳变。`OpacitySlider` 改为通过 `pageX` 减去 `measureInWindow` 获取的轨道起点来计算位置。

### 权限与已知限制
- **权限说明：** 仅申请 `CAMERA` 与 `READ_MEDIA_IMAGES`（Android）/ `NSCameraUsageDescription` 与 `NSPhotoLibrary*UsageDescription`（iOS）。由于不支持录像，未申请麦克风权限。
- **已知限制：** 仅支持拍照（无视频、RAW 或连拍）；Ultra HDR 取决于协商后的拍摄会话；APK 仅构建 `arm64-v8a` 架构；iOS 已完成配置但尚未在真机测试。
- **测试环境：** 已在 Motorola Edge 60（Android）上验证 4096×3072 分辨率拍照，并通过 `npm run typecheck`、`npm run lint`、`npx expo-doctor` 与 `npx expo export --platform android`。

## 参与贡献与许可

欢迎提交 Pull Request，提交前请先阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。  
基于 **MIT** 协议开源。图标与示例姿势插画均由 `scripts/generate-assets.py` 生成，不包含第三方素材。
