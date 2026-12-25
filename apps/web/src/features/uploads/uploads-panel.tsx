"use client";

import type { Sample, SampleStatus } from "@soundalike/contracts";
import { useRef, useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { CloseIcon, PlayIcon, SimilarIcon, StopIcon, TrashIcon } from "@/components/ui/icons";
import { isSounding } from "@/features/player/machine";
import { getPlayer, usePlayer } from "@/features/player/use-player";
import { describeError } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import type { useUploads } from "./use-uploads";
import { ACCEPT_ATTRIBUTE, UPLOAD_LIMITS } from "./validate";

const STATUS_TEXT: Record<SampleStatus, string> = {
  pending: "Pending",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
};

const UNKNOWN_FAILURE = "Something went wrong. Delete it and add it again.";

function UploadRow({
  sample,
  onSimilar,
  onRemove,
  removing,
}: {
  sample: Sample;
  onSimilar: (sample: Sample) => void;
  onRemove: (sample: Sample) => void;
  removing: boolean;
}) {
  const player = usePlayer();
  const sounding = player.id === sample.id && isSounding(player.status);
  const ready = sample.status === "ready";
  return (
    <li className="upload" data-status={sample.status}>
      <IconButton
        label={`${sounding ? "Stop" : "Play"} ${sample.name}`}
        tip={sounding ? "Stop" : "Play"}
        variant={sounding ? "signal" : "solid"}
        disabled={!ready}
        onClick={() => getPlayer().toggle(sample)}
      >
        {sounding ? <StopIcon /> : <PlayIcon />}
      </IconButton>
      <div className="min-w-0">
        <p className="truncate" title={sample.name}>
          {sample.name}
        </p>
        <p className="meta">
          <span className="status">{STATUS_TEXT[sample.status]}</span>
          {ready ? ` · ${sample.category} · ${formatDuration(sample.durationMs)}` : null}
        </p>
        {sample.status === "failed" ? (
          <p className="problem">{sample.failureReason ?? UNKNOWN_FAILURE}</p>
        ) : null}
        {player.id === sample.id && player.status === "error" ? (
          <p className="problem" role="alert">
            It didn't play. It may have expired, or the server is unreachable.
          </p>
        ) : null}
      </div>
      <IconButton
        label={`Find sounds similar to ${sample.name}`}
        tip="Find similar"
        disabled={!ready}
        onClick={() => onSimilar(sample)}
      >
        <SimilarIcon />
      </IconButton>
      <IconButton
        label={`Delete ${sample.name}`}
        tip="Delete"
        loading={removing}
        onClick={() => onRemove(sample)}
      >
        {removing ? null : <TrashIcon />}
      </IconButton>
    </li>
  );
}

export function UploadsPanel({
  open,
  onClose,
  onSimilar,
  uploads,
}: {
  open: boolean;
  onClose: () => void;
  onSimilar: (sample: Sample) => void;
  uploads: ReturnType<typeof useUploads>;
}) {
  const { list, local, add, remove, removing, dismiss } = uploads;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const samples = list.data?.samples ?? [];

  return (
    <Dialog open={open} onClose={onClose} title="Your sounds" variant="drawer">
      <p className="note">
        Uploads are private to this browser and deleted after 24 hours. They show up in your
        searches.
      </p>
      <button
        type="button"
        className="dropzone"
        data-over={over || undefined}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          add([...event.dataTransfer.files]);
        }}
      >
        <strong>Drop files here or pick them</strong>
        <span className="meta">{UPLOAD_LIMITS}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        multiple
        hidden
        onChange={(event) => {
          add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <ul className="upload-list" aria-label="Uploads" aria-live="polite">
        {local.map((item) => (
          <li key={item.key} className="upload" data-status={item.problem ? "failed" : "sending"}>
            <span className="upload-slot">
              {item.problem ? "!" : <span className="spinner" aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <p className="truncate" title={item.name}>
                {item.name}
              </p>
              <p className="meta">
                <span className="status">{item.problem ? "Not added" : "Sending"}</span>
              </p>
              {item.problem ? <p className="problem">{item.problem}</p> : null}
            </div>
            {item.problem ? (
              <IconButton
                label={`Dismiss ${item.name}`}
                tip="Dismiss"
                onClick={() => dismiss(item.key)}
              >
                <CloseIcon />
              </IconButton>
            ) : null}
          </li>
        ))}
        {samples.map((sample) => (
          <UploadRow
            key={sample.id}
            sample={sample}
            onSimilar={onSimilar}
            onRemove={remove.mutate}
            removing={removing.includes(sample.id)}
          />
        ))}
      </ul>
      {remove.isError ? (
        <p className="problem" role="alert">
          {describeError(remove.error).title}. {describeError(remove.error).description}
        </p>
      ) : null}
      {list.isError ? (
        <div className="panel-state">
          <strong>{describeError(list.error).title}</strong>
          <p>{describeError(list.error).description}</p>
          <Button onClick={() => list.refetch()} loading={list.isFetching}>
            Try again
          </Button>
        </div>
      ) : null}
      {list.isPending ? <p className="panel-state meta">Loading your sounds…</p> : null}
      {list.isSuccess && !samples.length && !local.length ? (
        <p className="panel-state meta">No uploads yet.</p>
      ) : null}
    </Dialog>
  );
}
