import { clamp, country, km, type City, type Journey } from '../route'
import type { Assets } from './assets'
import { ease } from './geometry'

type Context = CanvasRenderingContext2D
export function font(ctx: Context, size: number, weight = 700) {
  ctx.font = weight + ' ' + size + 'px "Inter Variable", sans-serif'
  ctx.textBaseline = 'middle'
}
function flag(ctx: Context, assets: Assets, code: string, x: number, y: number, w: number) {
  const image = assets.flags.get(code)
  if (!image) return
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x,y-w/3,w,w*2/3,w*.115)
  ctx.clip()
  ctx.drawImage(image,x,y-w/3,w,w*2/3)
  ctx.strokeStyle = '#10214033'
  ctx.lineWidth = w/18
  ctx.stroke()
  ctx.restore()
}

export interface Box { x: number; y: number; w: number; h: number }
export function label(ctx: Context, assets: Assets, city: City, pt: {x:number;y:number},
  s: number, boxes: Box[], departureSide?:number) {
  const {width,height} = ctx.canvas
  font(ctx,s,710)
  const flagWidth = 1.29*s, offset = flagWidth+.37*s
  const w = Math.min(width*.55,ctx.measureText(city.name).width+offset+.12*s)
  const h = 1.32*s
  const {x,y} = pt
  const options = [
    [x+s*.8,y-h*.84], [x-w-s*.8,y-h*.84], [x-w*.5,y-h-s*.75],
    [x-w*.5,y+s*.75], [x+s*.73,y+s*.18], [x-s*.73-w,y+s*.18],
  ]
  const fits = ([u,v]: number[]) => u > s*.3 && u+w < width-s*.3 && v > s*.3 && v+h < height-s*.3 &&
    !boxes.some(b => u < b.x+b.w && u+w > b.x && v < b.y+b.h && v+h > b.y)
  // Keep the departure label on the same side throughout the shot. Ease
  // it out at the frame edge instead of jumping to another vacant slot.
  const fixed = departureSide === undefined ? undefined : options[departureSide]
  const pos = fixed ? (fits(fixed) ? fixed : undefined) : options.find(fits)
  if (!pos) return
  const [left,top] = pos
  boxes.push({x:left-s*.2,y:top-s*.2,w:w+s*.4,h:h+s*.4})
  ctx.save()
  if (fixed) {
    const clearance = Math.min(left,width-left-w,top,height-top-h)
    ctx.globalAlpha *= ease((clearance-s*.3)/(s*1.3))
  }
  const mid = top+h/2
  flag(ctx,assets,city.code,left,mid,flagWidth)
  ctx.shadowColor = '#000'
  ctx.shadowBlur = s*.21
  ctx.shadowOffsetY = s*.064
  ctx.strokeStyle = '#030407b3'
  ctx.lineJoin = 'round'
  ctx.lineWidth = .125*s
  ctx.strokeText(city.name,left+offset,mid+s*.04,w-offset)
  ctx.fillStyle = '#fff'
  ctx.fillText(city.name,left+offset,mid+s*.04,w-offset)
  ctx.restore()
}

export function caption(ctx: Context, assets: Assets, city: City, s:number, detail:string) {
  const {width:w,height:h} = ctx.canvas
  ctx.save()
  const fade = ctx.createLinearGradient(0,h-9*s,0,h)
  fade.addColorStop(0,'#02040800')
  fade.addColorStop(1,'#020408ee')
  ctx.fillStyle = fade
  ctx.fillRect(0,h-9*s,w,9*s)
  const region = country(city.code)
  const text = [region === city.name ? '' : region,detail].filter(Boolean).join('   ·   ')
  const baseline = h-(text ? 4.35 : 3.1)*s
  font(ctx,s*1.73,710)
  const span = Math.min(w*.88,ctx.measureText(city.name).width+s*2.26)
  const inset = (w-span)/2
  flag(ctx,assets,city.code,inset,baseline,1.73*s)
  ctx.shadowColor = '#000b'
  ctx.shadowBlur = .23*s
  ctx.fillStyle = 'white'
  ctx.fillText(city.name,inset+s*2.26,baseline+.08*s,span-s*2.26)
  font(ctx,s*.9,510)
  ctx.textAlign = 'center'
  ctx.fillText(text,w/2,h-2.21*s,w*.9)
  ctx.restore()
}

// Match the original vector mark on the editor header at any resolution.
function signature(ctx:Context, y:number, size:number) {
  const prefix = 'Made with'
  ctx.save()
  ctx.translate(0,y)
  ctx.textAlign='left'
  font(ctx,size*.79,480)
  const prefixWidth = ctx.measureText(prefix).width
  font(ctx,size,740)
  const left = -(prefixWidth+size*2.08+ctx.measureText('TravelReplay').width)/2
  ctx.fillStyle='#fafafa'
  ctx.fillText('TravelReplay',left+prefixWidth+size*2.08,0)
  font(ctx,size*.79,480)
  ctx.fillStyle='#c2c5cc'
  ctx.fillText(prefix,left,0)
  ctx.translate(left+prefixWidth+size*.46,-size*.66)
  ctx.scale(size/39,size/39)
  ctx.lineWidth=2.65
  ctx.lineCap='round'
  ctx.strokeStyle=ctx.fillStyle='#ff821c'
  ctx.stroke(new Path2D('M7.5 26a21.4 21.4 0 0 1 33-19M49.5 18.9A21.4 21.4 0 0 1 10 36M46 6C59-2 59 6 50 14M7 32C-4 46 3 48 12 42'))
  ctx.fill(new Path2D('m14 24 29-12-13 29-4.5-13Z'))
  ctx.restore()
}

export function summary(ctx:Context, trip:Journey, elapsed:number, credit:boolean) {
  const {width:w,height:h} = ctx.canvas
  const alpha = ease((elapsed-1.57)/.49), amount = ease((elapsed-1.63)/.73)
  const portrait = h/w > 1.24
  const s = Math.min(w/23.5,h/(portrait ? 30 : 23))
  const column = Math.min(w*.29,s*8)
  const top = (portrait ? .651 : .605)*h + s*(1-alpha)
  ctx.save()
  ctx.globalAlpha = alpha
  if (trip.legs.some(l => l.network)) {
    ctx.save()
    font(ctx,s*.61,460)
    ctx.fillStyle = '#ddd'
    ctx.shadowColor = '#000'
    ctx.shadowBlur = s*.18
    ctx.textAlign = portrait ? 'center' : 'right'
    ctx.fillText('© OpenStreetMap contributors · openstreetmap.org/copyright',
      portrait ? w*.5 : w-s*.8, portrait ? h-s*1.25 : s, w*.93)
    ctx.restore()
  }
  ctx.translate(w/2,top)
  ctx.textAlign = 'center'
  font(ctx,s*1.85,690)
  ctx.fillStyle = '#fff'
  ctx.fillText(km(trip.total*amount),0,0,w*.88)
  font(ctx,s*.69,480)
  ctx.fillStyle = '#c3c5ca'
  ctx.fillText('Total estimated distance',0,s*1.49)
  const fields = [['Countries',trip.countries],['Destinations',trip.places.length],['Segments',trip.legs.length]] as const
  fields.forEach(([title,value], i) => {
    const x = (i-1)*column
    ctx.fillStyle = '#fff'
    font(ctx,s*1.14,670)
    ctx.fillText(String(Math.round(value*amount)),x,s*3.45,column*.86)
    ctx.fillStyle = '#d8dadc'
    font(ctx,s*.72,470)
    ctx.fillText(title,x,s*4.55,column*.95)
  })
  ctx.fillStyle = '#ffac70'
  font(ctx,s*.69,530)
  const counts = Array.from(trip.counts,([mode,count]) => mode+' × '+count)
  const split = counts.length > 4 ? Math.ceil(counts.length/2) : counts.length
  ctx.globalAlpha = clamp((elapsed-1.95)*2.5)
  ctx.fillText(counts.slice(0,split).join('    ·    '),0,s*5.95,w*.93)
  ctx.fillText(counts.slice(split).join('    ·    '),0,s*6.9,w*.93)
  if (credit) {
    ctx.globalAlpha = ease((elapsed-2.12)/.38)
    signature(ctx,(portrait ? .885 : .953)*h-top,s*(portrait ? .91 : .79))
  }
  ctx.restore()
}
