package com.margelo.nitro.camera.hybrids.outputs

import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.CaptureFailure
import android.hardware.camera2.TotalCaptureResult
import android.util.Log
import androidx.camera.camera2.interop.camera2Interop
import androidx.camera.core.ImageCapture
import com.margelo.nitro.NitroModules
import com.margelo.nitro.camera.BuildConfig
import com.margelo.nitro.camera.extensions.cameraIdOrNull
import org.json.JSONObject
import java.util.concurrent.Executor
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** Experimental, still-only options for the existing VisionCamera photo output. */
internal object RawPoseSceneHdr {
  private val count = AtomicInteger(0)
  private val directExecutor = Executor { it.run() }
  data class Binding(val enabled: Boolean, val scene: Boolean, val cameraId: String?)

  fun configure(builder: ImageCapture.Builder): Binding {
    if (!BuildConfig.RAWPOSE_SCENE_HDR_EXPERIMENT) return Binding(false, false, null)
    val context = NitroModules.applicationContext ?: return Binding(false, false, null)
    val preferences = context.getSharedPreferences("rawpose_scene_hdr", 0)
    val enabled = preferences.getBoolean("active", false)
    val scene = enabled && preferences.getBoolean("scene", false)
    val id = if (enabled) preferences.getString("camera", null) else null
    if (!enabled || id == null) return Binding(false, false, null)

    builder.camera2Interop {
      if (scene) {
        setStillCaptureRequestOption(CaptureRequest.CONTROL_MODE, CameraMetadata.CONTROL_MODE_USE_SCENE_MODE)
        setStillCaptureRequestOption(CaptureRequest.CONTROL_SCENE_MODE, CameraMetadata.CONTROL_SCENE_MODE_HDR)
      }
      setStillCaptureCallback(directExecutor, object : CameraCaptureSession.CaptureCallback() {
        private val captureIds = ConcurrentHashMap<CaptureRequest, Int>()
        override fun onCaptureStarted(session: CameraCaptureSession, request: CaptureRequest, timestamp: Long, frameNumber: Long) {
          if (captureIds.size < 40) captureIds[request] = preferences.getInt("capture", 0)
        }
        override fun onCaptureFailed(session: CameraCaptureSession, request: CaptureRequest, failure: CaptureFailure) {
          captureIds.remove(request)
        }
        override fun onCaptureCompleted(session: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
          val captureId = captureIds.remove(request)
          val number = count.incrementAndGet()
          if (number > 40) return
          fun value(item: Any?): Any = item ?: JSONObject.NULL
          val requested = JSONObject()
            .put("controlMode", value(request.get(CaptureRequest.CONTROL_MODE)))
            .put("sceneMode", value(request.get(CaptureRequest.CONTROL_SCENE_MODE)))
            .put("captureIntent", value(request.get(CaptureRequest.CONTROL_CAPTURE_INTENT)))
          val actual = JSONObject()
            .put("controlMode", value(result.get(CaptureResult.CONTROL_MODE)))
            .put("sceneMode", value(result.get(CaptureResult.CONTROL_SCENE_MODE)))
            .put("captureIntent", value(result.keys.firstOrNull { it.name == "android.control.captureIntent" }?.let { result.get(it) }))
            .put("iso", value(result.get(CaptureResult.SENSOR_SENSITIVITY)))
            .put("exposureNs", value(result.get(CaptureResult.SENSOR_EXPOSURE_TIME)))
            .put("sensorTimestampNs", value(result.get(CaptureResult.SENSOR_TIMESTAMP)))
            .put("focalLengthMm", value(result.get(CaptureResult.LENS_FOCAL_LENGTH)))
          Log.i("RawPoseSceneHdr", JSONObject().put("capture", captureId ?: JSONObject.NULL)
            .put("event", "result").put("resultNumber", number)
            .put("frame", result.frameNumber).put("testMode", if (scene) "scene-requested" else "sdr")
            .put("requested", requested).put("actual", actual).toString())
        }
      })
    }
    return Binding(true, scene, id)
  }

  fun checkCapture(capture: ImageCapture, binding: Binding) {
    if (!BuildConfig.RAWPOSE_SCENE_HDR_EXPERIMENT) return
    val context = NitroModules.applicationContext ?: throw IllegalStateException("Experiment unavailable")
    val preferences = context.getSharedPreferences("rawpose_scene_hdr", 0)
    if (!binding.enabled) {
      check(!preferences.getBoolean("active", false)) { "Wait for the experiment camera to restart." }
      return
    }
    val currentId = capture.camera?.cameraInfo?.cameraIdOrNull
    check(preferences.getBoolean("active", false) &&
      preferences.getBoolean("scene", false) == binding.scene &&
      preferences.getString("camera", null) == binding.cameraId && currentId == binding.cameraId) {
      "Camera changed during the experiment; wait for the camera to restart."
    }
  }
}
