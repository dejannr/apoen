'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import L from 'leaflet';
import { GeoJSON, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { Feature, FeatureCollection, Geometry } from 'geojson';

export type MapTerritory = { id: string; cityName: string; areaLabel: string; latitude: number; longitude: number; geometry: Geometry; status: 'ACTIVE'|'COMPLETED'|'UNPLAYED'|'UNAVAILABLE'; color: string; label: string; basisPoints: number; baseAward: number|null; reward: number|null; maxBaseAward: number; attemptId?: string|null; challenge: null|{id:string;position:number;title:string;mode:string;category:string;timeLimitSec:number;maxBaseAward:number} };
type Props = { outline: FeatureCollection; territories: MapTerritory[]; selectedId: string|null; onSelect: (id: string) => void; popupContent?: ReactNode };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

function markerIcon(territory: MapTerritory, selected: boolean) {
  const status = territory.status.toLowerCase();
  const statusLabel = territory.status === 'COMPLETED' ? 'Završeno' : territory.status === 'ACTIVE' ? 'U toku' : territory.status === 'UNPLAYED' ? 'Dostupno' : 'Nije dostupno';
  const color = /^#[\da-f]{6}$/i.test(territory.color) ? territory.color : '#C5A059';
  const preview = selected ? `<span class="apoen-map-pin-preview"><strong>${escapeHtml(territory.cityName)}</strong><small>${statusLabel}</small></span>` : '';
  return L.divIcon({
    className: `apoen-map-marker${selected ? ' is-selected' : ''}`,
    html: `<span class="apoen-map-pin apoen-map-pin-${status}${selected ? ' is-selected' : ''}" style="--pin-color:${color}"><span class="apoen-map-pin-halo"></span><span class="apoen-map-pin-head"><span aria-hidden="true">${territory.status === 'COMPLETED' ? '✓' : territory.status === 'ACTIVE' ? '…' : '•'}</span></span>${preview}</span>`,
    iconSize: selected ? [116, 68] : [36, 46],
    iconAnchor: selected ? [18, 60] : [18, 43],
    tooltipAnchor: [0, -39],
  });
}

function FitOutline({ outline }: { outline: FeatureCollection }) {
  const map = useMap();
  useEffect(() => {
    const bounds = L.geoJSON(outline).getBounds();
    if (bounds.isValid()) map.fitBounds(bounds.pad(0.12), { animate: false });
    map.setMaxBounds(bounds.pad(0.3));
  }, [map, outline]);
  return null;
}

export default function DailyLeafletMap({ outline, territories, selectedId, onSelect, popupContent }: Props) {
  const [tileFailed, setTileFailed] = useState(false);
  const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const tileAttribution = process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  const tileMaxZoom = Number(process.env.NEXT_PUBLIC_MAP_TILE_MAX_ZOOM || 19);
  const features = useMemo<FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: territories.map((territory) => ({ type: 'Feature', properties: { territoryId: territory.id, color: territory.color, status: territory.status, cityName: territory.cityName, label: territory.label }, geometry: territory.geometry } as Feature)),
  }), [territories]);
  const byId = useMemo(() => new Map(territories.map((territory) => [territory.id, territory])), [territories]);

  return <div className="daily-map-canvas" aria-label="Interaktivna mapa dnevnih teritorija">
    <MapContainer center={[44.4, 20.4]} zoom={7} minZoom={6} maxZoom={11} scrollWheelZoom maxBoundsViscosity={0.7}>
      <FitOutline outline={outline} />
      <TileLayer url={tileUrl} attribution={tileAttribution} maxZoom={Number.isInteger(tileMaxZoom) ? tileMaxZoom : 19} eventHandlers={{ tileerror: () => setTileFailed(true), tileload: () => setTileFailed(false) }} />
      <GeoJSON data={outline} style={{ color: 'var(--text-secondary)', weight: 1.5, fillOpacity: 0 }} interactive={false} />
      <GeoJSON key={features.features.map((feature) => `${feature.properties?.territoryId}-${feature.properties?.status}-${feature.properties?.color}`).join('|')} data={features} style={(feature) => {
        const territory = byId.get(String(feature?.properties?.territoryId));
        return { color: territory?.status === 'ACTIVE' ? '#ffffff' : territory?.color ?? '#737985', weight: territory?.status === 'ACTIVE' ? 4 : selectedId === territory?.id ? 3 : 1.5, dashArray: territory?.status === 'UNPLAYED' ? '7 6' : undefined, fillColor: territory?.color ?? '#737985', fillOpacity: territory?.status === 'UNPLAYED' ? 0.12 : territory?.status === 'ACTIVE' ? 0.28 : 0.52 };
      }} onEachFeature={(feature, layer) => {
        const id = String(feature.properties?.territoryId ?? '');
        layer.on({ click: () => id && onSelect(id), mouseover: (event) => event.target.setStyle({ weight: 3, fillOpacity: 0.72 }), mouseout: (event) => event.target.setStyle({ weight: feature.properties?.status === 'ACTIVE' ? 4 : selectedId === id ? 3 : 1.5, fillOpacity: feature.properties?.status === 'UNPLAYED' ? 0.12 : feature.properties?.status === 'ACTIVE' ? 0.28 : 0.52 }) });
      }} />
      {territories.map((territory) => <Marker key={territory.id} position={[territory.latitude, territory.longitude]} icon={markerIcon(territory, selectedId === territory.id)} title={`Grad ${territory.cityName}`} alt={`Otvori grad ${territory.cityName}`} keyboard eventHandlers={{ click: () => onSelect(territory.id) }}>
        <Tooltip direction="top" offset={[0, -8]}>{territory.cityName} · {territory.label}{territory.basisPoints === 10000 ? ' · ★' : ''}</Tooltip>
      </Marker>)}
      {territories.map((territory) => territory.id === selectedId && popupContent ? <Popup key={`popup-${territory.id}`} position={[territory.latitude, territory.longitude]} className="apoen-city-popup" closeButton={false} closeOnClick={false} autoPan autoPanPadding={[24, 24]} maxWidth={360} minWidth={280} offset={[28, -10]}>
        {popupContent}
      </Popup> : null)}
    </MapContainer>
    {tileFailed && <div className="map-tile-fallback" role="status">Kartografski sloj trenutno nije dostupan. Prikazujemo teritorije i gradove na neutralnoj podlozi.</div>}
  </div>;
}
