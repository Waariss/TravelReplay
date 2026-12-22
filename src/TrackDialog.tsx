import { useEffect, useRef, useState } from 'react'
import { Upload, X } from 'lucide-react'
import { km, trackTolerance, validTrack, type Journey, type LineString } from './route'

type Leg = Journey['legs'][number]
type Pair = [number,number]

// Accept one continuous path. Never draw straight jumps between disconnected recordings.
function readPath(text: string): Pair[] {
  if (text.trimStart().startsWith('<')) {
    const xml = new DOMParser().parseFromString(text,'application/xml')
    const segments = xml.querySelectorAll('trkseg, rte')
    if (xml.querySelector('parsererror') || segments.length !== 1) throw Error()
    return Array.from(segments[0].querySelectorAll('trkpt, rtept'), p => {
      const value = (k:string) => p.getAttribute(k)?.trim()
      return [Number(value('lon') || NaN), Number(value('lat') || NaN)]
    })
  }
  const json = JSON.parse(text)
  const lines = json.type === 'FeatureCollection'
    ? json.features.map((f:{geometry?:LineString}) => f.geometry).filter((g?:LineString)=>g?.type==='LineString')
    : [json.type === 'Feature' ? json.geometry : json]
  if (lines.length !== 1 || lines[0]?.type !== 'LineString') throw Error()
  return lines[0].coordinates.map((p:number[]) => {
    if (!Array.isArray(p)) throw Error()
    return [p[0],p[1]]
  })
}

interface Props {
  leg: Leg
  apply: (line?:LineString) => void
  close: () => void
}
export function TrackDialog({leg,apply,close}:Props) {
  const {from,to,network} = leg
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [error,setError] = useState('')
  const [loading,setLoading] = useState(false)
  useEffect(() => { dialog.current?.showModal() },[])
  const tolerance = trackTolerance(from,to)
  async function attach(file:File) {
    setLoading(true)
    try {
      const line: LineString = {type:'LineString',coordinates:readPath(await file.text()),cities:[from.id,to.id]}
      if (!validTrack(line,from,to)) {
        setError('Check the coordinates and direction. The track must run from '+from.name+' to '+to.name+'.')
      } else if (dialog.current?.open) apply(line)
    } catch {
      setError('Choose one continuous GPX track or route, or one GeoJSON LineString.')
    } finally { setLoading(false) }
  }
  return <dialog ref={dialog} aria-labelledby="track-heading" onCancel={close}>
    <div className="heading"><h2 id="track-heading">Route path</h2>
      <button onClick={close} aria-label="Close"><X size={21}/></button>
    </div>
    <strong>{from.name} → {to.name}</strong>
    <p>{leg.blocked ? 'No connected path found. Choose another mode or attach a track.' : leg.pending ?
      'Finding a path…' : <>{km(leg.length)} · {network ? 'Estimated from the local '+network+' network.' :
      to.geometry ? 'Following your imported track.' : 'Estimated from geography. This path is for illustration only.'}</>}</p>
    <p>For a more precise route, attach a GPX or GeoJSON file. Start and finish within {+tolerance.toFixed(2)} km of each city center. Only coordinates are kept.</p>
    <input type="file" hidden ref={input} accept=".geojson,.json,.gpx" onChange={e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (file) void attach(file)
    }}/>
    {error && <p className="path-error" role="status">{error}</p>}
    <button className="primary" disabled={loading} onClick={()=>input.current?.click()}>
      <Upload size={18}/> {loading ? 'Reading track…' : 'Import track'}
    </button>
    {to.geometry && !network && <button className="text" disabled={loading} onClick={()=>apply()}>Remove track</button>}
  </dialog>
}
