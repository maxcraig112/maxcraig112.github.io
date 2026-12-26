---
title: Mr and Mrs Melbourne
description: A dark map of Greater Melbourne coloured by every business with Mr or Mrs in its name.
---
# Mr and Mrs Melbourne

An interactive dark map of Greater Melbourne where every business with **Mr / Mister** (blue), **Mrs / Miss / Ms / Missus** (pink) or both (purple) in its name floods the map with its colour. Each pixel takes the colour of the nearer kind of store and fades with distance.

<a href="/projects/mr-and-mrs-melbourne/" target="_blank" rel="noopener"><strong>Open the map ↗</strong></a>

## How it's made

Store data comes from OpenStreetMap (via Overpass) plus a one-off Google Places search over a grid of Greater Melbourne, matched by name with a few Python scripts. Suburb outlines come from Vicmap/PSMA locality boundaries. The map itself is plain JavaScript drawing a glow layer over a CARTO basemap.

Data: © OpenStreetMap contributors (ODbL). Basemap © CARTO.
