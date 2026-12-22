import { location, type Scene } from './geometry'
import { makeEarth } from './earth'
import table from './tiles.json' with { type:'json' }
import terrain from './terrain.bin?url'

const paths = import.meta.glob<string>('../../node_modules/country-flag-icons/3x2/*.svg', {
  eager: true, query: '?raw', import: 'default',
})
export function flagPath(code:string) {
  const svg = paths['../../node_modules/country-flag-icons/3x2/' + code + '.svg']
  return svg ? 'data:image/svg+xml,'+encodeURIComponent(svg) : undefined
}

async function image(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}
// Optional 500 m imagery uses a 4x finer grid, in the same GPU budget.
const ranges:Record<number,number[]> = table
const fineTile = (id:number) => ranges[id]
let archive: Promise<Blob> | undefined
async function detail(id:number) {
  const data = await (archive ??= fetch(terrain).then(r=>{
    if (!r.ok) throw Error('Detail images are unavailable')
    return r.blob()
  }))
  const [offset,size] = ranges[id]
  const url = URL.createObjectURL(data.slice(offset,offset+size,'image/webp'))
  try { return await image(url) } finally { URL.revokeObjectURL(url) }
}

// Highest priority goes to close shots. The remainder of the budget covers
// neighboring tiles, especially when the track runs along a seam.
export function terrainTiles(data: Scene, limit: number) {
  const scores = new Map<number,number>()
  function nearby(lat:number, lon:number, scale:number, n=1) {
    const x = (lon+180)*n/15, y = (90-lat)*n/15
    for (let row = Math.max(0,Math.floor(y)-1); row <= Math.min(12*n-1,Math.floor(y)+1); row++) {
      for (let col = Math.floor(x)-1; col <= Math.floor(x)+1; col++) {
        const id = (n===1 ? 0 : 288) + row*24*n + (col+24*n)%(24*n)
        if (n!==1 && !fineTile(id)) continue
        const d = Math.hypot(Math.max(0,Math.abs(col+.5-x)-.5),Math.max(0,Math.abs(row+.5-y)-.5))
        scores.set(id,Math.max(scores.get(id) ?? 0, scale/(1+4*d)))
      }
    }
  }
  for (const l of data.legs) {
    const steps = Math.max(1,Math.ceil(l.length/190))
    for (let i = 0; i <= steps; i++) {
      const {lat,lon} = location(l.arc(i/steps))
      const zoom = Math.exp(l.scale)
      nearby(lat,lon,zoom)
      if (zoom > 5) nearby(lat,lon,zoom*.92,4)
    }
  }
  if (!data.legs.length) nearby(data.home.lat,data.home.lon,1)
  return [...scores.keys()].sort((a,b) => scores.get(b)!-scores.get(a)!).slice(0,limit)
}
async function buildAssets() {
  const [earth] = await Promise.all([image(import.meta.env.BASE_URL+'earth.jpg'), document.fonts.load('700 20px "Inter Variable"')])
  const renderer = makeEarth(earth,matchMedia('(pointer: coarse), (max-width:800px)').matches)
  return { ...renderer, flags:new Map<string,HTMLImageElement>() }
}
export type Assets = Awaited<ReturnType<typeof buildAssets>>
let shared: Promise<Assets> | undefined
let generation = 0
export async function loadAssets(data: Scene, initial?:(assets:Assets)=>void) {
  const ticket = ++generation
  const assets = await (shared ??= buildAssets())
  const codes = data.trip.stops.map(s => s.code)
  await Promise.all([...new Set(codes)].map(async code => {
    const src = flagPath(code)
    if (!assets.flags.has(code) && src) assets.flags.set(code,await image(src))
  }))
  if (ticket === generation && assets.tiles) {
    initial?.(assets)
    const ids = terrainTiles(data,assets.tiles.limit)
    await assets.tiles.update(ids,detail,() => ticket === generation)
  }
  return assets
}
