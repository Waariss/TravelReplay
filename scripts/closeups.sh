#!/bin/sh
# Crop 3.75° squares from NASA's July D1 (north) or D2 (south), 90° to 180° E.
# Each name is its row-major index in a 96 x 48 global grid.
set -eu
test "$(magick identify -ping -format '%wx%h' "$1")" = 21600x21600
out=${2:-src/globe/local}
mkdir -p "$out"
crop() {
  col=$1 row=$2 cols=$3 rows=$4
  x=$((900*(col-72))) y=$((900*(row-origin)))
  jpegtopnm "$source" | pamcut -left "$x" -top "$y" -width "$((900*cols))" -height "$((900*rows))" | \
    magick pnm:- -crop 900x900 +repage -strip -sampling-factor 4:4:4 -quality 91 "$out/part-%d.jpg"
  i=0
  while test "$i" -lt "$((rows*cols))"; do
    id=$(((row + i/cols)*96 + col + i%cols))
    mv "$out/part-$i.jpg" "$out/$id.jpg"
    i=$((i+1))
  done
}
source=$1
case "$source" in
  *[Dd]1.jpg)
    origin=0
    crop 74 19 2 2 # central and eastern Thailand
    crop 75 17 2 2 # northern Vietnam
    crop 78 13 2 2 # Beijing and Tianjin
    ;;
  *)
    origin=24
    crop 95 28 1 2
    crop 84 32 5 3
    ;;
esac
