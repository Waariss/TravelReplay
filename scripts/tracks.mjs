// Offline packing step only. Input files contain one OSM-derived BRouter route each.
// Example file name: road-1609350-1614295.geojson (network-fromId-toId).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const folder = process.argv[2]
if (!folder) throw Error('Pass a directory of directional GeoJSON routes.')

// Douglas–Peucker in a local metric plane for these short regional paths.
// Keep the end points and every bend more than 12 m from the simplified line.
function simplify(points) {
  const xScale = 111320 * Math.cos(points[0][1] * Math.PI / 180)
  const keep = []
  function segment(i,j) {
    const [x,y] = points[i]
    const dx = (points[j][0]-x)*xScale, dy = (points[j][1]-y)*111320
    let error = 12, split = -1
    for (let k = i+1; k < j; k++) {
      const u = (points[k][0]-x)*xScale, v = (points[k][1]-y)*111320
      const t = Math.min(1, Math.max(0,(u*dx+v*dy)/(dx*dx+dy*dy || 1)))
      const d = Math.hypot(u-t*dx,v-t*dy)
      if (d > error) { split = k; error = d }
    }
    if (split < 0) keep.push(points[i])
    else { segment(i,split); segment(split,j) }
  }
  segment(0,points.length-1)
  return [...keep,points.at(-1)].map(([x,y]) => [+x.toFixed(5),+y.toFixed(5)])
}

const tracks = {}
for (const file of readdirSync(folder).sort()) {
  if (!/^(road|rail)-\d+-\d+\.geojson$/.test(file)) continue
  const {features} = JSON.parse(readFileSync(join(folder,file),'utf8'))
  const line = features[0].geometry
  if (features.length !== 1 || line.type !== 'LineString' || line.coordinates.length < 2) throw Error(file)
  tracks[file.split('.')[0]] = simplify(line.coordinates)
}
if (!Object.keys(tracks).length) throw Error('No routes to pack.')
writeFileSync('src/tracks.json',JSON.stringify(tracks)+'\n')
