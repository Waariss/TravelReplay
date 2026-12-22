import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { geography } from '../src/geography'
import { distance, journey, visit, type Mode } from '../src/route'
import { filmDuration } from '../src/format'

const atlas = geography(Uint8Array.from(gunzipSync(readFileSync('src/geography.bin'))).buffer)
const cities: [number,string,string,number,number][] = JSON.parse(readFileSync('public/cities.json','utf8'))
function city(label:string, mode:Mode='Car'){
  const [id,name,code,lat,lon] = cities.find(c=>c[1]===label)!
  return visit({id,name,code,lat,lon},mode)
}
const from = city('Bangkok')
describe('browser geography',()=>{
  it('goes around the Gulf even without the detailed regional route',()=>{
    const to = city('Pattaya')
    const points = atlas.path({from,to,mode:'Car'})!
    expect(points.some(p=>p.lon>100.9 && p.lat>13.3)).toBe(true)
    expect(points[0].lon).toBe(from.lon)
    expect(points.at(-1)?.lat).toBe(to.lat)
  })
  it.each(['Ubon Ratchathani','Phuket','Chiang Mai'])('connects Bangkok to %s on land',name=>{
    const to = city(name)
    const path = atlas.path({from,to,mode:'Car'})
    expect(path!.length).toBeGreaterThan(5)
    const pending = journey([from,to],new Map())
    expect(pending.ready).toBe(false)
    const result = journey([from,to],new Map([[pending.legs[0].key,path]]))
    expect(result.ready).toBe(true)
    expect(result.legs[0].estimated).toBe(true)
    expect(result.total).toBeGreaterThan(distance(from,to))
  })
  it('withholds driving across open sea and accepts a sea crossing by boat',()=>{
    const to = city('Ko Samui')
    const missing = atlas.path({from,to,mode:'Car'})
    expect(missing).toBeNull()
    const id = journey([from,to]).legs[0].key
    const trip=journey([from,to],new Map([[id,missing]]))
    expect(trip.legs[0].blocked).toBe(true)
    expect(trip.total).toBe(0)
    expect(atlas.path({from:city('Brisbane'),to:city('Nadi'),mode:'Boat'})!.length).toBeGreaterThan(10)
  })
  it('keeps the credit legible without lengthening videos with the signature off',()=>{
    expect(filmDuration(10,2,true)).toBe(11.5)
    expect(filmDuration(10,2,false)).toBe(10)
    expect(filmDuration(0,2,true)).toBe(0)
  })
})
