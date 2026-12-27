import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { env } from '@/config/env';
import type { Cafe } from '@/types';
import {
  buildDirectionsUrls,
  calculateDistanceKm,
  formatDistanceKm,
  hasValidJaipurCoordinates,
  isVerifiedCafe,
  JAIPUR_BOUNDS,
  JAIPUR_CENTER,
  validateJaipurCoordinates,
} from '@/utils/geo';

export interface JaipurCafeMapProps {
  cafes: Cafe[];
  selectedCafeId?: string | null;
  onSelectCafe?: (cafe: Cafe) => void;
  /** Optional origin point (e.g. user geolocation or chosen Jaipur zone) for distance search */
  originPoint?: { lat: number; lng: number; label?: string } | null;
  /** Optional distance search radius in km (draws translucent radius ring) */
  radiusKm?: number | null;
  /** Enable owner/admin click-to-pin coordinate picker mode */
  pickMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoordinates?: (lat: number, lng: number) => void;
  /** Show subtle OpenStreetMap legend and responsible tile-service notice below the map */
  showLegend?: boolean;
  scrollWheelZoom?: boolean;
  fitToCafes?: boolean;
  className?: string;
}

const JAIPUR_MAX_BOUNDS = L.latLngBounds(
  [JAIPUR_BOUNDS.minLat - 0.08, JAIPUR_BOUNDS.minLng - 0.08],
  [JAIPUR_BOUNDS.maxLat + 0.08, JAIPUR_BOUNDS.maxLng + 0.08]
);

function buildPopupElement(
  cafe: Cafe,
  originPoint?: { lat: number; lng: number } | null
): HTMLElement {
  const popupEl = document.createElement('div');
  popupEl.style.fontFamily = 'Raleway, sans-serif';
  popupEl.style.minWidth = '200px';
  popupEl.style.maxWidth = '240px';
  popupEl.style.color = '#26221F';

  const statusLine = document.createElement('p');
  const verified = isVerifiedCafe(cafe);
  statusLine.style.fontSize = '11px';
  statusLine.style.fontWeight = '700';
  statusLine.style.margin = '0 0 3px 0';
  statusLine.style.color = verified ? '#394C35' : '#9A6324';
  statusLine.textContent = verified
    ? 'Verified Listing'
    : `Unverified (${cafe.verificationStatus})`;
  popupEl.appendChild(statusLine);

  const title = document.createElement('p');
  title.style.fontFamily = '"Bodoni Moda", Georgia, serif';
  title.style.fontSize = '15px';
  title.style.fontWeight = '600';
  title.style.color = '#3B2314';
  title.style.margin = '0 0 3px 0';
  title.textContent = cafe.name;
  popupEl.appendChild(title);

  const meta = document.createElement('p');
  meta.style.fontSize = '12px';
  meta.style.color = '#50443F';
  meta.style.margin = '0 0 4px 0';
  const parts = [cafe.locality, `₹${Math.round(cafe.priceForTwoINR)} for two`];
  if (cafe.reviewCount > 0) {
    parts.push(`${cafe.rating.toFixed(1)}★ (${cafe.reviewCount})`);
  }
  meta.textContent = parts.join(' · ');
  popupEl.appendChild(meta);

  if (originPoint) {
    const dist = calculateDistanceKm(
      originPoint.lat,
      originPoint.lng,
      cafe.coordinates.lat,
      cafe.coordinates.lng
    );
    const distEl = document.createElement('p');
    distEl.style.fontSize = '11px';
    distEl.style.fontFamily = '"JetBrains Mono", monospace';
    distEl.style.color = '#50443F';
    distEl.style.margin = '0 0 6px 0';
    distEl.textContent = `${formatDistanceKm(dist)} from selected point`;
    popupEl.appendChild(distEl);
  }

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.flexWrap = 'wrap';
  actions.style.gap = '10px';
  actions.style.marginTop = '8px';
  actions.style.paddingTop = '6px';
  actions.style.borderTop = '1px solid #E5DBCF';
  actions.style.fontSize = '12px';
  actions.style.fontWeight = '600';

  const detailsLink = document.createElement('a');
  detailsLink.href = `/cafes/${encodeURIComponent(cafe.slug)}`;
  detailsLink.style.color = '#3B2314';
  detailsLink.style.textDecoration = 'underline';
  detailsLink.textContent = 'Details';
  actions.appendChild(detailsLink);

  const { osmUrl, googleMapsUrl } = buildDirectionsUrls(
    cafe.coordinates.lat,
    cafe.coordinates.lng,
    originPoint
  );

  const osmLink = document.createElement('a');
  osmLink.href = osmUrl;
  osmLink.target = '_blank';
  osmLink.rel = 'noopener noreferrer';
  osmLink.style.color = '#394C35';
  osmLink.style.textDecoration = 'underline';
  osmLink.textContent = 'OSM Route';
  actions.appendChild(osmLink);

  const gmLink = document.createElement('a');
  gmLink.href = googleMapsUrl;
  gmLink.target = '_blank';
  gmLink.rel = 'noopener noreferrer';
  gmLink.style.color = '#394C35';
  gmLink.style.textDecoration = 'underline';
  gmLink.textContent = 'Google Maps';
  actions.appendChild(gmLink);

  popupEl.appendChild(actions);
  return popupEl;
}

export function JaipurCafeMap({
  cafes,
  selectedCafeId,
  onSelectCafe,
  originPoint = null,
  radiusKm = null,
  pickMode = false,
  pickedCoords = null,
  onPickCoordinates,
  showLegend = false,
  scrollWheelZoom = true,
  fitToCafes = true,
  className = 'h-[420px] w-full rounded-[16px]',
}: JaipurCafeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const pickMarkerRef = useRef<L.CircleMarker | null>(null);
  const onPickRef = useRef(onPickCoordinates);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    onPickRef.current = onPickCoordinates;
  }, [onPickCoordinates]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: JAIPUR_CENTER,
      zoom: 11,
      minZoom: 10,
      maxZoom: env.osmMaxZoom,
      maxBounds: JAIPUR_MAX_BOUNDS,
      maxBoundsViscosity: 0.75,
      scrollWheelZoom,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer(env.osmTileUrl, {
      attribution: env.osmAttribution,
      maxZoom: env.osmMaxZoom,
      crossOrigin: true,
    });
    tileLayer.on('tileerror', () => setTileError(true));
    tileLayer.on('tileload', () => setTileError(false));
    tileLayer.addTo(map);

    L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    overlayLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    if (pickMode) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        const lat = Math.round(e.latlng.lat * 100000) / 100000;
        const lng = Math.round(e.latlng.lng * 100000) / 100000;
        if (validateJaipurCoordinates(lat, lng).valid) {
          onPickRef.current?.(lat, lng);
        }
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      overlayLayerRef.current = null;
      pickMarkerRef.current = null;
    };
  }, [pickMode, scrollWheelZoom]);

  // Render origin reference marker & optional distance radius ring
  useEffect(() => {
    const overlay = overlayLayerRef.current;
    const map = mapRef.current;
    if (!overlay || !map) return;

    overlay.clearLayers();

    if (originPoint && validateJaipurCoordinates(originPoint.lat, originPoint.lng).valid) {
      if (radiusKm && radiusKm > 0) {
        L.circle([originPoint.lat, originPoint.lng], {
          radius: radiusKm * 1000,
          color: '#6E8268',
          weight: 1.5,
          dashArray: '6 5',
          fillColor: '#6E8268',
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(overlay);
      }

      const originDot = L.circleMarker([originPoint.lat, originPoint.lng], {
        radius: 6,
        fillColor: '#2563EB',
        color: '#FFFFFF',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 1,
      });
      const tip = document.createElement('span');
      tip.textContent = originPoint.label ?? 'Search center';
      originDot.bindTooltip(tip);
      originDot.addTo(overlay);

      if (radiusKm && radiusKm > 0) {
        const bounds = L.latLng(originPoint.lat, originPoint.lng).toBounds(radiusKm * 2000);
        map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
      }
    }
  }, [originPoint, radiusKm]);

  // Render pick-mode marker when owner pins café location
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pickMode) return;

    if (pickMarkerRef.current) {
      pickMarkerRef.current.remove();
      pickMarkerRef.current = null;
    }

    if (pickedCoords && validateJaipurCoordinates(pickedCoords.lat, pickedCoords.lng).valid) {
      const marker = L.circleMarker([pickedCoords.lat, pickedCoords.lng], {
        radius: 9,
        fillColor: '#394C35',
        color: '#FAF6F0',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.95,
      });
      const tip = document.createElement('span');
      tip.textContent = `${pickedCoords.lat.toFixed(5)}, ${pickedCoords.lng.toFixed(5)}`;
      marker.bindTooltip(tip, { permanent: true, direction: 'top', offset: [0, -8] });
      marker.addTo(map);
      pickMarkerRef.current = marker;
    }
  }, [pickMode, pickedCoords]);

  // Render café markers with verified/unverified visual differentiation
  useEffect(() => {
    const layer = markersLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.clearLayers();
    const validCafes = cafes.filter(hasValidJaipurCoordinates);
    const latLngs: L.LatLngExpression[] = [];

    for (const cafe of validCafes) {
      const isSelected = cafe.id === selectedCafeId;
      const verified = isVerifiedCafe(cafe);
      const pos: [number, number] = [cafe.coordinates.lat, cafe.coordinates.lng];
      latLngs.push(pos);

      const marker = L.circleMarker(pos, {
        radius: isSelected ? 10 : 7,
        fillColor: isSelected ? '#394C35' : verified ? '#3B2314' : '#B07D3B',
        color: '#FAF6F0',
        weight: isSelected ? 3 : 2,
        dashArray: verified ? undefined : '3 2',
        opacity: 1,
        fillOpacity: verified ? 0.95 : 0.85,
      });

      marker.bindPopup(buildPopupElement(cafe, originPoint));
      marker.on('click', () => onSelectCafe?.(cafe));
      marker.addTo(layer);

      if (isSelected) {
        map.flyTo(pos, Math.max(map.getZoom(), 13), { duration: 0.45 });
      }
    }

    if (fitToCafes && !selectedCafeId && !originPoint && latLngs.length > 0) {
      if (latLngs.length === 1) {
        map.setView(latLngs[0], 14);
      } else {
        map.fitBounds(L.latLngBounds(latLngs), { padding: [36, 36], maxZoom: 14 });
      }
    }
  }, [cafes, selectedCafeId, onSelectCafe, originPoint, fitToCafes]);

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={containerRef}
        aria-label={
          pickMode
            ? 'Interactive OpenStreetMap coordinate picker for Jaipur'
            : 'Interactive OpenStreetMap of Jaipur cafés'
        }
        className={`border border-outline-soft overflow-hidden z-0 ${pickMode ? 'cursor-crosshair' : ''} ${className}`}
      />
      {tileError && (
        <p className="text-xs text-text-muted">
          Map tiles are temporarily unavailable from the configured OpenStreetMap server. Marker coordinates remain active.
        </p>
      )}
      {showLegend && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted px-0.5">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-deep-espresso inline-block" aria-hidden="true" />
              Verified café
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#B07D3B] inline-block" aria-hidden="true" />
              Unverified listing
            </span>
            {originPoint && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB] inline-block" aria-hidden="true" />
                {originPoint.label ?? 'Search center'}
              </span>
            )}
          </div>
          {env.isDefaultPublicOsmTile && (
            <span>
              Dev OSM tiles — set <code className="font-mono">VITE_OSM_TILE_URL</code> to a dedicated provider for production traffic.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
