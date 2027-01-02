/**
 * Pointer state machine for the podcast seek slider.
 *
 * Ported from the Min Radio app's `src/episode-seek.mjs` (same owner), whose
 * behaviour was verified on a real iPhone: horizontal movement previews and
 * commits on release; a vertical intent or a cancelled pointer restores the
 * media position without seeking; a tap seeks; the synthetic click after a
 * committed drag is suppressed. `touch-action: pan-y` on the bar lets vertical
 * page scrolling start on the slider while horizontal drags belong to us.
 *
 * The visible track/fill/thumb live in CSS; this module only maps pointer
 * positions to a 0..1 fraction and calls back.
 */
export interface PodcastSeekOptions {
  /** Duration in seconds; 0 while the episode metadata is not known yet. */
  getDuration: () => number;
  /** Commit a seek to the given fraction (0..1) of the duration. */
  seekToFraction: (fraction: number) => void;
  /** Show a preview at this fraction while dragging. */
  onPreview: (fraction: number) => void;
  /** Restore the live position (drag cancelled, vertical gesture, release). */
  onRestore: () => void;
}

export function installPodcastSeekPointerHandlers(bar: HTMLElement, opts: PodcastSeekOptions): () => void {
  const { getDuration, seekToFraction, onPreview, onRestore } = opts;
  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let axis: "x" | "y" | null = null;
  let previewFraction: number | null = null;
  let suppressClickUntil = 0;

  const fractionAt = (clientX: number): number | null => {
    const rect = bar.getBoundingClientRect();
    if (!rect.width) return null;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const clear = (pointerId?: number) => {
    const capturedId = activePointerId;
    activePointerId = null;
    axis = null;
    previewFraction = null;
    bar.classList.remove("dragging");
    const id = pointerId ?? capturedId;
    if (id != null) {
      try {
        if (bar.hasPointerCapture(id)) bar.releasePointerCapture(id);
      } catch {
        /* capture may already have been released */
      }
    }
  };

  const restore = (pointerId?: number) => {
    if (activePointerId == null) return;
    // A cancelled gesture can still be followed by a click in some engines:
    // WebKit dispatches it to the pointer-captured slider even when the
    // pointer was released outside (measured in the WebKit e2e project). The
    // click must not seek to where the cancelled gesture started.
    suppressClickUntil = Date.now() + 400;
    clear(pointerId);
    onRestore();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (
      !event.isPrimary ||
      (event.pointerType === "mouse" && event.button !== 0) ||
      !(getDuration() > 0)
    ) {
      return;
    }
    if (activePointerId != null) restore();
    const fraction = fractionAt(event.clientX);
    if (fraction == null) return;
    activePointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    axis = null;
    previewFraction = fraction;
    bar.classList.add("dragging");
    onPreview(fraction);
    try {
      bar.setPointerCapture(event.pointerId);
    } catch {
      /* capture is optional */
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== activePointerId) return;
    if (axis == null) {
      const dx = Math.abs(event.clientX - startX);
      const dy = Math.abs(event.clientY - startY);
      if (dx < 8 && dy < 8) return;
      axis = dx >= dy ? "x" : "y";
      if (axis === "y") {
        restore(event.pointerId);
        return;
      }
    }
    if (axis !== "x") return;
    previewFraction = fractionAt(event.clientX);
    if (previewFraction != null) onPreview(previewFraction);
  };

  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerId !== activePointerId) return;
    const fraction = fractionAt(event.clientX) ?? previewFraction;
    const dx = Math.abs(event.clientX - startX);
    const dy = Math.abs(event.clientY - startY);
    const releaseAxis = axis ?? (dx < 8 && dy < 8 ? null : dx >= dy ? "x" : "y");
    const shouldCommit = releaseAxis === "x";
    if (shouldCommit) suppressClickUntil = Date.now() + 400;
    clear(event.pointerId);
    if (shouldCommit && fraction != null && getDuration() > 0) {
      seekToFraction(fraction);
    }
    onRestore();
  };

  const onClick = (event: MouseEvent) => {
    // Keyboard-synthesised clicks (detail 0) are handled by the bar's keydown.
    const pointerType = (event as MouseEvent & { pointerType?: string }).pointerType;
    if (event.detail === 0 || pointerType === "" || !(getDuration() > 0)) return;
    if (Date.now() <= suppressClickUntil) {
      suppressClickUntil = 0;
      event.preventDefault();
      return; // suppress the synthetic click following a committed pointer drag
    }
    const fraction = fractionAt(event.clientX);
    if (fraction != null) seekToFraction(fraction);
  };

  const onPointerCancel = (event: PointerEvent) => restore(event.pointerId);
  const onLostPointerCapture = (event: PointerEvent) => restore(event.pointerId);
  const onPointerLeave = (event: PointerEvent) => {
    if (event.pointerId === activePointerId && !bar.hasPointerCapture(event.pointerId)) {
      restore(event.pointerId);
    }
  };

  const listeners: Array<[string, EventListener]> = [
    ["pointerdown", onPointerDown as EventListener],
    ["pointermove", onPointerMove as EventListener],
    ["pointerup", onPointerUp as EventListener],
    ["click", onClick as EventListener],
    ["pointercancel", onPointerCancel as EventListener],
    ["lostpointercapture", onLostPointerCapture as EventListener],
    ["pointerleave", onPointerLeave as EventListener],
  ];
  for (const [type, listener] of listeners) bar.addEventListener(type, listener);

  return () => {
    restore();
    for (const [type, listener] of listeners) bar.removeEventListener(type, listener);
  };
}
