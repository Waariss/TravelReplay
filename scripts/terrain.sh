#!/bin/sh
# Run from TravelReplay with the original 21600 x 10800 NASA JPEG as $1.
set -eu
test "$(magick identify -format '%wx%h' "$1")" = 21600x10800
out=${2:-public/terrain}
mkdir -p "$out"
magick -limit memory 3GiB -limit map 4GiB "$1" -crop 900x900 +repage -strip -sampling-factor 4:4:4 -quality 91 "$out/%d.jpg"
