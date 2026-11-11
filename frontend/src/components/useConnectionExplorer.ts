import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Edge, Node } from "@azmuth-hld/contracts";
import { declaredPath } from "../graph/declaredPath";

interface ExplorerInputs {
  readonly nodes: readonly Node[];
  readonly edges: readonly Edge[];
  /** False while traffic plays or a presentation walk runs: the explorer only reads the static design. */
  readonly available: boolean;
  readonly dockSelection: boolean;
  readonly inspectorVisible: boolean;
  /** Where focus returns when the explorer closes. */
  readonly restoreFocus: () => void;
}

/** The connection explorer's picks, the declared path between them, and what that path highlights. */
export function useConnectionExplorer({ nodes, edges, available, dockSelection, inspectorVisible, restoreFocus }: ExplorerInputs) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(restoreFocus);
  }, [restoreFocus]);
  const startId = nodes.some((node) => node.id === start) ? start : (nodes[0]?.id ?? "");
  const endId = nodes.some((node) => node.id === end) ? end : "";
  const path = useMemo(() => endId === "" ? null : declaredPath(nodes, edges, startId, endId), [nodes, edges, startId, endId]);
  useEffect(() => {
    if (!dockSelection || inspectorVisible) setOpen(false);
  }, [dockSelection, inspectorVisible]);
  const highlighted = open && available;
  const edgeIds = useMemo(() => new Set(highlighted ? path?.edges.map((edge) => edge.id) ?? [] : []), [highlighted, path]);
  const nodeIds = useMemo(() => new Set(highlighted ? path?.nodeIds ?? [] : []), [highlighted, path]);
  return { open, setOpen, triggerRef, close, startId, endId, setStart, setEnd, path, visible: highlighted && nodes.length > 0, edgeIds, nodeIds };
}
