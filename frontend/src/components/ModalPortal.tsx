import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";

interface Props {
  children: ComponentChildren;
}

/** Single portal entry point for modals and fullscreen overlays. */
export function ModalPortal({ children }: Props) {
  return typeof document !== "undefined" ? createPortal(children, document.body) : <>{children}</>;
}
