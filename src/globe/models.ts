import type { Mode } from '../route'
import { cross, unit, type Vector as V } from './geometry'

// Original meshes in local coordinates. X points forward, Y to port, Z up.
// All dimensions are fractions of vehicle length. Stations define cross sections.
export type Face = [V,V,V,number]
type Section = [x:number, halfWidth:number, bottom:number, top:number]
const white = 0xf7f9fa, silver = 0xc8d1d9, alloy = 0x929eab, glass = 0x213446
const rubber = 0x17191e, orange = 0xff7019, red = 0xe23723, blue = 0x245484
const sides = [-1,1]
const circle = (i:number,n:number) => 2*Math.PI*i/n

class Mesh {
  faces: Face[] = []
  panel(c:number,...vs:V[]) {
    for (let i = 2; i < vs.length; i++) this.faces.push([vs[0],vs[i-1],vs[i],c])
  }
  loft(c:number, rings:V[][]) {
    this.panel(c,...rings[0])
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i-1], b = rings[i]
      for (let j = 0; j < a.length; j++) {
        const k = (j+1)%a.length
        this.panel(c,a[j],a[k],b[k],b[j])
      }
    }
    this.panel(c,...rings.at(-1)!)
  }
  hull(c:number, rows:Section[], y=0, n=28) {
    this.loft(c,rows.map(([x,w,b,t]) => Array.from({length:n},(_,i):V =>
      [x,y+w*Math.cos(circle(i,n)),(t+b)/2+(t-b)/2*Math.sin(circle(i,n))])))
  }
  body(c:number, rows:Section[], y=0) {
    this.loft(c,rows.map(([x,w,b,t]) => {
      const r = (t-b)*.2
      return [[x,y-w*.85,b],[x,y-w,b+r],[x,y-w,t-r],[x,y-w*.85,t],
        [x,y+w*.85,t],[x,y+w,t-r],[x,y+w,b+r],[x,y+w*.85,b]]
    }))
  }
  box(c:number,x:number,y:number,z:number,l:number,w:number,h:number) {
    this.body(c,[[x-l/2,w/2,z-h/2,z+h/2],[x+l/2,w/2,z-h/2,z+h/2]],y)
  }
  wheel(c:number,x:number,y:number,z:number,r:number,w:number) {
    this.loft(c,sides.map(side => Array.from({length:24},(_,i):V =>
      [x+r*Math.sin(circle(i,24)),y+side*w/2,z+r*Math.cos(circle(i,24))])))
  }
  tube(c:number,a:V,b:V,r:number,end=r) {
    const axis = unit([b[0]-a[0],b[1]-a[1],b[2]-a[2]])
    const u = unit(cross(axis,Math.abs(axis[1]) < .9 ? [0,1,0] : [0,0,1]))
    const v = cross(axis,u)
    this.loft(c,[a,b].map((p,i) => Array.from({length:10},(_,j):V => {
      const ca = Math.cos(circle(j,10)), sa = Math.sin(circle(j,10))
      return p.map((value,k) => value+(i ? end : r)*(ca*u[k]+sa*v[k])) as V
    })))
  }
  rod(c:number,a:V,b:V,r:number) {
    // Small struts and spokes with two crossed strips.
    for (const j of [0,1,2]) {
      const end = (p:V,d:number) => p.map((v,i) => i === j ? v+r*d : v) as V
      this.panel(c,end(a,1),end(b,1),end(b,-1),end(a,-1))
    }
  }
}

function airliner(m:Mesh) {
  m.hull(white,[[-.5,.006,.041,.055],[-.442,.021,.009,.056],[-.36,.039,-.023,.056],
    [-.266,.051,-.05,.055],[.339,.051,-.05,.055],[.396,.05,-.048,.053],
    [.435,.044,-.044,.046],[.477,.03,-.035,.021],[.496,.015,-.024,.007],[.5,.005,-.014,-.004]],0,40)
  for (const d of sides) {
    const wing = (c:number,...vs:V[]) => m.panel(c,...vs.map(([x,y,z]):V => [x,y*d,z]))
    wing(white,[.136,.022,-.018],[-.116,.423,.023],[-.157,.424,.022],[-.091,.156,-.01],[-.091,.022,-.02])
    wing(silver,[.127,.035,-.016],[-.116,.424,.024],[-.127,.423,.025],[.099,.035,-.015])
    wing(0xb2bfca,[-.079,.038,-.012],[-.082,.154,-.007],[-.144,.419,.025],[-.157,.423,.024],[-.091,.152,-.009],[-.091,.038,-.02])
    wing(orange,[-.116,.422,.024],[-.164,.441,.075],[-.179,.441,.075],[-.157,.422,.024])
    wing(white,[-.33,.012,.043],[-.44,.166,.056],[-.477,.166,.056],[-.443,.012,.041])
    wing(0xadb7c2,[-.431,.019,.044],[-.463,.166,.057],[-.477,.166,.057],[-.443,.019,.044])
    // Pylon, turbofan, inlet lip and dark intake.
    const y = d*.154
    m.body(alloy,[[-.019,.009,-.058,-.008],[.11,.01,-.051,-.015]],y)
    m.hull(silver,[[.008,.015,-.079,-.049],[.049,.029,-.09,-.033],[.12,.034,-.096,-.026],[.14,.032,-.093,-.029]],y)
    m.hull(rubber,[[.14,.028,-.089,-.033],[.142,.028,-.089,-.033]],y,16)
    m.hull(glass,[[-.002,.013,-.078,-.05],[.009,.018,-.083,-.045]],y,16)
    wing(glass,[.437,.002,.047],[.429,.03,.038],[.451,.029,.029],[.46,.002,.033])
    wing(glass,[.428,.031,.038],[.408,.045,.025],[.414,.046,.011],[.449,.031,.025])
    for (let i = 0; i < 29; i++) m.box(glass,.357-i*.022,.05*d,.014,.009,.003,.01)
    m.box(orange,.03,.051*d,.001,.644,.003,.006)
  }
  m.body(orange,[[-.493,.003,.058,.192],[-.461,.006,.044,.194],[-.321,.009,.051,.055]])
  m.panel(white,[-.49,0,.193],[-.46,0,.195],[-.447,0,.18],[-.49,0,.178])
}

function car(m:Mesh) {
  m.body(white,[[-.5,.152,.067,.149],[-.454,.192,.044,.194],[-.29,.2,.041,.202],
    [.237,.2,.041,.182],[.426,.188,.055,.156],[.5,.147,.066,.119]])
  m.body(glass,[[-.39,.166,.176,.196],[-.199,.166,.18,.302],[.097,.162,.172,.296],[.303,.175,.166,.176]])
  m.body(white,[[-.215,.145,.285,.303],[-.149,.149,.298,.318],[.1,.142,.288,.309]])
  m.box(0x45576b,-.064,0,.316,.162,.23,.006)
  m.box(rubber,.5,0,.082,.006,.207,.035)
  for (const d of sides) {
    m.rod(white,[.093,.146*d,.303],[.306,.174*d,.175],.01)
    m.rod(silver,[-.217,.148*d,.297],[-.374,.17*d,.196],.013)
    m.rod(rubber,[-.07,.165*d,.193],[-.07,.163*d,.302],.009)
    m.box(white,.169,.211*d,.203,.042,.046,.022)
    m.box(red,-.486,.123*d,.143,.047,.084,.027)
    m.box(0xfff8da,.464,.13*d,.126,.054,.073,.021)
    for (const x of [-.319,.31]) {
      m.wheel(rubber,x,.18*d,.077,.077,.053)
      m.wheel(silver,x,.208*d,.077,.048,.005)
      m.wheel(alloy,x,.212*d,.077,.022,.006)
    }
  }
}

function passenger(m:Mesh,rail:boolean) {
  const width = rail ? .054 : .107, roof = rail ? .132 : .265
  const cabins = rail ? [[-.5,-.024],[-.006,.5]] : [[-.5,.5]]
  for (const [start,end] of cabins) {
    const nose = rail && end > 0
    const front = nose ? end-.15 : end-.015
    m.body(white,[[start,width*.94,.025,roof*.96],[start+.016,width,.022,roof],
      [front,width,.022,roof],[end,width*(nose ? .48 : .94),.026,roof*(nose ? .42 : .93)]])
    m.box(alloy,(start+front)/2,0,roof,.17,width*1.32,.012)
    m.box(glass,(start+front)/2,0,roof*.668,front-start-.028,width*2.03,roof*.354)
    m.box(rail ? blue : orange,(start+front)/2,0,roof*.398,front-start,width*2.03,roof*.109)
    for (let i=1;i<10;i++) m.box(rail ? white : alloy,start+(front-start)*i/10,0,roof*.68,
      rail ? .01 : .006,width*2.046,roof*.37)
    for (const x of [start+.079,front-.08]) {
      m.wheel(rubber,x,0,rail ? .023 : .04,rail ? .02 : .04,width*2.04)
      m.wheel(alloy,x,0,rail ? .023 : .04,rail ? .012 : .026,width*2.07)
    }
    if (nose) {
      m.panel(glass,[front+.013,-.04,.127],[front+.013,.04,.127],[front+.082,.025,.093],[front+.082,-.025,.093])
    } else if (!rail) {
      m.box(glass,end,0,roof*.703,.01,width*1.72,.114)
      m.box(glass,start,0,.18,.006,.177,.096)
      m.box(alloy,-.198,0,.268,.11,.116,.012)
      for (const d of sides) {
        m.box(red,-.5,.083*d,.073,.008,.022,.047)
        m.box(0xfff4d2,.5,.08*d,.063,.008,.039,.02)
        m.box(rubber,.474,.121*d,.174,.021,.041,.056)
      }
    }
  }
  if (rail) m.box(rubber,-.015,0,.07,.04,.081,.09)
}

function boat(m:Mesh) {
  m.body(blue,[[-.5,.103,.008,.11],[-.39,.135,0,.112],[.23,.136,0,.119],[.43,.062,.043,.14],[.5,.002,.124,.158]])
  m.body(white,[[-.5,.108,.091,.119],[-.38,.136,.093,.121],[.23,.138,.097,.129],[.43,.063,.13,.15],[.5,.004,.147,.164]])
  m.box(0xc09670,-.38,0,.123,.15,.192,.008)
  m.body(glass,[[-.29,.11,.115,.208],[.12,.114,.115,.209],[.26,.083,.122,.13]])
  m.box(white,-.09,0,.218,.444,.222,.023)
  m.box(silver,-.063,0,.241,.14,.142,.025)
  m.box(orange,-.21,0,.25,.06,.101,.06)
  m.box(white,.014,0,.278,.012,.012,.08)
}

function person(m:Mesh,cycle:boolean,phase:number) {
  if (cycle) {
    for (const x of [-.31,.31]) {
      const rim = (t:number):V => [x+.19*Math.cos(t),0,.205+.19*Math.sin(t)]
      for (let i=0;i<24;i++) {
        m.rod(rubber,rim(circle(i,24)),rim(circle(i+1,24)),.016)
        if (i%3===0) m.rod(silver,[x,0,.205],rim(circle(i,24)+phase),.005)
      }
    }
    const frame:V[] = [[-.31,0,.205],[-.103,0,.49],[-.03,0,.174],[.19,0,.493],
      [-.103,0,.49],[-.03,0,.174],[-.31,0,.205]]
    for (let i=1;i<frame.length;i++) m.rod(orange,frame[i-1],frame[i],.018)
    m.rod(white,[.31,0,.205],[.17,0,.57],.016)
    m.box(rubber,.17,0,.57,.033,.31,.033)
  }
  const step = Math.cos(phase)
  const bounce = cycle ? 0 : .018*Math.abs(step)
  const hip:V = cycle ? [-.114,0,.55] : [0,0,.511+bounce]
  const shoulder:V = cycle ? [.07,0,.736] : [.022,0,.809+bounce]
  const skin = 0xaf7451
  const hx = shoulder[0]+(cycle ? .079 : .021), hz = shoulder[2]+.116
  m.tube(orange,hip,shoulder,.08,.098)
  m.tube(skin,shoulder,[hx,0,hz],.04)
  m.hull(skin,[[hx-.061,.024,hz-.031,hz+.04],[hx,.063,hz-.081,hz+.079],[hx+.066,.041,hz-.05,hz+.052]],0,14)
  m.hull(cycle ? white : 0x483028,[[hx-.092,.025,hz-.005,hz+.073],
    [hx-.02,.079,hz-.016,hz+.102],[hx+.052,.069,hz+.03,hz+.086],[hx+.091,.043,hz+.04,hz+.057]],0,16)
  m.tube(blue,[hip[0],-.072,hip[2]],[hip[0],.072,hip[2]],.068)
  for (const d of sides) {
    const swing = Math.sin(phase)*d
    const lift = Math.max(0,step*d)
    const foot:V = cycle ? [step*d*.084-.03,.07*d,.174+swing*.084]
      : [swing*.194,.056*d,.029+lift*.071]
    // Solve two equal length links in the leg's sagittal plane.
    const dx = foot[0]-hip[0], dz = foot[2]-hip[2]
    const bend = Math.sqrt(Math.max(0,(cycle ? .246 : .266)**2/(dx*dx+dz*dz)-.25))
    const knee:V = [hip[0]+dx*.5-dz*bend,foot[1],hip[2]+dz*.5+dx*bend]
    m.tube(blue,[hip[0],foot[1],hip[2]],knee,.053,.039)
    m.tube(blue,knee,foot,.041,.025)
    m.body(white,[[foot[0]-.042,.034,foot[2]-.026,foot[2]+.031],[foot[0]+.082,.033,foot[2]-.026,foot[2]+.012]],foot[1])
    const elbow:V = cycle ? [.108,.15*d,.62] : [-.096*swing,.125*d,.667+bounce]
    const hand:V = cycle ? [.17,.14*d,.57] : [.049-.171*swing,.121*d,.514+bounce+.05*swing*swing]
    m.tube(orange,[shoulder[0],.091*d,shoulder[2]],elbow,.047,.036)
    m.tube(skin,elbow,hand,.034,.024)
  }
}

const cache = new Map<Mode,Face[]>()
export function model(mode:Mode,phase:number) {
  const mesh = new Mesh()
  const saved = cache.get(mode)
  if (saved) return saved
  switch (mode) {
    case 'Airplane': airliner(mesh); break
    case 'Car': car(mesh); break
    case 'Train': passenger(mesh,true); break
    case 'Bus': passenger(mesh,false); break
    case 'Boat': boat(mesh); break
    default: person(mesh,mode === 'Bicycle',phase); return mesh.faces
  }
  cache.set(mode,mesh.faces)
  return mesh.faces
}
