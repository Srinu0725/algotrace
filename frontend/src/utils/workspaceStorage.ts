import type { Job, TraceResult } from '../types/execution'
export interface SavedProgram { id: string; name: string; language?: string; code: string; updated: number }
export interface SavedRun { id: string; code: string; job: Job; trace: TraceResult | null; error: string | null; updated: number }
export function readPreference<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem('algotrace:'+key); return value === null ? fallback : JSON.parse(value) as T } catch { return fallback }
}
export function writePreference(key: string, value: unknown) {
  try { localStorage.setItem('algotrace:'+key, JSON.stringify(value)); return true } catch { return false }
}
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('algotrace-workspace',1)
    request.onupgradeneeded = () => { for (const name of ['programs','runs']) request.result.createObjectStore(name,{keyPath:'id'}) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Storage upgrade blocked; close other AlgoTrace tabs.'))
  })
}
async function transact<T>(name: 'programs'|'runs', mode: IDBTransactionMode, action: (store: IDBObjectStore)=>IDBRequest<T>): Promise<T> {
  const db = await openDB()
  try { return await new Promise<T>((resolve,reject)=>{
    const tx = db.transaction(name,mode)
    const request = action(tx.objectStore(name))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted'))
    tx.onerror = () => reject(tx.error ?? request.error)
  }) } finally { db.close() }
}
export async function listPrograms() { return (await transact<SavedProgram[]>('programs','readonly',s=>s.getAll())).sort((a,b)=>b.updated-a.updated) }
export async function listRuns() { return (await transact<SavedRun[]>('runs','readonly',s=>s.getAll())).sort((a,b)=>b.updated-a.updated) }
export async function saveProgram(program: SavedProgram) { await transact('programs','readwrite',s=>s.put(program)) }
export async function saveRun(run: SavedRun) { await transact('runs','readwrite',s=>s.put(run)); const runs=await listRuns(); for(const old of runs.slice(20)) await deleteRecord('runs',old.id) }
export async function deleteRecord(name: 'programs'|'runs', id: string) { await transact(name,'readwrite',s=>s.delete(id)) }
export function exportFile(name: string, content: string, type: string) {
  const url=URL.createObjectURL(new Blob([content],{type})); const a=document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000)
}
