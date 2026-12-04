import type { TraceEvent } from '../types/execution'
import type { CollectionVisualization } from '../types/visualization'

// Explicit hints avoid guessing semantics from variable names or heap-shaped arrays.
export function detectCollections(event: TraceEvent, previous?: TraceEvent): CollectionVisualization[] {
  const vars = { ...event.arguments, ...event.variables }
  const hints = vars.algotrace_views
  const views = hints && typeof hints === 'object' && !Array.isArray(hints) ? hints : {}
  const result: CollectionVisualization[] = []
  const seen = new Set<string>()
  for (const [name, id] of Object.entries(event.references ?? {})) {
    if (name === 'algotrace_views' || seen.has(id)) continue
    const obj = event.objects?.[id]
    if (!obj || obj.collection_size === undefined) continue
    const hint = Object.entries(event.references ?? {}).filter(([, target]) => target === id).map(([alias]) => views[alias]).find(v => typeof v === 'string')
    let type: CollectionVisualization['type'] | undefined
    if (obj.type === 'stack' || obj.type === 'queue' || obj.type === 'heap') type = obj.type
    if (obj.type === 'dict') type = hint === 'graph' ? 'graph' : 'map'
    if (obj.type === 'set' || obj.type === 'frozenset') type = 'set'
    if (obj.type === 'deque') type = hint === 'queue' || hint === 'stack' ? hint : 'deque'
    if (obj.type === 'list' && (hint === 'stack' || hint === 'queue' || hint === 'heap')) type = hint
    if (!type && obj.type === 'list' && obj.semantic_kind === 'heap') type = 'heap'
    if (!type) continue
    seen.add(id)
    const entries = Object.entries(obj.attributes).map(([key,value]) => ({key,value}))
    const edges: CollectionVisualization['edges'] = []
    const vertices = new Set<string>()
    let incomplete = obj.collection_size > entries.length || Boolean(event.objects_truncated)
    let note = 'Snapshot changes and observed method calls.'
    if (type === 'graph') {
      const value = vars[name]
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const [from, neighbors] of Object.entries(value).slice(0,40)) {
          vertices.add(from)
          if (Array.isArray(neighbors)) {
            for (const to of neighbors.slice(0,40)) {
              if (typeof to !== 'string' && typeof to !== 'number') { incomplete = true; continue }
              vertices.add(String(to)); edges.push({from,to:String(to)})
            }
            if (neighbors.length > 40) incomplete = true
          } else if (neighbors && typeof neighbors === 'object') {
            for (const [to,weight] of Object.entries(neighbors).slice(0,40)) { vertices.add(to); edges.push({from,to,weight}) }
            if (Object.keys(neighbors).length > 40) incomplete = true
          } else incomplete = true
        }
      } else incomplete = true
      note = 'Directed adjacency view; reciprocal edges represent undirected connections.'
    }
    if (type === 'heap') note = 'Array-index heap layout; heap ordering is not validated.'
    const old = previous?.objects?.[id]
    const comparable = old && !incomplete && !previous?.objects_truncated && old.collection_size === Object.keys(old.attributes).length
    const before = comparable ? Object.entries(old.attributes) : []
    const keyOf = (key: string, value: unknown) => type === 'set' ? JSON.stringify(value) : key
    const prior = new Map(before.map(([k,v]) => [keyOf(k,v),v]))
    const current = new Map(entries.map(e => [keyOf(e.key,e.value),e.value]))
    const added = comparable ? entries.filter(e => !prior.has(keyOf(e.key,e.value))).map(e=>e.key) : []
    const modified = comparable ? entries.filter(e => prior.has(keyOf(e.key,e.value)) && JSON.stringify(prior.get(keyOf(e.key,e.value))) !== JSON.stringify(e.value)).map(e=>e.key) : []
    const removed = comparable ? before.filter(([k,v])=>!current.has(keyOf(k,v))).map(([key,value])=>({key,value})) : []
    const operations = (event.operations ?? []).filter(op=>op.object_id===id)
    result.push({operations,added,modified,removed,id:`collection:${id}`,name,type,entries,edges,vertices:[...vertices],incomplete,note,activity:!old?'created':JSON.stringify(old)===JSON.stringify(obj)?'unchanged':'modified'})
  }
  return result
}
