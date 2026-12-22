import type { Mode } from '../route'
import { cross, dot, unit, type Camera, type Vector } from './geometry'
import { model } from './models'

// Render the small, lit mesh into a supersampled depth buffer. Independent
// of WebGL support and of the much larger Earth / export canvas dimensions.
let surface: CanvasRenderingContext2D
let depth: Float32Array
let bitmap: ImageData

function triangle(a:Vector,b:Vector,c:Vector,rgb:number) {
  const u = b[0]-a[0], v = b[1]-a[1], w = b[2]-a[2]
  const x = c[0]-a[0], y = c[1]-a[1], z = c[2]-a[2]
  const nx = v*z-y*w, ny = w*x-z*u, nz = u*y-v*x
  if (Math.abs(nz) < .001) return
  const norm = Math.sqrt(nx*nx+ny*ny+nz*nz)
  const light = .58 + .52*Math.max(0,Math.sign(nz)*(-nx*.46-ny*.55+nz*.7)/norm)
  const shine = Math.pow(Math.max(0,Math.sign(nz)*(-.23*nx-.3*ny+.923*nz)/norm),18)*34
  const r = (rgb>>16)*light+shine, g = ((rgb>>8)&255)*light+shine, blue = (rgb&255)*light+shine
  const side = bitmap.width
  const xmin = Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])))
  const xmax = Math.min(side-1,Math.floor(Math.max(a[0],b[0],c[0])))
  const ymin = Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])))
  const ymax = Math.min(side-1,Math.floor(Math.max(a[1],b[1],c[1])))
  const data = bitmap.data
  for (let j = ymin; j <= ymax; j++) {
    for (let i = xmin; i <= xmax; i++) {
      const m = ((i-a[0])*y - (j-a[1])*x)/nz
      const n = ((j-a[1])*u - (i-a[0])*v)/nz
      if (m < 0 || n < 0 || m+n > 1) continue
      const p = i+j*side, distance = a[2]+m*w+n*z
      if (distance < depth[p]) continue
      depth[p] = distance
      data[4*p] = r
      data[4*p+1] = g
      data[4*p+2] = blue
      data[4*p+3] = 255
    }
  }
}

export function orientation(camera:Camera, normal:Vector, forward:Vector, bearing:number, bank:number) {
  // Resolve the local east/north tangent into the camera frame. Constrain the
  // projected forward vector to the screen-space route, including flight lift.
  const eye = unit(camera.front.map((v,i) => v-camera.k*normal[i]) as Vector)
  const side = unit(cross(normal,forward))
  const depthX = dot(eye,forward)
  const depthY = dot(eye,side)
  const depthZ = dot(eye,normal)
  const length = Math.sqrt(Math.max(.0001,1-depthX*depthX))
  const cos = Math.cos(bearing), sin = Math.sin(bearing)
  const axis = (x:number,y:number,z:number):Vector => [cos*x-sin*y,sin*x+cos*y,z]
  const rotate = (a:number,b:number) => a*Math.cos(bank)+b*Math.sin(bank)
  const sy = rotate(depthY,depthZ), sz = rotate(depthZ,-depthY)
  return [axis(length,0,depthX),axis(-depthX*sy/length,-sz/length,sy),axis(-depthX*sz/length,sy/length,sz)]
}

export function vehicle(ctx:CanvasRenderingContext2D, mode:Mode, x:number,y:number, size:number,
    axes:Vector[], phase:number) {
  const side = Math.min(640,Math.max(160,Math.ceil(size*2.8)))
  if (!surface || bitmap.width !== side) {
    surface ??= document.createElement('canvas').getContext('2d')!
    surface.canvas.width = surface.canvas.height = side
    depth = new Float32Array(side*side)
    bitmap = surface.createImageData(side,side)
  }
  depth.fill(-Infinity)
  bitmap.data.fill(0)
  const person = mode === 'Walking' || mode === 'Bicycle'
  const scale = side/(person ? 2.26 : 1.45)
  const transform = ([a,b,c]:Vector):Vector => {
    const coord = (i:number) => (a*axes[0][i]+b*axes[1][i]+c*axes[2][i])*scale
    return [side/2+coord(0),side/2+coord(1),coord(2)]
  }
  for (const [a,b,c,color] of model(mode,phase)) triangle(transform(a),transform(b),transform(c),color)
  surface.putImageData(bitmap,0,0)
  const width = size*side/scale
  const air = mode === 'Airplane'
  ctx.save()
  ctx.translate(x,y)
  ctx.shadowColor = air ? '#0009' : '#000c'
  ctx.shadowOffsetX = size*(air ? .031 : .008)
  ctx.shadowOffsetY = size*(air ? .075 : .024)
  ctx.shadowBlur = size*(air ? .049 : .024)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(surface.canvas,-width/2,-width/2,width,width)
  ctx.restore()
}
