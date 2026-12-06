package expo.modules.rawposecameradiagnostics

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.graphics.SurfaceTexture
import android.hardware.camera2.*
import android.media.ImageReader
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
    fun onJpegSaved(file: File, width: Int, height: Int, bytes: Long)
  }
  enum class State { OPENING, PREVIEW_STARTED, CLOSING, CLOSED }
  data class Sizes(val preview: List<Size>, val jpeg: List<Size>)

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
  }

  private val app = context.applicationContext
  private val manager = app.getSystemService(Context.CAMERA_SERVICE) as CameraManager
  private val thread = HandlerThread("RawPoseCamera2").apply { start() }
  private val worker = Handler(thread.looper)
  private val io = Executors.newSingleThreadExecutor()
  private var requestedId = ""
  private fun log(event: String, fields: Map<String, Any?> = emptyMap()) {
    Log.i("RawPoseCamera2", JSONObject(mapOf("event" to event, "id" to requestedId, "generation" to sessionGeneration) + fields).toString())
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
  private class Shot(val file: File, val generation: Long) {
    var timestamp: Long? = null
    var imageTimestamp: Long? = null
    var data: ByteArray? = null
    var width = 0
    var height = 0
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
        val gen = ++generation
        val output = ImageReader.newInstance(jpegSize.width, jpegSize.height, ImageFormat.JPEG, 2)
        reader = output
        output.setOnImageAvailableListener({ receive(it, gen) }, worker)
        state(State.OPENING)
        manager.openCamera(id, object : CameraDevice.StateCallback() {
          override fun onOpened(camera: CameraDevice) {
            device = camera
            log("opened")
            if (closing || gen != generation) closeDevice(camera) else configure(camera, preview, output, gen)
          }
          override fun onDisconnected(camera: CameraDevice) {
            device = camera; error("Camera $id disconnected")
            if (closing) closeDevice(camera) else closeInternal()
          }
          override fun onError(camera: CameraDevice, code: Int) {
            device = camera; error("Camera $id error: $code")
            if (closing) closeDevice(camera) else closeInternal()
          }
          override fun onClosed(camera: CameraDevice) { device = null; finish() }
        }, worker)
        submitted = true
        worker.postDelayed({ if (!closing && session == null && gen == generation) fail("Camera open/configuration timed out") }, 10000)
      } catch (e: Exception) {
        error("Camera $id open failed: ${e.message}")
        if (submitted) closeInternal() else finish()
      }
    }
  }

  private fun configure(camera: CameraDevice, preview: Surface, output: ImageReader, gen: Long) {
    try {
      camera.createCaptureSession(listOf(preview, output.surface), object : CameraCaptureSession.StateCallback() {
        override fun onConfigured(s: CameraCaptureSession) {
          if (closing || gen != generation) { s.close(); return }
          session = s
          log("configured")
          try {
            val request = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW)
            request.addTarget(preview)
            s.setRepeatingRequest(request.build(), null, worker)
            state(State.PREVIEW_STARTED)
          } catch (e: Exception) { fail("Preview start failed: ${e.message}") }
        }
        override fun onConfigureFailed(s: CameraCaptureSession) {
          s.close()
          if (!closing && gen == generation) fail("Session configuration failed")
        }
      }, worker)
    } catch (e: Exception) { fail("Session configuration failed: ${e.message}") }
  }

  /** rotation is Surface.ROTATION_*. Destination must not exist and must be in filesDir or cacheDir. */
  fun capture(destination: File, rotation: Int) {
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
        request.set(CaptureRequest.JPEG_ORIENTATION, orientation)
        log("capture_request", mapOf("jpegOrientation" to orientation))
        active.capture(request.build(), object : CameraCaptureSession.CaptureCallback() {
          override fun onCaptureCompleted(s: CameraCaptureSession, r: CaptureRequest, result: TotalCaptureResult) {
            if (shot !== current || current.generation != generation) return
            current.timestamp = result.get(CaptureResult.SENSOR_TIMESTAMP)
            log("capture_result", mapOf("sensorTimestamp" to current.timestamp, "focalMm" to result.get(CaptureResult.LENS_FOCAL_LENGTH)))
            if (current.timestamp == null) fail("JPEG capture has no sensor timestamp") else finishShot(current)
          }
          override fun onCaptureFailed(s: CameraCaptureSession, r: CaptureRequest, failure: CaptureFailure) {
            if (shot === current) fail("JPEG capture failed: ${failure.reason}")
          }
        }, worker)
        worker.postDelayed({ if (shot === current) fail("JPEG capture or save timed out") }, 10000)
      } catch (e: Exception) {
        if (shot != null) fail("Capture failed: ${e.message}") else error("Capture rejected: ${e.message}")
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
        current.width = image.width; current.height = image.height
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
      } catch (e: Exception) { problem = e.message ?: e.toString() }
      val posted = worker.post {
        if (shot === current && current.generation == generation) {
          shot = null
          if (problem != null) error("JPEG save failed: $problem")
          else callbackHandler.post { listener.onJpegSaved(current.file, current.width, current.height, data.size.toLong()) }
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
