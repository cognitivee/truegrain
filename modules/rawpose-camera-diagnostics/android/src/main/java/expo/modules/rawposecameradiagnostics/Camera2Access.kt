package expo.modules.rawposecameradiagnostics

import android.hardware.camera2.CameraManager
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise

/** All entry points run on the main looper. A timeout never releases an owned device. */
internal object Camera2Access {
  private val main = Handler(Looper.getMainLooper())
  private var owner: Camera2PreviewView? = null
  private val waiters = mutableSetOf<Promise>()
  private var cancelAvailability: (() -> Unit)? = null
  var enabled = false
    private set

  fun setEnabled(manager: CameraManager, active: Boolean, previousInput: String?, promise: Promise) {
    cancelAvailability?.invoke()
    if (active) {
      if (owner != null) {
        promise.reject("ERR_CAMERA_BUSY", "Camera2 is still closing", null)
      } else if (previousInput == null) {
        enabled = true
        promise.resolve(null)
      } else {
        awaitAvailable(manager, previousInput, promise)
      }
      return
    }
    enabled = false
    val view = owner
    if (view == null) {
      promise.resolve(null)
      return
    }
    waiters.add(promise)
    view.suspend()
    main.postDelayed({
      if (waiters.remove(promise)) {
        promise.reject("ERR_CAMERA_CLOSE", "Camera2 has not confirmed device closure", null)
      }
    }, 6500)
  }

  private fun awaitAvailable(manager: CameraManager, id: String, promise: Promise) {
    enabled = false
    var settled = false
    lateinit var callback: CameraManager.AvailabilityCallback
    fun finish(available: Boolean) {
      if (settled) return
      settled = true
      cancelAvailability = null
      runCatching { manager.unregisterAvailabilityCallback(callback) }
      if (available) {
        enabled = true
        promise.resolve(null)
      } else {
        promise.reject("ERR_CAMERAX_CLOSE", "CameraX input did not become available for Camera2", null)
      }
    }
    callback = object : CameraManager.AvailabilityCallback() {
      override fun onCameraAvailable(cameraId: String) {
        if (cameraId == id) finish(true)
      }
    }
    cancelAvailability = { finish(false) }
    try {
      manager.registerAvailabilityCallback(callback, main)
      main.postDelayed({ finish(false) }, 6500)
    } catch (_: Exception) {
      finish(false)
    }
  }

  fun claim(view: Camera2PreviewView): Boolean {
    if (!enabled || owner != null) return false
    owner = view
    return true
  }

  fun released(view: Camera2PreviewView) {
    if (owner !== view) return
    owner = null
    waiters.toList().forEach { it.resolve(null) }
    waiters.clear()
  }
}
