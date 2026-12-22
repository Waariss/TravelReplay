import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronDown, Locate, Maximize, Minimize, Minus, Pause, Play, Plus, RectangleHorizontal, RotateCcw, Square, X } from 'lucide-react'
import { clamp, INTRO_SECONDS, LEG_SECONDS } from './route'
import { aspects, clock, dimensions, filmDuration, type Aspect } from './format'
import { atTime, type Scene, type View } from './globe/geometry'
import { drawFrame } from './globe/render'
import type { Assets } from './globe/assets'

interface Props {
  scene: Scene
  assets?: Assets
  ready: boolean
  aspect: Aspect
  speed: number
  setSpeed: (value: number) => void
  setAspect: (value: Aspect) => void
  credit: boolean
  exporting: boolean
}
export function Preview({scene, assets, ready: loaded, aspect, setAspect, speed, setSpeed, exporting, credit}: Props) {
  const duration = filmDuration(scene.trip.duration,speed,credit)
  const [seconds, setSeconds] = useState(0)
  const [playing,setPlaying] = useState(false)
  const [overview,setOverview] = useState(true)
  const [full,setFull] = useState(false)
  const [manual,setManual] = useState<View>()
  const [size, setSize] = useState({w:1,h:1,footer:0})
  const panel = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x:number; y:number; from:View } | null>(null)
  const ready = loaded && duration > 0
  const time = useRef(0)
  function seek(t: number) {
    setOverview(false)
    setManual(undefined)
    time.current = t
    setSeconds(t)
  }
  function reset() {
    seek(0)
    setPlaying(false)
    setOverview(true)
  }
  function start() {
    seek(time.current >= duration ? 0 : time.current)
    setPlaying(true)
  }
  const currentView = () => manual ?? (overview ? scene.home : atTime(scene,seconds).view)
  function zoom(amount: number) {
    setPlaying(false)
    const view = currentView()
    setManual({...view,zoom:clamp(view.zoom*amount,.55,42)})
  }
  function rotate(e: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return
    const { x, y, from } = drag.current
    const angle = 140/(Math.min(size.w,size.h)*from.zoom)
    setManual({...from,lon:from.lon-(e.clientX-x)*angle,lat:clamp(from.lat+(e.clientY-y)*angle,-89,89)})
  }
  useLayoutEffect(() => {
    const el = panel.current!
    const observer = new ResizeObserver(() => {
      const {width:w,height:h} = el.getBoundingClientRect()
      const footer = h - (bar.current!.getBoundingClientRect().top - el.getBoundingClientRect().top)
      setSize({w,h,footer})
    })
    observer.observe(el)
    observer.observe(bar.current!)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(reset,[scene])
  useLayoutEffect(()=>{ if (time.current>duration) seek(duration) },[duration])
  useEffect(() => { if (exporting) setPlaying(false) },[exporting])
  useEffect(() => {
    if (!playing || !ready) return
    let last = performance.now()
    let id: number
    function tick(now: number) {
      const next = Math.min(duration,time.current+Math.max(0,now-last)*speed/1000)
      last = now
      time.current = next
      setSeconds(next)
      if (next < duration) id = requestAnimationFrame(tick)
      else setPlaying(false)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  },[playing,duration,speed,ready])
  useEffect(() => {
    function sync() { setFull(!!document.fullscreenElement) }
    function escape(e: KeyboardEvent) { if (e.key === 'Escape') setFull(false) }
    document.addEventListener('fullscreenchange',sync)
    document.addEventListener('keydown',escape)
    return () => {
      document.removeEventListener('fullscreenchange',sync)
      document.removeEventListener('keydown',escape)
    }
  },[])
  async function toggleFull() {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (full) setFull(false)
    else {
      try { await panel.current!.requestFullscreen() }
      catch { setFull(true) } // iOS versions without element fullscreen
    }
  }
  const {width,height} = dimensions(aspect,720)
  const margin = (size.w-(size.h-size.footer)*width/height)/2
  const header = margin > (size.w < 801 ? 205 : 270) ? 0 : size.w < 801 ? 56 : 73
  const area = Math.max(1,size.h-size.footer-header)
  const fit = Math.min(size.w/width,area/height)
  const cw = overview ? size.w : width*fit
  const ch = overview ? size.h : height*fit
  const ratio = Math.min(window.devicePixelRatio || 1, 2, 1920/Math.max(cw,ch))
  useLayoutEffect(() => {
    if (!assets || !cw || !ch) return
    const ctx = canvas.current!.getContext('2d',{alpha:false})!
    drawFrame(ctx,assets,scene,seconds,{overview,credit,view:manual,footer:overview ? size.footer*ratio : 0,pixelRatio:ratio})
  },[assets,cw,ch,ratio,scene,seconds,overview,manual,size.footer,credit])
  const Shape = aspect === '1:1' ? Square : RectangleHorizontal
  const Expand = full ? Minimize : Maximize
  const Played = playing ? Pause : Play
  return <section ref={panel} className={'preview' + (full ? ' fullscreen' : '') + (!overview ? ' film' : '')} aria-label="Globe preview">
    <canvas ref={canvas} width={Math.max(1,Math.round(cw*ratio))} height={Math.max(1,Math.round(ch*ratio))}
      style={{width:cw, height:ch, top: overview ? 0 : header+(area-ch)/2}}
      aria-label="Travel globe. Drag to rotate or scroll to zoom."
      onPointerDown={e => {
        if (e.button !== 0) return
        setPlaying(false)
        drag.current = {x:e.clientX,y:e.clientY,from:currentView()}
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={rotate} onLostPointerCapture={() => { drag.current = null }}
      onWheel={e => { if (e.deltaY) zoom(e.deltaY < 0 ? 1.12 : 1/1.12) }}
      onDoubleClick={() => setManual(undefined)}/>
    {!assets && <div className="loader" role="status">Loading globe…</div>}
    <div className="top-tools">
      <label className="float aspect">
        <Shape size={22} style={aspect === '9:16' ? {rotate:'90deg'} : undefined}/>
        {aspect}<ChevronDown size={17} />
        <select aria-label="Video aspect ratio" value={aspect} onChange={e => {setAspect(e.target.value as Aspect)
          if (overview && ready) seek(0)
        }}>{aspects.map(a => <option key={a}>{a}</option>)}</select>
      </label>
      {!overview && <button className="float exit" onClick={reset}><X size={16}/> Overview</button>}
    </div>
    <div className="navigation">
      <div className="float">
        <button title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus/></button>
        <button title="Zoom out" aria-label="Zoom out" onClick={() => zoom(.8)}><Minus/></button>
      </div>
      <button title="Recenter globe" aria-label="Recenter globe" className="float" onClick={() => setManual(undefined)}><Locate/></button>
    </div>
    <div ref={bar} className="float playback">
      <button className="play" disabled={!ready} aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => playing ? setPlaying(false) : start()}><Played size={21} fill="currentColor"/></button>
      <button aria-label="Restart" title="Restart" disabled={!ready} onClick={() => {seek(0); setPlaying(true)}}><RotateCcw size={22}/></button>
      <span className="clock">{clock(seconds/speed)} / {clock(duration/speed)}</span>
      <div className="scrub">
        {duration > 0 && scene.trip.stops.map((stop,i) =>
          <span key={stop.key} style={{left:(INTRO_SECONDS + i*LEG_SECONDS)*100/duration + '%'}}/>)}
        <input type="range" aria-label="Timeline" min={0} max={duration || 1} step="any"
        style={{backgroundSize: (duration ? seconds*100/duration : 0)+'% 100%'}}
        disabled={!ready} value={seconds} onChange={e => seek(Number(e.target.value))}/>
      </div>
      <label className="speed">{speed}x<ChevronDown size={16}/>
        <select value={speed} aria-label="Playback speed" onChange={e => setSpeed(Number(e.target.value))}>
          {[.5,1,1.5,2].map(n => <option key={n} value={n}>{n}x</option>)}
        </select>
      </label>
      <button aria-label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFull}><Expand size={23}/></button>
    </div>
  </section>
}
