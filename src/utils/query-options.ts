import type { FileListParams, ShareListParams } from "@/types";
import { infiniteQueryOptions, queryOptions, useQuery } from "@tanstack/react-query";
import type { FileData } from "@tw-material/file-browser";

import { getExtension, mediaUrl } from "./common";
import { defaultSortState, sortIdsMap, sortViewMap } from "./defaults";
import { getPreviewType, preview } from "./preview-type";
import { fetchClient } from "./api";
import { useSettingsStore } from "./stores/settings";
import type { components } from "@/lib/api";

export const sessionOptions = queryOptions({
  queryKey: ["session"],
  queryFn: async ({ signal }) => {
    const res = await fetchClient.GET("/auth/session", {
      signal,
    });
    if (res.response.status === 204) {
      return null;
    }
    return res.data;
  },
});

export const useSession = () => {
  const { data, isLoading, refetch } = useQuery(sessionOptions);
  const status = isLoading ? "loading" : data?.userId ? "success" : "unauthenticated";
  return [data ?? null, status, refetch] as const;
};

export const serverConfigOptions = queryOptions({
  queryKey: ["server-config"],
  queryFn: async ({ signal }) => {
    const res = await fetchClient.GET("/config", { signal });
    return res.data ?? null;
  },
  staleTime: Number.POSITIVE_INFINITY,
});

export const useServerConfig = () => {
  const { data } = useQuery(serverConfigOptions);
  // Unset/unreachable server config defaults to enabled, matching the
  // backend's own default for files.enable-zip-download. shortlinksEnabled
  // defaults to disabled instead, matching the backend's shortlinks.enabled
  // default of false. shortlinkDomain is independent of shortlinksEnabled -
  // the alt-domain listener can be running with no public domain assigned
  // yet, so this is undefined rather than defaulted to anything.
  return {
    zipDownloadEnabled: data?.zipDownloadEnabled ?? true,
    shortlinksEnabled: data?.shortlinksEnabled ?? false,
    shortlinkDomain: data?.shortlinkDomain,
    encryptionEnabled: data?.encryptionEnabled ?? false,
    psdServerPreview: data?.psdServerPreview ?? false,
    psdServerCapable: data?.psdServerCapable ?? true,
  };
};

export const fileQueries = {
  list: (
    { view, params: { previewId, ...params } }: FileListParams,
    sessionHash?: string,
    includeThumbnails = true,
  ) =>
    infiniteQueryOptions({
      queryKey: ["Files_list", view, params],
      queryFn: fetchFiles({ view, params }),
      initialPageParam: 1,
      getNextPageParam: (lastPage, _) =>
        lastPage?.meta.currentPage! + 1 > lastPage?.meta.totalPages!
          ? undefined
          : lastPage?.meta.currentPage! + 1,
      select: (data) => {
        // Only a plain folder listing knows whether that folder has a chosen
        // thumbnail; elsewhere it stays unknown and "clear" is always offered.
        const isFolderListing =
          view === "my-drive" || (view === "browse" && !params?.category && !params?.zipId);
        return data.pages.flatMap((page) =>
          page?.items
            ? mapFilesToFb(
                page?.items!,
                sessionHash as string,
                undefined,
                undefined,
                includeThumbnails,
                isFolderListing ? !!page.meta.folderThumbnail?.custom : undefined,
              )
            : [],
        );
      },
    }),
};

export const shareQueries = {
  list: (params: ShareListParams, includeThumbnails = true) =>
    infiniteQueryOptions({
      queryKey: ["Shares_listFiles", params],
      queryFn: async ({ pageParam, signal }) => {
        const query: Record<string, unknown> = {
          ...(params.path ? { path: params.path } : {}),
          ...(params.sort ? { sort: params.sort } : {}),
          ...(params.order ? { order: params.order } : {}),
          ...(params.limit ? { limit: params.limit } : {}),
          ...(params.token ? { shareToken: params.token } : {}),
          ...(pageParam ? { page: pageParam } : {}),
        };
        return (
          await fetchClient.GET("/shares/{id}/files", {
            params: {
              path: { id: params.id },
              query,
            },
            signal,
            headers: params.password ? { Authorization: btoa(`:${params.password}`) } : {},
          })
        ).data;
      },
      initialPageParam: 1,
      getNextPageParam: (lastPage, _) =>
        lastPage?.meta.currentPage! + 1 > lastPage?.meta.totalPages!
          ? undefined
          : lastPage?.meta.currentPage! + 1,
      select: (data) =>
        data.pages.flatMap((page) =>
          page?.items
            ? mapFilesToFb(page?.items, "", params.id, params.token, includeThumbnails)
            : [],
        ),
    }),
};

const fetchFiles =
  (qparams: FileListParams) =>
  async ({ pageParam, signal }: { pageParam: number; signal: AbortSignal }) => {
    const { view, params } = qparams;
    const query: FileListParams["params"] = {
      page: pageParam,
      order: view === "my-drive" ? defaultSortState.order : sortViewMap[view].order,
      sort:
        view === "my-drive"
          ? sortIdsMap[defaultSortState.sortId]
          : sortIdsMap[sortViewMap[view].sortId],
    };
    if (view === "my-drive") {
      query.path = params?.path ?? "/";
    } else if (view === "search") {
      query.operation = "find";
      query.searchType = params?.searchType;
      for (const key in params) {
        if (key !== "path") {
          query[key] = params[key];
        }
      }
    } else if (view === "recent") {
      query.operation = "find";
      query.type = "file";
    } else if (view === "browse") {
      // Archive virtual folder browsing (zip, unitypackage).
      if (params?.zipId) {
        const zipPath = params?.zipPath ?? "/";
        const archiveType = (params as any)?.archiveType ?? "zip";
        const endpointMap: Record<string, string> = { unitypackage: "unitypkg", cbz: "cbz" };
        const endpoint = endpointMap[archiveType] ?? "zip";
        const res = await fetch(`/api/files/${endpoint}/${params.zipId}/list?path=${encodeURIComponent(zipPath)}`, { signal });
        if (!res.ok) throw new Error("Failed to browse archive");
        const data = await res.json();
        // Map zip entries to the FileList shape.
        return {
          items: data.entries.map((e: any) => ({
            id: `${params.zipId}:${e.path}`,
            name: e.name,
            type: e.isDir ? "folder" : "file",
            mimeType: e.isDir ? "drive/folder" : (e.mimeType || "application/octet-stream"),
            size: String(e.size || 0),
            updatedAt: e.modified,
            parentId: params.zipId,
            path: e.path,
            _zipId: params.zipId,
            _zipEntry: true,
          })),
          meta: { currentPage: 1, totalPages: 1, totalFiles: data.total, pageSize: data.total },
        } as any;
      }
      query.parentId = params?.parentId;
      if (params?.category) {
        query.operation = "find";
        query.type = "file";
        query.category = params?.category;
      }
    } else if (view === "shared") {
      query.operation = "find";
      query.shared = true;
    } else if (view === "starred") {
      query.operation = "find";
      query.starred = true;
    }

    return (
      await fetchClient.GET("/files", {
        params: {
          query,
        },
        signal,
      })
    ).data;
  };

// Images go through the configured resizer, whether shown as themselves or as
// their folder's thumbnail.
const imageThumbnailUrl = (
  id: string,
  name: string,
  sessionHash: string,
  shareId?: string,
  shareToken?: string,
) => {
  const { resizerHost } = useSettingsStore.getState().settings;
  if (!resizerHost) return "";
  let url: string;
  if (shareId) {
    // Share files use a public endpoint that imgproxy can access with the
    // signed share token instead of a Basic auth header.
    const shareUrl = new URL(window.location.origin);
    shareUrl.pathname = `/api/shares/${shareId}/files/${id}/${encodeURIComponent(name)}`;
    if (shareToken) {
      shareUrl.searchParams.set("shareToken", shareToken);
    }
    url = shareUrl.toString();
  } else {
    url = mediaUrl(id, name, "", sessionHash);
  }
  return `${resizerHost}/insecure/w:360/plain/${encodeURIComponent(url)}`;
};

const mapFilesToFb = (
  files: components["schemas"]["FileList"]["items"],
  sessionHash: string,
  shareId?: string,
  shareToken?: string,
  includeThumbnails = true,
  folderHasThumbnail?: boolean,
) => {
  // The server's copies of a folder thumbnail are for file system clients.
  return files.filter((item) => !item.generated).map((item): FileData => {
    // Zip files are browsable as virtual folders on double-click,
    // but remain regular files for downloads, sharing, etc.
    const ext = getExtension(item.name);
    const browsableArchiveExts = ["zip", "unitypackage"];
    const isZipLike = browsableArchiveExts.includes(ext) && item.mimeType !== "drive/folder";
    if (item.mimeType === "drive/folder") {
      return {
        id: item.id!,
        name: item.name,
        type: item.type,
        mimeType: item.mimeType,
        size: item.size ? Number(item.size) : 0,
        modDate: item.updatedAt,
        isDir: true,
        starred: item.starred,
        parentId: item.parentId,
        path: item.path,
        thumbnailUrl:
          includeThumbnails && item.thumbnail
            ? imageThumbnailUrl(item.thumbnail.id, item.thumbnail.name, sessionHash, shareId, shareToken)
            : "",
      };
    }

    const previewType = getPreviewType(getExtension(item.name), {
      video: item.mimeType?.includes("video"),
    });

    const { settings } = useSettingsStore.getState();

    // Thumbnail URLs are derived only in grid view. Outside grid no image is
    // rendered, so deriving them here would only trigger needless generation.
    let thumbnailUrl = "";
    if (includeThumbnails) {
      if ((previewType === "video" || previewType === "psd") && settings.resizerHost) {
        // Video and PSD thumbnails use the same dedicated backend endpoint.
        const thumbUrl = new URL(window.location.origin);
        if (shareId) {
          thumbUrl.pathname = `/api/shares/${shareId}/files/${item.id!}/thumb`;
          if (shareToken) {
            thumbUrl.searchParams.set("shareToken", shareToken);
          }
        } else {
          thumbUrl.pathname = `/api/files/thumb/${item.id!}`;
          thumbUrl.searchParams.set("hash", sessionHash);
        }
        thumbnailUrl = `${settings.resizerHost}/insecure/w:360/plain/${encodeURIComponent(thumbUrl.toString())}`;
      }
      if (previewType === "image") {
        thumbnailUrl = imageThumbnailUrl(item.id!, item.name, sessionHash, shareId, shareToken);
      }
    }
    return {
      id: item.id!,
      name: item.name,
      type: item.type,
      mimeType: item.mimeType,
      size: item.size ? Number(item.size) : 0,
      previewType,
      openable: !!preview[previewType!],
      thumbnailUrl,
      modDate: item.updatedAt,
      isEncrypted: item.encrypted,
      starred: item.starred,
      parentId: item.parentId,
      path: item.path,
      hash: item.hash,
      referencedFileId: item.referencedFileId,
      folderHasThumbnail,
      ...(isZipLike && { isZip: true }),
    };
  });
};
