import { useEffect, useRef, useState } from 'react'
import { count } from './analytics'
import { Download, X } from 'lucide-react'
import { aspects, clock, dimensions, filmDuration, type Aspect, type Resolution } from './format'
import { download } from './route'
import { encode, encoders, frameRates, type Encoder, type FrameRate } from './encode'
import type { Assets } from './globe/assets'
import type { Scene } from './globe/geometry'

interface Props {
  credit: boolean
  setCredit: (enabled:boolean) => void
  scene: Scene
  assets: Assets
  aspect: Aspect
  speed: number
  onAspect: (value: Aspect) => void
  close: () => void
}

export default function ExportDialog({credit,setCredit,scene,assets,aspect,speed,onAspect,close}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancel = useRef<AbortController | null>(null)
  const [resolution,setResolution] = useState<Resolution>(720)
  const [fps,setFps] = useState<FrameRate>(30)
  const [options,setOptions] = useState<Encoder[]>()
  const [error,setError] = useState('')
  const [percent,setPercent] = useState<number>()
  const [video,setVideo] = useState<Blob>()
  const size = dimensions(aspect,resolution)
  const current = options?.[0]
  const busy = percent !== undefined && !video
  useEffect(() => {
    ref.current?.showModal()
    return () => cancel.current?.abort()
  },[])
  useEffect(() => {
    let active = true
    setOptions(undefined)
    setError('')
    encoders(dimensions(aspect,resolution),fps).then(list => { if (active) setOptions(list) })
      .catch(() => { if (active) setOptions([]) })
    return () => { active = false }
  },[resolution,aspect,fps])
  async function run() {
    const controller = new AbortController()
    cancel.current = controller
    setError('')
    setPercent(0)
    const choices = [...(options ?? [])]
    while (choices.length) {
      const choice = choices[0]
      try {
        const result = await encode({ ...size, fps, speed, credit, assets, scene, signal:controller.signal,
          progress: n => setPercent(Math.floor(n*100)) },choice)
        if (!controller.signal.aborted) {
          setVideo(result)
          setPercent(100)
          count('video_created')
        }
        return
      } catch {
        if (controller.signal.aborted) return
        choices.shift()
        setOptions([...choices])
      }
    }
    setPercent(undefined)
    setError('Encoding failed. Try 720p at 30 fps or a different browser.')
  }
  return <dialog ref={ref} aria-labelledby="export-heading" onCancel={close}>
    <div className="heading"><h2 id="export-heading">{video ? 'Your video is ready' : 'Export video'}</h2>
      <button onClick={close} aria-label="Close"><X size={21}/></button>
    </div>
    {!video && <fieldset disabled={busy}>
      <legend>Aspect ratio</legend>
      <div className="choices">{aspects.map(a => <button key={a} aria-pressed={aspect === a} onClick={() => onAspect(a)}>
        <span style={{aspectRatio:a.replace(':','/'), [a === '9:16' ? 'height' : 'width']: 24}}/>{a}
      </button>)}</div>
      <legend>Resolution</legend>
      <div className="choices">{([720,1080] as const).map(r => <button key={r}
        aria-pressed={r === resolution} onClick={() => setResolution(r)}>{r}p</button>)}</div>
      <legend>Frame rate</legend>
      <div className="choices">{frameRates.map(rate => <button key={rate}
        aria-pressed={fps === rate} onClick={() => setFps(rate)}>{rate} fps</button>)}</div>
      <label className="credit-check">
        <input type="checkbox" checked={credit} onChange={event=>setCredit(event.target.checked)}/>
        Include “Made with TravelReplay” at the end
      </label>
    </fieldset>}
    <p>{size.width} × {size.height} · {clock(filmDuration(scene.trip.duration,speed,credit)/speed)} at {speed}x · {fps} fps{current?.recorder ? ' target' : ''}</p>
    <p role="status">{error || (!options ? 'Checking video support…' : !current && fps > 30 ?
      fps + ' fps needs a compatible WebCodecs encoder. Try 30 fps or use a recent desktop browser.' : !current ?
      'Video export is unavailable here. Try a recent desktop browser.' :
      current.format === 'mp4' ? (current.recorder === 'video/mp4' ? 'MP4 video' : 'MP4 video · H.264') : 'MP4 is unavailable. Your video will download as WebM.')}</p>
    {busy && <>
      <progress value={percent} max="100"/>
      <p>Rendering {percent}% · Keep this tab open{current?.recorder ? ' and in the foreground for real-time recording' : ''}.</p>
    </>}
    {video && current ? <button className="primary" onClick={() => {
      download(video,'TravelReplay.'+current.format)
      count('download_clicked')
    }}>
      <Download size={19}/> Download {current.format === 'mp4' ? 'MP4' : 'WebM'}
    </button> : busy ? <button className="text" onClick={close}>Cancel export</button> :
      <button className="primary" disabled={!current} onClick={run}>Create video</button>}
  </dialog>
}
