import { type City, country } from './route'

type Row = [number, string, string, number, number, string, string]
export const normalize = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()
const aliases: Record<string, string> = { bangalore: 'bengaluru', bombay: 'mumbai', calcutta: 'kolkata', bali: 'denpasar' }
export function cityIndex(rows: Row[]) {
  const keys = rows.map(([, name, , , , , ascii]) => normalize(name) + (ascii ? '|' + normalize(ascii) : ''))
  const labels = new Map<string, string>()
  for (const [, , code] of rows) if (!labels.has(code)) labels.set(code, normalize(country(code)) + ' ' + code.toLowerCase())
  return (text: string) => {
    const [term, region] = normalize(text).split(/,\s*/)
    const needle = Object.hasOwn(aliases, term) ? aliases[term] : term
    if (!needle) return []
    const exact: Row[] = [], prefix: Row[] = [], partial: Row[] = []
    for (let i = 0; i < keys.length; i++) {
      if (!keys[i].includes(needle) || (region && !labels.get(rows[i][2])?.includes(region))) continue
      const names = keys[i].split('|')
      if (names.includes(needle)) exact.push(rows[i])
      else if (names.some(n => n.startsWith(needle))) prefix.push(rows[i])
      else partial.push(rows[i])
    }
    return [...exact, ...prefix, ...partial].slice(0, 30).map(([id, name, code, lat, lon, region]) => {
      const city: City = { id, name, code, lat, lon }
      return { city, region }
    })
  }
}
let loading: Promise<ReturnType<typeof cityIndex>> | undefined
export function loadCities() {
  return loading ??= fetch(import.meta.env.BASE_URL+'cities.json').then(res => res.json()).then(cityIndex)
    .catch(error => { loading = undefined; throw error })
}
