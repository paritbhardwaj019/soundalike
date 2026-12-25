"use client";

import { useSyncExternalStore } from "react";
import { IconButton } from "./button";
import { CloseIcon } from "./icons";

type Toast = { id: number; title: string; description: string };

const EMPTY: Toast[] = [];
const LIFETIME_MS = 6000;
let toasts = EMPTY;
let nextId = 0;
const listeners = new Set<() => void>();

function set(next: Toast[]) {
  toasts = next;
  for (const listener of listeners) listener();
}

function dismiss(id: number) {
  set(toasts.filter((toast) => toast.id !== id));
}

export function showToast(toast: Omit<Toast, "id">) {
  const id = ++nextId;
  set([...toasts.slice(-2), { ...toast, id }]);
  setTimeout(() => dismiss(id), LIFETIME_MS);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function Toaster() {
  const items = useSyncExternalStore(
    subscribe,
    () => toasts,
    () => EMPTY,
  );
  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((toast) => (
        <div key={toast.id} className="toast">
          <div>
            <strong>{toast.title}</strong>
            <p>{toast.description}</p>
          </div>
          <IconButton label="Dismiss notification" onClick={() => dismiss(toast.id)}>
            <CloseIcon />
          </IconButton>
        </div>
      ))}
    </div>
  );
}
