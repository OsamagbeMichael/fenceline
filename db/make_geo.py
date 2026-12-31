"""Turns Nigeria's official boundaries into small files the map can load.

    uv run --with shapely python db/make_geo.py states.geojson lgas.geojson

Source: geoBoundaries (gbOpen NGA ADM1 and ADM2, from GRID3), CC BY 4.0.
"""

import json
import sys
from pathlib import Path

from shapely import set_precision
from shapely.geometry import mapping, shape

OUT = Path(__file__).parent.parent / "web" / "public" / "geo"
SHORT = {"Abuja Federal Capital Territory": "FCT"}


def slim(geometry, tolerance):
    """Fewer points and 3 decimals (about 100 m): far smaller, and looks the same on a national map."""
    return set_precision(geometry.simplify(tolerance), 0.001)


def write(path, features):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")))


def feature(geometry, **properties):
    at = geometry.representative_point()
    properties |= {"lng": round(at.x, 3), "lat": round(at.y, 3)}
    return {"type": "Feature", "properties": properties, "geometry": mapping(geometry)}


states_file, lgas_file = (json.loads(Path(p).read_text())["features"] for p in sys.argv[1:3])
states = {f["properties"]["shapeISO"][3:]: (f["properties"]["shapeName"], shape(f["geometry"]).buffer(0)) for f in states_file}
write(OUT / "states.json", [feature(slim(g, 0.012), code=c, name=SHORT.get(n, n)) for c, (n, g) in sorted(states.items())])

groups = {code: [] for code in states}
for f in lgas_file:
    lga = shape(f["geometry"]).buffer(0)
    # An LGA belongs to the state it shares the most ground with.
    code = max(states, key=lambda c: states[c][1].intersection(lga).area if states[c][1].intersects(lga) else 0)
    groups[code].append(feature(slim(lga, 0.004), name=f["properties"]["shapeName"]))
for code, features in groups.items():
    write(OUT / "lga" / f"{code}.json", sorted(features, key=lambda f: f["properties"]["name"]))
print({c: len(v) for c, v in groups.items()}, "LGAs:", sum(map(len, groups.values())))
