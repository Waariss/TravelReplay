import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Download, Upload, X } from 'lucide-react'
import '@fontsource-variable/inter'
import { Editor } from './Editor'
import { Preview } from './Preview'
import { scene } from './globe/geometry'
import { loadAssets, type Assets } from './globe/assets'
import { download, parseRoute, sample, serialize } from './route'
import type { Aspect } from './format'
import { useJourney } from './useJourney'
import { analyticsAvailable, count } from './analytics'
import { AnalyticsConsent } from './AnalyticsConsent'
import './styles.css'

const showAnalytics = analyticsAvailable()
const ExportDialog = lazy(() => import('./ExportDialog'))

function App() {
  const [stops,setStops] = useState(sample)
  const [aspect,setAspect] = useState<Aspect>(() => matchMedia('(max-width: 800px)').matches ? '9:16' : '16:9')
  const [speed,setSpeed] = useState(1)
  const [preferences,setPreferences] = useState(false)
  const trip = useJourney(stops)
  const data = useMemo(() => scene(trip),[trip])
  const [assets,setAssets] = useState<Assets & {scene?:typeof data}>()
  const [error,setError] = useState('')
  const [credit,setCredit] = useState(true)
  const [exporting,setExporting] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let active = true
    loadAssets(data,a=>{ if (active) setAssets(previous=>previous ?? a) })
      .then(assets => { if (active) setAssets({...assets,scene:data}) })
      .catch(() => { if (active) setError('Could not load the local globe assets. Reload to retry.') })
    return () => { active = false }
  },[data])
  async function openFile(input: HTMLInputElement) {
    const selected = input.files?.[0]
    input.value = ''
    if (!selected) return
    try {
      const imported = parseRoute(await selected.text())
      setStops(imported)
      if (imported.length) count('trip_started')
      setError('')
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Invalid JSON. Choose a saved TravelReplay route.' : (e as Error).message)
    }
  }
  function save() {
    download(new Blob([serialize(stops)],{type:'application/json'}),'TravelReplay.json')
  }
  return <>
    <header>
      <div className="logo"><img src={import.meta.env.BASE_URL+'plane.svg'} alt=""/>Travel<span>Replay</span></div>
      <div className="actions">
        <input ref={file} type="file" hidden accept=".json,application/json" onChange={e => openFile(e.target)}/>
        <button aria-label="Import route" title="Import route from JSON" onClick={() => file.current?.click()}>
          <Upload/><span>Import route</span>
        </button>
        <button aria-label="Save route" title="Save route as JSON" onClick={save} disabled={!stops.length}>
          <Download/><span>Save route</span>
        </button>
        <span className="divider"/>
        <button className="primary" onClick={() => setExporting(true)} disabled={stops.length < 2 || !trip.ready || assets?.scene !== data}>
          <Download/>Export video
        </button>
      </div>
    </header>
    {showAnalytics && <AnalyticsConsent editing={preferences} close={()=>setPreferences(false)}/>}
    <main>
      <Preview scene={data} assets={assets} ready={trip.ready && assets?.scene === data} aspect={aspect} speed={speed} setSpeed={setSpeed}
        setAspect={setAspect} exporting={exporting} credit={credit}/>
      <Editor trip={data.trip} update={setStops}
        analyticsSettings={showAnalytics ? ()=>setPreferences(true) : undefined}/>
    </main>
    {error && <div role="alert">{error}<button aria-label="Dismiss" onClick={() => setError('')}><X size={18}/></button></div>}
    {exporting && assets && <Suspense fallback={<div className="loader">Loading encoder…</div>}>
      <ExportDialog credit={credit} setCredit={setCredit} scene={data} assets={assets} aspect={aspect} speed={speed} onAspect={setAspect}
        close={() => setExporting(false)}/>
    </Suspense>}
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
