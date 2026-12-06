import expo.modules.rawposecameradiagnostics.PreviewGeometry;

public class PreviewGeometryTest {
  static void near(float a, float b) { if (Math.abs(a-b) > 0.01f) throw new AssertionError(a+" != "+b); }
  public static void main(String[] args) {
    for (int sensor = 0; sensor < 360; sensor += 90)
      for (int display = 0; display < 360; display += 90)
        for (boolean front : new boolean[]{false, true})
          for (int[] view : new int[][]{{1080,1920},{1920,1080}}) {
            float[] p = PreviewGeometry.corners(view[0], view[1], 1440, 1080, sensor, display, front);
            float minX = Float.POSITIVE_INFINITY, maxX = Float.NEGATIVE_INFINITY, minY = minX, maxY = maxX;
            for (int i = 0; i < 4; i++) { minX = Math.min(minX,p[2*i]); maxX = Math.max(maxX,p[2*i]); minY = Math.min(minY,p[2*i+1]); maxY = Math.max(maxY,p[2*i+1]); }
            near(minX+maxX, view[0]); near(minY+maxY, view[1]);
            if (maxX-minX > view[0]+0.01 || maxY-minY > view[1]+0.01) throw new AssertionError("cropped");
            if (Math.abs(maxX-minX-view[0]) > 0.01 && Math.abs(maxY-minY-view[1]) > 0.01) throw new AssertionError("not fitted");
            float edgeX = p[2]-p[0], edgeY = p[3]-p[1];
            int rotation = front ? display : (360-display)%360;
            if (rotation == 0 || rotation == 180) near(edgeY, 0); else near(edgeX, 0);
            if (rotation == 0 && ((edgeX > 0) == front)) throw new AssertionError("rotation 0");
            if (rotation == 180 && ((edgeX < 0) == front)) throw new AssertionError("rotation 180");
            if (rotation == 90 && edgeY <= 0) throw new AssertionError("rotation 90");
            if (rotation == 270 && edgeY >= 0) throw new AssertionError("rotation 270");
            float cross = edgeX*(p[7]-p[1])-edgeY*(p[6]-p[0]);
            if ((cross < 0) != front) throw new AssertionError("mirror");
            float expectedAspect = ((sensor + display) % 180 == 0) ? 4f/3f : 3f/4f;
            near((maxX-minX)/(maxY-minY), expectedAspect);
          }
  }
}
