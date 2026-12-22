package expo.modules.rawposecameradiagnostics

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.graphics.SurfaceTexture
import android.graphics.Rect
import android.hardware.camera2.*
import android.hardware.camera2.params.MeteringRectangle
import android.media.ImageReader
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Size
import android.util.Log
import org.json.JSONObject
import android.view.Surface
import java.io.File
import java.util.concurrent.Executors

/** Single-use foreground session. All listener callbacks are posted to callbackHandler. */
class Camera2JpegController(context: Context, private val callbackHandler: Handler, private val listener: Listener, private val sessionGeneration: Int) {
  interface Listener {
    fun onState(state: State)
    fun onError(message: String)
    fun onJpegSaved(file: File, sceneApplied: Boolean?)
  }
  enum class State { OPENING, OPENED, PREVIEW_STARTED, CLOSING, CLOSED }
  data class Sizes(val preview: List<Size>, val jpeg: List<Size>)
  data class Streams(val preview: Size, val jpeg: Size, val sensor: Int, val front: Boolean)
  private data class Controls(
    val zoom: Double = 1.0, val exposure: Int = 0, val torch: Boolean = false,
    val aeLocked: Boolean = false, val afLocked: Boolean = false
  )

  companion object {
    private val lock = Any()
    private var leased = false
    /** SurfaceTexture and JPEG sizes are individually advertised, not guaranteed as a pair. */
    fun supportedSizes(context: Context, id: String): Sizes {
      val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
      val map = manager.getCameraCharacteristics(id).get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
        ?: throw IllegalStateException("No stream configuration map for $id")
      return Sizes(map.getOutputSizes(SurfaceTexture::class.java)?.toList() ?: emptyList(),
        map.getOutputSizes(ImageFormat.JPEG)?.toList() ?: emptyList())
    }

    fun streams(context: Context, id: String, width: Int, height: Int): Streams {
      val sizes = supportedSizes(context, id)
      val compatible = sizes.jpeg.filter { jpeg ->
        sizes.preview.any { sameAspect(it, jpeg) }
      }
      val conventional = compatible.filter { kotlin.math.abs(it.width.toDouble() / it.height - 4.0 / 3.0) < 0.02 }
      val choices = conventional.ifEmpty { compatible }
      val jpeg = compatible.find { it.width == width && it.height == height && pixels(it) <= 13_000_000 }
        ?: choose(choices, 13_000_000) ?: error("No compatible JPEG size")
      val preview = choose(sizes.preview.filter { sameAspect(it, jpeg) }, 1920L * 1080) ?: error("No compatible preview size")
      val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
      val c = manager.getCameraCharacteristics(id)
      return Streams(preview, jpeg, requireNotNull(c.get(CameraCharacteristics.SENSOR_ORIENTATION)),
        c.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_FRONT)
    }

    private fun sameAspect(a: Size, b: Size) =
      kotlin.math.abs(a.width.toDouble() / a.height - b.width.toDouble() / b.height) < 0.02
    private fun pixels(size: Size) = size.width.toLong() * size.height
    private fun choose(sizes: List<Size>, limit: Long): Size? =
      sizes.filter { pixels(it) <= limit }.maxByOrNull(::pixels) ?: sizes.minByOrNull(::pixels)
  }

  private val app = context.applicationContext
  private val manager = app.getSystemService(Context.CAMERA_SERVICE) as CameraManager
  private val thread = HandlerThread("RawPoseCamera2").apply { start() }
  private val worker = Handler(thread.looper)
  private val io = Executors.newSingleThreadExecutor()
  private var requestedId = ""
  private fun log(event: String, fields: Map<String, Any?> = emptyMap()) {
    val exportId = requestedId.takeIf { it.matches(Regex("[0-9]{1,12}")) }
    Log.i("RawPoseCamera2", JSONObject(mapOf("event" to event, "id" to exportId, "generation" to sessionGeneration) + fields).toString())
  }
  private var used = false
  private var lease = false
  private var submitted = false
  private var closing = false
  private var deviceCloseIssued = false
  private var finished = false
  private var generation = 0L
  private var device: CameraDevice? = null
  private var session: CameraCaptureSession? = null
  private var reader: ImageReader? = null
  private var characteristics: CameraCharacteristics? = null
  private var shot: Shot? = null
  private var previewSurface: Surface? = null
  private var settings = Controls()
  private var focusRegion: MeteringRectangle? = null
  private var focusSequence = 0
  private var previewStreamSize: Size? = null
  private class Shot(val file: File, val generation: Long) {
    var timestamp: Long? = null
    var imageTimestamp: Long? = null
    var data: ByteArray? = null
    var sceneApplied: Boolean? = null
    var writing = false
  }
  private fun state(s: State) { callbackHandler.post { listener.onState(s) } }
  private fun error(message: String) { log("error", mapOf("message" to message)); callbackHandler.post { listener.onError(message) } }

  /** CAMERA permission is required. Caller owns the valid Surface until CLOSED. */
  fun open(id: String, preview: Surface, previewSize: Size, jpegSize: Size) {
    worker.post {
      if (used) { error("Controller is single-use"); return@post }
      used = true
      requestedId = id
      synchronized(lock) { if (!leased) { leased = true; lease = true } }
      if (!lease) { error("Another Camera2 controller has not closed"); finish(); return@post }
      try {
        check(app.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { "CAMERA permission required" }
        check(preview.isValid) { "Preview Surface is invalid" }
        val sizes = supportedSizes(app, id)
        require(previewSize in sizes.preview && jpegSize in sizes.jpeg) { "Size not advertised for camera $id" }
        characteristics = manager.getCameraCharacteristics(id)
        previewSurface = preview
        previewStreamSize = previewSize
        val gen = ++generation
        val output = ImageReader.newInstance(jpegSize.width, jpegSize.height, ImageFormat.JPEG, 2)
        reader = output
        output.setOnImageAvailableListener({ receive(it, gen) }, worker)
        state(State.OPENING)
        manager.openCamera(id, object : CameraDevice.StateCallback() {
          override fun onOpened(camera: CameraDevice) {
            device = camera
            log("opened")
            if (closing || gen != generation) closeDevice(camera) else {
              state(State.OPENED)
              configure(camera, output, gen)
            }
          }
          override fun onDisconnected(camera: CameraDevice) {
            device = camera; error("Camera2 device disconnected")
            if (closing) closeDevice(camera) else closeInternal()
          }
          override fun onError(camera: CameraDevice, code: Int) {
            device = camera; error("Camera2 device error: $code")
            if (closing) closeDevice(camera) else closeInternal()
          }
          override fun onClosed(camera: CameraDevice) { device = null; finish() }
        }, worker)
        submitted = true
        worker.postDelayed({ if (!closing && session == null && gen == generation) fail("Camera open/configuration timed out") }, 10000)
      } catch (e: Exception) {
        error("Camera2 could not open the selected input")
        if (submitted) closeInternal() else finish()
      }
    }
  }

  private fun configure(camera: CameraDevice, output: ImageReader, gen: Long) {
    val preview = previewSurface ?: return
    try {
      camera.createCaptureSession(listOf(preview, output.surface), object : CameraCaptureSession.StateCallback() {
        override fun onConfigured(s: CameraCaptureSession) {
          if (closing || gen != generation) { s.close(); return }
          session = s
          log("configured")
          try {
            repeatPreview(camera, s)
            state(State.PREVIEW_STARTED)
          } catch (e: Exception) { fail("Camera2 repeating preview failed") }
        }
        override fun onConfigureFailed(s: CameraCaptureSession) {
          s.close()
          if (!closing && gen == generation) fail("Session configuration failed")
        }
      }, worker)
    } catch (e: Exception) { fail("Camera2 session configuration failed") }
  }

  private fun applyControls(request: CaptureRequest.Builder, flash: String) {
    val c = characteristics ?: return
    val af = c.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES) ?: intArrayOf()
    val afMode = when {
      (settings.afLocked || focusRegion != null) && af.contains(CameraMetadata.CONTROL_AF_MODE_AUTO) -> CameraMetadata.CONTROL_AF_MODE_AUTO
      af.contains(CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE) -> CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE
      else -> null
    }
    if (afMode != null) request.set(CaptureRequest.CONTROL_AF_MODE, afMode)
    focusRegion?.let { request.set(CaptureRequest.CONTROL_AF_REGIONS, arrayOf(it)) }
    val ae = c.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_MODES) ?: intArrayOf()
    val aeMode = when {
      settings.torch -> CameraMetadata.CONTROL_AE_MODE_ON
      flash == "on" -> CameraMetadata.CONTROL_AE_MODE_ON_ALWAYS_FLASH
      flash == "auto" -> CameraMetadata.CONTROL_AE_MODE_ON_AUTO_FLASH
      else -> CameraMetadata.CONTROL_AE_MODE_ON
    }
    if (ae.contains(aeMode)) request.set(CaptureRequest.CONTROL_AE_MODE, aeMode)
    if (c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true && Camera2Inventory.keys(c, CaptureRequest.FLASH_MODE)) {
      request.set(CaptureRequest.FLASH_MODE, if (settings.torch) CameraMetadata.FLASH_MODE_TORCH else CameraMetadata.FLASH_MODE_OFF)
    }
    if (c.get(CameraCharacteristics.CONTROL_AE_LOCK_AVAILABLE) == true && Camera2Inventory.keys(c, CaptureRequest.CONTROL_AE_LOCK)) {
      request.set(CaptureRequest.CONTROL_AE_LOCK, settings.aeLocked)
    }
    val exposure = c.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_RANGE)
    if (exposure != null && Camera2Inventory.keys(c, CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION)) {
      request.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION, exposure.clamp(settings.exposure))
    }
    val ratio = if (Build.VERSION.SDK_INT >= 30 && Camera2Inventory.keys(c, CaptureRequest.CONTROL_ZOOM_RATIO)) {
      c.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE)
    } else null
    if (Build.VERSION.SDK_INT >= 30 && ratio != null) {
      request.set(CaptureRequest.CONTROL_ZOOM_RATIO, ratio.clamp(settings.zoom.toFloat()))
    } else if (Camera2Inventory.keys(c, CaptureRequest.SCALER_CROP_REGION)) {
      val active = c.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)
      val maxZoom = c.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM) ?: 1f
      if (active != null && maxZoom >= 1f) {
        val zoom = settings.zoom.coerceIn(1.0, maxZoom.toDouble())
        val w = (active.width() / zoom).toInt().coerceAtLeast(1)
        val h = (active.height() / zoom).toInt().coerceAtLeast(1)
        val x = active.left + (active.width() - w) / 2
        val y = active.top + (active.height() - h) / 2
        request.set(CaptureRequest.SCALER_CROP_REGION, Rect(x, y, x + w, y + h))
      }
    }
  }

  private fun repeatPreview(camera: CameraDevice, active: CameraCaptureSession, afTrigger: Int? = null) {
    val preview = previewSurface ?: return
    val request = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW)
    request.addTarget(preview)
    applyControls(request, "off")
    val c = characteristics
    if (afTrigger != null && c != null && Camera2Inventory.keys(c, CaptureRequest.CONTROL_AF_TRIGGER)) {
      request.set(CaptureRequest.CONTROL_AF_TRIGGER, afTrigger)
      active.capture(request.build(), null, worker)
      request.set(CaptureRequest.CONTROL_AF_TRIGGER, CameraMetadata.CONTROL_AF_TRIGGER_IDLE)
    }
    active.setRepeatingRequest(request.build(), null, worker)
  }

  fun controls(zoom: Double, exposure: Int, torch: Boolean, aeLocked: Boolean, afLocked: Boolean) {
    if (!zoom.isFinite()) return
    worker.post {
      val camera = device ?: return@post
      val active = session ?: return@post
      if (closing) return@post
      val next = Controls(zoom, exposure, torch, aeLocked, afLocked)
      if (next == settings) return@post
      val trigger = when {
        next.afLocked == settings.afLocked -> null
        next.afLocked -> CameraMetadata.CONTROL_AF_TRIGGER_START
        else -> CameraMetadata.CONTROL_AF_TRIGGER_CANCEL
      }
      if (next.zoom != settings.zoom || next.afLocked != settings.afLocked) {
        focusRegion = null
        focusSequence++
      }
      settings = next
      try { repeatPreview(camera, active, trigger) }
      catch (_: Exception) { fail("Camera2 could not apply camera controls") }
    }
  }

  fun focus(x: Float, y: Float) {
    worker.post {
      val camera = device ?: return@post
      val active = session ?: return@post
      val c = characteristics ?: return@post
      val sensor = c.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE) ?: return@post
      val size = previewStreamSize ?: return@post
      if (closing || shot != null || settings.afLocked ||
        (c.get(CameraCharacteristics.CONTROL_MAX_REGIONS_AF) ?: 0) < 1 ||
        c.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES)?.contains(CameraMetadata.CONTROL_AF_MODE_AUTO) != true ||
        !Camera2Inventory.keys(c, CaptureRequest.CONTROL_AF_REGIONS)) return@post
      val zoomRatio = Build.VERSION.SDK_INT >= 30 && Camera2Inventory.keys(c, CaptureRequest.CONTROL_ZOOM_RATIO) &&
        c.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE) != null
      // CONTROL_ZOOM_RATIO makes metering coordinates relative to the post-zoom image.
      // A legacy crop instead maps the viewfinder into a smaller active-array rectangle.
      val zoom = if (zoomRatio) 1.0 else settings.zoom.coerceAtLeast(1.0)
      val aspect = size.width.toDouble() / size.height
      val visibleWidth = minOf(sensor.width() / zoom, sensor.height() / zoom * aspect)
      val visibleHeight = visibleWidth / aspect
      val focusX = sensor.exactCenterX() + (x - 0.5) * visibleWidth
      val focusY = sensor.exactCenterY() + (y - 0.5) * visibleHeight
      val radius = (minOf(visibleWidth, visibleHeight) * 0.06).toInt().coerceAtLeast(1)
      val left = (focusX.toInt() - radius).coerceIn(sensor.left, sensor.right - 1)
      val top = (focusY.toInt() - radius).coerceIn(sensor.top, sensor.bottom - 1)
      val right = (focusX.toInt() + radius).coerceIn(left + 1, sensor.right)
      val bottom = (focusY.toInt() + radius).coerceIn(top + 1, sensor.bottom)
      focusRegion = MeteringRectangle(Rect(left, top, right, bottom), MeteringRectangle.METERING_WEIGHT_MAX)
      val token = ++focusSequence
      try {
        repeatPreview(camera, active, CameraMetadata.CONTROL_AF_TRIGGER_START)
        worker.postDelayed({
          if (!closing && token == focusSequence) {
            focusRegion = null
            try { repeatPreview(camera, active, CameraMetadata.CONTROL_AF_TRIGGER_CANCEL) }
            catch (_: CameraAccessException) { fail("Camera2 could not restore continuous focus") }
          }
        }, 2200)
      } catch (_: Exception) { fail("Camera2 could not focus on the selected area") }
    }
  }

  /** rotation is Surface.ROTATION_*. Destination must not exist and must be in filesDir or cacheDir. */
  fun capture(destination: File, rotation: Int, flash: String, hdr: Boolean) {
    worker.post {
      val camera = device
      val active = session
      val output = reader
      if (closing || camera == null || active == null || output == null || shot != null) {
        error("Capture unavailable or already in flight"); return@post
      }
      try {
        val file = destination.canonicalFile
        require(listOf(app.filesDir.canonicalFile, app.cacheDir.canonicalFile).any { file.path.startsWith(it.path + File.separator) }) { "Destination must be app-private" }
        require(!file.exists()) { "Destination already exists" }
        val degrees = when (rotation) {
          Surface.ROTATION_0 -> 0; Surface.ROTATION_90 -> 90
          Surface.ROTATION_180 -> 180; Surface.ROTATION_270 -> 270
          else -> throw IllegalArgumentException("Invalid display rotation")
        }
        val c = characteristics ?: throw IllegalStateException("Missing characteristics")
        val sensor = c.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: throw IllegalStateException("Missing sensor orientation")
        val facing = c.get(CameraCharacteristics.LENS_FACING) ?: throw IllegalStateException("Missing lens facing")
        val orientation = (sensor + (if (facing == CameraCharacteristics.LENS_FACING_FRONT) degrees else -degrees) + 360) % 360
        val current = Shot(file, generation)
        shot = current
        val request = camera.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE)
        request.addTarget(output.surface)
        applyControls(request, flash)
        val scene = hdr && flash == "off" && !settings.torch && !settings.aeLocked && Camera2Inventory.sceneHdr(c)
        if (scene) {
          request.set(CaptureRequest.CONTROL_MODE, CameraMetadata.CONTROL_MODE_USE_SCENE_MODE)
          request.set(CaptureRequest.CONTROL_SCENE_MODE, CameraMetadata.CONTROL_SCENE_MODE_HDR)
        }
        request.set(CaptureRequest.JPEG_ORIENTATION, orientation)
        log("capture_request", mapOf("jpegOrientation" to orientation))
        active.capture(request.build(), object : CameraCaptureSession.CaptureCallback() {
          override fun onCaptureCompleted(s: CameraCaptureSession, r: CaptureRequest, result: TotalCaptureResult) {
            if (shot !== current || current.generation != generation) return
            current.timestamp = result.get(CaptureResult.SENSOR_TIMESTAMP)
            if (scene) {
              current.sceneApplied = result.get(CaptureResult.CONTROL_SCENE_MODE)?.let {
                it == CameraMetadata.CONTROL_SCENE_MODE_HDR &&
                  result.get(CaptureResult.CONTROL_MODE) == CameraMetadata.CONTROL_MODE_USE_SCENE_MODE
              }
            }
            log("capture_result", mapOf("sceneRequested" to scene, "sceneApplied" to current.sceneApplied))
            if (current.timestamp == null) fail("JPEG capture has no sensor timestamp") else finishShot(current)
          }
          override fun onCaptureFailed(s: CameraCaptureSession, r: CaptureRequest, failure: CaptureFailure) {
            if (shot === current) fail("JPEG capture failed: ${failure.reason}")
          }
        }, worker)
        worker.postDelayed({ if (shot === current) fail("JPEG capture or save timed out") }, 10000)
      } catch (_: Exception) {
        if (shot != null) fail("Camera2 capture failed") else error("Camera2 capture rejected")
      }
    }
  }

  private fun receive(source: ImageReader, gen: Long) {
    try {
      val image = source.acquireNextImage() ?: return
      try {
        val current = shot
        if (current == null || gen != generation || current.data != null) return
        val buffer = image.planes[0].buffer
        current.data = ByteArray(buffer.remaining()).also { buffer.get(it) }
        current.imageTimestamp = image.timestamp
        finishShot(current)
      } finally { image.close() }
    } catch (e: Exception) { if (!closing && gen == generation) fail("JPEG image failed: ${e.message}") }
  }

  private fun finishShot(current: Shot) {
    val data = current.data ?: return
    val timestamp = current.timestamp ?: return
    if (timestamp != current.imageTimestamp) { fail("JPEG image timestamp mismatch"); return }
    if (data.isEmpty()) { fail("Empty JPEG"); return }
    if (current.writing) return
    current.writing = true
    io.execute {
      var problem: String? = null
      try {
        check(current.file.createNewFile()) { "Destination already exists" }
        try { current.file.outputStream().use { it.write(data) } }
        catch (e: Exception) { current.file.delete(); throw e }
      } catch (_: Exception) { problem = "JPEG write failed" }
      val posted = worker.post {
        if (shot === current && current.generation == generation) {
          shot = null
          if (problem != null) error("JPEG save failed: $problem")
          else callbackHandler.post { listener.onJpegSaved(current.file, current.sceneApplied) }
        } else { current.file.delete() }
      }
      if (!posted) current.file.delete()
    }
  }

  /** Call on lifecycle loss. CLOSED follows the real onClosed if an open was submitted. */
  fun close() { worker.post { if (!finished) closeInternal() } }
  private fun fail(message: String) { error(message); closeInternal() }
  private fun closeDevice(camera: CameraDevice) {
    if (!deviceCloseIssued) { deviceCloseIssued = true; camera.close() }
  }
  private fun closeInternal() {
    if (closing || finished) return
    closing = true; ++generation
    if (shot != null) { shot = null; error("Capture cancelled by camera closure") }
    log("close")
    state(State.CLOSING)
    session?.close(); session = null
    reader?.close(); reader = null
    device?.let { closeDevice(it) }
    if (!submitted) { finish(); return }
    worker.postDelayed({ if (!finished) error("Camera close timed out; reopening blocked until onClosed") }, 5000)
  }
  private fun finish() {
    if (finished) return
    finished = true
    session?.close(); session = null
    reader?.close(); reader = null
    synchronized(lock) { if (lease) { leased = false; lease = false } }
    state(State.CLOSED)
    io.shutdown()
    thread.quitSafely()
  }
}
