import { afterEach, describe, expect, it, vi } from 'vitest'

const editor = 'https://waariss.github.io/TravelReplay/'
const id = 'G-TEST123456'

async function setup(url=editor, measurement=id, production=true) {
  vi.resetModules()
  vi.stubEnv('PROD',production)
  vi.stubEnv('VITE_GA4_MEASUREMENT_ID',measurement)
  vi.stubGlobal('location',new URL(url))
  vi.stubGlobal('navigator',{})
  const browser:Record<string,unknown> = {}
  const append = vi.fn()
  vi.stubGlobal('window',browser)
  vi.stubGlobal('document',{
    referrer:'https://example.org/private?q=secret',cookie:'',
    createElement:vi.fn(()=>({})),head:{append},
  })
  const messages = () => ((browser.dataLayer ?? []) as IArguments[]).map(item=>Array.from(item))
  return {...await import('../src/analytics'),browser,append,messages}
}
afterEach(()=>{
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('public analytics consent',()=>{
  it.each([
    'http://localhost:5180/', 'http://127.0.0.1:4180/TravelReplay/',
    'http://192.168.1.10:5173/', 'https://example.org/TravelReplay/',
    'https://waariss.github.io/Other/', 'https://waariss.github.io/TravelReplay/about.html',
  ])('never loads tags on %s',async url=>{
    const api = await setup(url)
    api.applyChoice('allow')
    api.count('trip_started')
    expect(api.append).not.toHaveBeenCalled()
    expect(api.messages()).toEqual([])
  })
  it('requires an enabled production build and a valid GA4 ID',async()=>{
    for (const [measurement,prod] of [['',true],[id,false],['G-1234/other',true]] as const) {
      const api = await setup(editor,measurement,prod)
      api.applyChoice('allow')
      expect(api.analyticsAvailable()).toBe(false)
      expect(api.append).not.toHaveBeenCalled()
    }
  })
  it('respects Global Privacy Control and Do Not Track',async()=>{
    const api = await setup()
    for (const privacy of [{globalPrivacyControl:true},{doNotTrack:'1'}]) {
      vi.stubGlobal('navigator',privacy)
      api.applyChoice('allow')
      expect(api.messages()).toEqual([])
    }
  })
  it('sends nothing before opt-in or after decline and does not replay events',async()=>{
    const api = await setup()
    api.count('trip_started')
    api.applyChoice('decline')
    api.count('video_created')
    expect(api.append).not.toHaveBeenCalled()
    expect(api.messages()).toEqual([])
    api.applyChoice('allow')
    api.applyChoice('allow')
    expect(api.append).toHaveBeenCalledOnce()
    expect(api.append).toHaveBeenCalledWith(expect.objectContaining({
      src:'https://www.googletagmanager.com/gtag/js?id='+id,referrerPolicy:'no-referrer',
    }))
    expect(api.messages().map(e=>e[0])).toEqual(['consent','set','js','config'])
    expect(api.messages().at(-1)).toEqual(['config',id])
  })
  it('counts fixed events without campaign IDs, full URLs or route data',async()=>{
    const api = await setup(editor+'?utm_source=tiktok&utm_campaign=private&city=secret#track')
    api.applyChoice('allow')
    api.count('trip_started')
    api.count('trip_started')
    api.count('video_created')
    api.count('download_clicked')
    api.count('download_clicked')
    const events = api.messages()
    expect(events[0]).toEqual(['consent','default',{
      analytics_storage:'granted',ad_storage:'denied',ad_personalization:'denied',ad_user_data:'denied',
    }])
    expect(events[1]).toEqual(['set',expect.objectContaining({
      cookie_prefix:'travelreplay',cookie_domain:'none',cookie_expires:7776000,
      page_location:editor,page_referrer:'',campaign_source:'tiktok',campaign_medium:'social',
      allow_google_signals:false,allow_ad_personalization_signals:false,cookie_path:'/TravelReplay/',
    })])
    expect(JSON.stringify(events)).not.toMatch(/private|secret|track|example.org/)
    expect(events.filter(e=>e[0]==='event').map(e=>e[1])).toEqual([
      'trip_started','video_created','download_clicked','download_clicked',
    ])
  })
  it('stops counting on withdrawal and leaves other site cookies alone',async()=>{
    const api = await setup()
    api.applyChoice('allow')
    document.cookie = 'travelreplay_ga_ABC=123; _ga=unrelated'
    api.applyChoice('decline')
    expect(api.browser['ga-disable-'+id]).toBe(true)
    expect(document.cookie).toMatch(/^travelreplay_ga_ABC=; Max-Age=0/)
    api.count('video_created')
    expect(api.messages().at(-1)).toEqual(['consent','update',{analytics_storage:'denied'}])
    api.applyChoice('allow')
    expect(api.append).toHaveBeenCalledOnce()
    expect(api.browser['ga-disable-'+id]).toBe(false)
    expect(api.messages().filter(e=>e[0]==='config')).toHaveLength(1)
    expect(api.messages().filter(e=>e[1]==='page_view')).toHaveLength(0)
  })
  it('defaults to no decision if browser storage is disabled or malformed',async()=>{
    const api = await setup()
    vi.stubGlobal('localStorage',{getItem:()=>{throw Error('blocked')}})
    expect(api.savedChoice()).toBeNull()
    vi.stubGlobal('localStorage',{getItem:()=> 'true'})
    expect(api.savedChoice()).toBeNull()
  })
})
