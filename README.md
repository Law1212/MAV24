# MAV24

## Live MÁV train positions

The map displays only vehicles with a valid position in the MÁV GTFS-Realtime
`VehiclePositions.pb` feed. Select a map marker to see its reported train,
route/trip identifiers, and report time. Positions refresh every 15 seconds.
The map uses the MÁV rail endpoint only; it does not fetch the separate VOLÁN feed.
The map uses OpenFreeMap's Bright vector style, with labels limited to cities and
towns and rail lines shown from regional zoom levels. Map data attribution is
displayed on the map. Wheel zoom is deliberately slower, and train markers
animate between feed positions.
For a selected train, station names are resolved from the official MÁV GTFS
static timetable using the live trip ID, with a train-number fallback when the
realtime trip ID has no static match. The server checks the ZIP's
`.last-modified` file before downloading it, and limits ZIP downloads to ten per
rolling hour. The listed stops are scheduled stops and may not reflect a live
detour. Exact scheduled arrival and departure times from GTFS are shown per stop.
The server also queries the documented MÁV mobile station-info service for each
stop, matching by train number, route endpoints, and scheduled times. When that
service supplies actual arrival/departure times or platform data, they are shown
alongside the GTFS schedule; scheduled values remain the fallback. Mobile API
responses are cached for 45 seconds and station requests are concurrency-limited.
The integration follows the unofficial API described in the
[NZX MÁV API server documentation](https://nzx.hu/mav-api/other/servers) and
uses its production PR endpoint. `MAV_MOBILE_API_BASE_URL` and
`MAV_MOBILE_API_UAID` can override the documented defaults. This
reverse-engineered service may be unavailable or change without notice. The app
does not infer early/on-time/late status from train coordinates.
Passed, current, and upcoming stops use the live feed's stop sequence when
available; otherwise progress is estimated from the reported position and
scheduled stop coordinates.
If a live-feed refresh briefly contains no positioned vehicles, the server keeps
the latest positions marked stale for up to one minute instead of clearing the
map immediately.

## VagonWeb planned compositions

The live-train panel looks up the selected train's planned formation from the
VagonWeb JSON API for the date of its reported position. The server sends the
`VAGONWEB_API_KEY` from its environment; the key is never sent to the browser.

VagonWeb data currently covers seven days in the past through 30 days ahead.
Results are cached by operator, train number, and date for six hours to limit API
usage. Each displayed formation includes the required VagonWeb source attribution
and contributor name (`added_by`). When a vehicle has no local photo, its
VagonWeb gallery is checked for a preview; gallery results are cached for 24
hours in server memory and displayed with the photographer credit. If a gallery
has no credited photo or cannot be reached, the vehicle illustration remains
visible instead.

## Exterior vehicle diagrams

The live formation's exterior diagrams are matched by the vehicle type and, when
available, its series using the MÁV coach, locomotive, and motor-unit catalogs
from [Vonatösszeállítás](http://www.vonatosszeallitas.hu/jarmuvek_mav_kocsik.html).
The images are served locally, and each matched diagram links to its catalog
page with a visible source credit.

<p align="center">
  <img src="public/assets/readme/map5.png" alt="Screenshot of the app's map" width="700">
</p>
<p align="center">
  <img src="public/assets/readme/map6.png" alt="Screenshot of the app's map" width="700">
</p>