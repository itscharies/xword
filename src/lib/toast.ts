// App-wide toasts: brief confirmations ("Draft saved") that any component can
// raise with showToast() and <Toasts /> (mounted once in App) displays.

export interface Toast {
  id: number;
  message: string;
  kind: "info" | "error";
}

type Listener = (toasts: Toast[]) => void;

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l(toasts);
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Show a message for a few seconds — errors linger longer. A repeat of a
 *  message already up replaces it rather than stacking. */
export function showToast(message: string, kind: Toast["kind"] = "info") {
  const id = nextId++;
  toasts = [...toasts.filter((t) => t.message !== message), { id, message, kind }];
  emit();
  window.setTimeout(() => dismissToast(id), kind === "error" ? 6000 : 3000);
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener(toasts);
  return () => {
    listeners.delete(listener);
  };
}
