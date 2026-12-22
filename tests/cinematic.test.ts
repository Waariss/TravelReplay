import { describe,expect,it } from 'vitest'
import { distance, demo, INTRO_SECONDS, journey, LEG_SECONDS, modes, parseRoute, reconnect, sample, serialize } from '../src/route'
import { atTime, camera, cross, dot, location, scene, vector, type Vector } from '../src/globe/geometry'
import { model } from '../src/globe/models'
import { orientation } from '../src/globe/vehicle'
import { terrainTiles } from '../src/globe/assets'

function routeWithTrack() {
  const [a,b,c] = sample()
  b.mode = 'Train'
  b.geometry = {type:'LineString',coordinates:[[a.lon,a.lat],[98,8],[98,8],[b.lon,b.lat]]}
  return [a,b,c]
}

describe('imported tracks',() => {
  it('keeps the actual bends, including zero length spans, through JSON and interpolation',() => {
    const [a,b,c] = routeWithTrack()
    const saved = serialize([a,b,c])
    const copy = parseRoute(saved)
    expect(serialize(copy)).toBe(saved)
    const {trip,legs} = scene(journey(copy))
    const via = {lat:8,lon:98}
    const d = distance(a,via) + distance(via,b)
    expect(legs[0].estimated).toBe(false)
    expect(legs[0].length).toBeCloseTo(d,6)
    expect(trip.total).toBeCloseTo(d+distance(b,c),6)
    expect(distance(location(legs[0].arc(distance(a,via)/d)),via)).toBeLessThan(1e-6)
    expect(distance(location(legs[0].arc(1)),b)).toBeLessThan(1e-6)
  })
  it('discards only disconnected tracks on editing',() => {
    const [a,b,c] = routeWithTrack()
    expect(reconnect([c,a,b])[2].geometry).toEqual(b.geometry)
    expect(reconnect([b,a,c])[0].geometry).toBeUndefined()
    expect(journey(reconnect([c,b])).legs[0].estimated).toBe(true)
  })
  it('rejects malformed, reversed and detached geometries',() => {
    const [a,b] = routeWithTrack()
    for (const coordinates of [[],[[a.lon,a.lat],[181,1],[b.lon,b.lat]],[[b.lon,b.lat],[a.lon,a.lat]],[[0,1],[0,2]]]) {
      b.geometry!.coordinates = coordinates as [number,number][]
      expect(()=>parseRoute(serialize([a,b]))).toThrow(/LineString/)
    }
  })
})

describe('cinematic projection',() => {
  it('keeps the same camera on either side of each segment boundary and on random seeks',() => {
    const data = scene(journey(demo()))
    for (let i=0;i<=data.legs.length;i++) {
      const t = INTRO_SECONDS+LEG_SECONDS*i
      const before = atTime(data,t-.0001).view
      const after = atTime(data,t+.0001).view
      expect(distance(before,after)).toBeLessThan(1)
      expect(Math.abs(Math.log(before.zoom/after.zoom))).toBeLessThan(.001)
      expect(atTime(data,t-.0001).view).toEqual(before)
    }
    expect(atTime(data,0).view.zoom).toBeLessThan(1)
    expect(atTime(data,INTRO_SECONDS+11.5*LEG_SECONDS).view.zoom).toBeGreaterThan(
      atTime(data,INTRO_SECONDS+8.5*LEG_SECONDS).view.zoom)
  })
  it('keeps the active vehicle framed and on the visible side under tilt',() => {
    const data = scene(journey(demo()))
    for (let t = INTRO_SECONDS; t < data.trip.duration-4; t+=1/30) {
      const {view,active,progress} = atTime(data,t)
      const c = camera(view,360,608,353*view.zoom)
      const projected = c.project(active.arc(progress))
      expect(projected.visible).toBe(true)
      expect(Math.hypot(projected.x-360,projected.y-608)).toBeLessThan(270)
    }
  })
  it('fits a two-city track and keeps enough detail for short hops',() => {
    const stops = demo().slice(10,12)
    const fiji = scene(journey(stops))
    expect(fiji.home.zoom).toBeGreaterThan(18)
    expect(terrainTiles(fiji,8)).toContain(288+28*96+95)
    const b = stops[1]
    const a = stops[0]
    b.geometry = {type:'LineString',coordinates:[[a.lon,a.lat],[169,-23],[b.lon,b.lat]]}
    const via = scene(journey(stops))
    expect(via.home.zoom).toBeLessThan(8)
    expect(via.home.lon).toBeLessThan(174)
  })
  it('wraps bounded terrain tile sets at the date line',() => {
    const [a,b] = sample()
    const data = scene(journey([{...a,lat:4,lon:179},{...b,lat:4,lon:-179}]))
    const tiles = terrainTiles(data,10)
    expect(tiles).toHaveLength(10)
    expect(tiles).toContain(5*24)
    expect(tiles).toContain(5*24+23)
  })
  it('uses a right-handed mesh, banking around the projected forward axis',() => {
    const view = {lat:0,lon:0,zoom:3,tilt:27}
    const c = camera(view,200,200,430)
    const up = vector(view)
    const f:Vector = [1,0,0]
    const [x,y,z] = orientation(c,up,f,Math.PI/3,.15)
    expect(Math.atan2(x[1],x[0])).toBeCloseTo(Math.PI/3,9)
    expect(dot(x,z)).toBeCloseTo(0,8)
    expect(dot(cross(x,y),z)).toBeCloseTo(-1,8) // canvas y is inverted
    for (const mode of modes) {
      const faces = model(mode,.6)
      expect(faces.length).toBeGreaterThan(50)
      expect(faces.flat(2).every(Number.isFinite)).toBe(true)
    }
  })
})
