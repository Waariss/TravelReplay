import { useEffect, useRef, useState } from 'react'
import { applyChoice, preferenceKey, savedChoice, type Choice } from './analytics'

export function AnalyticsConsent({editing, close}: {editing:boolean; close:()=>void}) {
  const [choice,setChoice] = useState(savedChoice)
  const notice = useRef<HTMLElement>(null)

  useEffect(()=>{
    applyChoice(choice)
  },[choice])
  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.key === preferenceKey || event.key === null) setChoice(savedChoice())
    }
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[])
  useEffect(()=>{
    if (editing) notice.current?.focus()
  },[editing])

  function choose(next:Choice) {
    try { localStorage.setItem(preferenceKey,next) } catch { /* Use this tab only. */ }
    applyChoice(next)
    setChoice(next)
    close()
  }

  if (choice && !editing) return null
  return <section className="analytics-notice" id="analytics-options" ref={notice}
    tabIndex={-1} aria-label="Analytics settings">
    <p><strong>Optional analytics{choice ? (choice==='allow' ? ' · On' : ' · Off') : ''}</strong>
      {' '}Allow Google Analytics cookies to count visits, trip starts, videos created and download clicks?
      {' '}Your route stays on your device.{' '}
      <a href={import.meta.env.BASE_URL+'about.html#analytics'} target="_blank" rel="noreferrer">Details</a>
    </p>
    <div>
      <button onClick={()=>choose('decline')}>Decline</button>
      <button onClick={()=>choose('allow')}>Allow</button>
    </div>
  </section>
}
