import { useEffect, useRef } from "react";

const LAYER_SELECTOR = ".sheet-wrap, .live-room, .tip-wrap";

function focusables(root: HTMLElement): HTMLElement[] {
  const nodes = root.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  return Array.from(nodes).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

/**
 * Keeps keyboard users inside the top sheet:
 * sets dialog roles, moves focus in, traps Tab, closes on Escape,
 * and gives focus back when the sheet closes.
 */
export function useOverlayA11y(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const layers = Array.from(document.querySelectorAll<HTMLElement>(LAYER_SELECTOR));
    const root = layers[layers.length - 1];
    if (!root) return;

    if (!root.hasAttribute("role")) {
      root.setAttribute("role", "dialog");
      root.setAttribute("aria-modal", "true");
    }

    if (!root.contains(document.activeElement)) {
      const first = focusables(root)[0];
      if (first) first.focus({ preventScroll: true });
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !root) return;
      const list = focusables(root);
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [open]);
}
