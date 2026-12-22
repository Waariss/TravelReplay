import { test, expect, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { INTRO_SECONDS, LEG_SECONDS, demo, journey, km, parseRoute, sample, serialize, visit, type Stop } from '../src/route'

function itinerary() {
  return [...sample().slice(0,4),
    visit({id:2158177,name:'Melbourne',lat:-37.814,lon:144.96332,code:'AU'},'Train'),
    visit({id:2078025,name:'Adelaide',lat:-34.92866,lon:138.59863,code:'AU'},'Car')]
}
async function open(page:Page,route:Stop[]) {
  await page.setViewportSize({width:1700,height:1432})
  await page.goto('/')
  await expect(page.getByRole('button',{name:'Play',exact:true})).toBeEnabled()
  await page.locator('input[type=file]').setInputFiles({name:'itinerary.json',mimeType:'application/json',
    buffer:process.env.REPLAY_ROUTE ? await readFile(process.env.REPLAY_ROUTE) : Buffer.from(serialize(route))})
  await expect(page.locator('ol > li')).toHaveCount(route.length)
  await expect(page.getByRole('button',{name:'Export video'})).toBeEnabled()
  await page.getByLabel('Video aspect ratio').selectOption('9:16')
}
async function capture(page:Page,t:number,path:string) {
  const slider = page.getByRole('slider')
  await expect(slider).toBeEnabled()
  await slider.evaluate((input,value) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!
    set.call(input,String(value))
    input.dispatchEvent(new Event('input',{bubbles:true}))
  },t)
  await expect.poll(async () => Number(await slider.inputValue())).toBeCloseTo(t,5)
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('height','1280')
  const data = await canvas.evaluate((el:HTMLCanvasElement) => el.toDataURL().split(',')[1])
  await writeFile(path,Buffer.from(data,'base64'))
}

test('portrait sequence and ground vehicles', async ({page},info) => {
  const errors:string[] = []
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',msg=>{ if (msg.type()==='error' || msg.text().includes('software Earth')) errors.push(msg.text()) })
  const route = itinerary()
  await open(page,route)
  const time = (leg:number) => Number((INTRO_SECONDS+LEG_SECONDS*leg).toFixed(3))
  const frames = [
    ['03-intro',0],['04-departure',time(.33)],['05-flight',time(2.52)],['06-arrival',time(2.92)],
    ['07-car',time(4.49)],['08-train',time(3.5)],['09-overview',time(5)+1.56],['10-statistics',time(5)+3.4],
  ] as const
  // Sample exactly on frame boundaries for comparison to a decoded 30 fps export.
  for (const [name,t] of frames) await capture(page,Math.round(t*30)/30,info.outputPath(name+'.png'))
  for (const mode of ['Boat','Bus','Bicycle','Walking'] as const) {
    await page.locator('.mode select').last().selectOption(mode)
    await capture(page,time(4.53),info.outputPath(mode+'.png'))
  }
  await page.locator('input[type=file]').setInputFiles({name:'demo.json',mimeType:'application/json',
    buffer:Buffer.from(serialize(demo()))})
  await expect(page.locator('ol > li')).toHaveCount(18)
  await capture(page,time(11.5),info.outputPath('Fiji.png'))
  expect(errors).toEqual([])
})

test('render sample from the portrait editor',async ({page},info) => {
  test.skip(!process.env.REPLAY_SAMPLE,'Opt-in capture with REPLAY_SAMPLE=1')
  test.setTimeout(2400000)
  const route = process.env.REPLAY_ROUTE
    ? parseRoute(await readFile(process.env.REPLAY_ROUTE, 'utf8')) : itinerary()
  await writeFile(info.outputPath('Journey.json'),serialize(route))
  await open(page,route)
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  await page.getByLabel('Playback speed').selectOption(process.env.REPLAY_SPEED ?? '1')
  await button('Export video').click()
  if (process.env.REPLAY_FPS) await button(process.env.REPLAY_FPS+' fps').click()
  if (process.env.REPLAY_SAMPLE==='1080') await button('1080p').click()
  await button('Create video').click()
  const ready = page.getByRole('button',{name:/Download (MP4|WebM)/})
  const progress = setInterval(async () => {
    const percent = await page.locator('progress').getAttribute('value',{timeout:1000}).catch(()=>null)
    if (percent) console.log('Rendered '+percent+'%')
  },30000)
  try { await expect(ready).toBeVisible({timeout:2350000}) }
  finally { clearInterval(progress) }
  const download = page.waitForEvent('download')
  await ready.click()
  const file = await download
  await file.saveAs(info.outputPath(file.suggestedFilename()))
})

test('inspect a local itinerary', async ({page},info) => {
  test.skip(!process.env.REPLAY_ROUTE,'Opt-in visual audit with REPLAY_ROUTE')
  test.setTimeout(220000)
  const route = parseRoute(await readFile(process.env.REPLAY_ROUTE!,'utf8'))
  const trip = journey(route)
  const errors: string[] = []
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== 'localhost') errors.push(r.url())})
  await open(page,route)
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  await expect(page.locator('.totals strong')).toHaveText(km(trip.total))
  const saved = page.waitForEvent('download')
  await button('Save route').click()
  const file = await saved
  await file.saveAs(info.outputPath('saved-journey.json'))
  expect(await readFile(await file.path(),'utf8')).toEqual(serialize(route))
  await page.getByLabel('Playback speed').selectOption('1.5')
  const time = (leg:number) => Number((INTRO_SECONDS+LEG_SECONDS*leg).toFixed(3))
  await capture(page,0,info.outputPath('00-intro.png'))
  for (let i=0; i<trip.legs.length; i++) {
    await capture(page,time(i+.52),info.outputPath(String(i+1).padStart(2,'0')+'-'+trip.legs[i].mode+'.png'))
  }
  const flight = trip.legs.findIndex(l=>l.mode==='Airplane')
  if (flight >= 0) {
    await capture(page,time(flight+.22),info.outputPath('departure.png'))
    await capture(page,time(flight+.915),info.outputPath('arrival.png'))
  }
  await capture(page,time(trip.legs.length)+1.56,info.outputPath('overview.png'))
  await capture(page,trip.duration-.3,info.outputPath('statistics.png'))
  await button('Overview').click()
  await page.setViewportSize({width:1440,height:900})
  await page.screenshot({path:info.outputPath('desktop.png')})
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:info.outputPath('mobile.png')})
  await button('Export video').click()
  await button('60 fps').click()
  await expect(button('Create video')).toBeEnabled()
  await page.screenshot({path:info.outputPath('export.png')})
  expect(errors).toEqual([])
})
