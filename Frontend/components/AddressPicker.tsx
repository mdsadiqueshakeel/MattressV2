"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Crosshair, MapPin, Minus, Plus, Search } from "lucide-react";
import { addressesApi } from "@/lib/services";
import type { GeocodedLocation } from "@/lib/types";
import { useAuth } from "./providers";

const TILE_SIZE = 256;

function latLngToWorld(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldToLatLng(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    lat: Math.max(-85, Math.min(85, lat)),
    lng: Math.max(-180, Math.min(180, lng)),
  };
}

/**
 * Zero-dependency OpenStreetMap slippy pin-picker + GPS + backend geocoding autocomplete.
 */
export default function AddressPicker({
  lat,
  lng,
  onChangeCoords,
  onResolved,
}: {
  lat: number;
  lng: number;
  onChangeCoords: (lat: number, lng: number) => void;
  onResolved: (loc: GeocodedLocation) => void;
}) {
  const { accessToken, logout } = useAuth();
  const [zoom, setZoom] = useState(15);
  const [searchQ, setSearchQ] = useState("");
  const [results, setResults] = useState<GeocodedLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [boxSize, setBoxSize] = useState({ w: 480, h: 300 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; lat: number; lng: number } | null>(null);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setBoxSize({ w: el.clientWidth || 480, h: el.clientHeight || 300 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      reverseAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  const reverseLookup = useCallback(
    async (nextLat: number, nextLng: number) => {
      reverseAbortRef.current?.abort();
      const ctrl = new AbortController();
      reverseAbortRef.current = ctrl;
      setGeoError("");
      try {
        const loc = await addressesApi.reverseGeocode(nextLat, nextLng, {
          token: accessToken,
          signal: ctrl.signal,
          onUnauthorized: logout,
        });
        if (!ctrl.signal.aborted) onResolved(loc);
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setGeoError(err instanceof Error ? err.message : "Could not look up address.");
        }
      }
    },
    [accessToken, logout, onResolved],
  );

  // Debounced backend place autocomplete
  useEffect(() => {
    const trimmed = searchQ.trim();
    if (trimmed.length < 3) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setSearching(true);
      setGeoError("");
      try {
        const list = await addressesApi.search(trimmed, lat, lng, {
          token: accessToken,
          signal: ctrl.signal,
          onUnauthorized: logout,
        });
        if (!ctrl.signal.aborted) setResults(Array.isArray(list) ? list : []);
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setGeoError(err instanceof Error ? err.message : "Search failed.");
        }
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 320);
    return () => window.clearTimeout(timer);
    // Intentionally omit lat/lng so dragging doesn't re-trigger search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQ, accessToken, logout]);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, lat, lng };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const start = dragRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const startWorld = latLngToWorld(start.lat, start.lng, zoom);
    const next = worldToLatLng(startWorld.x - dx, startWorld.y - dy, zoom);
    onChangeCoords(next.lat, next.lng);
  }

  function handlePointerEnd() {
    if (!dragRef.current) return;
    dragRef.current = null;
    void reverseLookup(lat, lng);
  }

  function handleUseGps() {
    if (!navigator.geolocation) {
      setGeoError("Geolocation is not supported in this browser.");
      return;
    }
    setLocating(true);
    setGeoError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        onChangeCoords(nextLat, nextLng);
        void reverseLookup(nextLat, nextLng);
        setLocating(false);
      },
      () => {
        setGeoError("Location access denied. Drag the pin or search instead.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  // Compute visible OSM tiles
  const centerWorld = latLngToWorld(lat, lng, zoom);
  const leftWorld = centerWorld.x - boxSize.w / 2;
  const topWorld = centerWorld.y - boxSize.h / 2;
  const minTileX = Math.floor(leftWorld / TILE_SIZE);
  const maxTileX = Math.floor((leftWorld + boxSize.w) / TILE_SIZE);
  const minTileY = Math.floor(topWorld / TILE_SIZE);
  const maxTileY = Math.floor((topWorld + boxSize.h) / TILE_SIZE);
  const maxIndex = 2 ** zoom;

  const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      if (ty < 0 || ty >= maxIndex) continue;
      const wrappedX = ((tx % maxIndex) + maxIndex) % maxIndex;
      tiles.push({
        key: `${zoom}-${tx}-${ty}`,
        url: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`,
        left: tx * TILE_SIZE - leftWorld,
        top: ty * TILE_SIZE - topWorld,
      });
    }
  }

  return (
    <div>
      <div className="diy-field" style={{ marginBottom: 10 }}>
        <label htmlFor="addr-search">Search area, landmark, or street</label>
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <Search
              size={15}
              style={{ position: "absolute", left: 11, top: 12, color: "var(--muted)" }}
              aria-hidden="true"
            />
            <input
              id="addr-search"
              style={{ paddingLeft: 34 }}
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search neighborhood or pincode…"
            />
          </div>
          <button type="button" className="diy-btn diy-btn-sm" onClick={handleUseGps} disabled={locating}>
            <Crosshair size={14} /> {locating ? "Locating…" : "GPS"}
          </button>
        </div>
        {searching && <small>Searching locations…</small>}
        {results.length > 0 && (
          <div className="diy-search-results" role="listbox" aria-label="Search suggestions">
            {results.map((loc, idx) => (
              <button
                type="button"
                key={`${loc.latitude}-${loc.longitude}-${idx}`}
                onClick={() => {
                  onChangeCoords(loc.latitude, loc.longitude);
                  onResolved(loc);
                  setResults([]);
                  setSearchQ("");
                }}
              >
                <strong>{loc.area_locality || loc.city || "Selected spot"}</strong>
                <div style={{ color: "var(--muted)", fontSize: 12 }}>{loc.formatted_address}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        ref={containerRef}
        className="diy-map-box"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        aria-label="Drag map to position delivery pin"
      >
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            className="diy-map-tile"
            style={{ left: `${t.left}px`, top: `${t.top}px` }}
            draggable={false}
          />
        ))}
        <div className="diy-map-pin" aria-hidden="true">
          <MapPin size={36} fill="currentColor" stroke="#fff" strokeWidth={1.6} />
        </div>
        <div className="diy-map-controls">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(18, z + 1))}
          >
            <Plus size={15} />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(4, z - 1))}
          >
            <Minus size={15} />
          </button>
        </div>
        <span className="diy-map-attr">© OpenStreetMap</span>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
        <span>Drag map to move pin</span>
        <span>
          {lat.toFixed(5)}, {lng.toFixed(5)}
        </span>
      </div>
      {geoError && (
        <div className="diy-alert diy-alert-warn" style={{ marginTop: 8 }}>
          <span>{geoError}</span>
        </div>
      )}
    </div>
  );
}
