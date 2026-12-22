// Only the official Pages editor can load this site's Google tag.
const id = (import.meta.env.VITE_GA4_MEASUREMENT_ID ?? '').trim()
const editor = 'https://waariss.github.io/TravelReplay/'
export const preferenceKey = 'travelreplay.analytics.v1'
export type Choice = 'allow' | 'decline'
type EventName = 'trip_started' | 'video_created' | 'download_clicked'
declare global {
  interface Window {
    dataLayer?: IArguments[]
    gtag?: (...args: unknown[]) => void
    [key: `ga-disable-${string}`]: boolean | undefined
  }
}

export function analyticsAvailable() {
  return import.meta.env.PROD && /^G-[A-Z0-9]{6,20}$/.test(id) &&
    [editor, editor+'index.html'].includes(location.origin+location.pathname) &&
    navigator.doNotTrack !== '1' &&
    !(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl
}

export function savedChoice(): Choice | null {
  try {
    const value = localStorage.getItem(preferenceKey)
    if (value === 'allow' || value === 'decline') return value
  } catch { /* The editor also works without browser storage. */ }
  return null
}

let active = false
let initialized = false
let started = false

// No Google script, cookies or consent requests before opt-in. Never replay
// activity that happened before consent. A blocked tag must not affect export.
export function applyChoice(choice: Choice | null) {
  const allow = choice === 'allow' && analyticsAvailable()
  if (active === allow) return
  active = allow
  const w = window
  w[`ga-disable-${id}`] = !allow
  if (!allow) {
    w.gtag?.('consent','update',{analytics_storage:'denied'})
    try {
      for (const pair of document.cookie.split(';')) {
        const name = pair.trim().split('=')[0]
        if (/^travelreplay_ga(?:_|$)/.test(name)) {
          document.cookie = name + '=; Max-Age=0; Path=/TravelReplay/; Secure; SameSite=Lax'
        }
      }
    } catch { /* Cookies may be disabled. */ }
    return
  }

  if (initialized) {
    w.gtag?.('consent','update',{analytics_storage:'granted'})
    return
  }
  initialized = true
  const layer = w.dataLayer ??= []
  const tag = w.gtag = function (..._args: unknown[]) { layer.push(arguments) }
  tag('consent','default',{
    analytics_storage:'granted', ad_storage:'denied',
    ad_user_data:'denied', ad_personalization:'denied',
  })
  // Set the page and cookie scope before the Google tag initializes. Its
  // automatic page view is the only one for this single-page editor.
  const tiktok = new URLSearchParams(location.search).get('utm_source') === 'tiktok'
  tag('set',{
    allow_google_signals:false, allow_ad_personalization_signals:false,
    page_title:'TravelReplay', page_location:editor, page_referrer:'',
    cookie_prefix:'travelreplay', cookie_domain:'none', cookie_path:'/TravelReplay/',
    cookie_flags:'SameSite=Lax;Secure', cookie_expires:60*60*24*90,
    ...(tiktok ? {campaign_source:'tiktok',campaign_medium:'social'} : {}),
  })
  tag('js',new Date())
  tag('config',id)
  const script = document.createElement('script')
  script.async = true
  script.referrerPolicy = 'no-referrer'
  script.src = 'https://www.googletagmanager.com/gtag/js?id='+id
  document.head.append(script)
}

// Fixed, parameter-free events. Never pass editor state, URLs or filenames.
export function count(name: EventName) {
  if (!active || !analyticsAvailable()) return
  if (name === 'trip_started') {
    if (started) return
    started = true
  }
  try {
    window.gtag?.('event', name, {send_to:id})
  } catch { /* Analytics is optional. */ }
}
