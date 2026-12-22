import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { demo, distance, INTRO_SECONDS, journey, LEG_SECONDS, modes, parseRoute, reconnect, sample, serialize, visit } from '../src/route'
import { atTime, camera, greatCircle, location, scene, vector } from '../src/globe/geometry'
import { cityIndex } from '../src/search'
import { aspects, dimensions } from '../src/format'

describe('journeys', () => {
  it('keeps all 18 visits, counting only distinct cities and countries', () => {
    const route = demo()
    const trip = journey(route)
    expect(route.map(s => s.name).join(' ')).toBe('Tokyo Seoul Tokyo Taipei Manila Singapore Denpasar Darwin Cairns Brisbane Nadi Suva Nadi Auckland Melbourne Sydney Beijing Tokyo')
    expect(new Set(route.map(stop => stop.key)).size).toBe(18)
    expect(trip.countries).toBe(10)
    expect(trip.places.length).toBe(15)
    expect(trip.legs.length).toBe(17)
    const film = scene(trip)
    expect(film.legs[0].roundTrip).toBe(true)
    expect(film.legs[7].roundTrip).toBe(false)
    expect(trip.duration).toBe(43)
    expect(trip.counts.get('Car')).toBe(2)
    expect(trip.counts.get('Airplane')).toBe(14)
    expect(trip.counts.get('Train')).toBe(1)
    expect(trip.legs[10].network).toBe('road')
    expect(trip.legs[11].network).toBe('road')
    expect(trip.total).toBeCloseTo(trip.legs.reduce((s,l)=>s+l.length,0),6)
  })
  it('round-trips repeated cities, all modes, and empty journeys in order', () => {
    const stops = [sample()[0],...modes.map(mode => visit(sample()[0],mode))]
    const copy = parseRoute(serialize(stops))
    expect(copy[0].key).not.toEqual(stops[0].key)
    expect(serialize(copy)).toEqual(serialize(stops))
    expect(journey(copy).counts.size).toBe(7)
    expect(journey(copy).total).toBe(0)
    expect(journey(parseRoute(serialize([]))).duration).toBe(0)
  })
  it.each([{code:'xx'},{name:''},{lon:181},{lat:'0'},{lat:-95},{mode:'Rocket'},{id:null}])('rejects malformed stops %o', bad => {
    expect(() => parseRoute(JSON.stringify({ version:1,stops:[{...sample()[0],...bad}] }))).toThrow()
  })
  it('loads the offline data with accent folding, aliases and country disambiguation', () => {
    const search = cityIndex(JSON.parse(readFileSync('public/cities.json','utf8')))
    expect(search('Sao Paulo')[0].city.name).toBe('São Paulo')
    expect(search('Bangalore')[0].city.name).toBe('Bengaluru')
    expect(search('Sydney, Canada')[0].city.code).toBe('CA')
  })
})

describe('geodesics and frame timing', () => {
  it('uses the mean Earth radius and handles an international date line crossing', () => {
    const a = {lat:0,lon:179}, b = {lat:0,lon:-179}
    expect(distance(a,b)).toBeCloseTo(222.39,2)
    expect(Math.abs(location(greatCircle(a,b)(.5)).lon)).toBeCloseTo(180,6)
    expect(distance({lat:51.5074,lon:-.1278},{lat:40.7128,lon:-74.006})).toBeCloseTo(5570.23,1)
  })
  it('keeps a stable plane at poles, antipodes and identical endpoints', () => {
    const a = {lat:90,lon:0}
    expect(Math.hypot(...greatCircle(a,{lat:-90,lon:0})(.5))).toBeCloseTo(1,8)
    expect(greatCircle(a,a)(.5)).toEqual(vector(a))
    const cam = camera({...a,zoom:1},300,300,270)
    expect(cam.project(vector(a)).x).toBeCloseTo(300)
    expect(cam.project(vector({lat:-90,lon:0})).visible).toBe(false)
  })
  it('derives position, active segment and ending from absolute time', () => {
    const data = scene(journey(demo()))
    const mid = INTRO_SECONDS + LEG_SECONDS * 2.5
    const frame = atTime(data,mid)
    expect(frame.index).toBe(2)
    expect(frame.active.to.name).toBe('Taipei')
    expect(atTime(data,data.trip.duration).outro).toBe(1)
    expect(atTime(data,mid)).toEqual(frame)
    for (let t = 0; t < data.trip.duration; t+=.05) {
      const view = atTime(data,t).view
      expect([view.lon,view.lat,view.zoom].every(Number.isFinite)).toBe(true)
    }
  })
  it('provides all six video sizes', () => {
    for (const resolution of [720,1080] as const) {
      const longer = resolution === 720 ? 1280 : 1920
      expect(aspects.map(a => Object.values(dimensions(a,resolution)))).toEqual([
        [longer,resolution],[resolution,longer],[resolution,resolution],
      ])
    }
  })
})

describe('offline transport paths', () => {
  const bangkok = sample()[0]
  const pattaya = visit({id:1614295,name:'Pattaya',code:'TH',lat:12.93333,lon:100.88333},'Car')
  it('takes the coast around the gulf and measures each direction independently', () => {
    const stops = [bangkok,pattaya,visit(bangkok,'Bus')]
    const trip = journey(stops)
    const [out,back] = trip.legs
    expect(out.network).toBe('road')
    expect(out.points.length).toBeGreaterThan(50)
    expect(out.points.some(p=>p.lon>100.95 && p.lat>13.4)).toBe(true)
    expect(out.length).toBeGreaterThan(145)
    expect(out.length).toBeLessThan(155)
    expect(back.length).not.toEqual(out.length)
    expect(trip.total).toBeCloseTo(out.length+back.length,6)
    expect(scene(trip).legs.every(l=>!l.roundTrip)).toBe(true)
    const copy = parseRoute(serialize(stops))
    expect(copy[1].geometry?.network).toBe('road')
    expect(journey(copy).total).toBeCloseTo(trip.total,6)
    copy[1].mode = 'Airplane'
    const edited = reconnect(copy)
    expect(edited[1].geometry).toBeUndefined()
    expect(journey(edited).legs[0].length).toBeCloseTo(distance(bangkok,pattaya),6)
    expect(edited[2].geometry?.network).toBe('road')
  })
  it('rejects a lookup for a different pair or travel mode', () => {
    const missing = [{...pattaya,lat:10}, {...pattaya,id:12}, {...pattaya,mode:'Train' as const}]
    for (const to of missing) {
      const [leg] = journey([bangkok,to]).legs
      expect(leg.network).toBeUndefined()
      expect(leg.estimated).toBe(true)
      expect(leg.points).toHaveLength(2)
    }
  })
  it('preserves station endpoints and explicit tracks instead of adding imaginary roads', () => {
    const beijing = demo()[16]
    const tianjin = visit({id:1792947,name:'Tianjin',code:'CN',lat:39.14222,lon:117.17667},'Train')
    const [train] = journey([beijing,tianjin]).legs
    expect(train.network).toBe('rail')
    expect(train.length).toBeCloseTo(116.7,1)
    expect(distance(train.points[0],beijing)).toBeGreaterThan(2)
    const recorded = visit(pattaya,'Car')
    recorded.geometry = {type:'LineString',cities:[bangkok.id,pattaya.id],coordinates:[
      [100.51,13.75],[100.92,13.63],[100.92,12.95],
    ]}
    const copy = parseRoute(serialize([bangkok,recorded]))
    expect(journey(copy).legs[0].points[0].lon).toBe(100.51)
    expect(journey(copy).legs[0].network).toBeUndefined()
    expect(reconnect([{...bangkok,id:9},recorded])[1].geometry).toBeUndefined()
  })
})
