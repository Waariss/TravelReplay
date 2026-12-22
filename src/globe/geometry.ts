import { clamp, radians, type Point, type Journey, INTRO_SECONDS, LEG_SECONDS } from '../route'

export type Vector = [number, number, number]
export const dot = (a: Vector, b: Vector) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
export const cross = (a:Vector,b:Vector):Vector => [
  a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0],
]
export const unit = (v: Vector) => {
  const norm = Math.hypot(...v)
  return v.map(n => n / norm) as Vector
}
export const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function vector({ lat, lon }: Point): Vector {
  const a = lon * radians, b = lat * radians
  return [Math.cos(b)*Math.sin(a), Math.sin(b), Math.cos(b)*Math.cos(a)]
}
export function location([x, y, z]: Vector): Point {
  return { lat: Math.atan2(y, Math.hypot(x,z)) / radians, lon: Math.atan2(x,z) / radians }
}

// Unit-vector interpolation takes the short arc, including across the date line.
// At exact antipodes, choose a stable perpendicular tangent.
export function greatCircle(start: Point, end: Point) {
  const a = vector(start), b = vector(end)
  const cosine = clamp(dot(a,b), -1, 1)
  const angle = Math.acos(cosine)
  if (angle < 1e-7) return () => a
  const tangent = unit(cosine < -1 + 1e-14
    ? (Math.abs(a[0]) < 0.9 ? [0,a[2],-a[1]] : [a[2],0,-a[0]])
    : [b[0]-cosine*a[0], b[1]-cosine*a[1], b[2]-cosine*a[2]])
  return (t: number): Vector => {
    if (t >= 1) return b
    if (t <= 0) return a
    const c = Math.cos(angle*t), s = Math.sin(angle*t)
    return [c*a[0]+s*tangent[0], c*a[1]+s*tangent[1], c*a[2]+s*tangent[2]]
  }
}

export type View = Point & { zoom: number; tilt?: number }
export function camera(view: View, x: number, y: number, radius: number) {
  // Pitch about the local east axis. Offset the principal point to keep the
  // geographic focus fixed on screen as the view moves away from nadir.
  const tilt = view.tilt ?? 0
  const lat = view.lat - tilt
  const front = vector({lat,lon:view.lon}), right = vector({lat: 0, lon: view.lon+90})
  const up = vector({lat: lat+90, lon: view.lon})
  const k = .2
  const scale = radius * Math.sqrt(1-k*k)
  y += Math.sin(tilt*radians)*scale/(1-k*Math.cos(tilt*radians))
  function project(v: Vector, height = 0) {
    const z = dot(v,front)
    const factor = scale * (1+height) / (1 - k*z*(1+height))
    return { x: x + dot(v,right)*factor, y: y - dot(v,up)*factor, visible: z >= k }
  }
  return { x, y, radius, right, up, front, project, k }
}
export type Camera = ReturnType<typeof camera>

function overview({places,legs}: Journey): View {
  if (!places.length) return { lat: 5, lon: 119, zoom: 1 }
  // Find the midpoint of the occupied longitude interval by excluding the largest gap.
  const extent: Point[] = [...places]
  for (const leg of legs) {
    for (let i=1; i<leg.points.length-1; i++) extent.push(leg.points[i])
  }
  const lons = extent.map(c => c.lon).sort((a,b) => a-b)
  let gap = -1, lon = 0
  lons.forEach((v, i) => {
    const size = (lons[i+1] ?? (lons[0]+360)) - v
    if (size > gap) { gap = size; lon = (v + size/2 + 360) % 360 - 180 }
  })
  let min = 90, max = -90
  for (const p of extent) { min = Math.min(min,p.lat); max = Math.max(max,p.lat) }
  const lat = (min+max)/2
  const span = Math.max(max-min, (360-gap)*Math.cos(lat*radians))
  return { lat, lon, zoom: span < 1e-6 ? 1 : clamp(48/span,1,25) }
}

// Interpolate between imported vertices by distance, not by vertex index.
// Retain every bend for route drawing, even on densely sampled tracks.
function track(leg: Journey['legs'][number]) {
  const {points, offsets, length} = leg
  const arcs = points.slice(1).map((p,i) => greatCircle(points[i],p))
  if (arcs.length === 1 || !length) return arcs[0]
  return (t: number) => {
    const d = clamp(t)*length
    let i = 0, hi = arcs.length
    while (i+1 < hi) {
      const m = (i+hi) >> 1
      if (offsets[m] <= d) i = m
      else hi = m
    }
    return arcs[i]((d-offsets[i]) / (offsets[i+1]-offsets[i] || 1))
  }
}

export function scene(trip: Journey) {
  const home = overview(trip)
  const links = new Set(trip.legs.map(({from,to}) => from.id + '/' + to.id))
  const zooms = trip.legs.map(l => Math.log(l.length ? clamp(7800/l.length,1.48,l.network ? 40 : 27) : 4))
  // Repeated journeys still animate individually. Draw completed, coincident
  // strokes just once to keep a frequently used road from getting brighter.
  const seen = new Set<string>()
  function repeated(leg: Journey['legs'][number]) {
    const key = leg.mode + JSON.stringify(leg.points.map(p => [p.lon,p.lat]))
    if (seen.has(key)) return true
    seen.add(key)
    return false
  }
  const legs = trip.legs.map((leg,i) => ({
    ...leg, arc: track(leg), repeated: repeated(leg),
    // Filter the log of magnification. Adjacent shots of similar scale
    // share an altitude, with a longer transition for intercontinental legs.
    scale: .74*zooms[i] + .13*((zooms[i-1] ?? zooms[i]) + (zooms[i+1] ?? zooms[i])),
    roundTrip: !leg.estimated && !leg.network && !leg.to.geometry && leg.from.id !== leg.to.id && links.has(leg.to.id + '/' + leg.from.id),
  }))
  return { trip, legs, home }
}
export type Scene = ReturnType<typeof scene>

const travel = (u: number) => ease((u-.025)/.886)
function follow(legs: Scene['legs'], t: number) {
  // A symmetric damping kernel sampled from absolute time gives the same
  // framing on seeks and video frames. Look slightly ahead along the track.
  const position: Vector = [0,0,0]
  for (let j = -5; j <= 5; ++j) {
    const u = clamp(t + .042 + j*.05,0,legs.length)
    const i = Math.min(legs.length-1,Math.floor(u))
    const p = legs[i].arc(travel(u-i))
    const weight = Math.exp(-.105*j*j)
    for (let axis = 0; axis < 3; axis++) position[axis] += p[axis]*weight
  }
  return location(unit(position))
}

export function atTime({legs,home}: Scene, seconds: number) {
  const t = (seconds - INTRO_SECONDS) / LEG_SECONDS
  const index = clamp(Math.floor(t), 0, legs.length-1)
  const active = legs[index]
  const fraction = clamp(t-index)
  const progress = travel(fraction)
  const ending = Math.max(0,seconds - (INTRO_SECONDS + LEG_SECONDS*legs.length))
  const intro = ease((seconds-.18)/(INTRO_SECONDS+.12))
  const outro = ease(ending/1.56)
  const result = { index, active, progress, intro, ending, outro, fraction }
  if (!active) return { ...result, view: home }
  const focus = follow(legs,t)
  const a = Math.floor(t-.5)
  const scaleAt = (i: number) => legs[clamp(i,0,legs.length-1)].scale
  const scale = mix(scaleAt(a),scaleAt(a+1),ease((t-.5-a-.08)/.84))
  const amount = intro*(1-outro)
  // Pan mostly at high altitude. The reverse dolly lifts away from the
  // final stop before the wider itinerary begins to turn into view.
  const pan = 1 - (1-amount)**(1+.5*scale)
  const center = amount === 1 ? focus : location(greatCircle(home,focus)(pan))
  const zoom = Math.exp(mix(Math.log(.91),scale,amount))
  const tilt = (11+26*ease((scale-.18)/1.82))*amount*ease((90-Math.abs(center.lat))/25)
  return { ...result, view:{...center,zoom,tilt} }
}
