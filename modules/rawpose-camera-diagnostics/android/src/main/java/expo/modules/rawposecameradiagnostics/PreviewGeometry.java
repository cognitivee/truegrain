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

  /** Invert the displayed quadrilateral, then undo the producer's sensor rotation. */
  public static float[] sensorPoint(float[] corners, float x, float y, int sensor) {
    float ux = corners[2] - corners[0], uy = corners[3] - corners[1];
    float vx = corners[6] - corners[0], vy = corners[7] - corners[1];
    float determinant = ux * vy - uy * vx;
    if (determinant == 0) throw new IllegalArgumentException("Empty preview");
    float dx = x - corners[0], dy = y - corners[1];
    float u = clamp((dx * vy - dy * vx) / determinant);
    float v = clamp((ux * dy - uy * dx) / determinant);
    switch (sensor) {
      case 90: return new float[] {v, 1 - u};
      case 180: return new float[] {1 - u, 1 - v};
      case 270: return new float[] {1 - v, u};
      default: return new float[] {u, v};
    }
  }

  private static float clamp(float coordinate) {
    return Math.max(0, Math.min(1, coordinate));
  }
}
