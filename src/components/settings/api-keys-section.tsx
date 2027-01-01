import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Input } from "@tw-material/react";
import toast from "react-hot-toast";

import IcRoundContentCopy from "~icons/ic/round-content-copy";
import DeleteIcon from "~icons/material-symbols/delete";

import { $api } from "@/utils/api";
import { copyDataToClipboard } from "@/utils/common";
import type { components } from "@/lib/api";

const formatDate = (value?: string) => {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
};

export const APIKeysSection = () => {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [createdKey, setCreatedKey] = useState<
    components["schemas"]["UserAPIKeyCreated"] | null
  >(null);

  const { data: keys, isLoading, isError, refetch } = $api.useQuery(
    "get",
    "/users/api-keys",
  );

  const createKey = $api.useMutation("post", "/users/api-keys");
  const revokeKey = $api.useMutation("delete", "/users/api-keys/{id}", {
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: $api.queryOptions("get", "/users/api-keys").queryKey,
      });
      toast.success("API key revoked");
    },
    onError: () => toast.error("Could not revoke API key"),
  });

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    try {
      const result = await createKey.mutateAsync({ body: { name: cleanName } });
      createKey.reset();
      setCreatedKey(result);
      setName("");
      await queryClient.invalidateQueries({
        queryKey: $api.queryOptions("get", "/users/api-keys").queryKey,
      });
    } catch {
      toast.error("Could not create API key");
    }
  };

  const handleCopy = async () => {
    if (!createdKey) return;
    try {
      await copyDataToClipboard([createdKey.token]);
      toast.success("API key copied");
    } catch {
      toast.error("Could not copy API key");
    }
  };

  return (
    <section className="bg-surface-container-low rounded-3xl p-6 border border-outline-variant/50">
      <div className="mb-6">
        <h3 className="text-xl font-semibold mb-1">API Keys</h3>
        <p className="text-sm text-on-surface-variant">
          Use a key in place of a session access_token (
          <a
            href="https://github.com/BenjiThatFoxGuy/bclone"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline decoration-2 underline-offset-4"
          >
            bclone
          </a>
          , OpenList and so on);
          compatibility is best effort, and only bclone is guaranteed to be fully compatible. Keys are shown only once and give full access to your
          account. Unlike session tokens they are stable and do not expire, so revoke any you
          think has leaked. Logging out of the session that created a key also revokes it.
        </p>
      </div>

      <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-3 mb-6">
        <Input
          aria-label="API key name"
          value={name}
          onValueChange={setName}
          maxLength={64}
          placeholder="Name this key, e.g. backup script"
          autoComplete="off"
          classNames={{ inputWrapper: "bg-surface-container border-none" }}
        />
        <Button
          type="submit"
          variant="filled"
          isLoading={createKey.isPending}
          isDisabled={!name.trim() || createKey.isPending}
          className="shrink-0"
        >
          Create API key
        </Button>
      </form>

      {createdKey && (
        <div className="mb-6 rounded-2xl border border-primary/40 bg-primary-container/20 p-4 space-y-3">
          <div>
            <p className="font-medium">Copy this key now</p>
            <p className="text-sm text-on-surface-variant">
              It will not be shown again. Store it like a password.
            </p>
          </div>
          <code className="block max-h-32 overflow-auto rounded-xl bg-surface-container p-3 text-xs break-all select-all">
            {createdKey.token}
          </code>
          <div className="flex gap-2">
            <Button
              startContent={<IcRoundContentCopy className="size-4" />}
              variant="filledTonal"
              onPress={handleCopy}
            >
              Copy key
            </Button>
            <Button variant="text" onPress={() => setCreatedKey(null)}>
              Done
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {isLoading && <p className="text-sm text-on-surface-variant">Loading API keys…</p>}
        {isError && (
          <div className="flex items-center gap-3 text-sm text-error">
            <span>Could not load API keys.</span>
            <Button variant="text" onPress={() => void refetch()}>
              Retry
            </Button>
          </div>
        )}
        {!isLoading && !isError && keys?.length === 0 && (
          <p className="text-sm text-on-surface-variant">No API keys yet.</p>
        )}
        {keys?.map((key) => (
          <div
            key={key.id}
            className="rounded-2xl bg-surface-container border border-outline-variant/30 p-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-medium break-words">{key.name}</p>
                <p className="text-xs text-on-surface-variant mt-1">
                  Created {formatDate(key.createdAt)} · Last used {formatDate(key.lastUsedAt)}
                </p>
              </div>
              <Button
                variant="text"
                className="shrink-0 text-error"
                isLoading={revokeKey.isPending}
                onPress={() => revokeKey.mutate({ params: { path: { id: key.id } } })}
              >
                <DeleteIcon className="size-4" />
                Revoke
              </Button>
            </div>
            {(key.lastUsedIp || key.lastUsedUserAgent) && (
              <div className="mt-3 space-y-1 border-t border-outline-variant/30 pt-3 text-xs text-on-surface-variant">
                {key.lastUsedIp && <p className="break-all">IP: {key.lastUsedIp}</p>}
                {key.lastUsedUserAgent && (
                  <p className="break-all">User-Agent: {key.lastUsedUserAgent}</p>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};
