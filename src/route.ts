import tracks from './tracks.json' with { type:'json' }

export const modes = ['Airplane', 'Car', 'Train', 'Bus', 'Boat', 'Walking', 'Bicycle'] as const
export type Mode = (typeof modes)[number]
export interface Point { lat: number; lon: number }
export interface City extends Point { id: number; name: string; code: string }
// Every visit has its own identity. The mode belongs to the incoming segment.
type Network = 'road' | 'rail'
export interface LineString {
  type: 'LineString'
  coordinates: [number,number][]
  network?: Network
  // A file attached to a leg may start at a hotel or station away from the city center.
  cities?: [number,number]
}
export interface Stop extends City { key: number; mode: Mode; geometry?: LineString }
let serial = 0
export function visit(city: City, mode: Mode = 'Airplane'): Stop {
  return { ...city, mode, key: ++serial }
}

const bangkok: City = { id: 1609350, name: 'Bangkok', code: 'TH', lat: 13.75398, lon: 100.50144 }
const singapore: City = { id: 1880252, name: 'Singapore', code: 'SG', lat: 1.28967, lon: 103.85007 }
const brisbane: City = { id: 2174003, name: 'Brisbane', code: 'AU', lat: -27.46794, lon: 153.02809 }
const nadi: City = { id: 2202064, name: 'Nadi', code: 'FJ', lat: -17.80309, lon: 177.41617 }
export function sample() {
  return [bangkok, singapore,
    { id: 1645528, name: 'Denpasar', code: 'ID', lat: -8.65, lon: 115.21667 },
    { id: 2147714, name: 'Sydney', code: 'AU', lat: -33.86785, lon: 151.20732 },
    { id: 1850147, name: 'Tokyo', code: 'JP', lat: 35.6895, lon: 139.69171 },
  ].map(city => visit(city))
}
export function demo() {
  const suva = { id: 2198148, name: 'Suva', code: 'FJ', lat: -18.13683, lon: 178.42531 }
  const [,,denpasar,sydney,tokyo] = sample()
  return [tokyo, { id:1835848,name:'Seoul',code:'KR',lat:37.566,lon:126.9784 }, tokyo,
    { id:1668341,name:'Taipei',code:'TW',lat:25.05306,lon:121.52639 },
    { id:1701668,name:'Manila',code:'PH',lat:14.6042,lon:120.9822 },
    singapore, denpasar, { id:2073124,name:'Darwin',code:'AU',lat:-12.46113,lon:130.84185 },
    { id:2172797,name:'Cairns',code:'AU',lat:-16.92366,lon:145.76613 },
    brisbane, nadi, suva, nadi,
    { id:2193733,name:'Auckland',code:'NZ',lat:-36.84853,lon:174.76349 },
    { id:2158177,name:'Melbourne',code:'AU',lat:-37.814,lon:144.96332 }, sydney,
    { id:1816670,name:'Beijing',code:'CN',lat:39.9075,lon:116.39723 }, tokyo,
  ].map((city,i)=>visit(city,i===11 || i===12 ? 'Car' : i===15 ? 'Train' : 'Airplane'))
}

export const radians = Math.PI / 180
export const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n))
export function distance(a: Point, b: Point) {
  const h = Math.sin((b.lat - a.lat) * radians / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) *
    Math.sin((b.lon - a.lon) * radians / 2) ** 2
  return 6371.0088 * 2 * Math.asin(Math.sqrt(clamp(h)))
}
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
export const km = (n: number) => integer.format(n) + ' km'
const countries = new Intl.DisplayNames(['en'], { type: 'region' })
export const country = (code: string) => countries.of(code) ?? code

function point([lon, lat]: [number,number]): Point { return {lon,lat} }
function networkFor(mode: Mode) {
  return mode === 'Car' || mode === 'Bus' ? 'road' : mode === 'Train' ? 'rail' : undefined
}

// Network routes start at a snapped road point or an intercity station.
// Recorded tracks retain the stricter city-to-city import contract.
function joined(line: LineString, from: Stop, to: Stop) {
  if (line.network !== undefined && (!networkFor(to.mode) || line.network !== networkFor(to.mode))) return false
  if (line.cities !== undefined && (line.network || !Array.isArray(line.cities) || line.cities.length !== 2 ||
    line.cities[0] !== from.id || line.cities[1] !== to.id)) return false
  const tolerance = line.cities ? trackTolerance(from,to) : line.network === 'rail' ? 6 : line.network === 'road' ? .25 : .1
  return distance(from,point(line.coordinates[0])) < tolerance &&
    distance(to,point(line.coordinates.at(-1)!)) < tolerance
}

function lineFor(from: Stop, to: Stop): LineString | undefined {
  if (to.geometry) return to.geometry
  const network = networkFor(to.mode)
  if (!network) return
  const coordinates = (tracks as Record<string,number[][]>)[network+'-'+from.id+'-'+to.id]
  if (!coordinates) return
  const line: LineString = {type:'LineString',network,coordinates:coordinates as [number,number][]}
  return joined(line,from,to) ? line : undefined
}

export const trackTolerance = (a: Point, b: Point) => clamp(distance(a,b)*.35,1,20)
export function validTrack(line: LineString, from: Stop | undefined, to: Stop) {
  return !!from && line?.type === 'LineString' && Array.isArray(line.coordinates) &&
    line.coordinates.length > 1 && line.coordinates.every(pair =>
      Array.isArray(pair) && pair.length === 2 && Number.isFinite(pair[0]) && Math.abs(pair[0]) <= 180 &&
      Number.isFinite(pair[1]) && Math.abs(pair[1]) <= 90) &&
    joined(line,from,to)
}

// A track belongs to one specific pair. Keep unaffected tracks when editing a journey.
export function reconnect(stops: Stop[]) {
  return stops.map((s,i) => s.geometry && !validTrack(s.geometry,stops[i-1],s) ? {...s,geometry:undefined} : s)
}

export type Estimate = Point[] | null | 'error'
export function journey(stops: Stop[], estimates?: Map<string,Estimate>) {
  const counts = new Map<Mode, number>()
  let total = 0
  const legs = stops.slice(1).map((to, index) => {
    const from = stops[index]
    const line = lineFor(from,to)
    const track = line?.coordinates.map(point)
    const key = [from.code,from.lat,from.lon,to.code,to.lat,to.lon,to.mode].join('/')
    const estimated = !track && to.mode !== 'Airplane'
    const needsPath = estimated && distance(from,to) > .001 && !!estimates
    const path = needsPath ? estimates.get(key) : undefined
    const pending = needsPath && path === undefined
    const blocked = path===null || path==='error'
    const direct = pending || blocked ? [from,from] : [from,to]
    const points: Point[] = track
      ? line?.network || line?.cities ? track : [from,...track.slice(1,-1),to]
      : Array.isArray(path) ? path : direct
    const offsets = [0]
    for (let i = 1; i < points.length; i++) offsets.push(offsets[i-1] + distance(points[i-1],points[i]))
    const length = offsets.at(-1)!
    total += length
    counts.set(to.mode, (counts.get(to.mode) ?? 0) + 1)
    return { from, to, length, points, offsets, network:line?.network, estimated, mode:to.mode,
      key,pending,blocked,failed:path==='error' }
  })
  const places = [...new Map(stops.map(stop => [stop.id, stop])).values()]
  return { stops, legs, total, counts, places, ready:legs.every(l=>!l.pending && !l.blocked), countries: new Set(stops.map(s => s.code)).size,
    duration: legs.length ? Math.round((INTRO_SECONDS + legs.length * LEG_SECONDS + SUMMARY_SECONDS) * 10) / 10 : 0 }
}
export type Journey = ReturnType<typeof journey>
export const INTRO_SECONDS = 1.6
export const LEG_SECONDS = 2.2
export const SUMMARY_SECONDS = 4

export function serialize(stops: Stop[]) {
  const visits = stops.map(({ id, name, code, lat, lon, mode },i) =>
    ({ id, name, code, lat, lon, mode, geometry:i ? lineFor(stops[i-1],stops[i]) : undefined }))
  const attribution = visits.some(s => s.geometry?.network)
    ? '© OpenStreetMap contributors, ODbL 1.0 · https://openstreetmap.org/copyright' : undefined
  return JSON.stringify({ version:1, stops:visits, attribution }, null, 2)
}

export function parseRoute(json: string): Stop[] {
  const data = JSON.parse(json)
  if (data?.version !== 1 || !Array.isArray(data.stops)) throw Error('Choose a TravelReplay route JSON file.')
  return data.stops.map((s: Stop, i: number) => {
    if (!s || !Number.isSafeInteger(s.id) || s.id <= 0 ||
        typeof s.name !== 'string' || !s.name.trim() || typeof s.code !== 'string' ||
        !/^[A-Z]{2}$/.test(s.code) || !modes.includes(s.mode) ||
        !Number.isFinite(s.lat) || Math.abs(s.lat) > 90 ||
        !Number.isFinite(s.lon) || Math.abs(s.lon) > 180) {
      throw Error('Check the city, coordinates and mode for stop ' + (i + 1) + '.')
    }
    const stop = visit({ id: s.id, name: s.name.trim(), code: s.code, lat: s.lat, lon: s.lon }, s.mode)
    if (s.geometry !== undefined) {
      if (!validTrack(s.geometry,data.stops[i-1],s)) {
        throw Error('Stop ' + (i+1) + ' needs a valid GeoJSON LineString between the selected stops.')
      }
      stop.geometry = { type:'LineString', network:s.geometry.network, cities:s.geometry.cities, coordinates:s.geometry.coordinates }
    }
    return stop
  })
}

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
