import type { CollectionVisualization } from '../../types/visualization'
import type { CollectionOperation } from '../../types/execution'
import { useId } from 'react'

export default function CollectionVisualizer({ data, history, onSeek, currentVertex, visitedVertices = [] }: { data: CollectionVisualization; history: {step:number; operation:CollectionOperation}[]; onSeek:(step:number)=>void; currentVertex?: string; visitedVertices?: string[] }) {
  const marker = useId()
  const color = (key: string) => data.added.includes(key) ? "#22c55e" : data.modified.includes(key) ? "#eab308" : "#64748b"
  const format = (v: unknown) => JSON.stringify(v) ?? '—'
  const nodes = data.type === 'graph' ? data.vertices.slice(0,60) : data.entries.map((_,i)=>String(i))
  const positions = new Map(nodes.map((id,i) => {
    if (data.type === 'heap') {
      const level = Math.floor(Math.log2(i+1)), count = 2**level
      return [id,{x: 40+(i+1-count+.5)*880/count,y:45+level*75}] as const
    }
    const angle = i*2*Math.PI/Math.max(1,nodes.length)
    return [id,{x:480+390*Math.cos(angle),y:260+210*Math.sin(angle)}] as const
  }))
  const edges = data.type === 'heap' ? nodes.slice(1).map(id=>({from:String(Math.floor((Number(id)-1)/2)),to:id,weight:undefined})) : data.edges
  return <section className="trace-card" style={{overflow:'auto'}}>
    <p>{data.note}</p>
    {data.type === "graph" && currentVertex !== undefined && <p>Current vertex (explicit hint): {currentVertex}. Green: visited.</p>}
    {data.operations.map((op,i)=><div key={i} style={{color:"#60a5fa"}}>Observed: {op.method}() · line {op.line}</div>)}
    {data.removed.length>0 && <p style={{color:"#f87171"}}>Removed from snapshot: {data.removed.map(e=>format(e.value)).join(", ")}</p>}
    {(data.incomplete || data.vertices.length>60) && <p>Partial snapshot — some entries or edges are omitted.</p>}
    {(data.type === 'graph' || data.type === 'heap') && <svg viewBox="0 0 960 520" style={{width:'100%',minWidth:480}}>
      <defs><marker id={marker} markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0 0 L7 3 L0 6 Z" fill="currentColor"/></marker></defs>
      {edges.map((e,i)=>{const a=positions.get(e.from),b=positions.get(e.to);if(!a||!b)return null;const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;return <g key={i}><path d={e.from===e.to?`M${a.x-12} ${a.y-18} c-40 -55 64 -55 24 0`:`M${a.x+dx/len*23} ${a.y+dy/len*23} L${b.x-dx/len*25} ${b.y-dy/len*25}`} stroke="currentColor" opacity=".6" fill="none" markerEnd={`url(#${marker})`}/>{e.weight!==undefined&&<text x={(a.x+b.x)/2} y={(a.y+b.y)/2-6} fill="currentColor" fontSize="12">{format(e.weight).slice(0,15)}</text>}</g>})}
      {nodes.map((id,i)=>{const p=positions.get(id)!;const label=data.type==='heap'?format(data.entries[i].value):id;return <g key={id}><title>{label}</title><circle cx={p.x} cy={p.y} r="30" fill={data.type === "graph" && visitedVertices.includes(id) ? "#166534" : "#17263d"} stroke={data.type === "graph" && currentVertex === id ? "#fbbf24" : "#60a5fa"} strokeWidth={currentVertex === id && data.type === "graph" ? 4 : 2}/><text x={p.x} y={p.y+4} textAnchor="middle" fontSize="18" fill="#fff">{label.slice(0,8)}</text></g>})}
    </svg>}
    {data.type !== 'graph' && <div style={{display:'flex',flexDirection:data.type==='stack'?'column-reverse':'row',flexWrap:'wrap',gap:8,alignItems:data.type==='stack'?'center':'flex-start'}}>{data.entries.map((entry,i)=><div key={entry.key} className={data.added.includes(entry.key)?"collection-entry-added":data.modified.includes(entry.key)?"collection-entry-modified":""} style={{border:`2px solid ${color(entry.key)}`,borderRadius:6,padding:8,maxWidth:240,overflowWrap:'anywhere'}}><small>{data.type==='map'?entry.key:data.type==='set'?'':i}{data.type==='stack'&&i===data.entries.length-1?' · top':''}{(data.type==='queue'||data.type==='deque')&&i===0?' · front':''}{(data.type==='queue'||data.type==='deque')&&i===data.entries.length-1?' · rear':''}</small><div>{format(entry.value)}</div></div>)}</div>}
    {history.length > 0 && <details><summary>Observed operation history ({history.length})</summary><div style={{maxHeight:180,overflowY:'auto'}}>{history.slice(-100).reverse().map(({step,operation},i)=><button type="button" key={`${step}:${i}`} onClick={()=>onSeek(step)} style={{display:'block',width:'100%',textAlign:'left',padding:6,marginTop:4}}>Step {step+1} · {operation.method}() · line {operation.line}</button>)}</div></details>}
    {data.entries.length===0 && <p>Empty collection</p>}
  </section>
}
