import type { CollectionOperation } from '../../types/execution'
import CollectionVisualizer from './CollectionVisualizer'
import BinaryTreeVisualizer from './BinaryTreeVisualizer'
import { useMemo } from 'react'

import {
  Workflow,
  LoaderCircle,
} from 'lucide-react'

import { useExecutionStore } from '../../store/executionStore'

import ArrayVisualizer from './ArrayVisualizer'
import MatrixVisualizer from './MatrixVisualizer'
import ObjectVisualizer from './ObjectVisualizer'
import LinkedListVisualizer from './LinkedListVisualizer'
import RecursionTree from './RecursionTree'
import CallStackVisualizer from './CallStackVisualizer'
import AdaptiveLayout from './AdaptiveLayout'

import type {
  VisualizationItem,
} from './AdaptiveLayout'

import { seekFromVisualization } from '../../hooks/usePlayback'

import PlaybackControls from '../playback/PlaybackControls'

import {
  detectStructures,
} from '../../utils/structureDetector'

import {
  buildCallTree,
} from '../../utils/traceTree'

import {
  extractRecursiveTree,
} from '../../utils/recursiveCalls'
import {
  buildVisualizationTimeline,
  getTimelineFrame,
} from '../../utils/visualizationTimeline'
export default function VisualizationPanel() {
  const trace = useExecutionStore(s => s.trace)
  const jobId = useExecutionStore(s => s.jobId)
  const status = useExecutionStore(s => s.status)
  const error = useExecutionStore(s => s.error)

  const currentStep = useExecutionStore(
    s => s.currentStep,
  )

  const isExecuting = useExecutionStore(
    s => s.isExecuting,
  )


  const event = isExecuting
    ? undefined
    : trace?.events[currentStep]

  const previousEvent =
    trace?.events[currentStep - 1]

  const algorithmTotals = useMemo(() => {
    const counts = { read: 0, write: 0, comparison: 0, swaps: 0, dropped: 0 }
    return (trace?.events ?? []).map((step, i, all) => {
      for (const op of step.semantic_operations ?? []) counts[op.kind]++
      counts.dropped += step.semantic_dropped ?? 0
      for (const [id, obj] of Object.entries(step.objects ?? {})) {
        const old = all[i - 1]?.objects?.[id]
        if (!old || obj.type !== 'list' || old.type !== 'list' || obj.collection_size !== old.collection_size || obj.collection_size !== Object.keys(obj.attributes).length || old.collection_size !== Object.keys(old.attributes).length) continue
        const keys = Object.keys(obj.attributes)
        const scalar = (v: unknown) => v === null || ['number','string','boolean'].includes(typeof v)
        if (!keys.every(k => scalar(obj.attributes[k]) && scalar(old.attributes[k]))) continue
        const changed = keys.filter(k => obj.attributes[k] !== old.attributes[k])
        if (changed.length === 2 && obj.attributes[changed[0]] === old.attributes[changed[1]] && obj.attributes[changed[1]] === old.attributes[changed[0]]) counts.swaps++
      }
      return { ...counts }
    })
  }, [trace])

  const structures = useMemo(
    () => event
      ? detectStructures(event, previousEvent)
      : [],
    [event, previousEvent],
  )

  const callTree = useMemo(
    () => buildCallTree(
      trace?.events ?? [],
      currentStep,
    ),
    [trace, currentStep],
  )

  const fullRecursiveTree = useMemo(() => extractRecursiveTree(
    buildCallTree(trace?.events ?? [], (trace?.events.length ?? 0) - 1),
  ), [trace])

  const recursiveTree = useMemo(
    () => extractRecursiveTree(callTree),
    [callTree],
  )

  // Calculate stable visualization order and
  // the last meaningful activity at this step.
  // This also works when seeking backwards.

  const timeline = useMemo(
  () => buildVisualizationTimeline(
    trace?.events ?? [],
  ),
  [trace],
)

const timelineFrame = getTimelineFrame(
  timeline,
  currentStep,
)

  const operationHistory = useMemo(() => {
    const index = new Map<string, {step:number; operation:CollectionOperation}[]>()
    for (const [step, snapshot] of (trace?.events ?? []).entries()) {
      for (const operation of snapshot.operations ?? []) {
        const items = index.get(operation.object_id) ?? []
        items.push({step,operation})
        index.set(operation.object_id,items)
      }
    }
    return index
  }, [trace])
  const retained = useMemo(() => {
    const result = new Map<string, { structure: ReturnType<typeof detectStructures>[number]; step: number }>()
    const seen = new Set(structures.map(item => item.id))
    for (const step of timelineFrame?.retainedSteps ?? []) {
      const snapshot = trace?.events[step]
      if (!snapshot) continue
      for (const structure of detectStructures(snapshot, trace?.events[step - 1])) {
        if (structure.type === 'object' || structure.type === 'recursion' || seen.has(structure.id)) continue
        // Do not duplicate overlapping linked-list components.
        if (structure.type === 'linked-list' && [...structures, ...Array.from(result.values(), item => item.structure)].some(item => item.type === 'linked-list' && item.nodes.some(node => structure.nodes.some(other => other.id === node.id)))) continue
        if (structure.type === 'binary-tree' && [...structures, ...Array.from(result.values(), item => item.structure)].some(item => item.type === 'binary-tree' && item.nodes.some(node => structure.nodes.some(other => other.id === node.id)))) continue
        seen.add(structure.id)
        result.set(structure.id, { structure, step })
      }
    }
    return result
  }, [structures, timelineFrame, trace])

  if (!event) {
    return (
      <div className="visualization-panel">
        <div className="visualization-empty">
          {isExecuting ? (
            <>
              <LoaderCircle
                size={42}
                className="loading-spinner"
              />

              <h3>Executing your code</h3>

              <p>Generating execution trace...</p>
            </>
          ) : (
            <>
              <Workflow size={48} />

              <h3>Ready to visualize</h3>

              <p>
                Write code and click Visualize.
              </p>

              {error && <p>{error}</p>}

              {trace?.error && (
                <p>
                  {trace.error.type}:
                  {' '}
                  {trace.error.message}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    )
  }

  const variables = {
    ...(event.arguments ?? {}),
    ...(event.variables ?? {}),
  }

  const changes = event.changes ?? []

  const items: VisualizationItem[] = []
  const semantic = event.semantic_operations ?? []
  const totals = algorithmTotals[currentStep]
  if (totals && (totals.read || totals.write || totals.comparison || totals.swaps || totals.dropped)) {
    items.push({id:'semantic-operations', title:'Observed algorithm operations', activity:'modified', content:<div className="semantic-operations">
      <div className="algorithm-stats">Comparisons: {totals.comparison} | Reads: {totals.read} | Writes: {totals.write} | Inferred swaps: {totals.swaps}</div>
      <small>Observed counts only; Augmented assignments, slices and some Python constructs are not instrumented. {totals.dropped ? `${totals.dropped} operations omitted.` : ''}</small>
      {semantic.map((op,i) => <div key={i}>Line {op.line}: {op.kind !== 'comparison' ? `${op.kind === 'read' ? 'Read' : 'Write'} index ${op.index} (${op.object_id})` : `${JSON.stringify(op.left)} ${op.operator} ${JSON.stringify(op.right)}${op.result === undefined ? '' : ` = ${op.result}`}`}</div>)}
      {Boolean(event.semantic_dropped) && <div>Additional operations omitted by trace limit.</div>}
    </div>})
  }

  for (const structure of [...structures, ...Array.from(retained.values(), item => ({ ...item.structure, activity: 'unchanged' as const }))]) {
    const retainedStep = retained.get(structure.id)?.step
    const label = retainedStep === undefined ? '' : ` (last observed at step ${retainedStep + 1})`
    const structureChanges = retainedStep === undefined ? changes : []
    switch (structure.type) {
      case 'array':
        items.push({
          id: structure.id,
          title: `Array - ${structure.name}${label}`,
          activity: retainedStep === undefined && semantic.some(op => op.object_id === structure.id.slice(6)) && structure.activity === "unchanged" ? "active" : structure.activity,
          content: (
            <ArrayVisualizer
              name={structure.name}
              values={structure.values}
              changes={structureChanges}
              variables={retainedStep === undefined ? variables : {}}
              writes={retainedStep === undefined ? semantic.filter(op => op.kind === "write" && op.object_id === structure.id.slice(6)) : []}
              reads={retainedStep === undefined ? (event.semantic_operations ?? []).filter(op => op.kind === "read" && op.object_id === structure.id.slice(6)) : []}
            />
          ),
        })
        break

      case 'matrix':
        items.push({
          id: structure.id,
          title: `Matrix - ${structure.name}${label}`,
          activity: structure.activity,
          content: (
            <MatrixVisualizer
              name={structure.name}
              values={structure.values}
              changes={structureChanges}
              accesses={retainedStep === undefined ? semantic.flatMap(op => {
                const matrix = event.objects?.[structure.id.slice(7)]
                if (!matrix || op.index === undefined || op.kind === 'comparison') return []
                return Object.entries(matrix.attributes).flatMap(([row, ref]) => ref && typeof ref === 'object' && !Array.isArray(ref) && ref.$ref === op.object_id ? [{row: Number(row), col: op.index!, kind: op.kind}] : [])
              }) : []}
            />
          ),
        })
        break

      case 'linked-list' :
        items.push({
          id: structure.id,
          title: `Linked List - ${structure.name}${label}`,
          activity: structure.activity,
          content: (
            <LinkedListVisualizer
              data={retainedStep === undefined ? structure : { ...structure, nodes: structure.nodes.map(node => ({ ...node, changed: false })) }}
            />
          ),
        })
        break

      case 'graph':
      case 'stack':
      case 'queue':
      case 'deque':
      case 'heap':
      case 'map':
      case 'set':
        items.push({id:structure.id,title:`${structure.type.toUpperCase()} — ${structure.name}${label}`,activity:structure.activity,content:<CollectionVisualizer currentVertex={retainedStep === undefined && typeof variables.algotrace_vertex === 'string' ? variables.algotrace_vertex : undefined} visitedVertices={retainedStep === undefined && Array.isArray(variables.algotrace_visited) ? variables.algotrace_visited.filter((v): v is string => typeof v === 'string') : []} history={(operationHistory.get(structure.id.slice(11)) ?? []).filter(item=>item.step<=currentStep)} onSeek={seekFromVisualization} data={retainedStep === undefined ? structure : {...structure, operations: [], added: [], modified: [], removed: []}}/>})
        break
      case 'binary-tree':
        items.push({
          id: structure.id,
          title: `Binary Tree - ${structure.name}${label}`,
          activity: structure.activity,
          content: <BinaryTreeVisualizer data={retainedStep === undefined ? structure : { ...structure, nodes: structure.nodes.map(node => ({ ...node, changed: false })) }} />,
        })
        break

      case 'object':
        items.push({
          id: structure.id,
          title: 'Object References',
          activity: structure.activity,
          content: (
            <ObjectVisualizer
              objects={structure.objects}
              references={structure.references}
              previousObjects={
                previousEvent?.objects ?? {}
              }
              previousReferences={
                previousEvent?.references ?? {}
              }
              truncated={structure.truncated}
            />
          ),
        })
        break
    }
  }

  const recursiveActivity =
    recursiveTree.nodes.some(
      node =>
        node.callStep === currentStep ||
        node.returnStep === currentStep,
    )

  if (recursiveTree.nodes.length > 0) {
    items.push({
      id: 'recursion',
      title: 'Recursion Tree',
      activity: (recursiveActivity || recursiveTree.activeId !== null)
        ? 'active'
        : 'unchanged',

      content: (follow: boolean) => (
        <RecursionTree
          follow={follow}
          tree={recursiveTree}
          onSelectStep={seekFromVisualization}
          topology={fullRecursiveTree}
        />
      ),
    })
  }

  items.sort(
    (a, b) =>
      (timeline.order.get(a.id) ??
        Number.MAX_SAFE_INTEGER) -
      (timeline.order.get(b.id) ??
        Number.MAX_SAFE_INTEGER),
  )

  const activeId =
      (recursiveActivity || recursiveTree.activeId !== null || (recursiveTree.nodes.length > 0 && currentStep === (trace?.events.length ?? 0) - 1))
        ? 'recursion'
        : items.find(
            item =>
              item.id === timelineFrame?.activeId,
          )?.id ??
          items[0]?.id ??
          null

  return (
    <div className="visualization-layout adaptive-root">
      {/* Compact fixed execution information */}

      <div className="adaptive-execution-header">
        <div>
          <span>Step</span>
          <strong>
            {currentStep + 1}/{trace?.events.length}
          </strong>
        </div>

        <div>
          <span>Line</span>
          <strong>{event.line}</strong>
        </div>

        <div>
          <span>Depth</span>
          <strong>{event.depth}</strong>
        </div>

        <div>
          <span>Event</span>
          <strong>
            {event.event.replaceAll('_', ' ')}
          </strong>
        </div>

        <div>
          <span>Status</span>
          <strong>{status}</strong>
        </div>
      </div>

      {(error || trace?.error || event.exception) && (
        <div className="adaptive-error">
          {event.exception
            ? `${event.exception.type}: ${event.exception.message}`
            : trace?.error
              ? `${trace.error.type}: ${trace.error.message}`
              : error}
        </div>
      )}

      {trace?.limit && (
        <div className="adaptive-error">
          Trace limit: {trace.limit}
        </div>
      )}

      <section className="live-variable-strip" aria-label="Live scalar variables">
        <strong>Live variables · step {currentStep + 1}</strong>
        <div className="live-variable-list">
          {Object.entries(variables).filter(([,v]) => v !== '<function>' && (v === null || typeof v !== 'object')).map(([name,value]) => {
            const change = changes.find(c => c.name === name)
            return <div key={name} className={`live-variable ${change ? 'variable-changed' : ''}`} title={JSON.stringify(value)}><strong>{name}</strong><code>{JSON.stringify(value)}</code>{change?.old_value !== undefined && <small>Previous: {JSON.stringify(change.old_value)}</small>}</div>
          })}
        </div>
      </section>
      {/* Main multi-structure canvas */}      
      <AdaptiveLayout
        key={`layout-${jobId}`}
        items={items}
        activeId={activeId}
      />

      {/* Collapsible execution inspector */}

      <details className="adaptive-inspector">
        <summary>
          Variables &amp; Call Stack
          <span>
            {Object.keys(variables).length} variables
          </span>
        </summary>

        <div className="adaptive-inspector-content">
          <div className="variable-grid">
            {Object.entries(variables).map(
              ([name, value]) => (
                <div
                  key={name}
                  className={
                    changes.some(
                      change => change.name === name,
                    )
                      ? 'variable-tile variable-changed'
                      : 'variable-tile'
                  }
                >
                  <strong>{name}</strong>

                  <code>
                    {JSON.stringify(value)}
                  </code>
                </div>
              ),
            )}
          </div>

          {callTree.nodes.length > 0 && (
            <CallStackVisualizer tree={callTree} />
          )}

          {event.return_value !== undefined &&
            event.function !== '<module>' && (
              <div className="adaptive-return">
                Return value:
                {' '}
                <code>
                  {JSON.stringify(event.return_value)}
                </code>
              </div>
            )}

          {changes.length > 0 && (
            <div className="adaptive-changes">
              <strong>Variable changes</strong>

              {changes.map((change, index) => (
                <div key={`${change.name}-${index}`}>
                  <code>{change.name}</code>
                  {' - '}
                  {change.type.replaceAll('_', ' ')}
                </div>
              ))}
            </div>
          )}
        </div>
      </details>

      {/* Always accessible playback controls */}

      <PlaybackControls key={`playback-${jobId}`} />
    </div>
  )
}
