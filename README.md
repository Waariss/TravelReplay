# TravelReplay

**[Make a travel video](https://waariss.github.io/TravelReplay/)** · [Privacy & credits](https://waariss.github.io/TravelReplay/about.html) · [Contribute](CONTRIBUTING.md)

Turn a list of places into a short animated globe video. Search over 70,000 cities, revisit stops, mix seven modes of transport and download your film straight from the browser. No account, app installation, API key, or fixed stop limit.

![TravelReplay desktop editor showing a flight across Asia with a five-stop itinerary](docs/editor.webp)

## Make your first recap

1. Press **Play** to try the sample. Use **Clear all** to start fresh or load the editable **18-stop demo**.
2. Search for a city, then add your next stop. Drag to reorder. Pick Airplane, Car, Train, Bus, Boat, Walking or Bicycle between stops.
3. Choose portrait (9:16), square (1:1) or landscape (16:9). Scrub the timeline or change the playback speed. Speed also changes the duration of your download.
4. Select **Export video**. Choose 720p or 1080p and 30 or 60 fps. The short “Made with TravelReplay” end credit is optional. Click **Create video**, keep the tab open and download the result.
5. Use **Save route** if you want to edit the trip later. Refreshing replaces the session with the starting example. **Import route** opens a saved TravelReplay JSON file.

![Portrait frames showing a flight, car, train and final journey statistics](docs/journey.webp)

### Reading the map

- **Flights** follow great circles. Distances use a mean Earth radius of 6,371.0088 km.
- **Road ≈** and **Rail ≈** use locally bundled paths for selected city pairs from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- **Est.** uses a geographic grid from Natural Earth. Land travel favors mapped roads or rail and stays within the country for domestic segments. Boats follow water. If a connection cannot be found, change mode, split the leg or supply a track.
- **Track** follows your own coordinates. Choose a surface segment's distance or **Add track** and import one continuous GPX track, GPX route or GeoJSON LineString in travel order. The dialog gives the allowed distance from each endpoint. Trips saved as JSON include attached tracks and mapped paths. Geographic estimates are recalculated on import.

Dashed routes illustrate a possible journey. The coarse grid can miss islands, borders, ferries, tunnels and bridges. It does not verify road access, schedules or services. Never use the animation for navigation. Distances along paths are sums of great-circle distances between points. The summary counts distinct place IDs, country codes and all legs, including repeats.

## Privacy and export

TravelReplay runs in the browser. City searches, route calculations, rendering and encoding happen on your device. The app has no backend, database or third-party routing requests. Only the official public editor offers optional Google Analytics 4. It loads the tag after you choose Allow. Local copies and forks send no analytics. [Read how your data is handled](PRIVACY.md).

The preview and export share the globe, models, labels and timeline. The encoder prefers H.264 MP4 and offers WebM when needed. The default is 30 fps. A compatible WebCodecs encoder is required for 60 fps. Where available, MediaRecorder can capture at a target of 30 fps in real time and may drop frames. Browsers without a compatible encoder can still save a route. Exports are silent.

For a first mobile export, try 720p at 30 fps. For a short portrait recap, try 2× at 60 fps on a recent desktop browser. Longer trips and high resolution need more time and memory. Some phones suspend tabs in the background. The world detail archive is about 11.6 MB on WebGL devices. The software globe uses lower detail.

## Run locally

Use Node.js 24 and npm. The repository includes prepared data and assets.

```sh
npm install
npm run dev
```

Open [localhost on port 5180](http://localhost:5180/). For a phone on the same trusted Wi-Fi, stop that server and run the following command.

```sh
npm run dev -- --host 0.0.0.0
```

On the iPhone or Android device, enter the **Network** URL printed by Vite, for example `http://192.168.1.20:5180/`. Keep the computer awake and allow local traffic on that port. Plain HTTP on a LAN can disable WebCodecs. Use the [HTTPS site](https://waariss.github.io/TravelReplay/) or localhost for full encoder support. Stop the dev server with Ctrl+C when finished.

## Test and build

```sh
npm ci
npm test
npm run build
npm run preview
```

Open the preview URL printed by Vite. The production site consists of the static files in `dist/`. The [Pages workflow](.github/workflows/pages.yml) tests and builds pushes to `main`, then publishes only that directory. Relative asset URLs support a repository subpath.

```sh
npx playwright install chromium
npm run e2e
```

Browser tests prefer installed Google Chrome on Linux and otherwise use Playwright Chromium. They exercise downloads and can take several minutes. With `ffprobe` on your PATH, an additional test checks every decoded frame of a 60 fps export for silent resolution changes. To test the built site, run `REPLAY_PREVIEW=1 npm run e2e` after building. To render a sample, run `REPLAY_PREVIEW=1 REPLAY_SAMPLE=1 npm run e2e -- -g "render sample"`. Output goes to `test-results/`. Two developer-only capture tests require explicit input.

### Public usage counts

For the official Pages deployment, the repository variable `GA4_MEASUREMENT_ID` holds the public web stream ID for TravelReplay. Leave it unset to disable the integration. The workflow passes it to Vite only at build time. Run the Pages workflow again after changing the variable. Do not store account credentials or API secrets here.

Use a dedicated GA4 property and web stream with enhanced measurement turned off. The app sends one explicit page view and the events `trip_started`, `video_created` and `download_clicked` after opt-in. In [Google Analytics](https://analytics.google.com/), select TravelReplay and open Reports → Realtime to verify activity. Use the Events report for totals. The [tagged TikTok link](https://waariss.github.io/TravelReplay/?utm_source=tiktok) gives the source a fixed label. See [privacy notes](PRIVACY.md) for counting rules.

## How it works

- React, TypeScript and Vite power the editor. `src/route.ts` handles the JSON format, distances and statistics.
- `src/geography.worker.ts` and `src/geography.ts` build illustrative paths locally using a compressed world map and a bounded search.
- `src/globe/` contains the WebGL Earth, software fallback, procedural vehicles and deterministic camera. `src/encode.ts` draws frames and encodes via WebCodecs, Mediabunny or MediaRecorder.
- [Data preparation](docs/DATA.md) describes the optional maintainer tools. None run on a visitor's device.

## License

Original software, models and artwork are available under the [MIT License](LICENSE). The bundled assets and libraries retain their own terms. See [attribution](ATTRIBUTION.md) and [full credits](public/credits.txt), including NASA Blue Marble, GeoNames, Natural Earth and the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) [regional paths](src/tracks.json).
