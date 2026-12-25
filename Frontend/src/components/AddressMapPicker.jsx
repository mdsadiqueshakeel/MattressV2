import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { authFetch } from '../lib/auth.js';

const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 }; // Bengaluru default fallback

export default function AddressMapPicker({
  initialCoords,
  accessToken,
  onLocationResolved,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const debounceRef = useRef(null);
  const skipNextReverseRef = useRef(false);

  const [isDragging, setIsDragging] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [locating, setLocating] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const searchDebounceRef = useRef(null);
  const skipNextAutocompleteRef = useRef(false);

  const resolveCoords = useCallback(
    async (lat, lng) => {
      setResolving(true);
      setGeoError('');
      try {
        const res = await authFetch(
          `/api/v1/addresses/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
          {},
          accessToken
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setGeoError(
            res.status === 404
              ? 'Geocoding route not found — restart the backend server.'
              : data.error || 'Could not detect address for this pin.'
          );
          onLocationResolved({
            formatted_address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            area_locality: '',
            city: '',
            state: '',
            pincode: '',
            country: 'India',
            latitude: lat,
            longitude: lng,
          });
          return;
        }
        onLocationResolved(data);
      } catch {
        setGeoError('Unable to reach backend for address lookup.');
      } finally {
        setResolving(false);
      }
    },
    [accessToken, onLocationResolved]
  );

  // Initialize Leaflet map once.
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const startLat = initialCoords?.lat ?? DEFAULT_CENTER.lat;
    const startLng = initialCoords?.lng ?? DEFAULT_CENTER.lng;

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: 16,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    map.on('movestart', () => setIsDragging(true));
    map.on('moveend', () => {
      setIsDragging(false);
      if (skipNextReverseRef.current) {
        skipNextReverseRef.current = false;
        return;
      }
      const center = map.getCenter();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        resolveCoords(center.lat, center.lng);
      }, 450);
    });

    // Clicking anywhere on the map smoothly centers the pin there.
    map.on('click', (event) => {
      map.panTo(event.latlng, { animate: true });
    });

    mapRef.current = map;
    // Resolve initial pin location immediately if adding a new address.
    if (!initialCoords?.skipInitialLookup) {
      resolveCoords(startLat, startLng);
    }

    // Ensure tiles paint cleanly if mounted inside a flex/grid container.
    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      map.remove();
      mapRef.current = null;
    };
    // Intentionally initialize once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-center map when switching between editing different addresses.
  useEffect(() => {
    if (!mapRef.current || !initialCoords?.lat || !initialCoords?.lng) return;
    const current = mapRef.current.getCenter();
    const diff =
      Math.abs(current.lat - initialCoords.lat) +
      Math.abs(current.lng - initialCoords.lng);
    if (diff > 0.0001) {
      skipNextReverseRef.current = Boolean(initialCoords.skipInitialLookup);
      mapRef.current.setView([initialCoords.lat, initialCoords.lng], 16, {
        animate: true,
      });
    }
  }, [initialCoords]);

  function handleUseCurrentLocation() {
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const { latitude, longitude } = position.coords;
        if (mapRef.current) {
          mapRef.current.setView([latitude, longitude], 17, { animate: true });
        }
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === 1
            ? 'Location permission denied. Drag the map or search your area instead.'
            : 'Could not determine your GPS location. Please pin manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const runSearch = useCallback(
    async (rawQuery) => {
      const q = rawQuery.trim();
      if (q.length < 3) {
        setSearchResults([]);
        return;
      }

      setSearching(true);
      setGeoError('');
      try {
        const center = mapRef.current?.getCenter();
        const bias = center
          ? `&lat=${encodeURIComponent(center.lat)}&lng=${encodeURIComponent(center.lng)}`
          : '';
        const res = await authFetch(
          `/api/v1/addresses/search?q=${encodeURIComponent(q)}${bias}`,
          {},
          accessToken
        );
        const data = await res.json().catch(() => []);
        if (!res.ok) {
          setGeoError(data.error || 'Location search failed.');
          setSearchResults([]);
          return;
        }
        setSearchResults(Array.isArray(data) ? data : []);
      } catch {
        setGeoError('Unable to reach backend for location search.');
      } finally {
        setSearching(false);
      }
    },
    [accessToken]
  );

  // Live Photon autocomplete as user types (debounced 320ms).
  useEffect(() => {
    if (skipNextAutocompleteRef.current) {
      skipNextAutocompleteRef.current = false;
      return;
    }
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (searchQuery.trim().length < 3) {
      setSearchResults([]);
      return;
    }
    searchDebounceRef.current = setTimeout(() => {
      runSearch(searchQuery);
    }, 320);

    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [searchQuery, runSearch]);

  async function handleSearch(event) {
    event.preventDefault();
    if (searchQuery.trim().length < 3) {
      setGeoError('Type at least 3 characters to search a location.');
      return;
    }
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    await runSearch(searchQuery);
  }

  function handlePickResult(loc) {
    skipNextAutocompleteRef.current = true;
    setSearchResults([]);
    setSearchQuery(loc.area_locality || loc.city || loc.formatted_address);
    skipNextReverseRef.current = true;
    onLocationResolved(loc);
    if (mapRef.current) {
      mapRef.current.setView([loc.latitude, loc.longitude], 17, { animate: true });
    }
  }

  return (
    <div className="map-picker">
      <form className="map-search-row" onSubmit={handleSearch}>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search area, street, landmark, or pincode..."
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={searching}>
          {searching ? '...' : 'Search'}
        </button>
        <button
          type="button"
          className="btn btn-google btn-sm"
          onClick={handleUseCurrentLocation}
          disabled={locating}
        >
          {locating ? 'Locating...' : 'Use GPS'}
        </button>
      </form>

      {searchResults.length > 0 && (
        <ul className="search-dropdown" role="listbox" aria-label="Search results">
          {searchResults.map((loc, idx) => (
            <li key={`${loc.latitude}-${loc.longitude}-${idx}`}>
              <button
                type="button"
                className="search-option"
                onClick={() => handlePickResult(loc)}
              >
                <strong>{loc.area_locality || loc.city || 'Pinned Location'}</strong>
                <span>{loc.formatted_address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="map-canvas-wrap">
        <div ref={mapContainerRef} className="map-canvas" />
        {/* Fixed Swiggy/Toing-style center pin */}
        <div
          className={isDragging ? 'center-pin dragging' : 'center-pin'}
          aria-hidden="true"
        >
          <div className="pin-head" />
          <div className="pin-stem" />
          <div className="pin-shadow" />
        </div>
        <div className="map-hint">
          {resolving
            ? 'Fetching address...'
            : 'Move map or tap to place the pin at your exact doorstep'}
        </div>
      </div>

      {geoError && <p className="form-error">{geoError}</p>}
    </div>
  );
}
