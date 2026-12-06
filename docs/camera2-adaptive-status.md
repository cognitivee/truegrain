# Camera2 adaptive branch status

This branch is work in progress and is not a release-ready 0.5.0 integration.
It starts discovery on entry, prefers a public rear camera when available and
keeps the selected ID on return from review. Discovery only queries metadata;
an advertised camera is not proven usable until it opens and produces frames.
The preview is fitted to the selected JPEG aspect and the grid and reference
share its bounds. Matching stream aspects do not prove matching sensor crops.

The remaining work includes adaptive lens grouping and labels, native focus,
exposure and flash controls, RAW+DNG capture and export, integration with the
main camera controls, and comprehensive permission, lifecycle and recovery
tests. Normal VisionCamera remains available through the existing process-wide
backend choice. Camera2 capture failures do not choose a different ID.

Hardware verification is pending: test complete JPEG field of view against the
preview and reference on front and rear cameras, rotation and mirroring, sensor
crop differences, failed and busy cameras, permission changes, backgrounding,
review return, and gallery export independently of cache capture. Juan's 0.4.3
Edge60 results are regression evidence only; they do not validate this branch or
other devices. Earlier DNG probe results do not validate DNG in this branch.
