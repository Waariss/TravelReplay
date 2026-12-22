import { BufferTarget, canEncodeVideo, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat } from 'mediabunny'
import type { Assets } from './globe/assets'
import type { Scene } from './globe/geometry'
import { filmDuration } from './format'
import { drawFrame } from './globe/render'

export const frameRates = [30, 60] as const
export type FrameRate = (typeof frameRates)[number]
const recorderRate = 30
type Size = { width: number; height: number }
export type Encoder = { format: 'mp4' | 'webm'; codec: 'avc' | 'vp9' | 'vp8'; fullCodecString?: string; recorder?: string }

function videoBitrate({width,height}: Size, fps: FrameRate) {
  const base = width*height >= 1080*1080 ? 11_000_000 : 6_000_000
  return Math.round(base * Math.sqrt(fps / 30))
}

export async function encoders(size: Size, fps: FrameRate) {
  const list: Encoder[] = []
  // Real-time recording may drop frames. Only offer higher rates with explicit timestamps.
  const recordable = fps === recorderRate && typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream
  for (const codec of ['avc','vp9','vp8'] as const) {
    const format = codec === 'avc' ? 'mp4' : 'webm'
    // A level based only on frame dimensions undershoots the macroblock rate at
    // 60 fps. WebKit can silently downscale the bitstream even with correct metadata.
    // Use Constrained Baseline level 3.2 (720p) or 4.2 (1080p) for high frame rates.
    const fullCodecString = codec === 'avc' && fps === 60
      ? (Math.min(size.width,size.height) === 1080 ? 'avc1.42402a' : 'avc1.424020')
      : undefined
    if (typeof VideoEncoder !== 'undefined' &&
        await canEncodeVideo(codec,{ ...size, fullCodecString, frameRate: fps, bitrate: videoBitrate(size,fps) }).catch(() => false)) {
      list.push({format, codec, fullCodecString})
    }
    const mime = 'video/' + format + ';codecs=' + (codec === 'avc' ? 'avc1.420028' : codec)
    if (recordable && MediaRecorder.isTypeSupported(mime)) list.push({ format, codec, recorder:mime })
    else if (recordable && codec === 'avc' && MediaRecorder.isTypeSupported('video/mp4')) {
      list.push({ format, codec, recorder:'video/mp4' })
    }
  }
  return list
}

interface Job extends Size {
  fps: FrameRate
  credit: boolean
  scene: Scene
  assets: Assets
  speed: number
  signal: AbortSignal
  progress: (fraction:number) => void
}

export async function encode(job: Job, choice: Encoder) {
  const {width,height,fps,speed,assets,scene,signal,progress} = job
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', {alpha:false})!
  const duration = filmDuration(scene.trip.duration,speed,job.credit) / speed
  const bitrate = videoBitrate(job,fps)
  function render(t: number) {
    signal.throwIfAborted()
    drawFrame(ctx,assets,scene,t*speed,{credit:job.credit})
    progress(Math.min(.99,t/duration))
  }
  if (choice.recorder) return record(canvas,choice.recorder,bitrate,duration,render,signal)
  const output = new Output({
    format: choice.format === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target: new BufferTarget(),
  })
  const source = new CanvasSource(canvas, {codec:choice.codec,fullCodecString:choice.fullCodecString,bitrate})
  output.addVideoTrack(source, {frameRate:fps})
  await output.start()
  try {
    const frames = Math.ceil(duration*fps - 1e-8)
    for (let i = 0; i < frames; ++i) {
      render(i/fps)
      await source.add(i/fps,1/fps)
      if (i%12 === 0) await new Promise(resolve => setTimeout(resolve,0))
    }
    source.close()
    await output.finalize()
    if (!output.target.buffer?.byteLength) throw Error('No video data produced')
    return new Blob([output.target.buffer],{type:'video/'+choice.format})
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  }
}

// LAN HTTP commonly lacks WebCodecs. Record the same timeline in real time.
function record(canvas: HTMLCanvasElement, mimeType: string, videoBitsPerSecond: number,
  duration: number, render: (t:number) => void, signal: AbortSignal) {
  render(0)
  const fps = recorderRate
  const stream = canvas.captureStream(fps)
  return new Promise<Blob>((resolve,reject) => {
    const recorder = new MediaRecorder(stream,{mimeType,videoBitsPerSecond})
    const parts: Blob[] = []
    let timer: number
    const stop = () => {
      window.clearTimeout(timer)
      if (recorder.state !== 'inactive') recorder.stop()
    }
    signal.addEventListener('abort',stop,{ once:true })
    recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
    recorder.onerror = () => { stop(); reject(Error('Recording failed')) }
    recorder.onstop = () => {
      signal.removeEventListener('abort',stop)
      if (signal.aborted || !parts.length) reject(Error('Recording stopped'))
      else resolve(new Blob(parts,{ type:recorder.mimeType }))
    }
    recorder.start()
    const start = performance.now()
    function tick() {
      try {
        const t = (performance.now()-start)/1000
        render(Math.min(t,duration))
        timer = window.setTimeout(t >= duration ? stop : tick, Math.max(1,1000/fps - (performance.now()-start-1000*t)))
      } catch (error) {
        stop()
        reject(error)
      }
    }
    tick()
  }).finally(() => stream.getTracks().forEach(track => track.stop()))
}
