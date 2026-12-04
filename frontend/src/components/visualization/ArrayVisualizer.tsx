import { useState } from 'react'

import {
  ChartNoAxesColumn,
  Grid2X2,
} from 'lucide-react'

import type {
  JsonValue,
  VariableChange,
  SemanticOperation,
} from '../../types/execution'

interface ArrayVisualizerProps {
  name: string
  values: JsonValue[]
  changes: VariableChange[]
  reads?: SemanticOperation[]
  writes?: SemanticOperation[]
  variables?: Record<string, JsonValue>
}

type ViewMode = 'bars' | 'cells'

export default function ArrayVisualizer({
  name,
  values,
  changes,
  reads = [],
  writes = [],
  variables = {},
}: ArrayVisualizerProps) {
  const [view, setView] =
    useState<ViewMode>('bars')

  const isNumeric = values.every(
    (value) =>
      typeof value === 'number' &&
      Number.isFinite(value),
  )

  const numericValues = isNumeric
    ? (values as number[])
    : []

  const maxValue = Math.max(
    1,
    ...numericValues.map(Math.abs),
  )

  const hasNegative = numericValues.some(
    (value) => value < 0,
  )

  const changedIndices = new Set<number>()

  for (const change of changes) {
    if (
      change.name !== name ||
      !Array.isArray(change.old_value) ||
      !Array.isArray(change.new_value)
    ) {
      continue
    }

    const oldValues = change.old_value
    const newValues = change.new_value

    newValues.forEach((value, index) => {
      if (
        index >= oldValues.length ||
        JSON.stringify(value) !==
          JSON.stringify(oldValues[index])
      ) {
        changedIndices.add(index)
      }
    })
  }

  const mutation = changes.find(change => change.name === name && Array.isArray(change.old_value) && Array.isArray(change.new_value))
  const before = mutation?.old_value
  const changed = [...changedIndices]
  const swap = Array.isArray(before) && before.length === values.length && changed.length === 2 &&
    JSON.stringify(before[changed[0]]) === JSON.stringify(values[changed[1]]) &&
    JSON.stringify(before[changed[1]]) === JSON.stringify(values[changed[0]])
  const writeIndices = new Set(writes.map(op => op.index))
  const readIndices = new Set(reads.map(op => op.index))
  const [showMarkers, setShowMarkers] = useState(true)
  const candidates = Object.entries(variables).filter(([key, value]) =>
    /^(i|j|k|left|right|mid|low|high|lo|hi|start|end|slow|fast|index|idx|pivotIndex)$/i.test(key) &&
    typeof value === 'number' && Number.isInteger(value))
  const markers = (index: number) => showMarkers ? candidates.filter(([,value]) => value === index).map(([key]) => key).join(' / ') : ''
  const left = variables.left ?? variables.low ?? variables.lo
  const right = variables.right ?? variables.high ?? variables.hi
  const bounded = showMarkers && typeof left === 'number' && typeof right === 'number' && Number.isInteger(left) && Number.isInteger(right)
  const outside = (index: number) => bounded && (index < (left as number) || index > (right as number))
  const showBars =
    view === 'bars' && isNumeric

  return (
    <div className="array-visualizer">
      {swap ? <small>Inferred swap: indices {changed.join(' ↔ ')}</small> : changed.length > 0 ? <small>Snapshot changes: indices {changed.join(', ')}</small> : null}
      <div className="array-header">
        <div className="array-title">
          <span>{name}</span>

          <small>
            {values.length} elements
          </small>
        </div>

        <div className="array-view-toggle">
          <button
            className={
              showBars ? 'view-active' : ''
            }
            disabled={!isNumeric}
            title="Bar visualization"
            aria-label="Bar visualization"
            aria-pressed={showBars}
            onClick={() => setView('bars')}
          >
            <ChartNoAxesColumn size={16} />
          </button>

          <button
            className={
              !showBars ? 'view-active' : ''
            }
            title="Cell visualization"
            aria-label="Cell visualization"
            aria-pressed={!showBars}
            onClick={() => setView('cells')}
          >
            <Grid2X2 size={16} />
          </button>
        </div>
      </div>

      <div className="array-marker-controls">
        <label><input type="checkbox" checked={showMarkers} onChange={e => setShowMarkers(e.target.checked)} /> Candidate index markers</label>
        {bounded && <span>Candidate range: [{String(left)}, {String(right)}]</span>}
        {variables.target !== undefined && <span>Target: {JSON.stringify(variables.target)}</span>}
        {showMarkers && candidates.filter(([,v]) => (v as number) < 0 || (v as number) >= values.length).map(([key,v]) => <span key={key}>{key}={String(v)} (outside array)</span>)}
      </div>
      {values.length === 0 ? (
        <div className="array-empty">
          Empty array
        </div>
      ) : showBars ? (
        <div className="array-bars">
          {numericValues.map((value, index) => {
            const changed =
              changedIndices.has(index)

            const height = Math.max(
              2,
              (Math.abs(value) / maxValue) *
                (hasNegative ? 85 : 170),
            )

            return (
              <div
                className={`array-bar-column ${outside(index) ? "array-outside" : ""}`}
                key={index}
              >
                <div className="array-bar-value">
                  {value}
                </div>

                <div className="array-bar-track">
                  <div
                    className="array-zero-axis"
                    style={{
                      bottom: hasNegative
                        ? '50%'
                        : 0,
                    }}
                  />

                  <div
                    className={`array-bar ${
                      changed
                        ? 'array-bar-changed'
                        : ''
                    } ${readIndices.has(index) ? 'array-read' : ''} ${writeIndices.has(index) ? 'array-write' : ''}`}
                    style={{
                      height: `${height}px`,

                      bottom:
                        value < 0
                          ? undefined
                          : hasNegative
                            ? '50%'
                            : 0,

                      top:
                        value < 0
                          ? '50%'
                          : undefined,
                    }}
                  />
                </div>

                <span className="array-pointer-label">{markers(index) || "\u00a0"}</span>
                <span className="array-index">
                  {index}
                </span>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="array-cells">
          {values.map((value, index) => (
            <div
              className={`array-cell-column ${outside(index) ? "array-outside" : ""}`}
              key={index}
            >
              <div
                className={`array-cell ${
                  changedIndices.has(index)
                    ? 'array-cell-changed'
                    : ''
                } ${readIndices.has(index) ? 'array-read' : ''} ${writeIndices.has(index) ? 'array-write' : ''}`}
                title={JSON.stringify(value)}
              >
                {JSON.stringify(value)}
              </div>

              <span className="array-pointer-label">{markers(index) || "\u00a0"}</span>
                <span className="array-index">
                {index}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="array-legend">
        {showMarkers && candidates.length > 0 && <span>Markers inferred from variable names; not observed accesses.</span>}
        <span>Written indices: {[...writeIndices].join(", ") || "none"}</span>
        <span>Read indices: {[...readIndices].join(", ") || "none"}</span>
        <span>
          <i className="legend-normal" />
          Element
        </span>

        <span>
          <i className="legend-changed" />
          Updated element
        </span>
      </div>
    </div>
  )
}
