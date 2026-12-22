package expo.modules.rawposecameradiagnostics

import android.graphics.ImageFormat
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCharacteristics as C
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.os.Build
import kotlin.math.atan

internal object Camera2Inventory {
  private var basic: List<Map<String, Any?>>? = null
  private var scanned: List<Map<String, Any?>>? = null
  private const val LAST_PROBE = 15

  @Synchronized fun find(manager: CameraManager, additional: Boolean, refresh: Boolean): List<Map<String, Any?>> {
    if (!refresh) (if (additional) scanned else basic)?.let { return it }

    val public = manager.cameraIdList.toSet()
    fun metadata(id: String): Map<String, Any?>? {
      return try {
        describe(id, id in public, manager.getCameraCharacteristics(id))
      } catch (_: IllegalArgumentException) {
        null
      } catch (_: android.hardware.camera2.CameraAccessException) {
        null
      } catch (_: SecurityException) {
        null
      }
    }

    val baseline = public.mapNotNull(::metadata)
    basic = baseline
    scanned = null
    if (!additional) return baseline
    val physical = baseline.flatMap { entry ->
      @Suppress("UNCHECKED_CAST")
      entry["physicalIds"] as List<String>
    }
    val ids = (physical + (0..LAST_PROBE).map(Int::toString)).distinct() - public
    return (baseline + ids.take(32).mapNotNull(::metadata)).also { scanned = it }
  }

  @Synchronized fun allows(id: String): Boolean =
    (scanned ?: basic).orEmpty().any { it["id"] == id }

  private fun describe(id: String, public: Boolean, c: C): Map<String, Any?>? {
    val map = c.get(C.SCALER_STREAM_CONFIGURATION_MAP) ?: return null
    val jpeg = map.getOutputSizes(ImageFormat.JPEG).orEmpty()
    val preview = map.getOutputSizes(SurfaceTexture::class.java).orEmpty()
    val compatible = jpeg.filter { size ->
      preview.any { kotlin.math.abs(it.width.toDouble() / it.height - size.width.toDouble() / size.height) < 0.02 }
    }.sortedByDescending { it.width.toLong() * it.height }
    if (compatible.isEmpty()) return null
    val facing = when (c.get(C.LENS_FACING)) {
      C.LENS_FACING_BACK -> "back"
      C.LENS_FACING_FRONT -> "front"
      else -> return null
    }
    val logical = Build.VERSION.SDK_INT >= 28 &&
      c.get(C.REQUEST_AVAILABLE_CAPABILITIES)?.contains(C.REQUEST_AVAILABLE_CAPABILITIES_LOGICAL_MULTI_CAMERA) == true
    val focal = c.get(C.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull()?.toDouble()
    val sensor = c.get(C.SENSOR_INFO_PHYSICAL_SIZE)
    val diagonal = sensor?.let { kotlin.math.hypot(it.width.toDouble(), it.height.toDouble()) }
    val fov = if (focal != null && focal > 0 && diagonal != null) Math.toDegrees(2 * atan(diagonal / (2 * focal))) else null
    val ratio = if (Build.VERSION.SDK_INT >= 30 && keys(c, CaptureRequest.CONTROL_ZOOM_RATIO)) c.get(C.CONTROL_ZOOM_RATIO_RANGE) else null
    val digital = if (keys(c, CaptureRequest.SCALER_CROP_REGION) && c.get(C.SENSOR_INFO_ACTIVE_ARRAY_SIZE) != null) c.get(C.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM) else null
    val exposure = c.get(C.CONTROL_AE_COMPENSATION_RANGE)
    val step = c.get(C.CONTROL_AE_COMPENSATION_STEP)?.toDouble()?.takeIf { it.isFinite() && it > 0 }
    val aeModes = c.get(C.CONTROL_AE_AVAILABLE_MODES) ?: intArrayOf()
    val flash = c.get(C.FLASH_INFO_AVAILABLE) == true
    return mapOf(
      "id" to id, "public" to public, "position" to facing, "isVirtualDevice" to logical,
      "physicalIds" to (if (Build.VERSION.SDK_INT >= 28 && logical) c.physicalCameraIds.toList() else emptyList<String>()),
      "focalMm" to focal, "sensorWidthMm" to sensor?.width, "sensorHeightMm" to sensor?.height, "diagonalFov" to fov,
      "minZoom" to (ratio?.lower ?: 1f), "maxZoom" to (ratio?.upper ?: digital ?: 1f),
      "hasFlash" to (flash && aeModes.contains(C.CONTROL_AE_MODE_ON_ALWAYS_FLASH)),
      "autoFlash" to (flash && aeModes.contains(C.CONTROL_AE_MODE_ON_AUTO_FLASH)),
      "torch" to (flash && keys(c, CaptureRequest.FLASH_MODE)),
      "aeLock" to (c.get(C.CONTROL_AE_LOCK_AVAILABLE) == true && keys(c, CaptureRequest.CONTROL_AE_LOCK)),
      "tapFocus" to (c.get(C.CONTROL_MAX_REGIONS_AF)?.let { it > 0 } == true &&
        c.get(C.CONTROL_AF_AVAILABLE_MODES)?.contains(C.CONTROL_AF_MODE_AUTO) == true &&
        c.get(C.SENSOR_INFO_ACTIVE_ARRAY_SIZE) != null && keys(c, CaptureRequest.CONTROL_AF_REGIONS)),
      "afLock" to (c.get(C.CONTROL_AF_AVAILABLE_MODES)?.contains(C.CONTROL_AF_MODE_AUTO) == true && keys(c, CaptureRequest.CONTROL_AF_TRIGGER)),
      "exposureMin" to (if (step != null && keys(c, CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION)) exposure?.lower ?: 0 else 0),
      "exposureMax" to (if (step != null && keys(c, CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION)) exposure?.upper ?: 0 else 0),
      "exposureStep" to (step ?: 0.0),
      "sceneHdr" to sceneHdr(c),
      "jpegR" to (Build.VERSION.SDK_INT >= 34 && map.outputFormats.contains(ImageFormat.JPEG_R)),
      "resolutions" to compatible.filter { it.width.toLong() * it.height <= 13_000_000 }.take(12)
        .map { mapOf("width" to it.width, "height" to it.height) }
    )
  }

  fun keys(c: C, key: CaptureRequest.Key<*>) = c.availableCaptureRequestKeys.orEmpty().contains(key)

  fun sceneHdr(c: C): Boolean =
    c.get(C.CONTROL_AVAILABLE_SCENE_MODES)?.contains(C.CONTROL_SCENE_MODE_HDR) == true &&
      c.get(C.CONTROL_AVAILABLE_MODES)?.contains(C.CONTROL_MODE_USE_SCENE_MODE) == true &&
      keys(c, CaptureRequest.CONTROL_MODE) && keys(c, CaptureRequest.CONTROL_SCENE_MODE)
}
