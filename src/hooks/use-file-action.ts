import { createElement, useCallback } from "react";
import type { FileListParams, Session, ShareListParams } from "@/types";
import { useQueryClient } from "@tanstack/react-query";
import {
  defineFileAction,
  FbActions,
  type FbActionUnion,
  FbIconName,
  FileHelper,
  type MapFileActionsToData,
  type FileData,
} from "@tw-material/file-browser";
import IconFlatColorIconsVlc from "~icons/flat-color-icons/vlc";
import IconPotPlayerIcon from "~icons/material-symbols/play-circle-rounded";
import IconMaterialSymbolsStar from "~icons/material-symbols/star-rounded";
import IconMaterialSymbolsInfo from "~icons/material-symbols/info-outline-rounded";
import IconMaterialSymbolsLock from "~icons/material-symbols/lock";
import toast from "react-hot-toast";

import {
  downloadFiles,
  downloadFilesAsZip,
  downloadSharedFilesAsZip,
  mediaUrl,
  navigateToExternalUrl,
  sharedMediaUrl,
} from "@/utils/common";
import { getSortState, SortOrder } from "@/utils/defaults";
import { useFileUploadStore, useModalStore, useSettingsStore } from "@/utils/stores";
import Share from "~icons/fluent/share-24-regular";
import MaterialSymbolsFolder from "~icons/material-symbols/folder";
import MaterialSymbolsFolderOpen from "~icons/material-symbols/folder-open-outline-rounded";
import MaterialSymbolsFolderImage from "~icons/material-symbols/imagesmode-outline";
import MaterialSymbolsFolderOff from "~icons/material-symbols/folder-off-outline";
import MaterialSymbolsFolderZip from "~icons/material-symbols/folder-zip-outline-rounded";
import { useNavigate } from "@tanstack/react-router";
import { $api } from "@/utils/api";
import { canOpenInNewTab } from "@/utils/file-tab-destination";
import type { DownloadQueueSnapshot } from "@/utils/download-queue";
import { useOpenFileTabs } from "./use-file-tabs";

const DOWNLOAD_QUEUE_TOAST_ID = "file-download-queue";

async function preloadResult(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error ?? `server answered ${response.status}`);
  }
  return body as { queued: number };
}

function startDownloadQueue(urls: string[]) {
  if (urls.length === 0) return;
  const cancelHandle = { cancel: () => {} };
  const showProgress = (state: DownloadQueueSnapshot) => {
    toast.custom(
      () =>
        createElement(
          "div",
          {
            className:
              "flex items-center gap-3 rounded-md border border-outline-variant bg-surface-container px-4 py-3 text-sm text-on-surface shadow-lg",
          },
          createElement(
            "span",
            { className: "flex-1" },
            `Starting downloads: ${state.started}/${state.total} sent; ${state.queued} queued`,
          ),
          state.queued > 0
            ? createElement(
                "button",
                {
                  type: "button",
                  className: "rounded px-2 py-1 font-medium text-primary hover:bg-on-surface/10",
                  onClick: () => cancelHandle.cancel(),
                },
                "Cancel queued",
              )
            : null,
        ),
      { id: DOWNLOAD_QUEUE_TOAST_ID, duration: Number.POSITIVE_INFINITY },
    );
  };
  const queue = downloadFiles(urls, 300, showProgress);
  cancelHandle.cancel = queue.cancel;
  void queue.done.then((result) => {
    toast.dismiss(DOWNLOAD_QUEUE_TOAST_ID);
    if (result.failed > 0) {
      toast.error(
        `${result.failed} download request${result.failed === 1 ? "" : "s"} could not start.`,
      );
    } else if (result.cancelled > 0) {
      toast(
        `${result.started} download request${result.started === 1 ? "" : "s"} sent; ${result.cancelled} queued.`,
      );
    } else {
      toast.success(
        `${result.started} download request${result.started === 1 ? "" : "s"} sent to your browser.${
          result.total > 1 ? " Allow multiple downloads if your browser asks." : ""
        }`,
      );
    }
  });
}

// Matches what the server accepts as a thumbnail.
const isThumbnailImage = (file: FileData | null) =>
  !!file && !file.isDir && /\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(file.name);

export const CustomActions = {
  SetFolderThumbnail: defineFileAction({
    id: "set_folder_thumbnail",
    requiresSelection: true,
    fileFilter: isThumbnailImage,
    button: {
      name: "Set as Folder Thumbnail",
      contextMenu: true,
      toolbar: false,
      group: "More",
      icon: MaterialSymbolsFolderImage,
    },
  } as const),
  ClearFolderThumbnail: defineFileAction({
    id: "clear_folder_thumbnail",
    requiresSelection: true,
    fileFilter: (file) => isThumbnailImage(file) && file?.folderHasThumbnail !== false,
    button: {
      name: "Clear Folder Thumbnail",
      contextMenu: true,
      toolbar: false,
      group: "More",
      icon: MaterialSymbolsFolderOff,
    },
  } as const),

  OpenInNewTab: defineFileAction({
    id: "open_in_new_tab",
    requiresSelection: true,
    fileFilter: canOpenInNewTab,
    button: {
      name: "Open in new tab",
      contextMenu: true,
      toolbar: true,
      group: "More",
      icon: FbIconName.newTab,
    },
  } as const),
  OpenInVLCPlayer: defineFileAction({
    id: "open_vlc_player",
    requiresSelection: true,
    fileFilter: (file) => file?.previewType === "video",
    button: {
      name: "VLC",
      toolbar: true,
      group: "OpenOptions",
      icon: IconFlatColorIconsVlc,
    },
  } as const),
  OpenInPotPlayer: defineFileAction({
    id: "open_pot_player",
    requiresSelection: true,
    fileFilter: (file) => file?.previewType === "video",
    button: {
      name: "PotPlayer",
      toolbar: true,
      group: "OpenOptions",
      icon: IconPotPlayerIcon,
    },
  } as const),
  ShareFiles: defineFileAction({
    id: "share_files",
    requiresSelection: true,
    button: {
      name: "Share",
      contextMenu: true,
      toolbar: true,
      group: "More",
      icon: Share,
    },
  } as const),

  CopyDownloadLink: defineFileAction({
    id: "copy_link",
    requiresSelection: true,
    fileFilter: (file) => !(file && "isDir" in file),
    button: {
      name: "Copy Link",
      contextMenu: true,
      toolbar: true,
      group: "More",
      icon: FbIconName.copy,
    },
  } as const),

  UploadFolder: defineFileAction({
    id: "upload_folder",
    requiresSelection: false,
    button: {
      name: "Upload Folder",
      toolbar: true,
      icon: MaterialSymbolsFolder,
      group: "Add",
    },
  } as const),

  ShowInFolder: defineFileAction({
    id: "show_in_folder",
    requiresSelection: true,
    button: {
      name: "Show in Folder",
      contextMenu: true,
      toolbar: true,
      group: "More",
      icon: MaterialSymbolsFolderOpen,
    },
  } as const),

  DownloadAsZip: defineFileAction({
    id: "download_as_zip",
    requiresSelection: true,
    button: {
      name: "Download as Zip",
      contextMenu: true,
      toolbar: true,
      group: "More",
      icon: MaterialSymbolsFolderZip,
    },
  } as const),

  ToggleStar: defineFileAction({
    id: "toggle_star",
    requiresSelection: true,
    button: {
      name: "Star/Unstar",
      contextMenu: true,
      toolbar: true,
      group: "More",
      icon: IconMaterialSymbolsStar,
    },
  } as const),

  TransformFile: defineFileAction({
    id: "transform_file",
    requiresSelection: true,
    fileFilter: (file) => !(file && "isDir" in file),
    button: {
      name: "Encrypt / Decrypt",
      contextMenu: true,
      toolbar: false,
      group: "More",
      icon: IconMaterialSymbolsLock,
    },
  } as const),

  ShowFileInfo: defineFileAction({
    id: "show_file_info",
    requiresSelection: true,
    fileFilter: (file) => !(file && "isDir" in file),
    button: {
      name: "Info",
      contextMenu: true,
      toolbar: true,
      group: "More",
      icon: IconMaterialSymbolsInfo,
    },
  } as const),

  PreloadToCache: defineFileAction({
    id: "preload_to_cache",
    requiresSelection: true,
    button: {
      name: "Preload to Cache",
      contextMenu: true,
      toolbar: false,
      group: "More",
      icon: IconMaterialSymbolsStar,
    },
  } as const),
};

type FbActionFullUnion =
  | (typeof CustomActions)[keyof typeof CustomActions]
  | FbActionUnion;

export const useFileAction = (
  { view, params: search }: FileListParams,
  session: Session,
) => {
  const queryClient = useQueryClient();
  const openTabs = useOpenFileTabs({ view, params: search });

  const actions = useModalStore((state) => state.actions);

  const fileDialogOpen = useFileUploadStore(
    (state) => state.actions.setFileDialogOpen,
  );

  const setFolderDialogOpen = useFileUploadStore(
    (state) => state.actions.setFolderDialogOpen,
  );

  const uploadOpen = useFileUploadStore((state) => state.actions.setUploadOpen);

  const navigate = useNavigate();
  const { settings } = useSettingsStore();
  const usePathNav = settings.usePathNavigation ?? true;

  const moveFiles = $api.useMutation("post", "/files/move");

  const toggleStar = $api.useMutation("patch", "/files/{id}");

  const setFolderThumbnail = $api.useMutation("put", "/files/{id}/folder-thumbnail");

  const clearFolderThumbnail = $api.useMutation("delete", "/files/{id}/folder-thumbnail");

  const transformFile = $api.useMutation("post", "/files/{id}/transform");

  return useCallback(() => {
    return async (data: MapFileActionsToData<FbActionFullUnion>) => {
      switch (data.id) {
        case CustomActions.OpenInNewTab.id:
          openTabs(data.state.selectedFilesForAction);
          break;
        case FbActions.OpenFiles.id: {
          const { targetFile, files } = data.payload;

          const fileToOpen = targetFile ?? files[0];

          // Archive virtual folder: double-click navigates into contents.
          // Archive stays a file (downloadable), but opens like a folder.
          if (fileToOpen && (fileToOpen as any).isZip) {
            const ext = fileToOpen.name?.split(".").pop()?.toLowerCase() ?? "zip";
            navigate({
              to: "/$view",
              params: { view: "browse" },
              search: { zipId: fileToOpen.id, zipPath: "/", archiveType: ext } as any,
            });
          } else if (fileToOpen && FileHelper.isDirectory(fileToOpen)) {
            let qparams: FileListParams;

            if (view === "my-drive") {
              const basePath = search?.path ?? "/";
              qparams = {
                view,
                params: {
                  path: fileToOpen.chain
                    ? fileToOpen.path
                    : `${basePath === "/" ? "" : basePath}/${fileToOpen.name}`,
                },
              };
            } else {
              qparams = {
                view: "browse",
                params: { parentId: fileToOpen.id },
              };
            }
            navigate({
              to: "/$view",
              params: { view: qparams.view },
              search: qparams.params,
            });
          } else if (fileToOpen && FileHelper.isOpenable(fileToOpen)) {
            actions.set({
              open: true,
              currentFile: fileToOpen,
              operation: FbActions.OpenFiles.id,
            });
          }

          break;
        }
        case FbActions.DownloadFiles.id: {
          const { selectedFiles } = data.state;
          const filesToDownload = selectedFiles.filter(
            (file) => !FileHelper.isDirectory(file),
          );
          const urls = filesToDownload.map(({ id, name }) =>
            mediaUrl(id, name, search?.path || "", session.hash, true),
          );
          startDownloadQueue(urls);
          break;
        }
        case CustomActions.DownloadAsZip.id: {
          const { selectedFilesForAction } = data.state;
          const ids = selectedFilesForAction.map(({ id }) => id);
          toast.promise(downloadFilesAsZip(ids), {
            loading: "Zipping files...",
            success: "Download starting",
            error: (err: Error) => err?.message || "Failed to create zip",
          });
          break;
        }
        case CustomActions.SetFolderThumbnail.id:
        case CustomActions.ClearFolderThumbnail.id: {
          const file = data.state.selectedFilesForAction[0];
          if (!file) break;
          const setting = data.id === CustomActions.SetFolderThumbnail.id;
          const change = setting ? setFolderThumbnail : clearFolderThumbnail;
          change
            .mutateAsync({ params: { path: { id: file.id } } })
            .then(() => {
              queryClient.invalidateQueries({ queryKey: ["Files_list"] });
              toast.success(setting ? "Folder thumbnail set" : "Folder thumbnail cleared");
            })
            .catch((error: { message?: string }) => {
              toast.error(error?.message || "Could not change the folder thumbnail");
            });
          break;
        }
        case CustomActions.ToggleStar.id: {
          const { selectedFilesForAction } = data.state;
          Promise.all(
            selectedFilesForAction.map((file) =>
              toggleStar.mutateAsync({
                params: { path: { id: file.id } },
                body: { starred: !file.starred },
              }),
            ),
          )
            .then(() => {
              queryClient.invalidateQueries({ queryKey: ["Files_list"] });
            })
            .catch(() => {
              toast.error("Failed to update starred files");
            });
          break;
        }
        case CustomActions.TransformFile.id: {
          const { selectedFilesForAction } = data.state;
          const files = selectedFilesForAction.map((f) => ({
            id: f.id,
            name: f.name,
            encrypted: (f as any).isEncrypted ?? false,
          }));
          if (files.some((f) => f.encrypted !== files[0]!.encrypted)) {
            toast.error(
              "Select only encrypted or only unencrypted files at a time",
            );
            break;
          }
          const encrypt = !files[0]?.encrypted;
          const mode = encrypt ? "encrypt" : "decrypt";
          const toastId = "transform-files";
          let done = 0;
          toast.loading(
            `${encrypt ? "Encrypting" : "Decrypting"} ${files.length} file${files.length > 1 ? "s" : ""}... (0/${files.length})`,
            { id: toastId, duration: Infinity },
          );
          const results = await Promise.allSettled(
            files.map(async (f) => {
              await transformFile.mutateAsync({
                params: {
                  path: { id: f.id },
                  query: { mode: mode as "encrypt" | "decrypt" },
                },
              });
              done++;
              toast.loading(
                `${encrypt ? "Encrypting" : "Decrypting"} ${files.length} file${files.length > 1 ? "s" : ""}... (${done}/${files.length})`,
                { id: toastId, duration: Infinity },
              );
            }),
          );
          const failed = results.filter((r) => r.status === "rejected").length;
          queryClient.invalidateQueries({ queryKey: ["Files_list"] });
          if (failed) {
            toast.error(`${failed} file${failed > 1 ? "s" : ""} failed`, { id: toastId });
          } else {
            toast.success(`Done: ${files.length} file${files.length > 1 ? "s" : ""}`, { id: toastId });
          }
          break;
        }
        case CustomActions.OpenInVLCPlayer.id: {
          const { selectedFiles } = data.state;
          const fileToOpen = selectedFiles[0];
          const { id, name } = fileToOpen!;
          const url = `vlc://${mediaUrl(id, name, search?.path || "", session.hash)}`;
          navigateToExternalUrl(url, false);
          break;
        }
        case CustomActions.OpenInPotPlayer.id: {
          const { selectedFiles } = data.state;
          const fileToOpen = selectedFiles[0];
          const { id, name } = fileToOpen!;
          const url = `potplayer://${mediaUrl(id, name, search?.path || "", session.hash)}`;
          navigateToExternalUrl(url, false);
          break;
        }
        case FbActions.RenameFile.id: {
          actions.set({
            open: true,
            currentFile: data.state.selectedFiles[0],
            operation: FbActions.RenameFile.id,
          });
          break;
        }
        case FbActions.DeleteFiles.id: {
          actions.set({
            open: true,
            selectedFiles: data.state.selectedFiles.map((item) => item.id),
            operation: FbActions.DeleteFiles.id,
          });
          break;
        }
        case FbActions.CreateFolder.id: {
          actions.set({
            open: true,
            operation: FbActions.CreateFolder.id,
            currentFile: {} as FileData,
          });
          break;
        }

        case CustomActions.ShareFiles.id: {
          actions.set({
            open: true,
            operation: CustomActions.ShareFiles.id,
            currentFile: data.state.selectedFiles[0],
          });
          break;
        }

        case CustomActions.ShowFileInfo.id: {
          actions.set({
            open: true,
            operation: CustomActions.ShowFileInfo.id,
            currentFile: data.state.selectedFiles[0],
          });
          break;
        }

        case CustomActions.PreloadToCache.id: {
          const selections = data.state.selectedFilesForAction;
          const fileIds = selections.map(({ id }) => id);
          const folderIds = selections
            .filter((f) => FileHelper.isDirectory(f))
            .map(({ id }) => id);
          const plainFileIds = selections
            .filter((f) => !FileHelper.isDirectory(f))
            .map(({ id }) => id);

          let totalQueued = 0;
          const promises: Promise<void>[] = [];
          if (plainFileIds.length > 0) {
            promises.push(
              fetch("/api/cache/preload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fileIds: plainFileIds }),
              })
                .then(preloadResult)
                .then((r) => {
                  totalQueued += r.queued;
                }),
            );
          }
          for (const folderId of folderIds) {
            promises.push(
              fetch("/api/cache/preload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ folderId }),
              })
                .then(preloadResult)
                .then((r) => {
                  totalQueued += r.queued;
                }),
            );
          }
          Promise.all(promises).then(() => {
            if (totalQueued > 0) {
              toast.success(
                `Preloading ${totalQueued} file${totalQueued > 1 ? "s" : ""} into cache`,
              );
            } else {
              toast.success("All selected files are already cached");
            }
          }).catch((error: Error) => {
            toast.error(`Preload failed: ${error.message}`);
          });
          break;
        }

        case CustomActions.CopyDownloadLink.id: {
          const selections = data.state.selectedFilesForAction;
          const clipboardText = selections
            .filter((element) => !FileHelper.isDirectory(element))
            .map(({ id, name }) =>
              mediaUrl(id, name, search?.path || "", session.hash, true),
            )
            .join("\n");
          navigator.clipboard.writeText(clipboardText);
          break;
        }

        case CustomActions.ShowInFolder.id: {
          const file = data.state.selectedFiles[0];
          if (!file) break;
          if (usePathNav && file.path) {
            // Compute parent path from file.path
            let p = file.path;
            // Remove trailing slash if any
            if (p.endsWith("/")) {
              p = p.slice(0, -1);
            }
            const lastSlash = p.lastIndexOf("/");
            let parentPath = "";
            if (lastSlash >= 0) {
              parentPath = p.slice(0, lastSlash);
            }
            // If we got empty string, treat as root
            if (parentPath === "") {
              parentPath = "/";
            }
            // Ensure leading slash
            if (!parentPath.startsWith("/")) {
              parentPath = "/" + parentPath;
            }
            navigate({
              to: "/$view",
              params: { view: "my-drive" },
              search: {
                path: parentPath,
                // Keep selection to highlight the file in the file list
                selectId: file.id,
              },
            });
          } else {
            // Fallback to original behavior
            const parentId = file.parentId as string | undefined;
            navigate(
              parentId
                ? {
                    to: "/$view",
                    params: { view: "browse" },
                    search: { parentId, selectId: file.id },
                  }
                : {
                    to: "/$view",
                    params: { view: "my-drive" },
                    search: { selectId: file.id },
                  },
            );
          }
          break;
        }

        case FbActions.MoveFiles.id: {
          const { files, target } = data.payload;
          moveFiles
            .mutateAsync({
              body: {
                ids: files.map((file) => file?.id!),
                destinationParent: target.path || "/",
              },
            })
            .then(() => {
              toast.success(`${files.length} files moved successfully`);
              queryClient.invalidateQueries({
                queryKey: ["Files_list", "my-drive"],
              });
            });

          break;
        }

        case FbActions.UploadFiles.id: {
          fileDialogOpen(true);
          setFolderDialogOpen(false);
          uploadOpen(true);
          break;
        }

        case CustomActions.UploadFolder.id: {
          fileDialogOpen(false);
          setFolderDialogOpen(true);
          uploadOpen(true);
          break;
        }

        case FbActions.EnableListView.id:
        case FbActions.EnableGridView.id:
        case FbActions.EnableTileView.id: {
          localStorage.setItem("viewId", data.id);
          break;
        }
        case FbActions.SortFilesByName.id:
        case FbActions.SortFilesBySize.id:
        case FbActions.SortFilesByDate.id: {
          if (view === "my-drive") {
            const currentSortState = getSortState();
            const order =
              currentSortState.order === SortOrder.ASC
                ? SortOrder.DESC
                : SortOrder.ASC;
            localStorage.setItem(
              "sort",
              JSON.stringify({ sortId: data.id, order }),
            );
          }
          break;
        }
        default:
          break;
      }
    };
  }, [view, search?.path, usePathNav, openTabs]);
};

export const useShareFileAction = (params: ShareListParams) => {
  const openTabs = useOpenFileTabs(params);
  const actions = useModalStore((state) => state.actions);
  const navigate = useNavigate();
  const { settings } = useSettingsStore();
  const usePathNav = settings.usePathNavigation ?? true;
  return useCallback(() => {
    return async (data: MapFileActionsToData<FbActionFullUnion>) => {
      switch (data.id) {
        case CustomActions.OpenInNewTab.id:
          openTabs(data.state.selectedFilesForAction);
          break;
        case FbActions.OpenFiles.id: {
          const { targetFile, files } = data.payload;

          const fileToOpen = targetFile ?? files[0];

          // Archive virtual folder in share view
          if (fileToOpen && (fileToOpen as any).isZip) {
            const ext = fileToOpen.name?.split(".").pop()?.toLowerCase() ?? "zip";
            navigate({
              to: "/share/$id",
              params: { id: params.id },
              search: { zipId: fileToOpen.id, zipPath: "/", archiveType: ext } as any,
            });
          } else if (fileToOpen && FileHelper.isDirectory(fileToOpen)) {
            const basePath = params?.path ?? "/";
            navigate({
              to: "/share/$id",
              params: {
                id: params.id,
              },
              search: {
                path: fileToOpen.chain
                  ? fileToOpen.path
                  : `${basePath === "/" ? "" : basePath}/${fileToOpen.name}`,
              },
            });
          } else if (fileToOpen && FileHelper.isOpenable(fileToOpen)) {
            actions.set({
              open: true,
              currentFile: fileToOpen,
              operation: FbActions.OpenFiles.id,
            });
          }

          break;
        }
        case FbActions.DownloadFiles.id: {
          const { selectedFiles } = data.state;
          const filesToDownload = selectedFiles.filter(
            (file) => !FileHelper.isDirectory(file),
          );
          const urls = filesToDownload.map(({ id, name }) =>
            sharedMediaUrl(params.id, id, name, params.token, true),
          );
          startDownloadQueue(urls);
          break;
        }
        case CustomActions.DownloadAsZip.id: {
          const { selectedFilesForAction } = data.state;
          const ids = selectedFilesForAction.map(({ id }) => id);
          toast.promise(downloadSharedFilesAsZip(params.id, ids, params.token), {
            loading: "Zipping files...",
            success: "Download starting",
            error: (err: Error) => err?.message || "Failed to create zip",
          });
          break;
        }
        case CustomActions.OpenInVLCPlayer.id: {
          const { selectedFiles } = data.state;
          const fileToOpen = selectedFiles[0];
          const { id, name } = fileToOpen!;
          const url = `vlc://${sharedMediaUrl(params.id, id, name, params.token)}`;
          navigateToExternalUrl(url, false);
          break;
        }
        case CustomActions.OpenInPotPlayer.id: {
          const { selectedFiles } = data.state;
          const fileToOpen = selectedFiles[0];
          const { id, name } = fileToOpen!;
          const url = `potplayer://${sharedMediaUrl(params.id, id, name, params.token)}`;
          navigateToExternalUrl(url, false);
          break;
        }

        case CustomActions.CopyDownloadLink.id: {
          const selections = data.state.selectedFilesForAction;
          const clipboardText = selections
            .filter((element) => !FileHelper.isDirectory(element))
            .map(({ id, name }) => sharedMediaUrl(params.id, id, name, params.token, true))
            .join("\n");
          navigator.clipboard.writeText(clipboardText);
          break;
        }
        case CustomActions.ShowInFolder.id: {
          const file = data.state.selectedFiles[0];
          if (!file) break;
          // Ephemeral token handshake: request a short-lived token from
          // the backend, then navigate to /resolve/{token}. If the user
          // is authenticated the server resolves the real path; if not,
          // the SPA shows the login screen and resolves after login.
          (async () => {
            try {
              const res = await fetch("/api/resolve/token", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fileId: file.id }),
              });
              if (!res.ok) return;
              const { token } = await res.json();
              window.location.href = `/resolve/${token}`;
            } catch {
              // silently fail
            }
          })();
          break;
        }
        case FbActions.EnableListView.id:
        case FbActions.EnableGridView.id:
        case FbActions.EnableTileView.id: {
          localStorage.setItem("viewId", data.id);
          break;
        }
        default:
          break;
      }
    };
  }, [params.path, params.id, params.token, openTabs]);
};

export const fileActions = [
  ...Object.keys(CustomActions).map(
    (t) => CustomActions[t as keyof typeof CustomActions],
  ),
];

export const sharefileActions = Object.keys(CustomActions)
  .map((t) => CustomActions[t as keyof typeof CustomActions])
  .filter(
    (action) =>
      action.id !== CustomActions.ShareFiles.id &&
      action.id !== CustomActions.ShowFileInfo.id &&
      action.id !== CustomActions.ToggleStar.id &&
      action.id !== CustomActions.SetFolderThumbnail.id &&
      action.id !== CustomActions.ClearFolderThumbnail.id,
  );
