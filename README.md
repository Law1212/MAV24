# MAV24

## Live MÁV train positions

The map displays only vehicles with a valid position in the MÁV GTFS-Realtime
`VehiclePositions.pb` feed. Select a map marker to see its reported train,
route/trip identifiers, and report time. Positions refresh every 15 seconds.
The map uses the MÁV rail endpoint only; it does not fetch the separate VOLÁN feed.
For a selected train, station names are resolved from the official MÁV GTFS
static timetable using the live trip ID, with a train-number fallback when the
realtime trip ID has no static match. The server checks the ZIP's
`.last-modified` file before downloading it, and limits ZIP downloads to ten per
rolling hour. The listed stops are scheduled stops and may not reflect a live
detour. Passed, current, and upcoming stops use the live feed's stop sequence
when available; otherwise progress is estimated from the reported position and
scheduled stop coordinates.

<p align="center">
  <img src="public/assets/readme/map.png" alt="Screenshot of the app's map" width="700">
</p>
<p align="center">
  <img src="public/assets/readme/map2.png" alt="Screenshot of the app's map" width="700">
</p>