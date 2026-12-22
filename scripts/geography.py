"""Pack Natural Earth 1:10m vectors as horizontal runs for the browser worker.
Prepare once, from the four official ZIPs. No Python is used by the app.
"""
import gzip
from pathlib import Path
import sys
import numpy as np
import shapefile
from rasterio.features import rasterize
from rasterio.transform import from_origin

source = Path(sys.argv[1])
density = 32
shape = (180 * density, 360 * density)
transform = from_origin(-180, 90, 1 / density, 1 / density)


def features(name):
    with shapefile.Reader(str(source / ('ne_10m_' + name + '.zip'))) as reader:
        for feature in reader.iterShapeRecords():
            if feature.shape.points:
                yield feature.shape.__geo_interface__, feature.record


def raster(items):
    return rasterize(items, out_shape=shape, transform=transform, dtype='uint16')


countries = ['--']
def country(code):
    if code not in countries:
        countries.append(code)
    return countries.index(code)


# Coastlines are part of admin-0 polygons. Holes and named lakes are water.
grid = raster((s, country(r.ISO_A2_EH if len(r.ISO_A2_EH) == 2 else '??'))
              for s, r in features('admin_0_countries'))
assert len(countries) < 256
grid[raster((s, 1) for s, _ in features('lakes')) != 0] = 0
# Keep mapped bridge cells. Exclude ferry services from the land networks.
grid |= raster((s, 256) for s, r in features('roads')
               if r.featurecla == 'Road' and 'Ferry' not in r.type)
grid |= raster((s, 512) for s, r in features('railroads')
               if r.featurecla == 'Railroad' and r.other_code == 1)

# Each run holds the exclusive end column and a bitfield. The browser can
# binary-search a row directly without allocating the entire 66M-cell grid.
raw = bytearray(''.join(countries).ljust(512).encode('ascii'))
for row in grid:
    ends = np.flatnonzero(np.diff(row, append=-1)) + 1
    raw.extend(np.column_stack([ends, row[ends-1]]).astype('<u2').tobytes())
out = Path('src/geography.bin')
out.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
print(len(countries), 'regions,', len(raw), 'bytes, saved', out.stat().st_size)
