import { clamp, INTRO_SECONDS, km } from '../route'
import type { Assets } from './assets'
import { atTime, camera, cross, ease, mix, unit, vector, type Camera, type Scene, type View } from './geometry'
import { caption, label, summary, type Box } from './typography'
import { vehicle, orientation } from './vehicle'

type Context = CanvasRenderingContext2D
type Leg = Scene['legs'][number]
const accent = '#ff801c'

function routePoint(leg: Leg, t: number, cam: Camera, separation: number) {
  const lift = leg.mode === 'Airplane' && !leg.to.geometry ? Math.min(.11, leg.length/60000) : 0
  const point = cam.project(leg.arc(t), lift*Math.sin(Math.PI*t))
  // Give opposite directions adjacent strokes on the same geographical path.
  if (leg.roundTrip && separation && point.visible) {
    const a = cam.project(leg.arc(t-.01)), b = cam.project(leg.arc(t+.01))
    const angle = Math.atan2(b.y-a.y,b.x-a.x)
    const offset = separation * Math.min(1,Math.sin(t*Math.PI)*3)
    point.x -= offset*Math.sin(angle)
    point.y += offset*Math.cos(angle)
  }
  return point
}

function path(ctx:Context,cam:Camera,leg:Leg,pct:number,s:number,color:string,separation:number) {
  if (!pct || !leg.length) return
  ctx.beginPath()
  let down = false
  // Include each track vertex and subdivide long spans to follow Earth curvature.
  for (let j = 1; j < leg.offsets.length; j++) {
    const from = leg.offsets[j-1]/leg.length
    const to = Math.min(pct,leg.offsets[j]/leg.length)
    const steps = Math.max(1,Math.ceil((to-from)*leg.length/62))
    for (let i = j === 1 ? 0 : 1; i <= steps; i++) {
      const {x,y,visible} = routePoint(leg,mix(from,to,i/steps),cam,separation)
      if (visible) {
        if (down) ctx.lineTo(x,y)
        else ctx.moveTo(x,y)
      }
      down = visible
    }
    if (to >= pct) break
  }
  ctx.lineCap = ctx.lineJoin = 'round'
  if (leg.estimated) {
    const dash = Math.min(s*.47,Math.max(s*.19,cam.radius*leg.length/6371/12))
    ctx.setLineDash([dash,dash*.74])
  }
  ctx.lineWidth = s*.225
  ctx.strokeStyle = '#11070080'
  ctx.stroke()
  ctx.lineWidth = s*.152
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.setLineDash([])
}

function drawVehicle(ctx:Context,cam:Camera,leg:Leg,t:number,size:number,separation:number) {
  const pos = routePoint(leg,t,cam,separation)
  if (!pos.visible || !leg.length) return
  // Use a wider tangent on detailed paths so a tiny turn at an interchange
  // cannot spin the whole vehicle in a single video frame.
  const span = leg.points.length > 2 ? clamp(10/leg.length,.035,.105) : .004
  const bearing = (u:number) => {
    const a = routePoint(leg,clamp(u-span),cam,separation)
    const b = routePoint(leg,clamp(u+span),cam,separation)
    return Math.atan2(b.y-a.y,b.x-a.x)
  }
  const normal = leg.arc(t)
  const tangent = cross(leg.arc(clamp(t-span)),leg.arc(clamp(t+span)))
  if (Math.hypot(...tangent) < 1e-12) return
  const forward = unit(cross(tangent,normal))
  const bend = leg.mode === 'Airplane' ? Math.sin(bearing(clamp(t+.08))-bearing(clamp(t-.08))) : 0
  const roll = leg.mode === 'Airplane' ? clamp(-1.7*bend,-.18,.18)*Math.sin(Math.PI*t) : 0
  const axes = orientation(cam,normal,forward,bearing(t),roll)
  vehicle(ctx,leg.mode,pos.x,pos.y,size,axes,t*Math.PI*12)
}

// Stable, low-contrast points in the unlit part of the frame.
function backdrop(ctx:Context,assets:Assets,cam:Camera) {
  const {width:w,height:h} = ctx.canvas
  ctx.fillStyle = '#020306'
  ctx.fillRect(0,0,w,h)
  if (cam.radius < Math.hypot(w,h)) {
    let seed = 793
    const rand = () => (seed = (seed*16807)%2147483647)/2147483647
    for (let i=0;i<670;i++) {
      const x = rand()*w, y = rand()*h, l = rand()
      const r = Math.max(.55,Math.min(w,h)*.0015)*(.42+l*.76)
      ctx.fillStyle = l > .93 ? '#cadbff98' : l > .6 ? '#91addd73' : '#c2d0fd3d'
      ctx.fillRect(x,y,r,r)
    }
  }
  assets.earth(ctx,cam)
}

export interface RenderOptions {
  // The editing overview shows the whole itinerary. Video frames use only the clock.
  credit?: boolean
  overview?: boolean
  view?: View
  footer?: number
  pixelRatio?: number
}

export function drawFrame(ctx: Context, assets: Assets, data: Scene, time: number, options: RenderOptions = {}) {
  const {trip,legs,home} = data
  const {width:w, height:h} = ctx.canvas
  const film = !options.overview
  const frame = atTime(data,time)
  const {index,active,ending,intro,outro,progress,fraction} = frame
  const view = options.view ?? (film ? frame.view : home)
  const available = h - (options.footer ?? 0)
  const small = Math.min(w,available)
  const s = film ? Math.min(w/23,h/23) : Math.min(Math.max(small/39,12.5*(options.pixelRatio ?? 1)),small/23)
  const mobile = !film && w / (options.pixelRatio ?? 1) < 670
  const base = film ? small*.49 : Math.min(w*.464,available*(mobile ? .431 : .487))
  const y = film ? mix(.475,h>w*1.24 ? .316 : .269,outro)*h : available*(mobile ? .536 : .5)
  const radius = base * view.zoom * (film ? mix(1,Math.min(1,h/small*.54),outro) : 1)
  const cam = camera(view,w/2,y,radius)
  backdrop(ctx,assets,cam)
  if (!trip.stops.length) return
  const last = film ? index : legs.length-1
  const separation = s*.105
  // On a close approach keep older flights in the background, especially
  // where several routes cross the same road. Restore them for the outro.
  const history = mix(.62,.235,ease((view.zoom-3)/14))
  ctx.save()
  for (let i = 0; i <= last && i < legs.length; i++) {
    const past = film && i !== last
    if (past && legs[i].repeated) continue
    const dim = past ? (1-outro)*(i === last-1 ? ease(fraction/.15) : 1) : 0
    ctx.globalAlpha = mix(1,history,dim)
    const color = past ? '#ffb05b' : accent
    path(ctx,cam,legs[i],film && last === i ? progress : 1,s*(1-.23*dim),color,separation)
  }
  ctx.restore()

  const opening = time < INTRO_SECONDS
  const visited = film ? trip.stops.slice(0,index+(opening ? 1 : 2)).reverse() : trip.places
  const markers = [...new Map(visited.map(city => [city.id,city])).values()].map(city => {
    const station = film && active && (active.network === 'rail' || active.to.geometry?.cities) && !ending
      ? city.id === active.from.id ? active.points[0] : city.id === active.to.id ? active.points.at(-1) : undefined
      : undefined
    return {city, pt:cam.project(vector(station ?? city))}
  }).filter(({pt}) => pt.visible && pt.x > 0 && pt.y > 0 && pt.x < w && pt.y < available)
  const boxes: Box[] = film ? [{x:0,y:ending > .7 ? h*.59 : h-6*s,w,h}] : [
    {x:0,y:available,w,h}, {x:0,y:0,w:s*(mobile ? 9.4 : 7.1),h:s*(mobile ? 4.2 : 3.6)},
    {x:w-s*4.4,y:0,w:s*4.4,h:s*(mobile ? 10.4 : 8)},
  ]
  const r = s*(film ? .258 : .38)
  const heroLeg = film ? active : legs.at(-1)
  const inTransit = !opening && ending === 0 && fraction < .905
  const t = film ? progress : .64
  // On very short journeys the vehicle must not obscure both cities.
  const present = heroLeg ? ease((heroLeg.length-70)/410) : 1
  const size = film ? small*(heroLeg?.mode === 'Train' ? mix(.115,.215,present) : mix(.092,.159,present))
    : small*mix(.08,.121,present)
  // A route smaller than the model is clearer as markers in the editor.
  const drawIcon = heroLeg?.length && (film ? inTransit : cam.radius*heroLeg.length/6371 > size*1.18)
  if (drawIcon) {
    const p = routePoint(heroLeg,t,cam,separation)
    if (p.visible) boxes.push({x:p.x-size*.52,y:p.y-size*.52,w:size*1.04,h:size*1.04})
  }
  const hero = film && active && ending < .62 ? (opening ? active.from : active.to) : undefined
  ctx.save()
  if (film) ctx.globalAlpha = ease(intro*4)
  const markerAlpha = ctx.globalAlpha
  for (const {city,pt:{x,y}} of markers) {
    const previous = film && active && city.id !== active.from.id && city.id !== active.to.id
    ctx.globalAlpha = markerAlpha*(previous ? mix(.52,1,outro) : 1)
    ctx.beginPath()
    ctx.arc(x,y,r,0,2*Math.PI)
    ctx.fillStyle = accent
    ctx.fill()
    ctx.lineWidth = s*(film ? .096 : .133)
    ctx.strokeStyle = '#fff'
    ctx.stroke()
    boxes.push({x:x-r,y:y-r,w:r*2,h:r*2})
  }
  ctx.globalAlpha = markerAlpha
  const shown = new Set(hero ? [hero.name] : [])
  if (film && active && ending < 1) {
    // During travel the caption names the destination. The origin is the
    // only other label, anchored away from the approaching vehicle.
    if (!opening && !ending && active.from.name !== active.to.name) {
      const origin = markers.find(m => m.city.id === active.from.id)
      if (origin) {
        const start = camera({...active.from,zoom:1},0,0,1).project(active.arc(.04))
        const dir = Math.abs(start.x) > Math.abs(start.y)*.55 ? (start.x < 0 ? 0 : 1) : (start.y > 0 ? 2 : 3)
        ctx.globalAlpha *= ease((fraction-.157)/.129)*ease((.93-fraction)/.16)
        label(ctx,assets,origin.city,origin.pt,s*.84,boxes,dir)
      }
    }
  } else {
    if (film) ctx.globalAlpha *= ease((ending-1.08)/.36)*(1-ease((ending-1.72)/.55))
    for (const {city,pt} of markers) {
      if (shown.has(city.name)) continue
      shown.add(city.name)
      label(ctx,assets,city,pt,s*(film ? .84 : 1),boxes)
    }
  }
  ctx.restore()
  if (drawIcon) {
    ctx.save()
    if (film) ctx.globalAlpha = ease(fraction/.085)*ease((.905-fraction)/.1)
    drawVehicle(ctx,cam,heroLeg,t,size,separation)
    ctx.restore()
  }
  if (hero) {
    const detail = active.network ? active.mode+' ≈ '+km(active.length) :
      active.estimated ? active.mode+' · Est. '+km(active.length) : km(active.length)
    ctx.save()
    ctx.globalAlpha = opening ? ease(intro*2)*ease((INTRO_SECONDS-time)/.23)
      : ease(fraction/.09)*(index === legs.length-1 ? 1-ease(ending/.45) : ease((1-fraction)/.09))
    caption(ctx,assets,hero,s,opening ? '' : detail)
    ctx.restore()
  }
  if (film && active?.network && !opening && ending < .35) {
    ctx.save()
    ctx.font = '500 '+(s*.61)+'px "Inter Variable", sans-serif'
    ctx.shadowColor = '#000'
    ctx.shadowBlur = s*.2
    ctx.fillStyle = 'white'
    ctx.fillText('© OpenStreetMap contributors',s*.8,s*1.35)
    ctx.restore()
  }
  if (film && ending > 1.57) summary(ctx,trip,ending,options.credit ?? true)
}
