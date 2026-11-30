import { test } from "node:test";
import assert from "node:assert/strict";

// The query options read window.location when deriving thumbnail URLs.
globalThis.window = { location: { origin: "https://drive.example" } };
globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

// Immer needs the MapSet plugin for zustand settings state (it holds a Set).
const { enableMapSet } = await import("immer");
enableMapSet();

const { shareQueries, fileQueries } = await import("../src/utils/query-options.ts");
const { useSettingsStore } = await import("../src/utils/stores/settings.ts");

useSettingsStore.setState((state) => ({
  ...state,
  settings: { ...state.settings, resizerHost: "https://img.example" },
}));

const shareParams = { id: "share-id", password: "", token: "signed-token", path: "" };
const page = {
  items: [
    {
      id: "video-id",
      name: "clip.mp4",
      type: "file",
      mimeType: "video/mp4",
      size: "100",
      updatedAt: "2026-01-01",
    },
  ],
  meta: { currentPage: 1, totalPages: 1, totalFiles: 1, pageSize: 1 },
};
const data = { pages: [page], pageParams: [1] };

test("share files have no thumbnail URL outside grid view", () => {
  const files = shareQueries.list(shareParams, false).select(data);
  assert.equal(files.length, 1);
  assert.equal(files[0].thumbnailUrl, "");
  assert.equal(files[0].previewType, "video");
});

test("share files derive a tokenised thumbnail URL in grid view", () => {
  const files = shareQueries.list(shareParams, true).select(data);
  assert.equal(files.length, 1);
  assert.match(files[0].thumbnailUrl, /^https:\/\/img\.example\/insecure\/w:360\/plain\//);
  assert.match(decodeURIComponent(files[0].thumbnailUrl), /shareToken=signed-token/);
  assert.match(
    decodeURIComponent(files[0].thumbnailUrl),
    /\/api\/shares\/share-id\/files\/video-id\/thumb/,
  );
});

test("owned files have no thumbnail URL outside grid view", () => {
  const files = fileQueries
    .list({ view: "my-drive", params: { path: "/" } }, "session-hash", false)
    .select(data);
  assert.equal(files.length, 1);
  assert.equal(files[0].thumbnailUrl, "");
});
