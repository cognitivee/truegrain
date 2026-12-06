package expo.modules.rawposecameradiagnostics

import android.content.Context
import android.Manifest
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.hardware.camera2.CameraCharacteristics as C
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraExtensionCharacteristics
import android.hardware.camera2.CaptureRequest
import android.os.Build
import android.os.SystemClock
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

/** Read-only public characteristics. This never opens a camera. */
class RawPoseCameraDiagnosticsModule : Module() {
  companion object {
    private var processBackend: String? = null
    @Synchronized fun backend(requested: String): String {
      if (processBackend == null && requested in listOf("vision", "camera2")) {
        if (requested == "camera2" && !BuildConfig.RAWPOSE_CAMERA2_EXPERIMENT) return "disabled"
        processBackend = requested
      }
      return processBackend ?: "unselected"
    }
  }
  private val sceneCaptureCount = AtomicInteger(0)
  private fun diagnosticId(id: String): Any =
    if (id.matches(Regex("[0-9]{1,12}"))) id else JSONObject.NULL

  override fun definition() = ModuleDefinition {
    Name("RawPoseCameraDiagnostics")
    View(Camera2PreviewView::class) {
      Prop("cameraId") { view: Camera2PreviewView, id: String? -> view.setCameraId(id) }
      Prop("active") { view: Camera2PreviewView, active: Boolean? -> view.setActive(active ?: false) }
      Events("onState", "onError", "onFirstFrame", "onAspectRatio")
      OnViewDidUpdateProps { view -> view.update() }
      OnViewDestroys { view -> view.destroy() }
      AsyncFunction("captureAsync") { view: Camera2PreviewView, promise: Promise -> view.capture(promise) }
    }
    OnCreate {
      appContext.reactContext?.getSharedPreferences("rawpose_scene_hdr", 0)?.edit()?.clear()?.apply()
    }
    AsyncFunction("cameraBackendAsync") { requested: String -> backend(requested) }
    AsyncFunction("sceneHdrExperimentAvailableAsync") {
      BuildConfig.RAWPOSE_SCENE_HDR_EXPERIMENT
    }
    AsyncFunction("camera2ExperimentAvailableAsync") {
      BuildConfig.RAWPOSE_CAMERA2_EXPERIMENT
    }
    // Characteristics only: enumeration does not prove that an ID can open.
    // Called only on an explicit user action, never on startup.
    AsyncFunction("discoverCamera2CandidatesAsync") {
      check(BuildConfig.RAWPOSE_CAMERA2_EXPERIMENT)
      val context = appContext.reactContext ?: throw IllegalStateException("No context")
      check(context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
      val activity = appContext.currentActivity ?: throw IllegalStateException("No foreground activity")
      check(activity.hasWindowFocus()) { "Camera discovery requires the foreground" }
      val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
      val candidates = linkedSetOf<String>()
      val publicIds = manager.cameraIdList.toSet()
      candidates.addAll(publicIds)
      if (Build.VERSION.SDK_INT >= 28) {
        for (id in publicIds) {
          try { candidates.addAll(manager.getCameraCharacteristics(id).physicalCameraIds) }
          catch (_: Exception) { /* a candidate may disappear */ }
        }
      }
      candidates.addAll((0..15).map(Int::toString))
      candidates.mapNotNull { id ->
        try {
          val c = manager.getCameraCharacteristics(id)
          val capabilities = c.get(C.REQUEST_AVAILABLE_CAPABILITIES)
          val streams = c.get(C.SCALER_STREAM_CONFIGURATION_MAP)
          if (streams?.getOutputSizes(ImageFormat.JPEG).isNullOrEmpty() ||
              streams?.getOutputSizes(android.graphics.SurfaceTexture::class.java).isNullOrEmpty()) return@mapNotNull null
          if (capabilities?.contains(C.REQUEST_AVAILABLE_CAPABILITIES_DEPTH_OUTPUT) == true &&
              !capabilities.contains(C.REQUEST_AVAILABLE_CAPABILITIES_BACKWARD_COMPATIBLE)) return@mapNotNull null
          val focal = c.get(C.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull()
          val sensor = c.get(C.SENSOR_INFO_PHYSICAL_SIZE)
          val facing = c.get(C.LENS_FACING)
          val logical = Build.VERSION.SDK_INT >= 28 &&
            (c.get(C.REQUEST_AVAILABLE_CAPABILITIES)?.contains(C.REQUEST_AVAILABLE_CAPABILITIES_LOGICAL_MULTI_CAMERA) == true)
          Log.i("RawPoseCamera2", "characteristics id=$id public=${id in publicIds} facing=$facing logical=$logical")
          mapOf("id" to id, "public" to (id in publicIds), "facing" to facing,
            "logical" to logical, "focalMm" to focal, "sensorWidthMm" to sensor?.width,
            "sensorHeightMm" to sensor?.height)
        } catch (_: Exception) { null }
      }
    }
    AsyncFunction("beginSceneCaptureAsync") {
      check(BuildConfig.RAWPOSE_SCENE_HDR_EXPERIMENT)
      val context = appContext.reactContext ?: throw IllegalStateException("No context")
      val preferences = context.getSharedPreferences("rawpose_scene_hdr", 0)
      check(preferences.getBoolean("active", false))
      val id = sceneCaptureCount.incrementAndGet()
      preferences.edit().putInt("capture", id).putLong("started", SystemClock.elapsedRealtime()).commit()
      id
    }
    AsyncFunction("finishSceneCaptureAsync") { id: Int, saved: Boolean ->
      val context = appContext.reactContext ?: throw IllegalStateException("No context")
      val preferences = context.getSharedPreferences("rawpose_scene_hdr", 0)
      if (id <= 40 && preferences.getInt("capture", 0) == id) {
        Log.i("RawPoseSceneHdr", JSONObject().put("capture", id).put("event", "save")
          .put("saved", saved).put("latencyMs", SystemClock.elapsedRealtime() - preferences.getLong("started", 0)).toString())
      }
    }
    AsyncFunction("setSceneHdrExperimentAsync") { active: Boolean, scene: Boolean, id: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("No context")
      val preferences = context.getSharedPreferences("rawpose_scene_hdr", 0)
      if (!active || !BuildConfig.RAWPOSE_SCENE_HDR_EXPERIMENT) {
        preferences.edit().clear().commit()
        false
      } else {
        val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val supported = try {
          if (!manager.cameraIdList.contains(id)) false else {
            val c = manager.getCameraCharacteristics(id)
            val modes = c.get(C.CONTROL_AVAILABLE_MODES)
            val scenes = c.get(C.CONTROL_AVAILABLE_SCENE_MODES)
            val keys = c.availableCaptureRequestKeys
            modes != null && modes.contains(C.CONTROL_MODE_USE_SCENE_MODE) &&
              scenes != null && scenes.contains(C.CONTROL_SCENE_MODE_HDR) &&
              keys != null && keys.contains(CaptureRequest.CONTROL_MODE) &&
              keys.contains(CaptureRequest.CONTROL_SCENE_MODE)
          }
        } catch (_: Exception) { false }
        if (supported) {
          preferences.edit().putBoolean("active", true).putBoolean("scene", scene).putString("camera", id).commit()
        } else {
          preferences.edit().clear().commit()
        }
        supported
      }
    }
    AsyncFunction("logSessionAsync") { snapshot: String ->
      if (snapshot.length <= 8192) Log.i("RawPoseCameraDiagnostic", snapshot)
    }
    AsyncFunction("logCapabilitiesAsync") {
      try {
        val context = appContext.reactContext ?: throw IllegalStateException("No context")
        val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        Log.i("RawPoseCameraNative", "{\"event\":\"enumeration\",\"status\":\"supported\"}")
        for (id in manager.cameraIdList) {
          val entry = JSONObject().put("id", diagnosticId(id))
          try {
            val c = manager.getCameraCharacteristics(id)
            entry.put("status", "supported")
            entry.put("facing", c.get(C.LENS_FACING) ?: JSONObject.NULL)
            entry.put("hardwareLevel", c.get(C.INFO_SUPPORTED_HARDWARE_LEVEL) ?: JSONObject.NULL)
            entry.put("focalLengthsMm", c.get(C.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.let { JSONArray(it.toList()) } ?: JSONObject.NULL)
            entry.put("sensorMm", c.get(C.SENSOR_INFO_PHYSICAL_SIZE)?.let { JSONArray(listOf(it.width, it.height)) } ?: JSONObject.NULL)
            val capabilities = c.get(C.REQUEST_AVAILABLE_CAPABILITIES)
            entry.put("logical", if (Build.VERSION.SDK_INT >= 28 && capabilities != null) capabilities.contains(C.REQUEST_AVAILABLE_CAPABILITIES_LOGICAL_MULTI_CAMERA) else JSONObject.NULL)
            entry.put("physicalIds", if (Build.VERSION.SDK_INT >= 28) JSONArray(c.physicalCameraIds.map { diagnosticId(it) }) else JSONObject.NULL)
            entry.put("zoomRatio", if (Build.VERSION.SDK_INT >= 30) c.get(C.CONTROL_ZOOM_RATIO_RANGE)?.let { JSONArray(listOf(it.lower, it.upper)) } ?: JSONObject.NULL else JSONObject.NULL)
            entry.put("sceneModes", c.get(C.CONTROL_AVAILABLE_SCENE_MODES)?.let { JSONArray(it.toList()) } ?: JSONObject.NULL)
            val sceneModes = c.get(C.CONTROL_AVAILABLE_SCENE_MODES)
            entry.put("sceneHdr", if (sceneModes == null) "unknown" else if (sceneModes.contains(C.CONTROL_SCENE_MODE_HDR)) "supported" else "unsupported")
            val extensionHdr = if (Build.VERSION.SDK_INT >= 31) {
              try {
                if (manager.getCameraExtensionCharacteristics(id).supportedExtensions.contains(CameraExtensionCharacteristics.EXTENSION_HDR)) "supported" else "unsupported"
              } catch (_: Exception) { "unknown" }
            } else "unknown"
            entry.put("extensionHdr", extensionHdr)
            val formats = c.get(C.SCALER_STREAM_CONFIGURATION_MAP)?.outputFormats
            entry.put("jpegR", if (Build.VERSION.SDK_INT >= 34 && formats != null) formats.contains(ImageFormat.JPEG_R) else JSONObject.NULL)
            entry.put("dynamicRangeProfiles", if (Build.VERSION.SDK_INT >= 33) c.get(C.REQUEST_AVAILABLE_DYNAMIC_RANGE_PROFILES)?.supportedProfiles?.let { JSONArray(it.toList()) } ?: JSONObject.NULL else JSONObject.NULL)
          } catch (_: Exception) {
            entry.put("status", "error")
          }
          Log.i("RawPoseCameraNative", entry.toString())
        }
      } catch (_: Exception) {
        Log.w("RawPoseCameraNative", "{\"status\":\"error\"}")
      }
    }
  }
}
