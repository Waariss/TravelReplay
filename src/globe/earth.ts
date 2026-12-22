import shader from './earth.frag?raw'
import type { Camera } from './geometry'

const vertex = `#version 300 es
void main(){
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.);
}`
type Paint = (ctx: CanvasRenderingContext2D, cam: Camera) => void

function gpu(gl: WebGL2RenderingContext, image: HTMLImageElement, mobile: boolean) {
  const program = gl.createProgram()!
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex], [gl.FRAGMENT_SHADER,shader]] as const) {
    const stage = gl.createShader(type)!
    gl.shaderSource(stage,source)
    gl.compileShader(stage)
    if (!gl.getShaderParameter(stage,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(stage)!)
    gl.attachShader(program,stage)
    gl.deleteShader(stage)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!)
  gl.useProgram(program)
  const uniform = (id: string) => gl.getUniformLocation(program,id)
  function texture(unit: number, name:string, target:number) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(target,gl.createTexture())
    gl.uniform1i(uniform(name),unit)
    gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  }
  texture(0,'surface',gl.TEXTURE_2D)
  const limit = mobile ? 8 : 20
  const width = Math.min(image.width,gl.getParameter(gl.MAX_TEXTURE_SIZE),mobile ? 3600 : image.width)
  if (width < image.width) {
    const base = document.createElement('canvas')
    base.width = width
    base.height = width/2
    base.getContext('2d')!.drawImage(image,0,0,width,width/2)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,base)
  } else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
  gl.generateMipmap(gl.TEXTURE_2D)
  const ext = gl.getExtension('EXT_texture_filter_anisotropic')
  if (ext) gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(2,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)

  texture(1,'detail',gl.TEXTURE_2D_ARRAY)
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY,3,gl.RGBA8,900,900,limit)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAX_LEVEL,2)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  texture(2,'tiles',gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
  const slots = new Uint8Array(288+96*48)
  const upload = () => {
    // Each address records its global detail and optional close-up layer.
    // Mark shared borders so adjacent photographs meet at full resolution.
    const map = new Uint8Array(96*48*4)
    function neighbors(i:number,w:number,base:number) {
      const x = i%w, row = base+i-x
      return (slots[row+(x+w-1)%w] ? 1 : 0) | (slots[row+(x+1)%w] ? 2 : 0) |
        (i>=w && slots[base+i-w] ? 4 : 0) | (i+w<w*w/2 && slots[base+i+w] ? 8 : 0)
    }
    for (let i=0; i<96*48; i++) {
      const parent = Math.floor(i/384)*24+Math.floor((i%96)/4)
      map[4*i] = slots[parent]
      map[4*i+1] = slots[288+i]
      map[4*i+2] = neighbors(parent,24,0)
      map[4*i+3] = neighbors(i,96,288)
    }
    gl.activeTexture(gl.TEXTURE2)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,96,48,0,gl.RGBA,gl.UNSIGNED_BYTE,map)
  }
  upload()
  let dirty = false
  async function update(ids:number[], load:(id:number)=>Promise<HTMLImageElement>, current:()=>boolean) {
    const wanted = new Set(ids)
    const missing = ids.filter(id => !slots[id])
    for (let start = 0; start < missing.length && current(); start += 4) {
      // A missing detail tile leaves the continuous global base in place.
      const batch = missing.slice(start,start+4)
      const images = await Promise.all(batch.map(id => load(id).catch(() => null)))
      if (!current()) return
      gl.activeTexture(gl.TEXTURE1)
      images.forEach((tile,i) => {
        if (!tile) return
        let slot = 1
        while (slot <= limit && slots.includes(slot) && wanted.has(slots.indexOf(slot))) slot++
        const old = slots.indexOf(slot)
        if (old !== -1) slots[old] = 0
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,slot-1,900,900,1,gl.RGBA,gl.UNSIGNED_BYTE,tile)
        slots[batch[i]] = slot
        dirty = true
      })
    }
    if (current() && dirty) {
      gl.activeTexture(gl.TEXTURE1)
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
      upload()
      dirty = false
    }
  }
  const canvas = gl.canvas as HTMLCanvasElement
  const center = uniform('center'), size = uniform('size'), radius = uniform('radius')
  const basis = uniform('basis'), k = uniform('k')
  const earth: Paint = (ctx,cam) => {
    const { width, height } = ctx.canvas
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      gl.viewport(0,0,width,height)
    }
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniformMatrix3fv(basis,false,[...cam.right, ...cam.up, ...cam.front])
    gl.uniform2f(center,cam.x,cam.y)
    gl.uniform2f(size,width,height)
    gl.uniform1f(radius,cam.radius)
    gl.uniform1f(k,cam.k)
    gl.drawArrays(gl.TRIANGLES,0,3)
    ctx.drawImage(canvas,0,0)
  }
  return { earth, tiles:{limit,update} }
}

// A smaller CPU projection keeps editing and recording usable without WebGL 2.
function software(image: HTMLImageElement): Paint {
  const source = document.createElement('canvas')
  source.width = 3072
  source.height = 1536
  const texture = source.getContext('2d')!
  texture.drawImage(image, 0, 0, source.width, source.height)
  const bytes = texture.getImageData(0,0,source.width,source.height).data
  const buffer = document.createElement('canvas'), frame = buffer.getContext('2d')!
  return (ctx, { x, y, radius, right, up, front, k }) => {
    const { width, height } = ctx.canvas
    const scale = Math.min(1, 660 / Math.max(width,height))
    buffer.width = Math.round(width*scale)
    buffer.height = Math.round(height*scale)
    const out = frame.createImageData(buffer.width,buffer.height)
    const w = out.width, h = out.height
    for (let j = 0; j < h; ++j) {
      const v = (y - (j+.5)/scale)/radius
      for (let i = 0; i < w; ++i) {
        const u = ((i+.5)/scale - x)/radius, r2 = u*u+v*v
        if (r2 > 1) continue
        const edge = Math.sqrt(1-r2)
        const z = (k*r2+(1-k*k)*edge)/(1-k*k+k*k*r2)
        const factor = (1-k*z)/Math.sqrt(1-k*k)
        const coord = (a: number) => (u*right[a]+v*up[a])*factor + z*front[a]
        const col = Math.floor((Math.atan2(coord(0),coord(2))/(2*Math.PI)+.5)*source.width) % source.width
        const row = Math.min(source.height-1,Math.floor((.5-Math.asin(coord(1))/Math.PI)*source.height))
        const src = (row*source.width+col)*4, dst = (j*w+i)*4
        const sea = bytes[src+2] > bytes[src+1]+6
        const light = Math.max(0,-.44*u+.55*v+.69*z)
        const gain = (.36+.83*light)*(sea ? .74 : 1.13)
        const rim = (1-edge)**5*light
        out.data[dst] = bytes[src]*gain + 49*rim
        out.data[dst+1] = bytes[src+1]*gain + 100*rim + (sea ? 8 : 0)
        out.data[dst+2] = bytes[src+2]*gain + 185*rim + (sea ? 18 : 0)
        out.data[dst+3] = 255
      }
    }
    frame.putImageData(out,0,0)
    ctx.drawImage(buffer,0,0,width,height)
  }
}

export function makeEarth(earth: HTMLImageElement, mobile: boolean) {
  const fallback = () => ({earth:software(earth),tiles:undefined})
  const gl = document.createElement('canvas').getContext('webgl2', { antialias:false,depth:false })
  if (!gl) return fallback()
  try {
    const renderer = gpu(gl,earth,mobile)
    let paint = renderer.earth
    gl.canvas.addEventListener('webglcontextlost', () => { paint = software(earth) })
    return {earth:((ctx,cam) => paint(ctx,cam)) as Paint,tiles:renderer.tiles}
  } catch (error) {
    console.warn('Using the software Earth renderer',error)
    return fallback()
  }
}
