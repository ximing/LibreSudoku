#!/usr/bin/env bash
# From the repository root, run bash artwork/export-icons.sh with librsvg and ImageMagick 7.
# The tiny, pixel-aligned favicon is maintained separately in web/public/favicon.svg.
set -euo pipefail
cd "$(dirname "$0")/.."

source_svg=artwork/libresudoku.svg
android=app/src/main/res
drawables=$android/drawable-xxxhdpi
harmony=harmony/AppScope/resources/base/media
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir -p "$drawables"

# Render the same artwork with different layers visible, then downsample once per size.
render_layer() {
  printf '%s\n' "$2" > "$scratch/layer.css"
  rsvg-convert --stylesheet "$scratch/layer.css" "$source_svg" -o "$scratch/$1.png"
}
render_layer icon ''
render_layer background '#foreground { display: none; }'
render_layer foreground '#background { display: none; }'
render_layer mono '#background, #foreground, #face, #glint { display: none; }
  #monochrome { display: inline !important; } #base { fill: white !important; transform: scale(.94); }'

resize_icon() {
  magick "$scratch/$1.png" -resize "$2" -strip -depth 8 "$3"
}

# Android uses 108 dp layers. The rounded corners of the board fit the 66 dp safe circle.
resize_icon background 432 "$drawables/ic_launcher_background.png"
for layer in foreground mono; do
  magick "$scratch/$layer.png" -resize 252 -gravity center -background none -extent 432x432 \
    -strip -depth 8 "$drawables/ic_launcher_$layer.png"
done
resize_icon icon 288 "$drawables/sudoku_mark.png"
resize_icon icon 512 app/src/main/ic_launcher-playstore.png
cp app/src/main/ic_launcher-playstore.png fastlane/metadata/android/en-US/images/icon.png

# Leave both full-bleed HarmonyOS launcher layers unmasked. Only the splash has fixed corners.
cp "$scratch/background.png" "$harmony/app_background.png"
magick "$scratch/foreground.png" -resize 848 -gravity center -background none -extent 1024x1024 \
  -strip -depth 8 "$harmony/app_foreground.png"
magick "$scratch/icon.png" -alpha set \( -size 1024x1024 xc:none -fill white -draw 'roundrectangle 0,0 1023,1023 240,240' \) \
  -compose DstIn -composite -resize 384 -strip -depth 8 "$harmony/app_start.png"

# The round Android fallback sees the entire image, without adaptive cropping.
magick "$harmony/app_background.png" "$harmony/app_foreground.png" -composite -alpha set \
  \( -size 1024x1024 xc:none -fill white -draw 'circle 511.5,511.5 511.5,0' \) \
  -compose DstIn -composite "$scratch/round.png"
for density in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  resize_icon round "${density#*:}" "$android/mipmap-${density%:*}/ic_launcher_round.png"
done

resize_icon icon 180 web/public/apple-touch-icon.png
