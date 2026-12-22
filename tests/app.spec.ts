import { execFileSync, spawnSync } from 'node:child_process'
import { test, expect, type Page } from '@playwright/test'
import { readFile, stat } from 'node:fs/promises'
import { demo, journey, km, sample, serialize } from '../src/route'

const button = (p:Page, name:string) => p.getByRole('button',{name,exact:true})
async function load(page: Page) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== 'localhost') errors.push(r.url()) })
  await page.goto('/')
  await expect(page).toHaveTitle(/TravelReplay/)
  await expect(button(page,'Play')).toBeEnabled()
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
  return errors
}

test('desktop editor, repeats, JSON, timeline and session reset', async ({page}, info) => {
  const errors = await load(page)
  const items = page.locator('ol > li')
  await expect(items).toHaveCount(5)
  await page.screenshot({path:info.outputPath('desktop.png')})
  await button(page,'Clear all').click()
  await expect(button(page,'Play')).toBeDisabled()
  const input = page.getByPlaceholder('Search for a city')
  for (const city of ['London','Tokyo','London']) {
    await input.fill(city)
    await page.locator('#cities button').first().click()
  }
  await expect(items).toHaveCount(3)
  await page.getByLabel(/Transport from London/).selectOption('Train')
  await expect(page.getByText(/No connected path/)).toBeVisible()
  await expect(button(page,'Play')).toBeDisabled()
  await button(page,'Move London, stop 1').press('Space')
  await expect(items.first()).toHaveClass(/dragging/)
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => {
    const [first,second] = await Promise.all([items.first().boundingBox(),items.nth(1).boundingBox()])
    return first!.y > second!.y
  }).toBe(true)
  await page.keyboard.press('Space')
  await expect(items.first()).toContainText('Tokyo')
  const saved = page.waitForEvent('download')
  await button(page,'Save route').click()
  const file = await (await saved).path()
  const data = JSON.parse(await readFile(file,'utf8'))
  expect(data.stops[0].name).toBe('Tokyo')
  await button(page,'Remove London, stop 2').click()
  await expect(items).toHaveCount(2)
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(items).toHaveCount(3)
  await page.locator('input[type=file]').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')})
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(items).toHaveCount(3)
  await button(page,'Dismiss').click()
  await button(page,'Play').click()
  await expect.poll(() => page.getByRole('slider').inputValue()).not.toBe('0')
  await button(page,'Pause').click()
  await page.getByRole('slider').press('End')
  await expect(page.locator('.clock')).toHaveText('00:10 / 00:10')
  await button(page,'Restart').click()
  await expect(button(page,'Pause')).toBeVisible()
  await button(page,'Fullscreen').click()
  await expect(button(page,'Exit fullscreen')).toBeVisible()
  await button(page,'Exit fullscreen').click()
  await page.reload()
  await expect(items).toHaveCount(5)
  expect(errors).toEqual([])
})

test('small screens and a long route with every mode', async ({ page },info) => {
  await page.setViewportSize({width:390,height:844})
  const errors = await load(page)
  await page.screenshot({path:info.outputPath('mobile.png'),fullPage:true})
  await button(page,'Clear all').click()
  await button(page,'Load 18-stop demo').click()
  await expect(page.locator('ol > li')).toHaveCount(18)
  for (const [i,mode] of ['Car','Train','Boat','Airplane','Walking','Bus','Bicycle'].entries()) {
    await page.locator('.mode select').nth(i).selectOption(mode)
    await expect(page.locator('.mode select').nth(i)).toHaveValue(mode)
  }
  for (const width of [320,360,390,430,768,810,1280]) {
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(await page.locator('.playback').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
  }
  expect(errors).toEqual([])
})

for (const aspect of ['9:16','1:1','16:9'] as const) {
  test('download and decode '+aspect, async ({page},info) => {
    test.setTimeout(360000)
    if (aspect === '1:1') {
      // Exercise a LAN browser without WebCodecs, MP4 recording, or WebGL.
      await page.addInitScript(() => {
        Object.defineProperty(window, 'VideoEncoder', { value: undefined })
        const supports = MediaRecorder.isTypeSupported.bind(MediaRecorder)
        MediaRecorder.isTypeSupported = type => type.startsWith('video/webm') && supports(type)
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id:string, ...args: unknown[]) {
          return id === 'webgl2' ? null : Reflect.apply(getContext, this, [id,...args])
        } as typeof getContext
      })
    }
    const errors = await load(page)
    if (aspect === '9:16') {
      await button(page,'Clear all').click()
      await button(page,'Load 18-stop demo').click()
    } else {
      for (const name of ['Tokyo, stop 5','Sydney, stop 4','Denpasar, stop 3']) await button(page,'Remove '+name).click()
    }
    await page.getByLabel('Playback speed').selectOption('2')
    await page.getByLabel('Video aspect ratio').selectOption(aspect)
    await button(page,'Export video').click()
    if (aspect === '16:9') await button(page,'1080p').click()
    if (aspect === '1:1') {
      const status = page.getByRole('dialog').getByRole('status')
      for (const rate of ['60 fps']) {
        await button(page,rate).click()
        await expect(status).toContainText('WebCodecs')
        await expect(button(page,'Create video')).toBeDisabled()
      }
      await button(page,'30 fps').click()
      await expect(status).toContainText('WebM')
    }
    await button(page,'Create video').click()
    const getVideo = page.getByRole('button',{name:/Download (MP4|WebM)/})
    await expect(getVideo).toBeVisible({timeout:320000})
    const download = page.waitForEvent('download')
    await getVideo.click()
    const file = await download
    const path = info.outputPath(file.suggestedFilename())
    await file.saveAs(path)
    if (aspect === '1:1') expect(path).toMatch(/\.webm$/)
    expect((await stat(path)).size).toBeGreaterThan(30000)
    // Have the browser decode the actual download, independently of the renderer.
    const buffer = (await readFile(path)).toString('base64')
    const size = await page.evaluate(async ({buffer,format}) => {
      const v = document.createElement('video')
      const bytes = Uint8Array.from(atob(buffer), c => c.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bytes],{type:'video/'+format}))
      v.muted = true
      v.playsInline = true
      document.body.append(v)
      v.src = url
      await new Promise<void>((resolve,reject) => {
        v.onloadeddata = () => resolve()
        v.onerror = () => reject(Error('Video error ' + v.error?.code + ' ' + v.error?.message))
        v.load()
      })
      URL.revokeObjectURL(url)
      return [v.videoWidth, v.videoHeight]
    },{ buffer,format: path.split('.').pop() })
    expect(size).toEqual(aspect === '9:16' ? [720,1280] : aspect === '1:1' ? [720,720] : [1920,1080])
    expect(errors).toEqual([])
  })
}

test('graceful unsupported encoder and manual globe controls', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'VideoEncoder', { value: undefined })
    Object.defineProperty(window, 'MediaRecorder', { value: undefined })
  })
  const errors = await load(page)
  const canvas = page.locator('canvas')
  // Compare the visible picture, allowing for font rasterization differences.
  const pixels = () => canvas.evaluate(el => {
    const sample = document.createElement('canvas')
    const ctx = sample.getContext('2d')!
    ctx.drawImage(el as HTMLCanvasElement,0,0,64,64)
    return [...ctx.getImageData(0,0,64,64).data]
  })
  const before = await pixels()
  async function change() {
    const after = await pixels()
    return after.reduce((sum, v, i) => sum + Math.abs(v-before[i]), 0)/after.length
  }
  await button(page,'Zoom in').click()
  await expect.poll(change).toBeGreaterThan(8)
  await button(page,'Recenter globe').click()
  await expect.poll(change).toBeLessThan(2)
  await button(page,'Export video').click()
  await expect(page.getByRole('dialog')).toContainText('Video export is unavailable')
  await expect(button(page,'Create video')).toBeDisabled()
  expect(errors).toEqual([])
})

test.describe('touch interaction', () => {
  test.use({ hasTouch: true, viewport: {width:390,height:844} })
  test('tap a result, preview in portrait and scrub to the summary', async ({ page },info) => {
    const errors = await load(page)
    await expect(page.getByLabel('Video aspect ratio')).toHaveValue('9:16')
    const input = page.getByPlaceholder('Search for a city')
    await input.tap()
    await input.fill('Nadi')
    await page.getByRole('option',{ name: 'Nadi Fiji' }).tap()
    await expect(page.locator('ol > li')).toHaveCount(6)
    await button(page,'Play').tap()
    await button(page,'Pause').tap()
    await page.getByRole('slider').press('End')
    await page.screenshot({path:info.outputPath('phone-end.png')})
    await button(page,'Overview').tap()
    await page.setViewportSize({width:1280,height:720})
    await expect(page.locator('.distance')).toHaveCount(5)
    expect(await page.locator('.distance').evaluateAll(nodes =>
      nodes.every(el => el.getClientRects().length === 1))).toBe(true)
    await page.screenshot({path:info.outputPath('laptop.png')})
    expect(errors).toEqual([])
  })
})

test('imported geometry drives the displayed length and survives saving',async ({page},info) => {
  const errors = await load(page)
  const stops = demo().slice(10,12)
  stops[1].geometry = {type:'LineString',coordinates:[
    [177.41617,-17.80309],[177.52,-18.13],[177.94,-18.24],[178.42531,-18.13683],
  ]}
  const json = serialize(stops)
  await page.locator('input[type=file]').setInputFiles({name:'track.json',mimeType:'application/json',buffer:Buffer.from(json)})
  await expect(page.locator('ol > li')).toHaveCount(2)
  await expect(page.locator('.leg')).toContainText('Track')
  await expect(page.locator('.distance')).toHaveText(km(journey(stops).total))
  await expect(button(page,'Play')).toBeEnabled()
  await page.getByLabel('Video aspect ratio').selectOption('9:16')
  const slider = page.getByRole('slider')
  await slider.press('Home')
  await slider.press('ArrowRight')
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(0)
  const save = page.waitForEvent('download')
  await button(page,'Save route').click()
  const file = await save
  expect(await readFile(await file.path(),'utf8')).toEqual(json)
  await button(page,'Overview').click()
  await page.screenshot({path:info.outputPath('imported-track.png')})
  expect(errors).toEqual([])
})

test('importing and removing a personal route on a phone',async ({page},info) => {
  await page.setViewportSize({width:390,height:844})
  const errors = await load(page)
  const stops = demo().slice(10,12)
  await page.locator('header input[type=file]').setInputFiles({name:'route.json',mimeType:'application/json',
    buffer:Buffer.from(serialize(stops))})
  const edit = page.getByRole('button',{name:/Route path for segment 1/})
  await expect(edit).toContainText('Road')
  const dialog = page.getByRole('dialog')
  const upload = async (name:string,text:string) => {
    await dialog.locator('input[type=file]').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(text)})
  }
  await edit.click()
  await upload('wrong.gpx','<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="1" lon="1"/></trkseg></trk></gpx>')
  await expect(dialog.getByRole('status')).toContainText('direction')
  await expect(page.locator('.leg')).toContainText('Road')
  const gpx = '<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>'+
    '<trkpt lat="-17.81" lon="177.42"/><trkpt lat="-18.23" lon="177.86"/><trkpt lat="-18.13" lon="178.42"/>'+
    '</trkseg></trk></gpx>'
  await upload('recording.gpx',gpx)
  await expect(edit).toContainText('Track')
  const saved = page.waitForEvent('download')
  await button(page,'Save route').click()
  const file = await (await saved).path()
  const data = JSON.parse(await readFile(file,'utf8'))
  expect(data.stops[1].geometry.coordinates[0]).toEqual([177.42,-17.81])
  await edit.click()
  await page.screenshot({path:info.outputPath('track-phone.png')})
  await button(page,'Remove track').click()
  await expect(edit).toContainText('Road')
  await edit.click()
  await upload('file.geojson',JSON.stringify({type:'FeatureCollection',features:[{
    type:'Feature',geometry:{type:'LineString',coordinates:[[177.42,-17.81,40],[177.86,-18.23,1],[178.42,-18.13,2]]},
  }]}))
  await expect(edit).toContainText('Track')
  await page.getByLabel(/Transport from Nadi/).selectOption('Airplane')
  await edit.click()
  await button(page,'Remove track').click()
  await expect(page.locator('.leg')).not.toContainText('Track')
  expect(errors).toEqual([])
})

test('ground estimates avoid open water and the credit is optional', async ({page})=>{
  const errors = await load(page)
  await button(page,'Clear all').click()
  const add = async (name:string) => {
    await page.getByPlaceholder('Search for a city').fill(name)
    await page.getByRole('option',{name:new RegExp('^'+name+' ')}).first().click()
  }
  await add('Bangkok')
  await add('Ubon Ratchathani')
  await page.getByLabel(/Transport from Bangkok/).selectOption('Car')
  await expect(page.locator('.leg')).toContainText('Est.')
  await button(page,'Export video').click()
  await expect(button(page,'30 fps')).toHaveAttribute('aria-pressed','true')
  await expect(button(page,'120 fps')).toHaveCount(0)
  const credit = page.getByRole('checkbox',{name:/Made with TravelReplay/})
  await expect(credit).toBeChecked()
  await credit.uncheck()
  await page.keyboard.press('Escape')
  await button(page,'Remove Ubon Ratchathani, stop 2').click()
  await add('Ko Samui')
  await page.getByLabel(/Transport from Bangkok/).selectOption('Car')
  await expect(page.locator('.totals')).toContainText('No connected path')
  await expect(button(page,'Export video')).toBeDisabled()
  await page.getByLabel(/Transport from Bangkok/).selectOption('Airplane')
  await button(page,'Export video').click()
  await expect(credit).not.toBeChecked()
  expect(errors).toEqual([])
})

test('60 fps portrait export retains the selected coded dimensions', async ({page},info) => {
  test.skip(spawnSync('ffprobe',['-version']).status !== 0,'Install ffprobe to inspect the video bitstream')
  const errors = await load(page)
  for (const name of ['Tokyo, stop 5','Sydney, stop 4','Denpasar, stop 3']) await button(page,'Remove '+name).click()
  await page.getByLabel('Playback speed').selectOption('2')
  await page.getByLabel('Video aspect ratio').selectOption('9:16')
  await button(page,'Export video').click()
  await button(page,'60 fps').click()
  await page.getByRole('checkbox',{name:/Made with TravelReplay/}).uncheck()
  const status = page.getByRole('dialog').getByRole('status')
  await expect(status).toHaveText(/MP4 video|WebM|WebCodecs/)
  if (await button(page,'Create video').isDisabled()) {
    await expect(status).toContainText('WebCodecs')
    return
  }
  await button(page,'Create video').click()
  const save = page.getByRole('button',{name:/Download (MP4|WebM)/})
  await expect(save).toBeVisible({timeout:210000})
  const download = page.waitForEvent('download')
  await save.click()
  const file = await download
  const path = info.outputPath(file.suggestedFilename())
  await file.saveAs(path)
  // WebKit can report the requested display dimensions after downscaling.
  // Verify the coded frames and count, independently of container metadata.
  const details = execFileSync('ffprobe',['-v','error','-select_streams','v:0',
    '-show_entries','frame=width,height','-of','json',path],{encoding:'utf8'})
  const frames = JSON.parse(details).frames
  expect(frames).toHaveLength(Math.round(journey(sample().slice(0,2)).duration / 2 * 60))
  expect(frames.every((frame:{width:number,height:number}) => frame.width===720 && frame.height===1280)).toBe(true)
  expect(errors).toEqual([])
})
