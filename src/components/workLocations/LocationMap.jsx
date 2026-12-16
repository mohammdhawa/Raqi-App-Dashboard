// The work-location map: a point and its attendance radius on OpenStreetMap.
//
// Loaded only by the screens that show it (React.lazy), so Leaflet and its CSS
// stay out of the main bundle. Circle markers are used instead of Leaflet's
// image markers, whose icon URLs break under a bundler.
//
// picking=true: a click on the map moves the point (the form's latitude and
// longitude fields stay editable too). Only the radius is drawn — the GPS
// accuracy tolerance is a separate number and has no place on the map.
//
// reading={latitude, longitude, accuracy}: review mode — the employee's
// reported point and its accuracy circle beside the work location, with the
// view fitted to show both.

import { useEffect } from 'react'
import { MapContainer, TileLayer, Circle, CircleMarker, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

// Only where the map opens when a location has no point yet (roughly Aleppo,
// where most staff work). It is a viewport, never written to any location.
const FALLBACK_VIEW = { center: [36.2021, 37.1343], zoom: 12 }

function ClickToPick({ onPick }) {
  useMapEvents({
    click(e) {
      onPick?.(e.latlng.lat, e.latlng.lng)
    },
  })
  return null
}

// Keeps the view on the point when it changes from outside (typed in, or
// "use my location"), without fighting the user's own panning otherwise.
function FollowPoint({ point, radius }) {
  const map = useMap()
  const lat = point?.[0]
  const lng = point?.[1]
  useEffect(() => {
    if (lat == null || lng == null) return
    const zoom = radius > 600 ? 14 : radius > 200 ? 16 : 17
    map.setView([lat, lng], Math.max(map.getZoom(), zoom))
  }, [map, lat, lng, radius])
  return null
}

// Fits the view to the work location and the reading together, once each
// time either moves.
function FitBoth({ point, reading, radius }) {
  const map = useMap()
  const key = [point?.[0], point?.[1], reading?.[0], reading?.[1], radius].join(',')
  useEffect(() => {
    if (!point || !reading) return
    // Plain [lat, lng] pairs, not an L.LatLngBounds: Leaflet checks bounds
    // with instanceof, and the dev server can load a second copy of Leaflet
    // beside react-leaflet's, whose bounds the map then rejects as invalid.
    map.fitBounds([point, reading], { padding: [40, 40], maxZoom: radius > 200 ? 16 : 17 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key])
  return null
}

export default function LocationMap({ latitude, longitude, radius, picking = false, onPick, height = 280, reading = null }) {
  const hasPoint = Number.isFinite(latitude) && Number.isFinite(longitude)
  const point = hasPoint ? [latitude, longitude] : null
  const r = Number.isFinite(radius) && radius > 0 ? radius : 0
  const readingPoint = reading && Number.isFinite(reading.latitude) && Number.isFinite(reading.longitude)
    ? [reading.latitude, reading.longitude] : null
  const accuracy = Number.isFinite(reading?.accuracy) && reading.accuracy > 0 ? reading.accuracy : 0

  return (
    <div style={{
      height, borderRadius: 6, overflow: 'hidden', border: '1px solid var(--c-border)',
      cursor: picking ? 'crosshair' : 'default', direction: 'ltr',
    }}>
      <MapContainer
        center={point ?? FALLBACK_VIEW.center}
        zoom={point ? 16 : FALLBACK_VIEW.zoom}
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {picking && <ClickToPick onPick={onPick} />}
        {readingPoint && point
          ? <FitBoth point={point} reading={readingPoint} radius={r} />
          : <FollowPoint point={point ?? readingPoint} radius={r} />}
        {point && r > 0 && (
          <Circle center={point} radius={r} pathOptions={{ color: '#1D5446', weight: 2, fillOpacity: 0.12 }} />
        )}
        {point && (
          <CircleMarker center={point} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: '#B07A3B', fillOpacity: 1 }} />
        )}
        {readingPoint && accuracy > 0 && (
          <Circle center={readingPoint} radius={accuracy} pathOptions={{ color: '#B3261E', weight: 1, dashArray: '4 4', fillOpacity: 0.06 }} />
        )}
        {readingPoint && (
          <CircleMarker center={readingPoint} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: '#B3261E', fillOpacity: 1 }} />
        )}
      </MapContainer>
    </div>
  )
}
