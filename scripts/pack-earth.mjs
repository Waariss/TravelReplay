// Build one worldwide detail file. Browsers fetch the same bytes for every itinerary.
import { readdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const dir = process.argv[2]
if (!dir) throw Error('Pass the directory containing terrain/ and local/ JPEGs.')
const chunks = [], index = {}
let offset = 0
for (const [name,base] of [['terrain',0],['local',288]]) {
  for (const file of readdirSync(join(dir,name)).sort()) {
    if (!/^\d+\.jpg$/.test(file)) continue
    const id = base + Number.parseInt(file)
    const bytes = execFileSync('cwebp',['-quiet','-q',base ? '84' : '76',join(dir,name,file),'-o','-'])
    index[id] = [offset, bytes.length]
    offset += bytes.length
    chunks.push(bytes)
  }
}
if (!Array.from({length:288},(_,i) => index[i]).every(Boolean)) throw Error('Missing global images')
writeFileSync('src/globe/terrain.bin',Buffer.concat(chunks))
writeFileSync('src/globe/tiles.json',JSON.stringify(index)+'\n')
console.log(chunks.length + ' images in '+offset+' bytes')
