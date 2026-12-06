package expo.modules.rawposecameradiagnostics

import android.content.Context
import android.graphics.Matrix
import android.graphics.BitmapFactory
import android.media.ExifInterface
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Size
import android.util.Log
import org.json.JSONObject
import android.view.Surface
import android.view.TextureView
import android.view.ViewGroup
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

class Camera2PreviewView(context: Context, appContext: AppContext) : ExpoView(context, appContext), TextureView.SurfaceTextureListener {
  override val shouldUseAndroidLayout = true
  private val onState by EventDispatcher()
  private val onError by EventDispatcher()
  private val onFirstFrame by EventDispatcher()
  private val onAspectRatio by EventDispatcher()
  private val main = Handler(Looper.getMainLooper())
  private val texture = TextureView(context)
  private val executor = Executors.newSingleThreadExecutor()
  private var active = false
  private var cameraId: String? = null
  private var sessionId: String? = null
  private var controller: Camera2JpegController? = null
  private var surface: Surface? = null
  private var sessionTexture: SurfaceTexture? = null
  private var retainedTexture: SurfaceTexture? = null
  private var previewSize: Size? = null
  private var sensor = 0
  private var front = false
  private var firstFrame = false
  private var previewStarted = false
  private var closing = false
  private var blocked = false
  private var loading = false
  private var generation = 0
  private var pending: Promise? = null
  private var destroyed = false
  private var resumed = false
  private var lifecycle: Lifecycle? = null
  private val lifecycleObserver = LifecycleEventObserver { owner, _ ->
    resumed = owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
    if (resumed) reconcile() else stop()
  }
  private var transformedRotation: Int? = null

  init {
    texture.surfaceTextureListener = this
    addView(texture, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
  }
  fun setActive(value: Boolean) { if (active != value) { active = value; blocked = false; if (!value) stop() } }
  fun setCameraId(value: String?) { if (cameraId != value) { cameraId = value; blocked = false; stop() } }
  fun update() { reconcile() }
  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    lifecycle = (appContext.currentActivity as? LifecycleOwner)?.lifecycle
    lifecycle?.addObserver(lifecycleObserver)
    resumed = lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) == true
    reconcile()
  }
  override fun onDetachedFromWindow() {
    lifecycle?.removeObserver(lifecycleObserver)
    lifecycle = null
    resumed = false; stop()
    super.onDetachedFromWindow()
  }
  fun destroy() {
    lifecycle?.removeObserver(lifecycleObserver)
    lifecycle = null
    resumed = false; destroyed = true; stop(); executor.shutdown()
  }
  private fun wanted() = !destroyed && isAttachedToWindow && resumed && active && !cameraId.isNullOrBlank() && texture.isAvailable && BuildConfig.RAWPOSE_CAMERA2_EXPERIMENT && RawPoseCameraDiagnosticsModule.backend("") == "camera2"
  private fun reconcile() {
    if (active && !BuildConfig.RAWPOSE_CAMERA2_EXPERIMENT && !blocked) {
      blocked = true
      onError(mapOf("cameraId" to (cameraId ?: ""), "message" to "Camera2 experiment is disabled"))
    }
    if (!wanted() || (controller != null && sessionId != cameraId)) { stop(); return }
    if (controller != null || loading || closing || blocked) return
    val id = cameraId ?: return
    val currentTexture = texture.surfaceTexture ?: return
    val token = ++generation
    Log.i("RawPoseCamera2", JSONObject(mapOf("event" to "requested", "id" to id, "generation" to token)).toString())
    loading = true
    main.postDelayed({
      if (loading && generation == token) {
        generation++; loading = false; blocked = true
        onError(mapOf("cameraId" to id, "message" to "Camera size lookup timed out"))
      }
    }, 10000)
    executor.execute {
      try {
        val sizes = Camera2JpegController.supportedSizes(context, id)
        val conventional = sizes.jpeg.filter { kotlin.math.abs(it.width.toDouble() / it.height - 4.0 / 3.0) < 0.02 }
        val jpegChoices = conventional.ifEmpty { sizes.jpeg }
        val jpeg = jpegChoices.filter { it.width.toLong() * it.height <= 13_000_000L }
          .maxByOrNull { it.width.toLong() * it.height }
          ?: jpegChoices.minByOrNull { it.width.toLong() * it.height } ?: error("No JPEG size advertised for camera $id")
        val compatible = sizes.preview.filter { kotlin.math.abs(it.width.toDouble() / it.height - jpeg.width.toDouble() / jpeg.height) < 0.01 }
        check(compatible.isNotEmpty()) { "No preview size matches JPEG aspect for camera $id" }
        val preview = compatible.filter { it.width.toLong() * it.height <= 1920L * 1080 }
          .maxByOrNull { it.width.toLong() * it.height }
          ?: compatible.minByOrNull { it.width.toLong() * it.height } ?: error("No preview size advertised for camera $id")
        val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val c = manager.getCameraCharacteristics(id)
        val orientation = c.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: error("Missing sensor orientation")
        val facing = c.get(CameraCharacteristics.LENS_FACING) ?: error("Missing lens facing")
        main.post {
          if (token != generation || !wanted() || cameraId != id || texture.surfaceTexture !== currentTexture) return@post
          loading = false
          currentTexture.setDefaultBufferSize(preview.width, preview.height)
          previewSize = preview; sensor = orientation; front = facing == CameraCharacteristics.LENS_FACING_FRONT
          val displayDegrees = when (display?.rotation) { Surface.ROTATION_90 -> 90; Surface.ROTATION_180 -> 180; Surface.ROTATION_270 -> 270; else -> 0 }
          val rotated = (orientation + displayDegrees) % 180 != 0
          onAspectRatio(mapOf("cameraId" to id, "aspectRatio" to (if (rotated) jpeg.height.toDouble() / jpeg.width else jpeg.width.toDouble() / jpeg.height)))
          Log.i("RawPoseCamera2", JSONObject(mapOf("event" to "sizes", "id" to id, "generation" to token,
            "sensorOrientation" to orientation, "displayRotation" to (display?.rotation ?: Surface.ROTATION_0),
            "front" to front, "preview" to preview.toString(), "jpeg" to jpeg.toString())).toString())
          transform()
          val output = Surface(currentTexture)
          surface = output; sessionTexture = currentTexture; sessionId = id; closing = false; firstFrame = false; previewStarted = false
          val instance = Camera2JpegController(context, main, object : Camera2JpegController.Listener {
            override fun onState(state: Camera2JpegController.State) {
              Log.i("RawPoseCamera2", JSONObject(mapOf("event" to state.name.lowercase(), "id" to id, "generation" to token)).toString())
              this@Camera2PreviewView.onState(mapOf("cameraId" to id, "state" to state.name.lowercase()))
              if (state == Camera2JpegController.State.PREVIEW_STARTED && !closing) {
                previewStarted = true
                main.postDelayed({
                  if (generation == token && previewStarted && !firstFrame && !closing) {
                    blocked = true
                    this@Camera2PreviewView.onError(mapOf("cameraId" to id, "message" to "First frame timed out"))
                    stop()
                  }
                }, 10000)
              }
              if (state == Camera2JpegController.State.CLOSING) { closing = true; firstFrame = false; previewStarted = false }
              if (state == Camera2JpegController.State.CLOSED) {
                surface?.release(); surface = null
                retainedTexture?.release(); retainedTexture = null
                sessionTexture = null
                controller = null; sessionId = null; closing = false; firstFrame = false; previewStarted = false
                reconcile()
              }
            }
            override fun onError(message: String) {
              Log.e("RawPoseCamera2", JSONObject(mapOf("event" to "error", "id" to id, "generation" to token, "message" to message)).toString())
              blocked = true; rejectPending(message)
              this@Camera2PreviewView.onError(mapOf("cameraId" to id, "message" to message))
            }
            override fun onJpegSaved(file: File, width: Int, height: Int, bytes: Long) {
              val promise = pending
              if (promise == null) { file.delete(); return }
              pending = null
              try {
                val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(file.absolutePath, options)
                check(options.outWidth > 0 && options.outHeight > 0) { "Invalid JPEG dimensions" }
                val orientation = ExifInterface(file.absolutePath).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
                Log.i("RawPoseCamera2", JSONObject(mapOf("event" to "cache_jpeg_saved", "id" to id, "generation" to token, "width" to options.outWidth, "height" to options.outHeight, "bytes" to bytes, "exifOrientation" to orientation)).toString())
                val rotated = orientation in listOf(ExifInterface.ORIENTATION_ROTATE_90, ExifInterface.ORIENTATION_ROTATE_270, ExifInterface.ORIENTATION_TRANSPOSE, ExifInterface.ORIENTATION_TRANSVERSE)
                promise.resolve(mapOf("uri" to Uri.fromFile(file).toString(), "width" to (if (rotated) options.outHeight else options.outWidth), "height" to (if (rotated) options.outWidth else options.outHeight), "bytes" to bytes, "cameraId" to id))
              } catch (e: Exception) {
                file.delete()
                promise.reject("ERR_CAMERA2", "Could not read captured JPEG: ${e.message}", e)
              }
            }
          }, token)
          controller = instance
          instance.open(id, output, preview, jpeg)
        }
      } catch (e: Exception) {
        main.post {
          if (token == generation) {
            loading = false; blocked = true
            Log.e("RawPoseCamera2", JSONObject(mapOf("event" to "error", "id" to id, "generation" to token, "message" to (e.message ?: "Camera setup failed"))).toString())
            onError(mapOf("cameraId" to id, "message" to (e.message ?: "Camera setup failed")))
          }
        }
      }
    }
  }
  private fun stop() {
    generation++; loading = false; firstFrame = false; previewStarted = false
    rejectPending("Camera session closing")
    controller?.let { if (!closing) { closing = true; it.close() } }
  }
  private fun rejectPending(message: String) { pending?.reject("ERR_CAMERA2", message, null); pending = null }
  fun capture(promise: Promise) {
    val current = controller
    if (!wanted() || blocked || closing || !firstFrame || current == null || pending != null) {
      promise.reject("ERR_CAMERA2", "Capture requires an active session with a first frame and no capture in flight", null); return
    }
    pending = promise
    current.capture(File(context.cacheDir, "rawpose-camera2-${UUID.randomUUID()}.jpg"), display?.rotation ?: Surface.ROTATION_0)
  }
  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) { reconcile() }
  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) { transform() }
  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
    stop()
    if (controller != null && sessionTexture === surface) { retainedTexture = surface; return false }
    return true
  }
  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {
    if (transformedRotation != display?.rotation) transform()
    if (previewStarted && !closing && !firstFrame && wanted() && surface === texture.surfaceTexture) {
      firstFrame = true
      Log.i("RawPoseCamera2", JSONObject(mapOf("event" to "first_frame", "id" to (sessionId ?: ""), "generation" to generation)).toString())
      onFirstFrame(mapOf("cameraId" to (sessionId ?: return)))
    }
  }
  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) { super.onSizeChanged(w, h, oldw, oldh); transform() }
  private fun transform() {
    val size = previewSize ?: return
    val w = texture.width.toFloat(); val h = texture.height.toFloat()
    if (w <= 0 || h <= 0) return
    val degrees = when (display?.rotation) { Surface.ROTATION_90 -> 90; Surface.ROTATION_180 -> 180; Surface.ROTATION_270 -> 270; else -> 0 }
    transformedRotation = display?.rotation
    // The camera producer supplies sensor orientation; do not apply it twice.
    val src = floatArrayOf(0f, 0f, w, 0f, w, h, 0f, h)
    val dst = PreviewGeometry.corners(w.toInt(), h.toInt(), size.width, size.height, sensor, degrees, front)
    texture.setTransform(Matrix().apply { setPolyToPoly(src, 0, dst, 0, 4) })
  }
}
