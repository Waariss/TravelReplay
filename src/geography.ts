import type { Mode, Point } from './route'

type Place = Point & {code:string}
export interface RequestPath { from:Place; to:Place; mode:Mode }
const density = 32, width = 360*density, height = 180*density
const wrap = (x:number) => (x + width) % width

// The compressed rows contain (exclusive end, country + road/rail flags).
// Lookup stays in this 5 MB representation, even for a transcontinental trip.
export function geography(buffer:ArrayBuffer) {
  const codes = new TextDecoder().decode(new Uint8Array(buffer,0,512))
  const runs = new Uint16Array(buffer,512)
  const rows = [0]
  for (let i = 0; i < runs.length; i+=2) if (runs[i] === width) rows.push(i+2)
  if (rows.length !== height+1) throw Error('Incomplete geography')
  function cell(x:number,y:number) {
    if (y<0 || y>=height) return -1
    let lo = rows[y]/2, hi = rows[y+1]/2
    while (lo<hi) {
      const mid = (lo+hi)>>>1
      if (runs[2*mid] <= x) lo=mid+1
      else hi=mid
    }
    return runs[2*lo+1]
  }
  function country(n:number) { return codes.slice(2*n,2*n+2) }

  // Weighted A* favors existing transport corridors. This is an illustration:
  // it does not model turns, speed limits, schedules or border formalities.
  function path({from,to,mode}:RequestPath):Point[]|null {
    const sea = mode === 'Boat'
    const flag = mode === 'Train' ? 512 : 256
    const domestic = !sea && from.code===to.code
    const cost = (x:number,y:number) => {
      const tile = cell(x,y)
      if (tile<0) return 0
      const land = tile & 255
      if (sea) return land ? 0 : 1
      if (!land) return tile & flag ? 1.1 : 0 // bridge or tunnel
      if (domestic && country(land)!==from.code) return 0
      return tile & flag ? 1 : 1.55
    }
    function snap(p:Place) {
      const x = wrap(Math.floor((p.lon+180)*density))
      const y = Math.floor((90-p.lat)*density)
      const range = sea ? 6 : 2
      let best = Infinity, id = -1
      for (let dy=-range;dy<=range;dy++) for (let dx=-range;dx<=range;dx++) {
        const col = wrap(x+dx), row = y+dy
        const d = dx*dx+dy*dy
        if (d>=best || !cost(col,row)) continue
        if (!sea && country(cell(col,row)&255)!==p.code) continue
        best = d
        id = row*width+col
      }
      return id
    }
    const first = snap(from), last = snap(to)
    if (first<0 || last<0) return null
    const tx = last%width, ty = Math.floor(last/width)
    const stretch = Math.max(.12,Math.cos((from.lat+to.lat)*Math.PI/360))
    const open = new Queue()
    const best = new Map<number,number>([[first,0]])
    const parent = new Map<number,number>()
    const closed = new Set<number>()
    open.push(first,0)
    while (open.items.length && closed.size<140000) {
      const here = open.pop()
      if (closed.has(here)) continue
      if (here===last) break
      closed.add(here)
      const x = here%width, y = Math.floor(here/width)
      for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++) {
        const col=wrap(x+dx), row=y+dy, id=row*width+col
        if (closed.has(id)) continue
        const price = cost(col,row)
        if (!price) continue
        // Disallow diagonal shortcuts across water or two touching headlands.
        if (dx && dy && !cost(col,y) && !cost(x,row)) continue
        const g = best.get(here)! + price*Math.hypot(dx*stretch,dy)
        if (g >= (best.get(id) ?? Infinity)) continue
        const distanceX = Math.abs(col-tx)
        const h = Math.hypot(Math.min(distanceX,width-distanceX)*stretch,row-ty)
        best.set(id,g)
        parent.set(id,here)
        open.push(id,g+1.23*h)
      }
    }
    if (first!==last && !parent.has(last)) return null
    const cells = [last]
    while (cells[0]!==first) cells.unshift(parent.get(cells[0])!)
    const result:Point[] = [{lat:from.lat,lon:from.lon}]
    // Trim grid stair-steps only where the entire shortcut stays passable.
    function clear(a:number,b:number) {
      const x=a%width, y=Math.floor(a/width)
      const dx=b%width-x, dy=Math.floor(b/width)-y
      if (Math.abs(dx)>width/2) return false
      const steps = Math.max(Math.abs(dx),Math.abs(dy))*3
      for (let i=1;i<steps;i++) {
        if (!cost(Math.round(x+dx*i/steps),Math.round(y+dy*i/steps))) return false
      }
      return true
    }
    for (let i=0;i<cells.length-1;) {
      let j = Math.min(i+7,cells.length-1)
      while (j>i+1 && !clear(cells[i],cells[j])) j--
      i = j
      if (i<cells.length-1) result.push({
        lon:(cells[i]%width+.5)/density-180,
        lat:90-(Math.floor(cells[i]/width)+.5)/density,
      })
    }
    result.push({lat:to.lat,lon:to.lon})
    return result
  }
  return {path}
}

class Queue {
  items:{id:number;weight:number}[] = []
  push(id:number,weight:number) {
    const a=this.items
    let i=a.length
    while (i>0) {
      const p=(i-1)>>1
      if (a[p].weight<=weight) break
      a[i]=a[p]
      i=p
    }
    a[i]={id,weight}
  }
  pop() {
    const a=this.items, first=a[0].id, last=a.pop()!
    if (a.length) {
      let i=0
      while (i*2+1<a.length) {
        let child=i*2+1
        if (child+1<a.length && a[child+1].weight<a[child].weight) child++
        if (last.weight<=a[child].weight) break
        a[i]=a[child]
        i=child
      }
      a[i]=last
    }
    return first
  }
}
