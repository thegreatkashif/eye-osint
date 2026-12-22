import json
import os

from ..store import get, load, plugin

URL = "https://opensky-network.org/api/states/all"


@plugin("OpenSky", 300, "OPENSKY_AGREEMENT", cap=180)
async def aircraft(client):
    if os.getenv("OPENSKY_AGREEMENT") != "accepted":
        raise PermissionError
    lat, lon = map(float, os.getenv("AIR_CENTER", "51.47,-0.45").split(","))
    if abs(lat) > 88 or abs(lon) > 178:
        raise ValueError
    params = dict(lamin=lat - 2, lamax=lat + 2, lomin=lon - 2, lomax=lon + 2)
    payload = json.loads(await get(client, URL, params=params))
    old = {r["id"]: r for r in load("OpenSky", payload["time"])[1]}
    rows = []
    for s in payload["states"] or []:
        if len(s) < 15 or s[8] or None in (s[3], s[5], s[6]):
            continue
        alert = s[14] in ("7500", "7600", "7700")
        previous = old.get(s[0])
        trail = []
        if previous and 0 < s[3] - previous["observed"] < 900:
            trail = previous["data"]["trail"][-9:]
        trail.append(dict(lon=s[5], lat=s[6], alt=s[7] or 0))
        rows.append(
            dict(
                id=s[0],
                title=(s[1] or s[0]).strip() + (f" · squawk {s[14]}" if alert else ""),
                url=str(httpx_url(params)),
                observed=s[3],
                lon=s[5],
                lat=s[6],
                rank=100 if alert else 20,
                detail=f"Barometric altitude {s[7]} m · squawk {s[14] or 'unknown'} · unconfirmed report",
                data=dict(trail=trail, alert=alert),
            )
        )
    return sorted(rows, key=lambda r: -r["rank"])


def httpx_url(params):
    from urllib.parse import urlencode

    return URL + "?" + urlencode(params)


@plugin("adsb.lol", 300, cap=180)
async def regional(client):
    lat, lon = map(float, os.getenv("AIR_CENTER", "51.47,-0.45").split(","))
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError
    url = f"https://api.adsb.lol/v2/point/{lat}/{lon}/40"
    payload = json.loads(await get(client, url))
    stamp = payload["now"]
    if stamp > 1e11:
        stamp /= 1000
    old = {r["id"]: r for r in load("adsb.lol", int(stamp))[1]}
    rows = []
    for a in payload["ac"]:
        alt = a.get("alt_baro")
        if (
            not isinstance(alt, (float, int))
            or a.get("seen_pos", 999) > 90
            or "lat" not in a
            or "lon" not in a
        ):
            continue
        code = a["hex"]
        observed = int(stamp - a["seen_pos"])
        prev = old.get(code)
        trail = (
            prev["data"]["trail"][-9:]
            if prev and 0 < observed - prev["observed"] < 900
            else []
        )
        trail.append(dict(lat=a["lat"], lon=a["lon"], alt=alt * 0.3048))
        sq = a.get("squawk", "")
        alert = sq in {"7500", "7600", "7700"}
        rows.append(
            dict(
                id=code,
                title=((a.get("flight") or "").strip() or code)
                + (f" · squawk {sq}" if alert else ""),
                observed=observed,
                lat=a["lat"],
                lon=a["lon"],
                url=url,
                rank=100 if alert else 20,
                data=dict(trail=trail, alert=alert),
                detail=f"{alt} ft · squawk {sq or 'unknown'} · unconfirmed · adsb.lol ODbL 1.0",
            )
        )
    return sorted(rows, key=lambda r: -r["rank"])
