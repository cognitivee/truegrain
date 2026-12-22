package expo.modules.rawposecameradiagnostics

import org.junit.Assert.assertEquals
import org.junit.Test

class CameraReportIdsTest {
  @Test fun preservesConventionalIdsAndAliasesVendorIdsConsistently() {
    val ids = CameraReportIds()
    assertEquals("0", ids.export("0"))
    assertEquals("1", ids.export("1"))
    assertEquals("camera-1", ids.export("vendor:aux-serial"))
    assertEquals("camera-2", ids.export("camera-1"))
    assertEquals("camera-1", ids.export("vendor:aux-serial"))
  }

  @Test fun aliasingRestartsForEachReport() {
    assertEquals("camera-1", CameraReportIds().export("abc"))
    assertEquals("camera-1", CameraReportIds().export("1234567890123"))
  }
}
