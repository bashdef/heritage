import { useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Handle,
  Position,
  Controls,
  MiniMap,
  Background,
  type ReactFlowInstance,
  type Node,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { branch, initials, names, years, type Row } from "./domain";
import { blob } from "./store";
import { ChevronDown, ChevronUp } from "lucide-react";
export function Photo({ path, alt = "" }: { path: string; alt?: string }) {
  const [src, set] = useState("");
  useEffect(() => {
    let active = true,
      url = "";
    set("");
    blob(path)
      .then((b) => {
        if (active && b.type.startsWith("image/")) {
          url = URL.createObjectURL(b);
          set(url);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [path]);
  return src ? <img src={src} alt={alt} /> : <span>…</span>;
}
export function Avatar({ p }: { p: Row }) {
  return (
    <span className="avatar">
      {p.portrait ? <Photo path={p.portrait} alt={p.name} /> : initials(p)}
    </span>
  );
}
type CardData = {
  person: Row;
  open: (x: string) => void;
  collapse: () => void;
  folded: boolean;
  hasKids: boolean;
  highlight: boolean;
};
type CardNode = Node<CardData, "profile">;
function Card({ data: d }: { data: CardData }) {
  const p = d.person;
  return (
    <div className={"card " + (d.highlight ? "active" : "")}>
      <Handle type="target" position={Position.Top} />
      <Handle id="left" type="target" position={Position.Left} />
      <button className="identity" onClick={() => d.open(p.id)}>
        <Avatar p={p} />
        <span>
          <span className="card-name" title={names(p)}>
            {names(p)}
          </span>
          <small>{years(p) || "Даты неизвестны"}</small>
        </span>
      </button>
      {d.hasKids && (
        <button
          className="fold"
          title={d.folded ? "Раскрыть ветвь" : "Свернуть ветвь"}
          onClick={d.collapse}
        >
          {d.folded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
      )}
      <Handle type="source" position={Position.Bottom} />
      <Handle id="right" type="source" position={Position.Right} />
    </div>
  );
}
const nodeTypes = { profile: Card };
export function layout(people: Row[], edges: Row[]) {
  const positions = new Map<string, { x: number; y: number }>();
  const free = (x: number, y: number) => {
    while (
      [...positions.values()].some(
        (p) => Math.abs(p.y - y) < 130 && Math.abs(p.x - x) < 250,
      )
    )
      x += 280;
    return { x, y };
  };
  for (const p of people)
    if (p.x && p.y)
      positions.set(p.id, {
        x: ((+p.x - 136.5) * 280) / 171,
        y: ((+p.y - 287.25) * 210) / 228,
      });
  let rest = people.filter((p) => !positions.has(p.id));
  while (rest.length) {
    let p = rest[0],
      x = 0,
      y = 0;
    const edge = edges.find(
      (e) =>
        positions.has(e.a) !== positions.has(e.b) &&
        rest.some((r) => r.id === e.a || r.id === e.b),
    );
    if (edge) {
      const from = positions.has(edge.a);
      const base = positions.get(from ? edge.a : edge.b)!;
      p = rest.find((t) => t.id === (from ? edge.b : edge.a))!;
      x = base.x + (edge.rel === "partner" ? 280 : 0);
      y = base.y + (edge.rel === "parent" ? (from ? 210 : -210) : 0);
    }
    positions.set(p.id, free(x, y));
    rest = rest.filter((t) => t !== p);
  }
  return positions;
}
export function Tree({
  people,
  edges,
  open,
  focus,
  chosen,
  path,
  jump,
}: {
  people: Row[];
  edges: Row[];
  open: (x: string) => void;
  focus: string;
  chosen: string;
  path: string[];
  jump: { id: string };
}) {
  const [fold, setFold] = useState<string[]>([]);
  const [flow, setFlow] = useState<ReactFlowInstance<CardNode, Edge>>();
  const coords = useMemo(() => layout(people, edges), [people, edges]);
  const visible = useMemo(() => {
    const ids = focus ? branch(focus, edges) : new Set(people.map((p) => p.id));
    for (const f of fold)
      for (const key of branch(f, edges, "a")) if (key !== f) ids.delete(key);
    return ids;
  }, [focus, fold, people, edges]);
  const nodes: CardNode[] = people
    .filter((p) => visible.has(p.id))
    .map((p) => ({
      id: p.id,
      type: "profile",
      position: coords.get(p.id)!,
      width: 234,
      height: 96,
      data: {
        person: p,
        open,
        folded: fold.includes(p.id),
        hasKids: edges.some((e) => e.a === p.id && e.rel === "parent"),
        collapse: () =>
          setFold((f) =>
            f.includes(p.id) ? f.filter((i) => i !== p.id) : [...f, p.id],
          ),
        highlight: chosen === p.id || path.includes(p.id),
      },
    }));
  const lines: Edge[] = edges
    .filter((e) => visible.has(e.a) && visible.has(e.b))
    .map((e) => {
      const partner = e.rel === "partner",
        on = path.includes(e.a) && path.includes(e.b);
      const flip = partner && coords.get(e.a)!.x > coords.get(e.b)!.x;
      return {
        id: e.id,
        source: flip ? e.b : e.a,
        target: flip ? e.a : e.b,
        sourceHandle: partner ? "right" : undefined,
        targetHandle: partner ? "left" : undefined,
        type: "smoothstep",
        style: {
          stroke: on ? "#a14629" : partner ? "#ad704a" : "#948973",
          strokeWidth: on ? 4 : 1.6,
          strokeDasharray: e.status === "Требует проверки" ? "6 4" : "",
        },
      };
    });
  useEffect(() => {
    if (!flow) return;
    setFold([]);
    const pos = coords.get(jump.id || focus || people[0]?.id);
    const t = setTimeout(() => {
      if (path.length)
        flow.fitView({
          nodes: path.map((id) => ({ id })),
          padding: 0.25,
          duration: 350,
        });
      else if (pos)
        flow.setCenter(pos.x + 117, pos.y + 48, {
          zoom: innerWidth < 600 ? 0.73 : 1,
          duration: 300,
        });
    }, 120);
    return () => clearTimeout(t);
  }, [flow, jump, focus, path]);
  return (
    <ReactFlow<CardNode, Edge>
      nodes={nodes}
      edges={lines}
      nodeTypes={nodeTypes}
      onInit={setFlow}
      minZoom={0.025}
      maxZoom={2}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      onlyRenderVisibleElements
      deleteKeyCode={null}
    >
      <Background gap={24} color="#c7bca6" size={1} />
      <Controls showInteractive={false} />
      <MiniMap pannable zoomable nodeColor="#916446" maskColor="#e9e1d6aa" />
    </ReactFlow>
  );
}
