package expo.modules.rawposecameradiagnostics;

/** Geometry after TextureView applies the camera producer's sensor transform. */
public final class PreviewGeometry {
  private PreviewGeometry() {}
  public static float[] corners(int width, int height, int bufferWidth, int bufferHeight,
                                int sensor, int display, boolean front) {
    if (width <= 0 || height <= 0 || bufferWidth <= 0 || bufferHeight <= 0 ||
        sensor % 90 != 0 || display % 90 != 0 || sensor < 0 || sensor >= 360 || display < 0 || display >= 360)
      throw new IllegalArgumentException("Invalid preview geometry");
    int rotation = front ? display : (360 - display) % 360;
    float bw = sensor % 180 == 0 ? bufferWidth : bufferHeight;
    float bh = sensor % 180 == 0 ? bufferHeight : bufferWidth;
    float rw = rotation % 180 == 0 ? bw : bh;
    float rh = rotation % 180 == 0 ? bh : bw;
    float scale = Math.max(width / rw, height / rh);
    float[] result = new float[8];
    for (int i = 0; i < 4; i++) {
      float x = (i == 1 || i == 2 ? .5f : -.5f) * bw;
      float y = (i >= 2 ? .5f : -.5f) * bh;
      float rx, ry;
      switch (rotation) {
        case 90: rx = -y; ry = x; break;
        case 180: rx = -x; ry = -y; break;
        case 270: rx = y; ry = -x; break;
        default: rx = x; ry = y;
      }
      result[2 * i] = width / 2f + (front ? -rx : rx) * scale;
      result[2 * i + 1] = height / 2f + ry * scale;
    }
    return result;
  }
}
