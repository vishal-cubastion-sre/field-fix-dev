import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  MarkerType,
  Position,
  Handle,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import dagre from 'dagre';

import '@xyflow/react/dist/style.css';

import dataManagementService, {
  type SchemaGraph as SchemaGraphData,
  type SchemaGraphNode,
} from '../services/dataManagementService';

type GraphNodeData = SchemaGraphNode & {
  highlighted: boolean;
  dimmed: boolean;
  onOpenBrowser?: (tableName: string) => void;
  onOpenSchema?: (tableName: string) => void;
};

const NODE_W = 220;
const NODE_H = 86;

const DOMAIN_COLORS: Record<string, { border: string; bg: string; chip: string; text: string }> = {
  FIELD_FIX: { border: '#d80c0c', bg: '#fff3f3', chip: '#fde2e2', text: '#7f1212' },
  MASTER_DATA: { border: '#0369a1', bg: '#eff6ff', chip: '#dbeafe', text: '#0c4a6e' },
  MAPPING: { border: '#7c3aed', bg: '#f5f3ff', chip: '#ede9fe', text: '#4c1d95' },
  GD_DICT: { border: '#0891b2', bg: '#ecfeff', chip: '#cffafe', text: '#155e75' },
  USER_MGMT: { border: '#15803d', bg: '#f0fdf4', chip: '#dcfce7', text: '#14532d' },
  INTEGRATIONS: { border: '#c2410c', bg: '#fff7ed', chip: '#ffedd5', text: '#7c2d12' },
  NOTIFICATIONS: { border: '#a16207', bg: '#fefce8', chip: '#fef3c7', text: '#713f12' },
  ADMIN: { border: '#475569', bg: '#f1f5f9', chip: '#e2e8f0', text: '#1e293b' },
  MIGRATION: { border: '#be185d', bg: '#fdf2f8', chip: '#fce7f3', text: '#831843' },
  OTHER: { border: '#475569', bg: '#f8fafc', chip: '#e2e8f0', text: '#1e293b' },
};

function colorsFor(domain: string) {
  return DOMAIN_COLORS[domain] ?? DOMAIN_COLORS.OTHER;
}

/** Custom React Flow node that renders a table card. */
function TableNode({ data }: NodeProps) {
  const d = data as unknown as GraphNodeData;
  const colors = colorsFor(d.domain);
  return (
    <div
      className={
        'rounded-md border bg-white px-3 py-2 shadow-sm transition-opacity ' +
        (d.dimmed ? 'opacity-30 ' : '') +
        (d.highlighted ? 'ring-2 ring-offset-1 ' : '')
      }
      style={{
        width: NODE_W,
        minHeight: NODE_H,
        borderColor: colors.border,
        background: colors.bg,
        // @ts-expect-error CSS custom property used by ring utility
        '--tw-ring-color': colors.border,
      }}
    >
      <Handle
        type="target"
        position={Position.Top}
        style={{ background: colors.border, width: 8, height: 8 }}
      />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-gray-900" title={d.table}>
            {d.table}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span
              className="rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide"
              style={{ background: colors.chip, color: colors.text }}
            >
              {d.domainLabel}
            </span>
            <span className="text-[11px] text-gray-500">{d.columnCount} cols</span>
            {d.writable && (
              <span className="rounded bg-emerald-50 px-1 py-px text-[10px] font-medium text-emerald-700">
                W
              </span>
            )}
          </div>
        </div>
      </div>
      {d.primaryKey.length > 0 && (
        <div className="mt-1 truncate font-mono text-[11px] text-gray-600" title={d.primaryKey.join(', ')}>
          PK: {d.primaryKey.join(', ')}
        </div>
      )}
      {(d.onOpenBrowser || d.onOpenSchema) && (
        <div className="mt-1.5 flex gap-1.5 text-[11px]">
          {d.onOpenSchema && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                d.onOpenSchema?.(d.table);
              }}
              className="rounded border border-gray-300 bg-white px-1.5 py-px text-gray-700 hover:bg-gray-50"
            >
              Schema
            </button>
          )}
          {d.onOpenBrowser && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                d.onOpenBrowser?.(d.table);
              }}
              className="rounded border border-gray-300 bg-white px-1.5 py-px text-gray-700 hover:bg-gray-50"
            >
              Browse →
            </button>
          )}
        </div>
      )}
      <Handle
        type="source"
        position={Position.Bottom}
        style={{ background: colors.border, width: 8, height: 8 }}
      />
    </div>
  );
}

const nodeTypes = { table: TableNode };

type LayoutDirection = 'LR' | 'TB';

function layout(
  nodes: Node[],
  edges: Edge[],
  direction: LayoutDirection
): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: direction === 'TB' ? 40 : 30,
    ranksep: direction === 'TB' ? 80 : 120,
    marginx: 16,
    marginy: 16,
  });

  for (const n of nodes) g.setNode(n.id, { width: NODE_W, height: NODE_H });
  for (const e of edges) g.setEdge(e.source, e.target);

  dagre.layout(g);

  const isHorizontal = direction === 'LR';
  const laidOutNodes = nodes.map((n) => {
    const pos = g.node(n.id);
    return {
      ...n,
      sourcePosition: isHorizontal ? Position.Right : Position.Bottom,
      targetPosition: isHorizontal ? Position.Left : Position.Top,
      position: {
        x: (pos?.x ?? 0) - NODE_W / 2,
        y: (pos?.y ?? 0) - NODE_H / 2,
      },
    };
  });
  return { nodes: laidOutNodes, edges };
}

export interface SchemaGraphProps {
  onOpenBrowser?: (tableName: string) => void;
  onOpenSchema?: (tableName: string) => void;
}

function SchemaGraphInner({ onOpenBrowser, onOpenSchema }: SchemaGraphProps) {
  const [data, setData] = useState<SchemaGraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [hiddenDomains, setHiddenDomains] = useState<Set<string>>(new Set());
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [direction, setDirection] = useState<LayoutDirection>('LR');
  const { fitView, setCenter, getNode } = useReactFlow();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const g = await dataManagementService.getSchemaGraph();
        if (cancelled) return;
        setData(g);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load graph');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Set of tables directly linked (in or out) to the selected node. */
  const neighborhood = useMemo(() => {
    if (!selectedTable || !data) return null;
    const neighbors = new Set<string>([selectedTable]);
    for (const e of data.edges) {
      if (e.source === selectedTable) neighbors.add(e.target);
      else if (e.target === selectedTable) neighbors.add(e.source);
    }
    return neighbors;
  }, [selectedTable, data]);

  const lowerSearch = search.trim().toLowerCase();

  /** Computed React Flow inputs after layout, filtering, highlighting. */
  const { rfNodes, rfEdges, stats } = useMemo(() => {
    if (!data) {
      return { rfNodes: [] as Node[], rfEdges: [] as Edge[], stats: { nodes: 0, edges: 0 } };
    }

    const visibleNodeIds = new Set<string>();
    const sourceNodes: Node[] = [];

    for (const n of data.nodes) {
      if (hiddenDomains.has(n.domain)) continue;
      visibleNodeIds.add(n.id);

      const matchesSearch = lowerSearch
        ? n.table.toLowerCase().includes(lowerSearch)
        : false;
      const isNeighbor = neighborhood ? neighborhood.has(n.id) : false;
      const highlighted = !!selectedTable && (n.id === selectedTable || matchesSearch);
      const dimmed =
        (!!lowerSearch && !matchesSearch && !isNeighbor) ||
        (!!selectedTable && !isNeighbor);

      sourceNodes.push({
        id: n.id,
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          ...n,
          highlighted,
          dimmed,
          onOpenBrowser,
          onOpenSchema,
        } satisfies GraphNodeData,
      });
    }

    const sourceEdges: Edge[] = [];
    for (const e of data.edges) {
      if (!visibleNodeIds.has(e.source) || !visibleNodeIds.has(e.target)) continue;
      const touchesSelected =
        !!selectedTable && (e.source === selectedTable || e.target === selectedTable);
      const dimmed = !!selectedTable && !touchesSelected;
      const colors = colorsFor(data.nodes.find((n) => n.id === e.source)?.domain ?? 'OTHER');
      sourceEdges.push({
        id: e.id,
        source: e.source,
        target: e.target,
        label: `${e.sourceColumn} → ${e.targetColumn}`,
        labelStyle: {
          fontSize: 10,
          fill: dimmed ? '#9ca3af' : '#374151',
        },
        labelBgStyle: {
          fill: '#ffffff',
          fillOpacity: dimmed ? 0.5 : 0.85,
        },
        labelBgPadding: [3, 1],
        labelBgBorderRadius: 3,
        style: {
          stroke: touchesSelected ? colors.border : dimmed ? '#cbd5e1' : '#94a3b8',
          strokeWidth: touchesSelected ? 2 : 1,
          opacity: dimmed ? 0.45 : 1,
        },
        animated: touchesSelected,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: touchesSelected ? colors.border : dimmed ? '#cbd5e1' : '#94a3b8',
        },
      });
    }

    const laidOut = layout(sourceNodes, sourceEdges, direction);
    return {
      rfNodes: laidOut.nodes,
      rfEdges: laidOut.edges,
      stats: { nodes: sourceNodes.length, edges: sourceEdges.length },
    };
  }, [data, hiddenDomains, lowerSearch, selectedTable, direction, neighborhood, onOpenBrowser, onOpenSchema]);

  useEffect(() => {
    if (!loading && rfNodes.length > 0) {
      requestAnimationFrame(() => fitView({ padding: 0.15, duration: 350 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, direction, hiddenDomains]);

  const focusNode = useCallback(
    (tableName: string) => {
      const node = getNode(tableName);
      if (node) {
        setCenter(node.position.x + NODE_W / 2, node.position.y + NODE_H / 2, {
          zoom: 1.2,
          duration: 400,
        });
      }
      setSelectedTable(tableName);
    },
    [getNode, setCenter]
  );

  const toggleDomain = (key: string) => {
    setHiddenDomains((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (loading) return null;
  if (error) {
    return (
      <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
    );
  }
  if (!data || data.nodes.length === 0) {
    return (
      <div className="rounded border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
        No tables available to graph.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 px-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter tables…"
          className="w-56 rounded border border-gray-300 px-2 py-1 text-sm focus:border-gray-400 focus:outline-none"
        />
        <select
          value={direction}
          onChange={(e) => setDirection(e.target.value as LayoutDirection)}
          className="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
          title="Layout direction"
        >
          <option value="LR">Layout: left → right</option>
          <option value="TB">Layout: top → bottom</option>
        </select>
        {selectedTable && (
          <button
            type="button"
            onClick={() => setSelectedTable(null)}
            className="rounded border border-gray-300 bg-white px-2 py-1 text-sm text-gray-700 hover:bg-gray-50"
          >
            Clear selection ({selectedTable})
          </button>
        )}
        <div className="ml-auto text-xs text-gray-500">
          Showing {stats.nodes} tables / {stats.edges} foreign keys
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-gray-500">Domains:</span>
        {data.domains.map((d) => {
          const colors = colorsFor(d.key);
          const hidden = hiddenDomains.has(d.key);
          return (
            <button
              key={d.key}
              type="button"
              onClick={() => toggleDomain(d.key)}
              className={
                'flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-opacity ' +
                (hidden ? 'opacity-40' : '')
              }
              style={{ borderColor: colors.border, background: colors.bg, color: colors.text }}
              title={hidden ? 'Show domain' : 'Hide domain'}
            >
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: colors.border }}
              />
              {d.label}
            </button>
          );
        })}
      </div>

      <div
        className="relative h-[640px] w-full overflow-hidden rounded border border-gray-200 bg-white"
        style={{ minHeight: 480 }}
      >
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.15 }}
          minZoom={0.1}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
          nodesDraggable
          nodesConnectable={false}
          elementsSelectable
          onNodeClick={(_, node) => focusNode(node.id)}
          onPaneClick={() => setSelectedTable(null)}
        >
          <Background variant={BackgroundVariant.Dots} gap={16} size={1} color="#e5e7eb" />
          <Controls position="bottom-left" showInteractive={false} />
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            nodeStrokeColor={(n) => {
              const d = (n.data as unknown as GraphNodeData).domain;
              return colorsFor(d).border;
            }}
            nodeColor={(n) => {
              const d = (n.data as unknown as GraphNodeData).domain;
              return colorsFor(d).bg;
            }}
            maskColor="rgba(241, 245, 249, 0.6)"
          />
        </ReactFlow>
      </div>

      <p className="text-xs text-gray-500">
        Tip: click a table to highlight its joins, drag to rearrange, scroll to zoom, and use the
        minimap or controls to navigate. Toggle domain chips to hide whole subsystems.
      </p>
    </div>
  );
}

export default function SchemaGraph(props: SchemaGraphProps) {
  return (
    <ReactFlowProvider>
      <SchemaGraphInner {...props} />
    </ReactFlowProvider>
  );
}
