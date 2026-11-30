/**
 * Reports the active file-browser view from inside the library's Redux
 * provider. Thumbnail URLs are only derived and loaded for grid view, so the
 * browser needs to know which mode is active before the file list is mapped.
 */

import { useEffect, useRef } from "react";
import { FileViewMode, selectFileViewConfig, useParamSelector } from "@tw-material/file-browser";

export function FileViewModeObserver({
  onGridModeChange,
}: {
  onGridModeChange: (isGrid: boolean) => void;
}) {
  // useParamSelector lets us read the FileBrowser's own store without
  // reaching into react-redux directly.
  const mode = useParamSelector(
    (selector: typeof selectFileViewConfig) => selector,
    selectFileViewConfig,
  ).mode;

  // FileBrowser applies the default view action in its own mount effect, so
  // the first render here can still show the library's built-in grid default.
  // The caller seeds its state from the persisted view; skip that first value
  // and only report real changes.
  const didMount = useRef(false);
  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    onGridModeChange(mode === FileViewMode.Grid);
  }, [mode, onGridModeChange]);

  return null;
}
