/** Window event any screen can dispatch to open the global capture overlay. */
export const CAPTURE_OPEN_EVENT = "milife:capture-open";

/** Opens the capture overlay owned by the app shell. Client-only. */
export function requestCapture(): void {
  window.dispatchEvent(new Event(CAPTURE_OPEN_EVENT));
}
