export const PDFJS_VERSION = "6.5.438";

// Versioned path: bdrive serves every file but index.html as immutable for a year.
// The empty `file` stops the viewer from loading its sample document.
export const PDFJS_VIEWER_URL = `/pdfjs/${PDFJS_VERSION}/web/viewer.html?file=`;
