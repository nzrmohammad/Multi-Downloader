import { useRef, useState } from "preact/hooks";

/** Shared touch drag-to-close gesture for modal sheets. */
export function useDragToClose(onClose: () => void, disabled = false, threshold = 75) {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef<number | null>(null);

  function resetDrag() {
    startYRef.current = null;
    setDragging(false);
    setDragY(0);
  }

  const handleHandlers = {
    onTouchStart: (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("button") || disabled || e.touches.length !== 1) return;
      startYRef.current = e.touches[0].clientY;
      setDragging(true);
    },
    onTouchMove: (e: TouchEvent) => {
      if (startYRef.current === null) return;
      setDragY(Math.max(0, e.touches[0].clientY - startYRef.current));
    },
    onTouchEnd: () => {
      const shouldClose = dragY > threshold && !disabled;
      resetDrag();
      if (shouldClose) onClose();
    },
  };

  return { dragY, dragging, resetDrag, handleHandlers };
}
