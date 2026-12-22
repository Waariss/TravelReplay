export const aspects = ['16:9','9:16','1:1'] as const
export type Aspect = (typeof aspects)[number]
export type Resolution = 720 | 1080
export function dimensions(aspect: Aspect, resolution: Resolution) {
  const long = resolution * 16 / 9
  return {
    width: aspect === '16:9' ? long : resolution,
    height: aspect === '9:16' ? long : resolution,
  }
}
export function clock(seconds: number) {
  const pad = (v: number) => String(Math.floor(v)).padStart(2,'0')
  return pad(seconds/60) + ':' + pad(seconds%60)
}

// Keep at least 1.5 seconds of readable end credit, even at double speed.
export function filmDuration(duration:number, speed:number, credit:boolean) {
  return !duration || !credit ? duration : duration + Math.max(0,1.5*(speed-1))
}
