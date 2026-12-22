# Preparing the bundled data

The public build uses the files already in the repository. These steps are only for maintainers replacing data. Keep raw inputs outside the repository and review the [sources and license notices](../public/credits.txt) with each update. Run from the project root.

## City index

Download [cities5000.zip](https://download.geonames.org/export/dump/cities5000.zip) from GeoNames and unpack it. Run `node scripts/cities.mjs < /path/to/cities5000.txt`. The output is a population-sorted array of IDs, names, country codes, latitude, longitude, region codes and optional ASCII names.

## Geographic grid

Install NumPy, pyshp and rasterio in a Python environment. Put the four original Natural Earth 1:10m zip files in a working directory without extracting them.

- [Admin 0 Countries](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip)
- [Lakes](https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_lakes.zip)
- [Roads](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_roads.zip)
- [Railroads](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_railroads.zip)

Run `python3 scripts/geography.py /path/to/zips`. The output `src/geography.bin` holds gzip-compressed country IDs and transport flags at 32 cells per degree. Serve it as binary data, without labeling the file's internal gzip stream as HTTP Content-Encoding. The worker expands that stream once. Search is limited to 140,000 explored cells per leg to bound memory use. A disconnected or too-complex path needs a different segment or a track.

## Earth imagery

Use the July Blue Marble topography and bathymetry JPEGs in the credits. Copy the 5400 × 2700 base image to `public/earth.jpg`. With ImageMagick 7, Netpbm and cwebp available, run the following against the larger images.

```sh
sh scripts/terrain.sh /path/to/world.topo.bathy.200407.3x21600x10800.jpg /tmp/earth/terrain
sh scripts/closeups.sh /path/to/world.topo.bathy.200407.3x21600x21600.D1.jpg /tmp/earth/local
sh scripts/closeups.sh /path/to/world.topo.bathy.200407.3x21600x21600.D2.jpg /tmp/earth/local
node scripts/pack-earth.mjs /tmp/earth
```

Use a fresh working directory. Commit the WebP archive `src/globe/terrain.bin` and byte ranges `src/globe/tiles.json` together. The app selects tiles locally from that one file.

## Mapped paths

The [regional paths](../src/tracks.json) were prepared with BRouter and OpenStreetMap data. See the credits for version, profiles and attribution. To replace the set, prepare one GeoJSON FeatureCollection per direction with a single LineString named `road-FROMID-TOID.geojson` or `rail-FROMID-TOID.geojson` using GeoNames IDs. Run `node scripts/tracks.mjs /path/to/files` on the complete directory. The script simplifies each path to a 12 m tolerance. Test endpoint matching and retain the ODbL notices.
