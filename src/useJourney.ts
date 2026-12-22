import { useEffect, useMemo, useState } from 'react'
import { journey, type Point, type Stop, type Estimate } from './route'

export function useJourney(stops:Stop[]) {
  const [estimates,setEstimates] = useState(new Map<string,Estimate>())
  const trip = useMemo(() => journey(stops,estimates),[stops,estimates])
  const [worker] = useState<{current?: Worker; requested:Set<string>}>(()=>({requested:new Set()}))
  useEffect(()=>()=>{
    worker.current?.terminate()
    worker.current=undefined
    worker.requested.clear()
  },[worker])
  useEffect(()=>{
    const coordinates = ({code,lat,lon}:Point & {code:string}) => ({code,lat,lon})
    function receive(key:string, points:Estimate) {
      worker.requested.delete(key)
      setEstimates(previous=>new Map(previous).set(key,points))
    }
    for (const {pending,key,from,to,mode} of trip.legs) {
      if (!pending || worker.requested.has(key)) continue
      if (!worker.current) {
        worker.current = new Worker(new URL('./geography.worker.ts',import.meta.url),{type:'module'})
        worker.current.onmessage = ({data})=>receive(data[0],data[1])
        worker.current.onerror = () => {
          for (const k of worker.requested) receive(k,'error')
          worker.current?.terminate()
          worker.current=undefined
        }
      }
      worker.requested.add(key)
      worker.current.postMessage([key,{from:coordinates(from),to:coordinates(to),mode}])
    }
  },[worker,trip])
  return trip
}
