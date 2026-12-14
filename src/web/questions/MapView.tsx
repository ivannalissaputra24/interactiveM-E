import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const INDONESIA: [number, number] = [-2.5, 118];

function useMap(center: [number, number] | undefined, zoom: number | undefined) {
  const el = useRef<HTMLDivElement>(null); const map = useRef<L.Map | null>(null);
  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { center: center ?? INDONESIA, zoom: zoom ?? (center ? 10 : 4), worldCopyJump: true });
    L.tileLayer(TILES, { attribution: ATTR, maxZoom: 19 }).addTo(m);
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { el, map };
}

/** Participant picker: tap once to place a marker, tap again to move it. */
export function GeoPicker({ center, zoom, onPick }: { center?: [number, number]; zoom?: number; onPick: (p: { lat: number; lng: number }) => void }) {
  const { el, map } = useMap(center, zoom);
  useEffect(() => {
    const m = map.current; if (!m) return;
    let mk: L.CircleMarker | null = null;
    const h = (e: L.LeafletMouseEvent) => {
      const p = { lat: Math.round(e.latlng.lat * 1e5) / 1e5, lng: Math.round((((e.latlng.lng + 180) % 360 + 360) % 360 - 180) * 1e5) / 1e5 };
      if (mk) mk.setLatLng(e.latlng); else mk = L.circleMarker(e.latlng, { radius: 10, color: "#fff", weight: 3, fillColor: "#d9482b", fillOpacity: 1 }).addTo(m);
      onPick(p);
    };
    m.on("click", h);
    return () => { m.off("click", h); };
  }, [onPick, map]);
  return <div ref={el} className="h-72 w-full overflow-hidden rounded-2xl border-2 border-line" role="application" aria-label="Peta, ketuk untuk menandai lokasi" />;
}

/** Facilitator view: every submitted location as a semi-transparent dot, zoomed to fit. */
export function GeoResults({ points, center, zoom, height }: { points: { lat: number; lng: number }[]; center?: [number, number]; zoom?: number; height: number }) {
  const { el, map } = useMap(center, zoom);
  useEffect(() => {
    const m = map.current; if (!m) return;
    const layer = L.layerGroup().addTo(m);
    for (const p of points) L.circleMarker([p.lat, p.lng], { radius: 8, color: "#fff", weight: 1.5, fillColor: "#27379b", fillOpacity: 0.6 }).addTo(layer);
    if (points.length) m.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [30, 30], maxZoom: 14 });
    return () => { layer.remove(); };
  }, [points, map]);
  return <div ref={el} style={{ height }} className="w-full overflow-hidden rounded-2xl border border-line" role="img" aria-label={`Peta berisi ${points.length} lokasi jawaban`} />;
}
