package expo.modules.rawposecameradiagnostics;

import org.junit.Test;

import static org.junit.Assert.assertArrayEquals;

public final class PreviewGeometryTest {
  @Test public void croppedViewportCenterMapsToSensorCenter() {
    float[] view = PreviewGeometry.corners(720, 700, 1920, 1080, 90, 0, false);
    assertArrayEquals(new float[] {0.5f, 0.5f}, PreviewGeometry.sensorPoint(view, 360, 350, 90), 0.0001f);
  }

  @Test public void inverseAccountsForDisplayRotationAndFrontMirroring() {
    for (int display : new int[] {0, 90, 180, 270}) {
      float[] view = PreviewGeometry.corners(720, 700, 1920, 1080, 90, display, true);
      assertArrayEquals(new float[] {0f, 1f}, PreviewGeometry.sensorPoint(view, view[0], view[1], 90), 0.0001f);
      assertArrayEquals(new float[] {1f, 0f}, PreviewGeometry.sensorPoint(view, view[4], view[5], 90), 0.0001f);
    }
  }
}
