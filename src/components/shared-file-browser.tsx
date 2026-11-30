import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { getRouteApi, useLocation } from "@tanstack/react-router";
import {
  FbActions,
  FileBrowser,
  FileContextMenu,
  FileList,
  FileNavbar,
  FileToolbar,
} from "@tw-material/file-browser";
import type { StateSnapshot, VirtuosoGridHandle, VirtuosoHandle } from "react-virtuoso";
import useBreakpoint from "use-breakpoint";
import { useServerConfig, useSession } from "@/utils/query-options";

import { chainSharedLinks } from "@/utils/common";
import { BREAKPOINTS, defaultViewId } from "@/utils/defaults";
import { shareQueries } from "@/utils/query-options";
import { sharefileActions, useShareFileAction } from "@/hooks/use-file-action";
import { CustomActions } from "@/hooks/use-file-action";
import { useMiddleClickFile, useOpenFileTabs, usePreviewFromUrl } from "@/hooks/use-file-tabs";
import { useResolvedThumbnails } from "@/hooks/use-resolved-thumbnails";
import { FileViewModeObserver } from "./file-view-mode-observer";
import { useModalStore } from "@/utils/stores";
import PreviewModal from "./modals/preview";
import { $api } from "@/utils/api";

let firstRender = true;

function isVirtuosoList(value: any): value is VirtuosoHandle {
  return (value as VirtuosoHandle).getState !== undefined;
}

const route = getRouteApi("/_share/share/$id");

const positions = new Map<string, StateSnapshot>();

const disabledActions = [
  FbActions.UploadFiles.id,
  FbActions.CreateFolder.id,
  FbActions.CutFiles.id,
  FbActions.SelectMode.id,
  FbActions.PasteFiles.id,
  FbActions.RenameFile.id,
  FbActions.DeleteFiles.id,
];

export const SharedFileBrowser = memo(({ password, token }: { password: string; token: string }) => {
  const { id } = route.useParams();

  const { path, previewId } = route.useSearch();

  // Thumbnails are only derived/loaded while grid view is active. The
  // observer reports later view switches from inside the library's provider.
  const [isGridView, setIsGridView] = useState(defaultViewId === "enable_grid_view");
  const handleGridModeChange = useCallback((grid: boolean) => setIsGridView(grid), []);

  const listRef = useRef<VirtuosoHandle | VirtuosoGridHandle>(null);

  const { breakpoint } = useBreakpoint(BREAKPOINTS);
  const [session] = useSession();
  const location = useLocation();
  const pathname = location.pathname;
  const isSharedList = pathname === "/shared";

  const params = {
    id,
    password,
    token,
    path: path || "",
  };

  const {
    data: { name, type, userId: ownerId },
  } = $api.useSuspenseQuery("get", "/shares/{id}", {
    params: {
      path: {
        id,
      },
    },
  });

  const {
    data: rawFiles,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(shareQueries.list(params, isGridView));

  const files = useResolvedThumbnails(rawFiles, isGridView);
  const middleClick = useMiddleClickFile(files, useOpenFileTabs(params));
  usePreviewFromUrl({
    previewId: previewId, files, hasNextPage, isFetchingNextPage,
    isFetchNextPageError, fetchNextPage,
  });

  const actionHandler = useShareFileAction(params);

  // Determine if current user owns this share
  const isOwner = session?.userId === ownerId;

  const { zipDownloadEnabled } = useServerConfig();

  // Determine which actions to allow: hide Show in folder for non-owners
  let fileActionsToUse = sharefileActions;
  if (!isOwner) {
    fileActionsToUse = fileActionsToUse.filter(action => action.id !== CustomActions.ShowInFolder.id);
  }
  if (!zipDownloadEnabled) {
    fileActionsToUse = fileActionsToUse.filter(action => action.id !== CustomActions.DownloadAsZip.id);
  }

  const folderChain = useMemo(() => {
    if (type === "file") {
      return [];
    }
    return chainSharedLinks(name, params.path!).map(([name, path], index) => ({
      id: index + name,
      name,
      path,
      isDir: true,
      chain: true,
    }));
  }, [params.path, name, type]);

  const modalOpen = useModalStore((state) => state.open);

  const modalOperation = useModalStore((state) => state.operation);

  useEffect(() => {
    if (firstRender) {
      firstRender = false;
      return;
    }

    setTimeout(() => {
      listRef.current?.scrollTo({
        top: positions.get(id + path)?.scrollTop ?? 0,
        left: 0,
      });
    }, 0);

    return () => {
      if (listRef.current && isVirtuosoList(listRef.current)) {
        listRef.current?.getState((state) => positions.set(id + path, state));
      }
    };
  }, [id, path]);

  return (
    <div className="size-full m-auto" {...middleClick}>
      <FileBrowser
        files={files}
        folderChain={folderChain}
        onFileAction={actionHandler()}
        fileActions={fileActionsToUse}
        breakpoint={breakpoint}
        defaultFileViewActionId={defaultViewId}
        disableEssentailFileActions={disabledActions}
      >
        <FileViewModeObserver onGridModeChange={handleGridModeChange} />
        <FileNavbar breakpoint={breakpoint} />
        <FileToolbar className="pt-2" />
        <FileList
          hasNextPage={hasNextPage}
          isNextPageLoading={isFetchingNextPage}
          loadNextPage={fetchNextPage}
          ref={listRef}
        />
        <FileContextMenu />
      </FileBrowser>
      {modalOperation === FbActions.OpenFiles.id && modalOpen && (
        <PreviewModal shareId={params.id} shareToken={token} files={files} view="shared" path="" />
      )}
    </div>
  );
});
