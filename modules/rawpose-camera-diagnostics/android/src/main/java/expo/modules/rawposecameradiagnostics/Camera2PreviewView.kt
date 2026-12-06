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
import kotlin.math.max

class Camera2PreviewView(context: Context, appContext: AppContext) : ExpoView(context, appContext), TextureView.SurfaceTextureListener {
  override val shouldUseAndroidLayout = true
  private val onState by EventDispatcher()
  private val onError by EventDispatcher()
  private val onFirstFrame by EventDispatcher()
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
        val preview = sizes.preview.filter { it.width.toLong() * it.height <= 1920L * 1080 }.maxByOrNull { it.width.toLong() * it.height }
          ?: sizes.preview.minByOrNull { it.width.toLong() * it.height } ?: error("No preview size")
        val jpeg = sizes.jpeg.filter { it.width.toLong() * it.height <= 12_000_000L }.maxByOrNull { it.width.toLong() * it.height }
          ?: sizes.jpeg.minByOrNull { it.width.toLong() * it.height } ?: error("No JPEG size")
        val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val c = manager.getCameraCharacteristics(id)
        val orientation = c.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: error("Missing sensor orientation")
        val facing = c.get(CameraCharacteristics.LENS_FACING) ?: error("Missing lens facing")
        main.post {
          if (token != generation || !wanted() || cameraId != id || texture.surfaceTexture !== currentTexture) return@post
          loading = false
          currentTexture.setDefaultBufferSize(preview.width, preview.height)
          previewSize = preview; sensor = orientation; front = facing == CameraCharacteristics.LENS_FACING_FRONT
          transform()
          val output = Surface(currentTexture)
          surface = output; sessionTexture = currentTexture; sessionId = id; closing = false; firstFrame = false; previewStarted = false
          val instance = Camera2JpegController(context, main, object : Camera2JpegController.Listener {
            override fun onState(state: Camera2JpegController.State) {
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
                val rotated = orientation in listOf(ExifInterface.ORIENTATION_ROTATE_90, ExifInterface.ORIENTATION_ROTATE_270, ExifInterface.ORIENTATION_TRANSPOSE, ExifInterface.ORIENTATION_TRANSVERSE)
                promise.resolve(mapOf("uri" to Uri.fromFile(file).toString(), "width" to (if (rotated) options.outHeight else options.outWidth), "height" to (if (rotated) options.outWidth else options.outHeight), "bytes" to bytes, "cameraId" to id))
              } catch (e: Exception) {
                file.delete()
                promise.reject("ERR_CAMERA2", "Could not read captured JPEG: ${e.message}", e)
              }
            }
          })
          controller = instance
          instance.open(id, output, preview, jpeg)
        }
      } catch (e: Exception) {
        main.post {
          if (token == generation) {
            loading = false; blocked = true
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
    val rotation = (sensor + (if (front) degrees else -degrees) + 360) % 360
    val rw = if (rotation % 180 == 0) size.width.toFloat() else size.height.toFloat()
    val rh = if (rotation % 180 == 0) size.height.toFloat() else size.width.toFloat()
    val scale = max(w / rw, h / rh)
    val src = floatArrayOf(0f, 0f, w, 0f, w, h, 0f, h)
    val dst = FloatArray(8)
    for (i in 0..3) {
      val x = (src[i * 2] / w - .5f) * size.width
      val y = (src[i * 2 + 1] / h - .5f) * size.height
      val (rx, ry) = when (rotation) { 90 -> -y to x; 180 -> -x to -y; 270 -> y to -x; else -> x to y }
      dst[i * 2] = w / 2 + (if (front) -rx else rx) * scale
      dst[i * 2 + 1] = h / 2 + ry * scale
    }
    texture.setTransform(Matrix().apply { setPolyToPoly(src, 0, dst, 0, 4) })
  }
}
