// From an unzipped GeoNames cities5000.txt, using only the CC BY columns we display.
import { createInterface } from 'node:readline'
import { writeFile } from 'node:fs/promises'

const cities = []
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })
for await (const line of lines) {
  const [id, name, ascii, , latitude, longitude, , , code, , region, , , , population] = line.split('\t')
  if (code && name) cities.push({ population: Number(population), row: [
    +id, name, code, +latitude, +longitude, region, ascii === name ? '' : ascii,
  ] })
}
cities.sort((a, b) => b.population - a.population)
await writeFile('public/cities.json', JSON.stringify(cities.map(city => city.row)))
console.log('Bundled', cities.length, 'places')
