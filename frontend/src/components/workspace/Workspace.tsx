import { cancelJob } from '../../services/api'

import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Settings,
  Code2,
  Play,
  Maximize2,
  Minimize2,
  RotateCcw,
  Terminal,
  Workflow,
  GripVertical,
  LoaderCircle,
} from 'lucide-react'

import { useExecutionStore } from '../../store/executionStore'

import { algorithmExamples } from '../../utils/algorithmExamples'

import CodeEditor from '../editor/CodeEditor'
import VisualizationPanel from '../visualization/VisualizationPanel'

import WorkspaceLibrary from './WorkspaceLibrary'
import { readPreference, writePreference, saveRun, exportFile } from '../../utils/workspaceStorage'
import type { SavedRun } from '../../utils/workspaceStorage'

const DEFAULT_CODE = `# Bubble Sort

arr = [5, 3, 8, 1, 2]

n = len(arr)

for i in range(n):
    for j in range(n - i - 1):
        if arr[j] > arr[j + 1]:
            arr[j], arr[j + 1] = arr[j + 1], arr[j]

print(arr)
`

type PanelMode =
  | 'split'
  | 'editor'
  | 'visualization'

export default function Workspace() {
  // Workspace state

  const languages = {python:['Python 3.12','py'],javascript:['JavaScript','js'],c:['C','c'],cpp:['C++','cpp'],java:['Java 17','java']} as const
  type Language = keyof typeof languages
  const [language,setLanguage] = useState<Language>(()=>{const v=new URLSearchParams(window.location.hash.slice(1)).get('language')??readPreference('language','python');return Object.hasOwn({python:1,javascript:1,c:1,cpp:1,java:1},v)?v as Language:'python'})
  const [settingsOpen,setSettingsOpen]=useState(false)
  const [code, setCode] = useState(() => {
    const shared = new URLSearchParams(window.location.hash.slice(1)).get('code')
    return shared !== null && new TextEncoder().encode(shared).length <= 65536 ? shared : readPreference('draft', DEFAULT_CODE)
  })

  const [split, setSplit] = useState(() => Math.min(75, Math.max(25, Number(readPreference('split', 50)) || 50)))

  const [panelMode, setPanelMode] =
    useState<PanelMode>(() => { const mode = readPreference<PanelMode>('panel','split'); return ['split','editor','visualization'].includes(mode) ? mode : 'split' })

  const [showConsole, setShowConsole] =
    useState(() => readPreference('console',true))

  const workspaceRef =
    useRef<HTMLDivElement>(null)

  // Execution state

  const run = useExecutionStore(
    (state) => state.run,
  )

  const reset = useExecutionStore(
    (state) => state.reset,
  )

  const status = useExecutionStore(
    (state) => state.status,
  )

  const job = useExecutionStore(
    (state) => state.job,
  )

  const trace = useExecutionStore(
    (state) => state.trace,
  )

  const error = useExecutionStore(
    (state) => state.error,
  )

  const isExecuting = useExecutionStore(
    (state) => state.isExecuting,
  )

  const activeJobId = useExecutionStore(state => state.jobId)
  const [cancelling, setCancelling] = useState(false)
  const [libraryOpen,setLibraryOpen] = useState(false)
  const [notice,setNotice] = useState('')
  const [fontSize,setFontSize] = useState(() => Math.min(28,Math.max(10,Number(readPreference('font',15)) || 15)))
  const fileInput = useRef<HTMLInputElement>(null)
  const recorded = useRef(new Set<string>())
  useEffect(() => {
    writePreference('language',language)
    const saved = writePreference('draft', code)
    const timer = saved ? undefined : window.setTimeout(() => setNotice('Draft could not be saved; export your code.'), 0)
    if (new URLSearchParams(window.location.hash.slice(1)).has('code')) window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search)
    return () => window.clearTimeout(timer)
  },[code,language])
  useEffect(() => {writePreference('split',split);writePreference('panel',panelMode);writePreference('console',showConsole);writePreference('font',fontSize)},[split,panelMode,showConsole,fontSize])
  useEffect(() => {
    const jobId = useExecutionStore.getState().jobId
    if (!jobId || !job || isExecuting || recorded.current.has(jobId) || !['completed','failed','timed_out','limit_reached','cancelled'].includes(job.status)) return
    recorded.current.add(jobId)
    void saveRun({id:jobId,job,trace,error,code:useExecutionStore.getState().executedCode,updated:Date.now()}).catch(e=>setNotice('History save failed: '+String(e)))
  },[job,trace,error,isExecuting])
  function openCode(value:string,lang?:string) {
    if (isExecuting || (value !== code && !confirm('Replace current editor code?'))) return
    updateCode(value);if(lang && Object.hasOwn(languages,lang)){reset();setLanguage(lang as Language)};setLibraryOpen(false)
  }
  function replay(record:SavedRun) {
    if(isExecuting || (record.code!==code && !confirm('Replace current editor code?')))return
    recorded.current.add(record.id);setCode(record.code);setLanguage((record.job.language??"python") as Language);useExecutionStore.getState().restore(record);setPanelMode('split');setLibraryOpen(false)
  }
  async function shareCode() {
    if(!confirm('The link contains your complete source code. Share only code without secrets. Continue?'))return
    const url=new URL(window.location.href);url.hash=new URLSearchParams({code,language}).toString()
    if(url.href.length>16000){setNotice('Code is too large for a reliable share link. Export the source file instead.');return}
    try{await navigator.clipboard.writeText(url.href);setNotice('Code link copied. Recipients can run it themselves.')}catch{setNotice('Clipboard unavailable; export the source file instead.')}
  }
  // Update editor content

  function updateCode(value: string) {
    if (isExecuting || value === code) {
      return
    }

    reset()
    setCode(value)
  }

  // Execute Python code

  function handleRun() {
    if (isExecuting || !code.trim()) {
      return
    }

    setShowConsole(true)

    // Ensure visualization is visible
    if (panelMode === 'editor') {
      setPanelMode('split')
    }

    void run(code,language)
  }

  // Reset code and execution state

  function handleReset() {
    if (isExecuting) return

    reset()
    setCode(language === "python" ? DEFAULT_CODE : "")
  }

  // Resize workspace panels

  function resize(
    event: PointerEvent<HTMLDivElement>,
  ) {
    if (
      !event.currentTarget.hasPointerCapture(
        event.pointerId,
      )
    ) {
      return
    }

    const workspace = workspaceRef.current

    if (!workspace) return

    const rect =
      workspace.getBoundingClientRect()

    if (rect.width === 0) return

    const percentage =
      ((event.clientX - rect.left) /
        rect.width) *
      100

    setSplit(
      Math.min(
        75,
        Math.max(25, percentage),
      ),
    )
  }

  // Maximize or restore panels

  function togglePanel(
    panel: 'editor' | 'visualization',
  ) {
    setPanelMode((current) =>
      current === panel ? 'split' : panel,
    )
  }

  return (
    <div className="app-shell" onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();handleRun()} if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();setLibraryOpen(true)}}}>
      {libraryOpen && <WorkspaceLibrary language={language} code={code} disabled={isExecuting} onOpen={openCode} onReplay={replay} onClose={()=>setLibraryOpen(false)}/>}
      <input ref={fileInput} type="file" accept=".py,.js,.c,.cpp,.java,text/plain" hidden onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;if(file.size>65536){setNotice('Source file exceeds 64 KiB.');return}try{const value=await file.text();if(!useExecutionStore.getState().isExecuting)openCode(value,Object.keys(languages).find(key=>languages[key as Language][1]===file.name.split(".").pop()))}catch(err){setNotice(String(err))}}}/>

      {/* Main toolbar */}

      <header className="toolbar">
        <Link
            to="/"
            className="brand"
            style={{
                textDecoration: 'none',
                color: 'inherit',
            }}
            title="Back to AlgoTrace homepage"
            >
            <div className="brand-icon">
                <Code2 size={24} />
            </div>

            <span>
                Algo
                <span className="brand-accent">
                Trace
                </span>
            </span>

            <span className="version">
                v0.1
            </span>
            </Link>

        <div className="toolbar-actions">
          <select aria-label="Programming language" className="algorithm-example-select" value={language} disabled={isExecuting} onChange={e=>{const next=e.target.value as Language;if(next!==language && confirm('Switch language and clear current code?')){reset();setLanguage(next);setCode(next==='python'?DEFAULT_CODE:'')}}}>{Object.entries(languages).map(([key,value])=><option key={key} value={key}>{value[0]}</option>)}</select>
          <select className="algorithm-example-select" aria-label="Load algorithm example" value="" disabled={isExecuting || language!=="python"} onChange={e => {
            const example = algorithmExamples.find(item => item.name === e.target.value)
            if (example && (code === DEFAULT_CODE || window.confirm('Replace the current editor code?'))) updateCode(example.code)
          }}>
            <option value="">Algorithm examples</option>
            {algorithmExamples.map(example => <option key={example.name} value={example.name}>{example.name}</option>)}
          </select>
          {/* Reset button */}

          <button
            className="icon-button"
            title="Reset code"
            aria-label="Reset code"
            disabled={isExecuting}
            onClick={handleReset}
          >
            <RotateCcw size={17} />
          </button>

          {/* Visualize button */}

          <button
            className="run-button"
            disabled={
              isExecuting || !code.trim()
            }
            onClick={handleRun}
            title="Execute and visualize source code"
          >
            {isExecuting ? (
              <LoaderCircle
                size={16}
                className="loading-spinner"
              />
            ) : (
              <Play
                size={16}
                fill="currentColor"
              />
            )}

            {isExecuting
              ? 'Executing...'
              : 'Visualize'}
          </button>
          {isExecuting && activeJobId && <button className="run-button" disabled={cancelling} onClick={async () => { setCancelling(true); try { await cancelJob(activeJobId) } catch (err) { setNotice(String(err)) } finally { setCancelling(false) } }}>{cancelling ? 'Cancelling...' : 'Cancel'}</button>}
        </div>
      </header>

      <div className="workspace-tools">
        <label>Font <select value={fontSize} onChange={e=>setFontSize(Number(e.target.value))}>{Array.from({length:19},(_,i)=>i+10).map(n=><option key={n}>{n}</option>)}</select></label>
        <button aria-expanded={settingsOpen} onClick={()=>setSettingsOpen(v=>!v)}><Settings size={15}/> Settings</button>
        {settingsOpen && <div className="workspace-settings" role="group" aria-label="Workspace settings" onKeyDown={e=>{if(e.key==='Escape')setSettingsOpen(false)}}>
          <button onClick={()=>{setSettingsOpen(false);setLibraryOpen(true)}}>Library / History</button>
          <button disabled={isExecuting} onClick={()=>{setSettingsOpen(false);fileInput.current?.click()}}>Import source</button>
          <button onClick={()=>exportFile('main.'+languages[language][1],code,'text/plain')}>Export source</button>
          <button disabled={!trace} onClick={()=>exportFile('trace.json',JSON.stringify(trace,null,2),'application/json')}>Export trace</button>
          <button onClick={()=>void shareCode()}>Share code</button>
          <span className="muted">Ctrl+Enter: Run · Ctrl+S: Save</span>
          <button onClick={()=>setSettingsOpen(false)}>Close</button>
        </div>}
      </div>
      {notice && <div className="workspace-notice" role="status">{notice} <button onClick={()=>setNotice('')}>Dismiss</button></div>}
      {/* Main workspace */}

      <main
        ref={workspaceRef}
        className="workspace"
      >
        {/* Left panel: Code editor */}

        {panelMode !== 'visualization' && (
          <section
            className="workspace-panel"
            style={{
              flexBasis:
                panelMode === 'editor'
                  ? '100%'
                  : `${split}%`,
            }}
          >
            {/* Editor header */}

            <div className="panel-header">
              <div className="panel-title">
                <Code2 size={16} />

                <span>Code Editor</span>
              </div>

              <button
                className="icon-button"
                title={
                  panelMode === 'editor'
                    ? 'Restore split workspace'
                    : 'Maximize editor'
                }
                aria-label="Toggle editor maximization"
                onClick={() =>
                  togglePanel('editor')
                }
              >
                {panelMode === 'editor' ? (
                  <Minimize2 size={16} />
                ) : (
                  <Maximize2 size={16} />
                )}
              </button>
            </div>

            {/* Editor tabs */}

            <div className="editor-tabs">
              <div className="editor-tab">
                <span className="python-icon">
                  {languages[language][1]}
                </span>

                main.{languages[language][1]}
              </div>
            </div>

            {/* Monaco Editor */}

            <CodeEditor
              language={language}
              fontSize={fontSize}
              code={code}
              onChange={updateCode}
              readOnly={isExecuting}
            />

            {/* Output console */}

            <div className="console">
              <button
                className="console-header"
                aria-expanded={showConsole}
                onClick={() =>
                  setShowConsole(
                    (current) => !current,
                  )
                }
              >
                <Terminal size={15} />

                Output Console

                <span className="console-toggle">
                  {showConsole ? '−' : '+'}
                </span>
              </button>

              {showConsole && (
                <div
                  className="console-content"
                  aria-live="polite"
                >
                  {/* Execution loading state */}

                  {isExecuting && (
                    <div className="console-loading">
                      <LoaderCircle
                        size={14}
                        className="loading-spinner"
                      />

                      <span className="muted">
                        {status === 'loading_trace'
                          ? 'Loading execution trace...'
                          : `Execution: ${status.replaceAll('_', ' ')}...`}
                      </span>
                    </div>
                  )}

                  {/* Standard output */}

                  {job?.stdout && (
                    <pre className="console-stdout">
                      {job.stdout}
                    </pre>
                  )}

                  {/* Standard error */}

                  {job?.stderr && (
                    <pre className="console-stderr">
                      {job.stderr}
                    </pre>
                  )}

                  {/* API or execution errors */}

                  {error && (
                    <pre className="console-stderr">
                      {error}
                    </pre>
                  )}

                  {/* Structured Python error */}

                  {trace?.error && (
                    <pre className="console-stderr">
                      {trace.error.type}:{' '}
                      {trace.error.message}
                    </pre>
                  )}

                  {/* Output truncation warnings */}

                  {job?.stdout_truncated && (
                    <div className="muted">
                      Standard output was truncated.
                    </div>
                  )}

                  {job?.stderr_truncated && (
                    <div className="muted">
                      Standard error was truncated.
                    </div>
                  )}

                  {/* Execution metadata */}

                  {job && !isExecuting && (
                    <div className="console-meta">
                      Exit code: {job.exit_code}

                      {' · '}

                      Duration: {job.duration_ms} ms

                      {' · '}

                      Steps: {trace?.events.length ?? 0}
                    </div>
                  )}

                  {/* Successful execution without output */}

                  {job &&
                    !isExecuting &&
                    job.status === 'completed' &&
                    !job.stdout &&
                    !job.stderr && (
                      <span className="muted">
                        Execution completed without output.
                      </span>
                    )}

                  {/* Initial empty state */}

                  {!job &&
                    !error &&
                    !isExecuting && (
                      <span className="muted">
                        Execution output will appear here.
                      </span>
                    )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Draggable divider */}

        {panelMode === 'split' && (
          <div
            className="resize-handle"
            role="separator"
            aria-label="Resize workspace panels"
            aria-orientation="vertical"
            aria-valuemin={25}
            aria-valuemax={75}
            aria-valuenow={Math.round(split)}
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault()

                setSplit((value) =>
                  Math.max(25, value - 5),
                )
              }

              if (event.key === 'ArrowRight') {
                event.preventDefault()

                setSplit((value) =>
                  Math.min(75, value + 5),
                )
              }
            }}
            onPointerDown={(event) => {
              event.preventDefault()

              event.currentTarget.setPointerCapture(
                event.pointerId,
              )
            }}
            onPointerMove={resize}
            onPointerUp={(event) => {
              if (
                event.currentTarget.hasPointerCapture(
                  event.pointerId,
                )
              ) {
                event.currentTarget.releasePointerCapture(
                  event.pointerId,
                )
              }
            }}
            onPointerCancel={(event) => {
              if (
                event.currentTarget.hasPointerCapture(
                  event.pointerId,
                )
              ) {
                event.currentTarget.releasePointerCapture(
                  event.pointerId,
                )
              }
            }}
          >
            <GripVertical size={14} />
          </div>
        )}

        {/* Right panel: Visualization */}

        {panelMode !== 'editor' && (
          <section className="workspace-panel visualization-section">
            <div className="panel-header">
              <div className="panel-title">
                <Workflow size={16} />

                <span>Visualization</span>
              </div>

              <button
                className="icon-button"
                title={
                  panelMode === 'visualization'
                    ? 'Restore split workspace'
                    : 'Maximize visualization'
                }
                aria-label="Toggle visualization maximization"
                onClick={() =>
                  togglePanel('visualization')
                }
              >
                {panelMode === 'visualization' ? (
                  <Minimize2 size={16} />
                ) : (
                  <Maximize2 size={16} />
                )}
              </button>
            </div>

            <VisualizationPanel />
          </section>
        )}
      </main>

      {/* Bottom status bar */}

      <footer className="status-bar">
        <div
          className="status-item"
          role="status"
        >
          <span
            className={`status-dot status-dot-${status}`}
          />

          <span>
            {status === 'idle'
              ? 'Workspace ready'
              : status.replaceAll('_', ' ')}
          </span>

          {job && !isExecuting && (
            <span>
              {job.duration_ms} ms
            </span>
          )}
        </div>

        <div className="status-right">
          <span>{languages[language][0]}</span>

          <span>UTF-8</span>

          <span>Spaces: 4</span>

          <span>
            {code.split('\n').length} lines
          </span>
        </div>
      </footer>
    </div>
  )
}
