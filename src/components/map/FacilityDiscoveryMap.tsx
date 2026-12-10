import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed } from 'lucide-react';
import type { DiscoveredFacilityRecord } from '../../types/inventory';

interface FacilityDiscoveryMapProps {
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  facilities: DiscoveredFacilityRecord[];
  selectedFacilityId: string | null;
  onSelectFacility: (facility: DiscoveredFacilityRecord) => void;
  onSearchMapCenter: (lat: number, lng: number) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getMarkerStyle(
  fac: DiscoveredFacilityRecord,
  isSelected: boolean
): { bg: string; border: string; label: string } {
  if (fac.recordType === 'SmartMed Network Hospital') {
    return {
      bg: isSelected ? '#115e59' : '#0f766e',
      border: '#ffffff',
      label: 'SM',
    };
  }
  if (fac.facilityType === 'pharmacy') {
    return {
      bg: isSelected ? '#166534' : '#15803d',
      border: '#ffffff',
      label: 'Rx',
    };
  }
  if (
    fac.facilityType === 'wholesaler' ||
    fac.facilityType === 'distributor' ||
    fac.facilityType === 'warehouse'
  ) {
    return {
      bg: isSelected ? '#92400e' : '#b45309',
      border: '#ffffff',
      label: 'W',
    };
  }
  return {
    bg: isSelected ? '#075985' : '#0369a1',
    border: '#ffffff',
    label: 'H',
  };
}

export function FacilityDiscoveryMap({
  centerLat,
  centerLng,
  radiusKm,
  facilities,
  selectedFacilityId,
  onSelectFacility,
  onSearchMapCenter,
}: FacilityDiscoveryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [viewportCenter, setViewportCenter] = useState<{ lat: number; lng: number }>({
    lat: centerLat,
    lng: centerLng,
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom: radiusKm <= 5 ? 13 : radiusKm <= 12 ? 12 : radiusKm <= 30 ? 11 : 10,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    map.on('moveend', () => {
      const c = map.getCenter();
      setViewportCenter({
        lat: Number(c.lat.toFixed(5)),
        lng: Number(c.lng.toFixed(5)),
      });
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const targetZoom =
      radiusKm <= 5 ? 13 : radiusKm <= 12 ? 12 : radiusKm <= 30 ? 11 : 10;
    map.setView([centerLat, centerLng], targetZoom, { animate: true });
    setViewportCenter({
      lat: Number(centerLat.toFixed(5)),
      lng: Number(centerLng.toFixed(5)),
    });
  }, [centerLat, centerLng, radiusKm]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;

    group.clearLayers();

    // Search center marker & radius circle
    L.circle([centerLat, centerLng], {
      radius: radiusKm * 1000,
      color: '#0f766e',
      weight: 1.5,
      dashArray: '4 4',
      fillColor: '#0f766e',
      fillOpacity: 0.06,
    }).addTo(group);

    L.circleMarker([centerLat, centerLng], {
      radius: 5,
      color: '#0f172a',
      weight: 2,
      fillColor: '#ffffff',
      fillOpacity: 1,
    })
      .bindTooltip('Search Center', { direction: 'top' })
      .addTo(group);

    for (const fac of facilities) {
      const isSelected = fac.id === selectedFacilityId;
      const style = getMarkerStyle(fac, isSelected);
      const size = isSelected ? 30 : 24;

      const icon = L.divIcon({
        className: '',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div style="width:${size}px;height:${size}px;border-radius:6px;background:${style.bg};border:2px solid ${
          isSelected ? '#0f172a' : style.border
        };color:#fff;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;font-family:ui-monospace,monospace;box-shadow:0 2px 6px rgba(15,23,42,0.28);cursor:pointer;">${style.label}</div>`,
      });

      const marker = L.marker([fac.latitude, fac.longitude], { icon });
      marker.on('click', () => {
        onSelectFacility(fac);
      });

      marker.bindPopup(
        `<div style="min-width:210px;font-family:system-ui,sans-serif;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;">${escapeHtml(fac.name)}</div>
          <div style="color:#0f766e;font-weight:600;font-size:11px;margin-bottom:4px;">${escapeHtml(
            fac.recordType
          )} · ${escapeHtml(fac.facilityType)}</div>
          <div style="color:#475569;font-size:11px;margin-bottom:4px;">${escapeHtml(fac.address)}</div>
          <div style="font-size:11px;color:#334155;">Distance: <strong>${fac.distanceKm} km</strong></div>
          <div style="font-size:11px;color:#334155;">Phone: ${escapeHtml(fac.phone)}</div>
          <div style="font-size:11px;color:#334155;">Stock: <strong>${escapeHtml(
            fac.availabilityStatus
          )}</strong></div>
        </div>`
      );

      marker.addTo(group);
    }
  }, [centerLat, centerLng, radiusKm, facilities, selectedFacilityId, onSelectFacility]);

  return (
    <div className="relative isolate rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div
        ref={containerRef}
        className="h-[380px] w-full z-0"
        aria-label="Global hospital and pharmacy discovery map"
      />

      <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-teal-700 text-[9px] font-bold text-white">
              SM
            </span>
            SmartMed Network Hospital
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-sky-700 text-[9px] font-bold text-white">
              H
            </span>
            External Hospital / Clinic
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-emerald-700 text-[9px] font-bold text-white">
              Rx
            </span>
            Pharmacy
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-amber-700 text-[9px] font-bold text-white">
              W
            </span>
            Wholesaler / Distributor / Warehouse
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSearchMapCenter(viewportCenter.lat, viewportCenter.lng)}
          className="inline-flex items-center gap-1.5 rounded-md border border-teal-700 bg-white px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap self-start sm:self-auto"
        >
          <LocateFixed className="h-3.5 w-3.5" />
          <span>
            Search This Map Area ({viewportCenter.lat.toFixed(2)}, {viewportCenter.lng.toFixed(2)})
          </span>
        </button>
      </div>
    </div>
  );
}
