"use client";

import { type Sample, uploadListResponseSchema } from "@soundalike/contracts";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { describeError, request, requestEmpty } from "@/lib/api";
import { checkBatch } from "./validate";

export type LocalUpload = { key: string; name: string; problem: string | null };

const KEY = ["uploads"];
const REMOVE_KEY = ["uploads", "remove"];
const POLL_MS = 1500;

const isUnfinished = (sample: Sample) =>
  sample.status === "pending" || sample.status === "processing";

export function useUploads() {
  const client = useQueryClient();
  const [local, setLocal] = useState<LocalUpload[]>([]);
  const queue = useRef(Promise.resolve());

  const list = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => request("/uploads", uploadListResponseSchema, { signal }),
    refetchInterval: (query) => (query.state.data?.samples.some(isUnfinished) ? POLL_MS : false),
  });

  const readyCount = list.data?.samples.filter((sample) => sample.status === "ready").length;
  const working =
    local.some((item) => !item.problem) || Boolean(list.data?.samples.some(isUnfinished));
  const previousReady = useRef(readyCount);
  useEffect(() => {
    if (working) return;
    if (previousReady.current !== undefined && readyCount !== previousReady.current)
      client.invalidateQueries({ queryKey: ["results"] });
    previousReady.current = readyCount;
  }, [readyCount, working, client]);

  async function sendOne(key: string, file: File) {
    const body = new FormData();
    body.append("files", file);
    try {
      const response = await request("/uploads", uploadListResponseSchema, {
        method: "POST",
        body,
      });
      await client.cancelQueries({ queryKey: KEY });
      client.setQueryData<typeof response>(KEY, (current) => ({
        samples: [
          ...response.samples,
          ...(current?.samples ?? []).filter(
            (sample) => !response.samples.some((added) => added.id === sample.id),
          ),
        ],
      }));
      setLocal((items) => items.filter((item) => item.key !== key));
      client.invalidateQueries({ queryKey: KEY });
    } catch (error) {
      const { title, description } = describeError(error);
      setLocal((items) =>
        items.map((item) =>
          item.key === key ? { ...item, problem: `${title}. ${description}` } : item,
        ),
      );
    }
  }

  function add(files: File[]) {
    const batch = checkBatch(files).map((entry) => ({ ...entry, key: crypto.randomUUID() }));
    setLocal((items) => [
      ...batch.map(({ key, file, problem }) => ({ key, name: file.name, problem })),
      ...items,
    ]);
    for (const { key, file, problem } of batch) {
      if (!problem) queue.current = queue.current.then(() => sendOne(key, file));
    }
  }

  const remove = useMutation({
    mutationKey: REMOVE_KEY,
    mutationFn: (sample: Sample) => requestEmpty(`/uploads/${sample.id}`, { method: "DELETE" }),
    onSettled: () => client.invalidateQueries({ queryKey: KEY }),
  });

  const removing = useMutationState({
    filters: { mutationKey: REMOVE_KEY, status: "pending" },
    select: (mutation) => (mutation.state.variables as Sample).id,
  });

  return {
    list,
    local,
    add,
    remove,
    removing,
    dismiss: (key: string) => setLocal((items) => items.filter((item) => item.key !== key)),
  };
}
