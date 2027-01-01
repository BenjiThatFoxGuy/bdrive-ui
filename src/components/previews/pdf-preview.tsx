import { memo, type SyntheticEvent } from "react";
import { PDFJS_VIEWER_URL } from "@/utils/pdfjs";

type PDFViewerWindow = Window & {
  PDFViewerApplication?: {
    initializedPromise: Promise<void>;
    open: (args: { url: string }) => Promise<void>;
  };
};

const PDFEmbedPreview = ({ assetUrl }: { assetUrl: string }) => {
  // Not `?file=`: the stock viewer rejects other origins there, which an rclone proxy URL is.
  const openFile = async (event: SyntheticEvent<HTMLIFrameElement>) => {
    const app = (event.currentTarget.contentWindow as PDFViewerWindow | null)?.PDFViewerApplication;
    if (!app) {
      return;
    }
    await app.initializedPromise;
    // The viewer shows its own error message when a document fails to load.
    await app.open({ url: assetUrl }).catch(() => {});
  };

  return (
    <iframe
      key={assetUrl}
      title="PdfView"
      className="relative border-none z-50 size-full"
      src={PDFJS_VIEWER_URL}
      onLoad={openFile}
      allowFullScreen
    />
  );
};

export default memo(PDFEmbedPreview);
