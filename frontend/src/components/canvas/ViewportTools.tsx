import { useReactFlow, useStore, useStoreApi, useViewport } from "@xyflow/react";
import { useEffect } from "react";

/** A live view control, subscribed to React Flow rather than a second zoom state. */
export function ViewportTools({ onFit }: { readonly onFit: () => void }) {
  const flow = useReactFlow();
  const { zoom } = useViewport();
  const store = useStoreApi();
  const connectable = useStore(state => state.nodesConnectable);
  useEffect(() => {
    if (!connectable) { store.getState().cancelConnection(); store.setState({ connectionClickStartHandle: null }); }
  }, [connectable, store]);
  useEffect(() => {
    const cancel = () => { store.getState().cancelConnection(); store.setState({ connectionClickStartHandle: null }); };
    const keyDown = (event: KeyboardEvent) => { if (event.key === "Escape") cancel(); };
    const pointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest(".react-flow__handle") && store.getState().connectionClickStartHandle !== null) cancel();
    };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("pointerdown", pointerDown);
    window.addEventListener("blur", cancel);
    return () => { window.removeEventListener("keydown", keyDown); window.removeEventListener("pointerdown", pointerDown); window.removeEventListener("blur", cancel); };
  }, [store]);
  return <div className="viewport-tools nopan nodrag" role="group" aria-label="Zoom">
    <button type="button" aria-label="Zoom out" onClick={() => { void flow.zoomOut({ duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150 }); }}>−</button>
    <span className="viewport-tools__percentage" aria-label={`Zoom ${Math.round(zoom * 100)} percent`}>{Math.round(zoom * 100)}%</span>
    <button type="button" aria-label="Zoom in" onClick={() => { void flow.zoomIn({ duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150 }); }}>+</button>
    <span className="viewport-tools__divider" />
    <button type="button" onClick={onFit} title="Fit the whole diagram">Fit</button>
  </div>;
}
