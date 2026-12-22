package expo.modules.rawposecameradiagnostics

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.ExifInterface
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
  private var requestKey = 0
  private var jpegWidth = 0
  private var jpegHeight = 0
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
    if (resumed) reconcile() else suspend()
  }
  private var transformedRotation: Int? = null

  init {
    texture.surfaceTextureListener = this
    addView(texture, LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
  }

  fun setActive(value: Boolean) {
    if (active == value) return
    active = value
    if (!active) suspend()
  }
  fun setCameraId(id: String?) { cameraId = id }
  fun setJpegWidth(width: Int) { jpegWidth = width }
  fun setJpegHeight(height: Int) { jpegHeight = height }
  fun setRequestKey(key: Int) {
    if (requestKey == key) return
    requestKey = key
    blocked = false
    suspend()
  }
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
    resumed = false
    suspend()
    super.onDetachedFromWindow()
  }

  fun destroy() {
    destroyed = true
    lifecycle?.removeObserver(lifecycleObserver)
    lifecycle = null
    suspend()
    executor.shutdown()
  }

  private fun wanted() =
    !destroyed && isAttachedToWindow && resumed && active && texture.isAvailable && Camera2Access.enabled

  private fun reconcile() {
    if (!wanted() || controller != null || loading || closing || blocked) return
    val id = cameraId ?: return
    val key = requestKey
    val width = jpegWidth
    val height = jpegHeight
    val currentTexture = texture.surfaceTexture ?: return
    val token = ++generation
    loading = true
    main.postDelayed({
      if (loading && generation == token) fail(id, key, "Camera stream lookup timed out")
    }, 8000)

    executor.execute {
      val result = runCatching {
        check(Camera2Inventory.allows(id)) { "Camera was not found by discovery" }
        Camera2JpegController.streams(context, id, width, height)
      }
      main.post {
        loading = false
        if (token != generation || !wanted() || texture.surfaceTexture !== currentTexture) {
          reconcile()
          return@post
        }
        val streams = result.getOrElse {
          fail(id, key, "No compatible preview and JPEG stream")
          return@post
        }
        if (!Camera2Access.claim(this)) {
          fail(id, key, "Another Camera2 session is closing")
          return@post
        }
        var submitted = false
        try {
          currentTexture.setDefaultBufferSize(streams.preview.width, streams.preview.height)
          previewSize = streams.preview
          sensor = streams.sensor
          front = streams.front
          val degrees = displayDegrees()
          val rotated = (sensor + degrees) % 180 != 0
          val aspect = if (rotated) streams.jpeg.height.toDouble() / streams.jpeg.width
            else streams.jpeg.width.toDouble() / streams.jpeg.height
          onAspectRatio(payload(id, key) + ("aspectRatio" to aspect))
          transform()
          val output = Surface(currentTexture)
          surface = output
          sessionTexture = currentTexture
          val instance = Camera2JpegController(context, main, listener(id, key, token), token)
          controller = instance
          instance.open(id, output, streams.preview, streams.jpeg)
          submitted = true
        } catch (_: Exception) {
          fail(id, key, "Camera2 could not start")
        } finally {
          if (!submitted) releaseSurface()
        }
      }
    }
  }

  private fun listener(id: String, key: Int, token: Int) = object : Camera2JpegController.Listener {
    override fun onState(state: Camera2JpegController.State) {
      if (state == Camera2JpegController.State.CLOSED) {
        releaseSurface()
        reconcile()
        return
      }
      if (generation != token || closing) return
      onState(payload(id, key) + ("state" to state.name.lowercase()))
      if (state == Camera2JpegController.State.PREVIEW_STARTED) {
        previewStarted = true
        main.postDelayed({
          if (generation == token && previewStarted && !firstFrame) fail(id, key, "Camera2 first frame timed out")
        }, 8000)
      }
    }

    override fun onError(message: String) {
      if (generation == token && !closing) fail(id, key, message)
    }

    override fun onJpegSaved(file: File, sceneApplied: Boolean?) {
      val promise = pending
      if (promise == null || generation != token || closing) {
        file.delete()
        return
      }
      pending = null
      try {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, options)
        check(options.outWidth > 0 && options.outHeight > 0)
        val orientation = ExifInterface(file.absolutePath).getAttributeInt(
          ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL
        )
        val rotated = orientation in 5..8
        val mirrored = orientation in listOf(2, 4, 5, 7)
        promise.resolve(mapOf(
          "uri" to Uri.fromFile(file).toString(),
          "width" to (if (rotated) options.outHeight else options.outWidth),
          "height" to (if (rotated) options.outWidth else options.outHeight),
          "mirrored" to mirrored,
          "capturedAt" to System.currentTimeMillis().toDouble(),
          "sceneApplied" to sceneApplied
        ))
      } catch (_: Exception) {
        file.delete()
        promise.reject("ERR_CAMERA2_JPEG", "Camera2 returned an unreadable JPEG", null)
      }
    }
  }

  private fun payload(id: String, key: Int) = mapOf("cameraId" to id, "requestKey" to key)

  private fun fail(id: String, key: Int, message: String) {
    blocked = true
    pending?.reject("ERR_CAMERA2", message, null)
    pending = null
    onError(payload(id, key) + ("message" to message))
    suspend()
  }

  private fun releaseSurface() {
    surface?.release()
    surface = null
    retainedTexture?.release()
    retainedTexture = null
    sessionTexture = null
    controller = null
    closing = false
    firstFrame = false
    previewStarted = false
    Camera2Access.released(this)
  }

  fun suspend() {
    generation++
    firstFrame = false
    previewStarted = false
    pending?.reject("ERR_CAMERA2_STOPPED", "Camera2 session closed", null)
    pending = null
    controller?.let {
      if (!closing) {
        closing = true
        it.close()
      }
    }
  }

  fun capture(flash: String, hdr: Boolean, promise: Promise) {
    val current = controller
    if (!wanted() || blocked || closing || !firstFrame || current == null || pending != null) {
      promise.reject("ERR_CAMERA2_JPEG", "Wait for the Camera2 preview", null)
      return
    }
    pending = promise
    current.capture(
      File(context.cacheDir, "rawpose-camera2-${UUID.randomUUID()}.jpg"),
      display?.rotation ?: Surface.ROTATION_0,
      flash, hdr
    )
  }

  fun controls(zoom: Double, exposure: Int, torch: Boolean, aeLocked: Boolean, afLocked: Boolean) {
    if (!closing) controller?.controls(zoom, exposure, torch, aeLocked, afLocked)
  }

  fun focus(x: Double, y: Double) {
    val size = previewSize ?: return
    val w = texture.width
    val h = texture.height
    if (!firstFrame || closing || w < 1 || h < 1 || !x.isFinite() || !y.isFinite()) return
    val corners = PreviewGeometry.corners(w, h, size.width, size.height, sensor, displayDegrees(), front)
    val point = PreviewGeometry.sensorPoint(corners, x.toFloat(), y.toFloat(), sensor)
    controller?.focus(point[0], point[1])
  }

  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) { reconcile() }
  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) { transform() }
  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
    suspend()
    if (controller != null && sessionTexture === surface) {
      retainedTexture = surface
      return false
    }
    return true
  }

  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {
    if (transformedRotation != display?.rotation) transform()
    if (previewStarted && !closing && !firstFrame && wanted() && surface === sessionTexture) {
      val id = cameraId ?: return
      firstFrame = true
      Log.i("RawPoseCamera2", JSONObject(mapOf(
        "event" to "first_frame", "generation" to generation,
        "id" to id.takeIf { it.matches(Regex("[0-9]{1,12}")) }
      )).toString())
      onFirstFrame(payload(id, requestKey))
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    transform()
  }

  private fun displayDegrees() = when (display?.rotation) {
    Surface.ROTATION_90 -> 90
    Surface.ROTATION_180 -> 180
    Surface.ROTATION_270 -> 270
    else -> 0
  }

  private fun transform() {
    val size = previewSize ?: return
    val w = texture.width.toFloat()
    val h = texture.height.toFloat()
    if (w <= 0 || h <= 0) return
    transformedRotation = display?.rotation
    val src = floatArrayOf(0f, 0f, w, 0f, w, h, 0f, h)
    val dst = PreviewGeometry.corners(w.toInt(), h.toInt(), size.width, size.height, sensor, displayDegrees(), front)
    texture.setTransform(Matrix().apply { setPolyToPoly(src, 0, dst, 0, 4) })
  }
}
