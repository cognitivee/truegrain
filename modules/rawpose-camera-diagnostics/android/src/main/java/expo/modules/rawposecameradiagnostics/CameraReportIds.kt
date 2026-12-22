package expo.modules.rawposecameradiagnostics

/** Stable within one export, including parents referencing the same physical camera. */
internal class CameraReportIds {
  private val aliases = linkedMapOf<String, String>()
  private val numeric = Regex("[0-9]{1,12}")

  fun export(id: String): String =
    if (numeric.matches(id)) id else aliases.getOrPut(id) { "camera-${aliases.size + 1}" }
}
