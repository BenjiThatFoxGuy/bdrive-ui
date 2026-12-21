import type { Session } from "@/types";
import { partial } from "filesize";
import { createDownloadQueue } from "./download-queue";
import type { DownloadQueueSnapshot } from "./download-queue";
import { useSettingsStore } from "./stores/settings";

export const navigateToExternalUrl = (url: string, shouldOpenNewTab = true) => {
  if (shouldOpenNewTab) {
    window.open(url, "_blank");
  } else {
    window.location.href = url;
  }
};

const triggerDownload = (url: string, name = "") => {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
};

// Browsers cancel an in-flight navigation as soon as another one starts, so
// firing url after url via location.href only ever downloads the last one.
// Triggering each through its own <a download> click avoids that, but most
// browsers still silently drop downloads fired back-to-back, so they're
// staggered. Note: Firefox and Safari both treat anything past the first as
// an "automatic" download and silently block it until the user grants the
// site one-time permission to download multiple files - that's a browser
// security policy we can't bypass from the page.
export const downloadFiles = (
  urls: string[],
  delayMs = 300,
  onChange?: (snapshot: DownloadQueueSnapshot) => void,
) => createDownloadQueue(urls, triggerDownload, delayMs, onChange);

// The server streams a zip archive as it builds it, but fetch() can only hand
// us the finished bytes — buffering a folder-sized download in tab memory, and
// losing the filename the server picked. Submitting a form instead lets the
// browser write the response straight to disk and honour Content-Disposition.
//
// The catch is that a form submission reports nothing back. An attachment
// response never navigates the target iframe, so its load event stays quiet;
// an error response renders as a document and fires it. That inversion is the
// only signal available, so it's what failure is built on.
const submitZipForm = (action: string, ids: string[]) =>
  new Promise<void>((resolve, reject) => {
    const name = `zip-download-${Math.random().toString(36).slice(2)}`;

    const iframe = document.createElement("iframe");
    iframe.name = name;
    iframe.style.display = "none";

    const form = document.createElement("form");
    form.method = "POST";
    form.action = action;
    form.target = name;
    form.enctype = "application/x-www-form-urlencoded";
    form.style.display = "none";

    for (const id of ids) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "ids";
      input.value = id;
      form.appendChild(input);
    }

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      iframe.remove();
      form.remove();
    };

    iframe.onload = () => {
      if (settled) {
        return;
      }
      // A fresh iframe fires load once for its own about:blank before the form
      // has navigated anywhere. Only an iframe holding a real document is
      // reporting on the request.
      let message = "";
      try {
        const doc = iframe.contentDocument;
        if (!doc || doc.location.href === "about:blank") {
          return;
        }
        message = doc.body?.textContent?.trim() ?? "";
      } catch {
        // Cross-origin, so not our error document either.
        return;
      }
      if (!message) {
        return;
      }

      settled = true;
      cleanup();
      let detail = message;
      try {
        detail = JSON.parse(message).message || message;
      } catch {
        // Not JSON — fall back to whatever the body said.
      }
      reject(new Error(detail));
    };

    // Nothing was rendered, so the response was an attachment and the browser
    // is downloading it.
    const timer = window.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve();
    }, 3000);

    document.body.appendChild(iframe);
    document.body.appendChild(form);
    form.submit();
  });

export const downloadFilesAsZip = (ids: string[]) => submitZipForm("/api/files/zip", ids);

export const downloadSharedFilesAsZip = (shareId: string, ids: string[], token = "") => {
  const url = `/api/shares/${encodeURIComponent(shareId)}/zip`;
  const withToken = token ? `${url}?shareToken=${encodeURIComponent(token)}` : url;
  // A password-protected share answers with 401 and WWW-Authenticate, which
  // makes the browser put up its own prompt — a form submission can't carry the
  // Authorization header itself.
  return submitZipForm(withToken, ids);
};

export const chainLinks = (path: string) => {
  let pathsoFar = "/";
  const chains = [["My Drive", pathsoFar]] as Array<[string, string]>;
  if (!path || path === "/") {
    return chains;
  }
  const paths = path?.split("/").slice(1);
  for (const path of paths) {
    const decodedPath = decodeURIComponent(path);
    chains.push([decodedPath, pathsoFar + decodedPath]);
    pathsoFar = `${pathsoFar + decodedPath}/`;
  }

  return chains;
};

export const chainSharedLinks = (root: string, path: string) => {
  const paths = path?.split("/").slice(1);
  const chains = [[root, ""]] as Array<[string, string]>;

  if (!path) {
    return chains;
  }

  let pathsoFar = "/";
  for (const path of paths) {
    const decodedPath = decodeURIComponent(path);
    chains.push([decodedPath, pathsoFar + decodedPath]);
    pathsoFar = `${pathsoFar + decodedPath}/`;
  }
  return chains;
};

export const realPath = (parts: string[]) =>
  parts.length > 1
    ? parts.slice(1).reduce((acc: any, val: any) => `${acc}/${val}`, "")
    : "/";

export function getRawExtension(fileName: string | string[]) {
  return fileName.slice(((fileName.lastIndexOf(".") - 1) >>> 0) + 2);
}
export function getExtension(fileName: string) {
  return (getRawExtension(fileName) as string).toLowerCase();
}

export const zeroPad = (num: number | string, places: number) =>
  String(num).padStart(places, "0");

export const copyDataToClipboard = (data: string[]) => {
  return new Promise((resolve, reject) => {
    const textToCopy = data.join("\n");

    navigator.clipboard
      .writeText(textToCopy)
      .then(() => {
        resolve("copy success");
      })
      .catch((err) => {
        const errorMessage = `Unable to copy array to clipboard: ${err}`;
        console.error(errorMessage);
        reject(errorMessage);
      });
  });
};

export function formatDuration(value: number) {
  const minute = Math.floor(value / 60);
  const secondLeft = Math.floor(value - minute * 60);
  return `${minute}:${secondLeft < 10 ? `0${secondLeft}` : secondLeft}`;
}

export function formatTime(epochTime: number): string {
  const milliseconds = epochTime * 1000;

  const date = new Date(milliseconds);

  const formattedDate = date.toISOString();

  return formattedDate;
}

export function encode(str: string) {
  const charMap = {
    "!": "%21",
    "'": "%27",
    "(": "%28",
    ")": "%29",
    "~": "%7E",
    "%20": "+",
    "%00": "\x00",
  } as const;
  return encodeURIComponent(str).replace(
    /[!'()~]|%20|%00/g,
    function replacer(match) {
      return charMap[match as keyof typeof charMap];
    },
  );
}

export const mediaUrl = (
  id: string,
  name: string,
  path: string,
  sessionHash: string,
  download = false,
) => {
  const { settings } = useSettingsStore.getState();
  if (settings.rcloneProxy && path) {
    return `${settings.rcloneProxy}${path === "/" ? "" : path}/${encodeURIComponent(name)}`;
  }
  const url = new URL(window.location.origin);
  url.pathname = `/api/files/${id}/${name}`;
  url.searchParams.set("hash", sessionHash);
  if (download) {
    url.searchParams.set("download", "1");
  }
  return url.toString();
};

export const sharedMediaUrl = (
  shareId: string,
  fileId: string,
  name: string,
  token = "",
  download = false,
) => {
  const url = new URL(window.location.origin);
  url.pathname = `/api/shares/${shareId}/files/${fileId}/${name}`;
  if (token) {
    url.searchParams.set("shareToken", token);
  }
  if (download) {
    url.searchParams.set("download", "1");
  }
  return url.toString();
};

export function bytesToGB(bytes: number) {
  const gb = bytes / 1024 ** 3;
  return Math.round(gb * 10) / 10;
}

export const filesize = partial({ standard: "jedec" });

const isMobileDevice = () => {
  const toMatch = [
    /Android/i,
    /webOS/i,
    /iPhone/i,
    /iPad/i,
    /iPod/i,
    /BlackBerry/i,
    /Windows Phone/i,
  ];
  return toMatch.some((toMatchItem) => navigator.userAgent.match(toMatchItem));
};

export const isMobile = isMobileDevice();

export const chunkArray = <T>(arr: T[], size: number): T[][] => {
  return Array.from({ length: Math.ceil(arr.length / size) }, (_, index) =>
    arr.slice(index * size, index * size + size),
  );
};

export const preloadImage = (src: string) => {
  return new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () => reject();
    image.src = src;
  });
};

export function getNextDate(): string {
  const today: Date = new Date();
  today.setDate(today.getDate() + 1);

  const year: number = today.getFullYear();
  const month: string = String(today.getMonth() + 1).padStart(2, "0");
  const day: string = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function getCountryCode(): string | null {
  const language: string =
    navigator.language || (navigator as any).userLanguage;
  if (language.includes("-")) {
    const parts: string[] = language.split("-");
    return parts[1] ? parts[1].toUpperCase() : "US";
  }

  return "US";
}

export function formatSpeed(bytesPerSecond: number): string {
  return `${filesize(bytesPerSecond)}/s`;
}

export function formatETA(seconds: number): string {
  if (seconds < 60) {
    return `${Math.round(seconds)}s left`;
  }
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return secs > 0 ? `${minutes}m ${secs}s left` : `${minutes}m left`;
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return minutes > 0 ? `${hours}h ${minutes}m left` : `${hours}h left`;
  }
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  return hours > 0 ? `${days}d ${hours}h left` : `${days}d left`;
}
