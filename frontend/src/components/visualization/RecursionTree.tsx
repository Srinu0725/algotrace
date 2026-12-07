import { useLayoutEffect, useMemo, useRef, useState } from 'react'

import {
  Network,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react'

import type {
  CallNode,
  CallTreeState,
} from '../../utils/traceTree'

import {
  formatCall,
  formatValue,
} from '../../utils/traceTree'

interface Props {
  tree: CallTreeState
  topology?: CallTreeState
  follow?: boolean
  onSelectStep: (step: number) => void
}

interface PositionedNode {
  node: CallNode
  x: number
  y: number
}

const NODE_WIDTH = 220
const NODE_HEIGHT = 68
const HORIZONTAL_GAP = 32
const VERTICAL_GAP = 24
const PADDING = 12
const MAX_VISIBLE_NODES = 250

function createLayout(tree: CallTreeState) {
  const visibleNodes = tree.nodes.slice(
    0,
    MAX_VISIBLE_NODES,
  )

  const nodeMap = new Map(
    visibleNodes.map(node => [node.id, node]),
  )

  const positioned: PositionedNode[] = []

  let nextLeaf = 0
  let maxLevel = 0

  function visit(id: string, level: number): number {
    const node = nodeMap.get(id)

    if (!node) return 0

    maxLevel = Math.max(maxLevel, level)

    const children = node.children.filter(
      childId => nodeMap.has(childId),
    )

    let x: number

    if (children.length === 0) {
      x =
        PADDING +
        NODE_WIDTH / 2 +
        nextLeaf *
          (NODE_WIDTH + HORIZONTAL_GAP)

      nextLeaf++
    } else {
      const childPositions = children.map(
        childId => visit(childId, level + 1),
      )

      x =
        (childPositions[0] +
          childPositions[childPositions.length - 1]) /
        2
    }

    positioned.push({
      node,
      x,
      y:
        PADDING +
        level * (NODE_HEIGHT + VERTICAL_GAP),
    })

    return x
  }

  for (const root of tree.roots) {
    if (nodeMap.has(root)) {
      visit(root, 0)
    }
  }

  return {
    nodes: positioned,
    width: Math.max(
      320,
      PADDING * 2 +
        nextLeaf * (NODE_WIDTH + HORIZONTAL_GAP) -
        HORIZONTAL_GAP,
    ),
    height:
      PADDING * 2 +
      maxLevel * (NODE_HEIGHT + VERTICAL_GAP) +
      NODE_HEIGHT,
  }
}

export default function RecursionTree({
  tree,
  onSelectStep,
  topology,
  follow = true,
}: Props) {
  const [manualZoom, setManualZoom] = useState<number | null>(null)
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 })

  const canvas = useRef<HTMLDivElement>(null)
  const layoutTree = topology ?? tree
  const fullLayout = useMemo(() => createLayout(layoutTree), [layoutTree])
  const layout = useMemo(() => {
    const current = new Map(tree.nodes.map(node => [node.id, node]))
    const nodes = fullLayout.nodes.flatMap(item => {
      const node = current.get(item.node.id)
      return node ? [{ ...item, node }] : []
    })
    return { nodes, width: Math.max(320, ...nodes.map(n => n.x + NODE_WIDTH / 2 + PADDING)), height: Math.max(220, ...nodes.map(n => n.y + NODE_HEIGHT + PADDING)) }
  }, [fullLayout, tree])
  const horizontal = layout.nodes.length > 1 && layout.nodes.every(({ node }) => node.children.length <= 1) && tree.roots.length === 1 && viewportSize.width > viewportSize.height * 2
  const displayLayout = useMemo(() => {
    if (!horizontal) return layout
    const nodes = [...layout.nodes].sort((a, b) => a.y - b.y).map((item, i) => ({ ...item, x: PADDING + NODE_WIDTH / 2 + i * (NODE_WIDTH + HORIZONTAL_GAP), y: PADDING }))
    return { nodes, width: PADDING * 2 + nodes.length * NODE_WIDTH + (nodes.length - 1) * HORIZONTAL_GAP, height: NODE_HEIGHT + PADDING * 2 }
  }, [layout, horizontal])
  const fitZoom = Math.max(0.05, Math.min(1, (viewportSize.width || displayLayout.width) / displayLayout.width, (viewportSize.height || displayLayout.height) / displayLayout.height))
  const zoom = manualZoom ?? fitZoom
  useLayoutEffect(() => {
    const element = canvas.current
    if (!element) return
    const update = () => setViewportSize({ width: element.clientWidth, height: element.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const viewport = canvas.current
    const active = displayLayout.nodes.find(item => item.node.id === tree.activeId) ?? displayLayout.nodes.find(item => item.node.id === tree.roots[0])
    if (!follow || !viewport || !active) return
    const left = (active.x - NODE_WIDTH / 2) * zoom + Math.max(0, (viewport.clientWidth - displayLayout.width * zoom) / 2)
    const top = active.y * zoom + Math.max(0, (viewport.clientHeight - displayLayout.height * zoom) / 2)
    if (left < viewport.scrollLeft || left + NODE_WIDTH * zoom > viewport.scrollLeft + viewport.clientWidth || top < viewport.scrollTop || top + NODE_HEIGHT * zoom > viewport.scrollTop + viewport.clientHeight) {
      viewport.scrollTo({ left: Math.max(0, left - (viewport.clientWidth - NODE_WIDTH * zoom) / 2), top: Math.max(0, top - (viewport.clientHeight - NODE_HEIGHT * zoom) / 2) })
    }
  }, [displayLayout, tree.activeId, tree.roots, zoom, follow])

  const positions = new Map(
    displayLayout.nodes.map(item => [
      item.node.id,
      item,
    ]),
  )

  if (tree.nodes.length === 0) {
    return null
  }

  return (
    <section className="trace-card recursion-card">
      <div className="recursion-header">
        <div className="recursion-title">
          <Network size={18} />

          <h3>{tree.nodes.length} calls · {tree.nodes.filter(node => node.status === 'returned').length} returned</h3>
        </div>

        <div className="recursion-zoom">
          <button className="tree-fit-button" onClick={() => { setManualZoom(null); canvas.current?.scrollTo(0, 0) }}>Fit</button>
          <button
            className="icon-button"
            title="Zoom out"
            onClick={() =>
              setManualZoom(Math.max(0.05, zoom - 0.15))
            }
          >
            <Minus size={15} />
          </button>

          <span>{Math.round(zoom * 100)}%</span>

          <button
            className="icon-button"
            title="Zoom in"
            onClick={() =>
              setManualZoom(Math.min(2, zoom + 0.15))
            }
          >
            <Plus size={15} />
          </button>

          <button
            className="icon-button"
            title="Reset zoom"
            onClick={() => setManualZoom(null)}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      <div className="recursion-canvas" ref={canvas}>
        <div className="recursion-stage" style={{ width: Math.max(viewportSize.width, displayLayout.width * zoom), height: Math.max(viewportSize.height, displayLayout.height * zoom) }}>
        <svg
          width={displayLayout.width * zoom}
          height={displayLayout.height * zoom}
          viewBox={`0 0 ${displayLayout.width} ${displayLayout.height}`}
        >
          {displayLayout.nodes.map(({ node, x, y }) => {
            if (!node.parentId) return null

            const parent = positions.get(
              node.parentId,
            )

            if (!parent) return null

            const startY = parent.y + NODE_HEIGHT
            const endY = y
            const middleY = (startY + endY) / 2

            return (
              <path
                key={`edge-${node.id}`}
                d={horizontal ? `M ${parent.x + NODE_WIDTH / 2} ${parent.y + NODE_HEIGHT / 2} H ${x - NODE_WIDTH / 2}` : `
                  M ${parent.x} ${startY}
                  C ${parent.x} ${middleY},
                    ${x} ${middleY},
                    ${x} ${endY}
                `}
                className={
                  node.status === 'returned'
                    ? 'recursion-edge returned'
                    : 'recursion-edge'
                }
              />
            )
          })}

          {displayLayout.nodes.map(({ node, x, y }) => {
            const active =
              tree.activeId === node.id

            const status = active
              ? 'current'
              : node.status

            const call = formatCall(node)

            const description =
              node.status === 'returned'
                ? node.returnValue === undefined ? 'Exited · value unavailable' : `Returned: ${formatValue(
                    node.returnValue,
                  )}`
                : node.status === 'unwound'
                  ? 'Frame exited'
                  : active
                    ? 'Executing'
                    : 'Waiting'

            return (
              <g
                key={node.id}
                className={`recursion-node ${status}`}
                role="button"
                tabIndex={0}
                aria-label={call}
                onClick={() =>
                  onSelectStep(node.callStep)
                }
                onKeyDown={event => {
                  if (
                    event.key === 'Enter' ||
                    event.key === ' '
                  ) {
                    event.preventDefault()
                    onSelectStep(node.callStep)
                  }
                }}
              >
                <title>
                  {call} — {description}
                </title>

                <rect
                  x={x - NODE_WIDTH / 2}
                  y={y}
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx={9}
                />

                <text
                  x={x}
                  y={y + 27}
                  textAnchor="middle"
                  className="recursion-node-label"
                >
                  {call.length > 30
                    ? `${call.slice(0, 27)}...`
                    : call}
                </text>

                <text
                  x={x}
                  y={y + 48}
                  textAnchor="middle"
                  className="recursion-node-status"
                >
                  {description.length > 26
                    ? `${description.slice(0, 23)}...`
                    : description}
                </text>
              </g>
            )
          })}
        </svg>
        </div>
      </div>

      {tree.nodes.length > MAX_VISIBLE_NODES && (
        <p className="recursion-limit">
          Showing the first {MAX_VISIBLE_NODES} calls.
          Playback and stack inspection remain available.
        </p>
      )}

    </section>
  )
}
