import { useEffect, useRef, useState } from 'react'
import { count } from './analytics'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Bike, Bus, Car, ChevronDown, Footprints, GripVertical, Plane, Route, Search, Ship, TrainFront, X } from 'lucide-react'
import { country, demo, km, modes, reconnect, visit, type City, type Journey, type Mode, type Stop } from './route'
import { TrackDialog } from './TrackDialog'
import { flagPath } from './globe/assets'
import { loadCities, type cityIndex } from './search'

const icons = { Airplane: Plane, Train: TrainFront, Car, Boat: Ship, Bicycle: Bike, Walking: Footprints, Bus }
function Flag({ code }: {code: string}) {
  return flagPath(code) ? <img className="flag" alt="" src={flagPath(code)} /> : <span className="flag">{code}</span>
}

function CitySearch({ onChoose, onDemo }: { onChoose: (city:City) => void; onDemo: () => void }) {
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState<ReturnType<typeof cityIndex>>()
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const results = open && search ? search(query) : []
  function choose(i: number) {
    if (results[i]) onChoose(results[i].city)
    else if (!query) onDemo()
    else return
    setOpen(false)
    setQuery('')
    input.current?.blur()
  }
  useEffect(() => {
    if (open) document.getElementById('location-' + selected)?.scrollIntoView({ block: 'nearest' })
  }, [selected, open])
  return <div className="search-area" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <div className="search">
      <Search size={20} />
      <input type="text" role="combobox" aria-label="Search for a city" autoComplete="off"
        aria-expanded={open} aria-controls="cities" aria-autocomplete="list"
        aria-activedescendant={open && results.length ? 'location-' + selected : undefined}
        placeholder="Search for a city" ref={input} value={query}
        onFocus={() => {
          setOpen(true)
          setSelected(0)
          setFailed(false)
          loadCities().then(fn => setSearch(() => fn)).catch(() => setFailed(true))
        }}
        onClick={() => setOpen(true)}
        onChange={event => { setQuery(event.target.value); setSelected(0); setOpen(true) }}
        onKeyDown={event => {
          if (event.key === 'Escape') input.current?.blur()
          if (event.key === 'Enter' && open) { event.preventDefault(); choose(selected) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const n = Math.max(1, results.length)
            setOpen(true)
            setSelected((selected + (event.key === 'ArrowDown' ? 1 : -1) + n) % n)
          }
        }} />
      {query && <button aria-label="Clear search" onMouseDown={e => e.preventDefault()}
        onClick={() => { setQuery(''); setSelected(0); input.current?.focus() }}><X size={17}/></button>}
    </div>
    {open && <div id="cities" className="results" role="listbox" aria-label="Cities"
      onMouseDown={e => e.preventDefault()}>
      {!query ? <button role="option" aria-selected="true" onClick={() => choose(0)}>
        <Route size={19}/> Load 18-stop demo
      </button> : results.length ? results.map(({city,region}, i) =>
        <button id={'location-' + i} key={city.id} role="option" tabIndex={-1} aria-selected={selected === i}
          onClick={() => choose(i)}>
          <Flag code={city.code}/><span>{city.name}<small>{country(city.code)}{region && results.some(
            r => r.city.id !== city.id && city.name === r.city.name && city.code === r.city.code
          ) && ' · ' + region}</small></span>
        </button>) : <p>{failed ? 'Could not load city data. Refocus to retry.' :
          search ? 'No cities found. Try a nearby city.' : 'Loading cities…'}</p>}
    </div>}
  </div>
}

interface RowProps {
  stop: Stop
  index: number
  leg?: Journey['legs'][number]
  onMode: (mode: Mode) => void
  editTrack: () => void
  remove: () => void
}
function Row({stop, index, leg, onMode, editTrack, remove}: RowProps) {
  const {attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging} =
    useSortable({ id: stop.key })
  const Icon = leg && icons[leg.mode]
  return <li ref={setNodeRef} className={'stop' + (isDragging ? ' dragging' : '')}
    style={{transform: CSS.Translate.toString(transform), transition}}>
    <div className="place">
      <button className="handle" ref={setActivatorNodeRef} {...attributes} {...listeners}
        title="Drag to reorder, or press Space and use the arrow keys" aria-label={'Move ' + stop.name + ', stop ' + (index+1)}>
        <GripVertical size={21}/>
      </button>
      <span className="index" aria-hidden="true"/>
      <Flag code={stop.code}/>
      <div className="name"><strong title={stop.name}>{stop.name}</strong><small>{country(stop.code)}</small></div>
      <button className="remove" aria-label={'Remove ' + stop.name + ', stop ' + (index+1)} onClick={remove}><X size={19}/></button>
    </div>
    {leg && Icon && <div className="leg">
      <label className="mode">
        <Icon size={19} fill={leg.mode === 'Airplane' ? 'currentColor' : 'none'}
          style={{ rotate: leg.mode === 'Airplane' ? '45deg' : undefined }}/>
        {leg.mode}<ChevronDown size={16} strokeWidth={2.4}/>
        <select aria-label={'Transport from ' + stop.name + ' to ' + leg.to.name + ', segment ' + (index+1)}
          value={leg.mode} onChange={event => onMode(event.target.value as Mode)}>
          {modes.map(mode => <option key={mode}>{mode}</option>)}
        </select>
      </label>
      {leg.mode === 'Airplane' && !leg.to.geometry
        ? <span className="distance" title="Great-circle distance">{km(leg.length)}</span>
        : <button className="path" title="View path or import GPX / GeoJSON" onClick={editTrack}
          aria-label={'Route path for segment '+(index+1)+', '+(leg.blocked ? 'No path' : leg.pending ? 'Finding path' : km(leg.length))}>
          {leg.pending ? 'Finding path…' : leg.blocked ? 'Add track' : <span>{leg.network ? (leg.network === 'rail' ? 'Rail ≈ ' : 'Road ≈ ') :
            leg.estimated ? 'Est. ' : 'Track · '}<span className="distance">{km(leg.length)}</span></span>}
          <Route size={14}/>
        </button>}
    </div>}
  </li>
}

export function Editor({trip, update, analyticsSettings}: { trip: Journey; update: (route:Stop[]) => void; analyticsSettings?: () => void }) {
  const [editing,setEditing] = useState<number>()
  const [previous, setPrevious] = useState<Stop[]>([])
  const list = useRef<HTMLDivElement>(null)
  const { stops } = trip
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: {distance: 5} }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  function onDemo() {
    update(demo())
    list.current?.scrollTo(0,0)
  }
  function append(city: City) {
    update([...stops, visit(city)])
    count('trip_started')
    requestAnimationFrame(() => list.current?.scrollTo({top:list.current.scrollHeight}))
  }
  return <aside aria-label="Route editor">
    <div className="editor-top">
      <div className="heading">
        <h1>Your route</h1>
        {stops.length > 0 && <button onClick={() => { setPrevious(stops); update([]) }}>Clear all</button>}
      </div>
      <CitySearch onChoose={append} onDemo={onDemo}/>
    </div>
    <div className="itinerary" ref={list}>
      {!stops.length && <div className="empty">
        <Route size={34}/>
        <h2>Where to first?</h2>
        <p>Search for a city to start your journey.</p>
        <button className="primary" onClick={onDemo}>Load 18-stop demo</button>
        {!!previous.length && <button className="text" onClick={() => update(previous)}>Undo clear</button>}
      </div>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active, over}) => {
        if (over && active.id !== over.id) update(reconnect(arrayMove(stops,
          stops.findIndex(s => s.key === active.id), stops.findIndex(s => s.key === over.id))))
      }}>
        <SortableContext items={stops.map(s => s.key)} strategy={verticalListSortingStrategy}>
          <ol>{stops.map((stop, i) => <Row key={stop.key} stop={stop} index={i} leg={trip.legs[i]}
            onMode={mode => update(reconnect(stops.map((s,j) => j === i+1 ? {...s,mode} : s)))}
            editTrack={() => setEditing(i)}
            remove={() => update(reconnect(stops.filter(s => s.key !== stop.key)))} />)}</ol>
        </SortableContext>
      </DndContext>
    </div>
    {editing !== undefined && trip.legs[editing] && <TrackDialog leg={trip.legs[editing]}
      close={() => setEditing(undefined)} apply={geometry => {
        update(stops.map((s,j) => j === editing+1 ? {...s,geometry} : s))
        setEditing(undefined)
      }}/>}
    <div className="totals">
      {trip.legs.some(l => l.network) && <p>Mapped estimates · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p>}
      {trip.legs.some(l => l.failed) ? <p role="status">Map unavailable. Reload or import a track to continue.</p> :
        trip.legs.some(l => l.blocked) ? <p role="status">No connected path for segment {trip.legs.findIndex(l=>l.blocked)+1}. Change transport or add a track.</p> :
        trip.legs.some(l => l.estimated) && <p>Ground and sea estimates use dashed lines. Actual paths may differ.</p>}
      <div><Route size={23}/><span>Total distance</span><strong>{trip.ready ? km(trip.total) : '—'}</strong></div>
      <nav className="meta" aria-label="Project links">
        <a href="https://github.com/Waariss/TravelReplay" target="_blank" rel="noreferrer">Source code</a>
        <a href={import.meta.env.BASE_URL+'about.html'} target="_blank" rel="noreferrer">Privacy &amp; credits</a>
        {analyticsSettings && <button onClick={analyticsSettings} aria-controls="analytics-options">Analytics</button>}
      </nav>
    </div>
  </aside>
}
