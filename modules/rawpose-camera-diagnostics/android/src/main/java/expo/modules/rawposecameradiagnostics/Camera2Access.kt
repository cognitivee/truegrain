package expo.modules.rawposecameradiagnostics

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise

/** All entry points run on the main looper. A timeout never releases an owned device. */
internal object Camera2Access {
  private val main = Handler(Looper.getMainLooper())
  private var owner: Camera2PreviewView? = null
  private val waiters = mutableSetOf<Promise>()
  var enabled = false
    private set

  fun setEnabled(active: Boolean, promise: Promise) {
    if (active) {
      if (owner != null) {
        promise.reject("ERR_CAMERA_BUSY", "Camera2 is still closing", null)
        return
      }
      enabled = true
      promise.resolve(null)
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
