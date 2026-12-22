package expo.modules.rawposecameradiagnostics

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCharacteristics as C
import android.hardware.camera2.CameraExtensionCharacteristics
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.os.Build
import android.util.Log
import android.util.Size
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

/** Read-only diagnostics and the optional Camera2 view. */
class RawPoseCameraDiagnosticsModule : Module() {
  private val tag = "RawPoseCamera"

  override fun definition() = ModuleDefinition {
    Name("RawPoseCameraDiagnostics")
    AsyncFunction("discoverCamera2Async") { additional: Boolean, refresh: Boolean ->
      val context = requireNotNull(appContext.reactContext)
      check(context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
      if (additional && refresh) check(
        (appContext.currentActivity as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) == true
      ) { "Camera discovery requires a resumed activity" }
      Camera2Inventory.find(cameraManager(), additional, refresh)
    }
    AsyncFunction("setCamera2EnabledAsync") { enabled: Boolean, previousInput: String?, promise: Promise ->
      Camera2Access.setEnabled(cameraManager(), enabled, previousInput, promise)
    }.runOnQueue(Queues.MAIN)
    View(Camera2PreviewView::class) {
      Prop("cameraId") { view: Camera2PreviewView, id: String? -> view.setCameraId(id) }
      Prop("active") { view: Camera2PreviewView, active: Boolean? -> view.setActive(active ?: false) }
      Prop("requestKey") { view: Camera2PreviewView, key: Int -> view.setRequestKey(key) }
      Prop("jpegWidth") { view: Camera2PreviewView, width: Int -> view.setJpegWidth(width) }
      Prop("jpegHeight") { view: Camera2PreviewView, height: Int -> view.setJpegHeight(height) }
      Events("onState", "onError", "onFirstFrame")
      OnViewDidUpdateProps { view -> view.update() }
      OnViewDestroys { view -> view.destroy() }
      AsyncFunction("captureAsync") { view: Camera2PreviewView, flash: String, hdr: Boolean, promise: Promise ->
        view.capture(flash, hdr, promise)
      }
      AsyncFunction("focusAsync") { view: Camera2PreviewView, x: Double, y: Double ->
        view.focus(x, y)
      }
      AsyncFunction("controlsAsync") { view: Camera2PreviewView, zoom: Double, exposure: Int, torch: Boolean, aeLocked: Boolean, afLocked: Boolean ->
        view.controls(zoom, exposure, torch, aeLocked, afLocked)
      }
    }

    AsyncFunction("getModesAsync") {
      val manager = cameraManager()
      manager.cameraIdList.mapNotNull { id ->
        read { publicModes(manager, id, manager.getCameraCharacteristics(id)) + ("id" to id) }
      }
    }
    AsyncFunction("exportAsync") { events: List<String> ->
      val manager = cameraManager()
      log(JSONObject().put("event", "device").put("schema", 1)
        .put("model", Build.MODEL).put("manufacturer", Build.MANUFACTURER)
        .put("androidRelease", Build.VERSION.RELEASE).put("sdk", Build.VERSION.SDK_INT))
      val publicIds = read { manager.cameraIdList }
      if (publicIds == null) {
        log(JSONObject().put("event", "inventory-error"))
      } else {
        val aliases = CameraReportIds()
        val physicalIds = linkedSetOf<String>()
        for (id in publicIds) {
          val characteristics = read { manager.getCameraCharacteristics(id) }
          val children = characteristics?.let { physicalMembers(it) }.orEmpty()
          physicalIds.addAll(children)
          exportCamera(manager, id, aliases.export(id), true, characteristics, children.map(aliases::export))
        }
        for (id in physicalIds - publicIds.toSet()) {
          exportCamera(manager, id, aliases.export(id), false, read { manager.getCameraCharacteristics(id) }, emptyList())
        }
      }
      events.takeLast(64).filter { it.length <= 512 }.forEach { Log.i(tag, it) }
      log(JSONObject().put("event", "export-complete"))
    }
  }

  private fun cameraManager(): CameraManager {
    val context = requireNotNull(appContext.reactContext)
    return context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
  }

  private fun physicalMembers(c: C): Set<String> =
    if (Build.VERSION.SDK_INT >= 28 &&
      c.get(C.REQUEST_AVAILABLE_CAPABILITIES)?.contains(C.REQUEST_AVAILABLE_CAPABILITIES_LOGICAL_MULTI_CAMERA) == true
    ) c.physicalCameraIds else emptySet()

  private fun publicModes(manager: CameraManager, id: String, c: C): Map<String, Boolean?> {
    val sceneHdr = c.get(C.CONTROL_AVAILABLE_SCENE_MODES)?.let { scenes ->
      val keys = c.availableCaptureRequestKeys.orEmpty()
      scenes.contains(C.CONTROL_SCENE_MODE_HDR) &&
        c.get(C.CONTROL_AVAILABLE_MODES)?.contains(C.CONTROL_MODE_USE_SCENE_MODE) == true &&
        keys.contains(CaptureRequest.CONTROL_MODE) && keys.contains(CaptureRequest.CONTROL_SCENE_MODE)
    }
    val extensionHdr = if (Build.VERSION.SDK_INT >= 31) read {
      manager.getCameraExtensionCharacteristics(id).supportedExtensions.contains(CameraExtensionCharacteristics.EXTENSION_HDR)
    } else false
    val jpegR = if (Build.VERSION.SDK_INT >= 34)
      c.get(C.SCALER_STREAM_CONFIGURATION_MAP)?.outputFormats?.contains(ImageFormat.JPEG_R) else false
    return mapOf("sceneHdr" to sceneHdr, "extensionHdr" to extensionHdr, "jpegR" to jpegR)
  }

  private fun exportCamera(manager: CameraManager, id: String, alias: String, isPublic: Boolean, c: C?, children: List<String>) {
    val entry = JSONObject().put("event", "camera").put("id", alias).put("public", isPublic)
      .put("physicalIds", JSONArray(children))
    if (c == null) {
      log(entry.put("status", "characteristics-unavailable"))
      return
    }
    val caps = c.get(C.REQUEST_AVAILABLE_CAPABILITIES)
    val streams = c.get(C.SCALER_STREAM_CONFIGURATION_MAP)
    val zoom = if (Build.VERSION.SDK_INT >= 30) c.get(C.CONTROL_ZOOM_RATIO_RANGE) else null
    entry.put("sensorOrientation", c.get(C.SENSOR_ORIENTATION) ?: JSONObject.NULL)
      .put("facing", c.get(C.LENS_FACING) ?: JSONObject.NULL)
      .put("hardwareLevel", c.get(C.INFO_SUPPORTED_HARDWARE_LEVEL) ?: JSONObject.NULL)
      .put("logical", caps?.contains(C.REQUEST_AVAILABLE_CAPABILITIES_LOGICAL_MULTI_CAMERA) ?: JSONObject.NULL)
      .put("raw", caps?.contains(C.REQUEST_AVAILABLE_CAPABILITIES_RAW) ?: JSONObject.NULL)
      .put("focalLengthsMm", c.get(C.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.let { JSONArray(it.toList()) } ?: JSONObject.NULL)
      .put("zoomRatio", zoom?.let { JSONArray(listOf(it.lower, it.upper)) } ?: JSONObject.NULL)
      .put("zoomRatioRequest", if (Build.VERSION.SDK_INT >= 30) c.availableCaptureRequestKeys?.contains(CaptureRequest.CONTROL_ZOOM_RATIO) ?: JSONObject.NULL else false)
      .put("maxDigitalZoom", c.get(C.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM) ?: JSONObject.NULL)
      .put("formats", streams?.outputFormats?.let { JSONArray(it.toList()) } ?: JSONObject.NULL)
    if (isPublic) publicModes(manager, id, c).forEach { (key, value) -> entry.put(key, value ?: JSONObject.NULL) }
    log(entry)
    if (streams == null) return
    fun sizes(format: String, sizes: Array<Size>?) {
      sizes?.toList()?.chunked(48)?.forEach { chunk ->
        log(JSONObject().put("event", "resolutions").put("id", alias).put("format", format)
          .put("sizes", JSONArray(chunk.map { listOf(it.width, it.height) })))
      }
    }
    sizes("preview", read { streams.getOutputSizes(SurfaceTexture::class.java) })
    streams.outputFormats.forEach { format ->
      sizes(format.toString(), read { streams.getOutputSizes(format) })
      sizes("$format-high-resolution", read { streams.getHighResolutionOutputSizes(format) })
    }
  }

  private fun log(record: JSONObject) = Log.i(tag, record.toString())

  private fun <T> read(block: () -> T): T? = try {
    block()
  } catch (_: Exception) {
    null
  }
}
