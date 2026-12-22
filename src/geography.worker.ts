import { geography, type RequestPath } from './geography'
import atlasUrl from './geography.bin?url'

async function readAtlas() {
  const response = await fetch(atlasUrl)
  if (!response.ok || !response.body) throw Error('Could not load geography')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return geography(await new Response(stream).arrayBuffer())
}

const atlas = readAtlas()
self.onmessage = async ({data}: MessageEvent<[string, RequestPath]>) => {
  const [key, request] = data
  try {
    self.postMessage([key,(await atlas).path(request)])
  } catch {
    self.postMessage([key,'error'])
  }
}
