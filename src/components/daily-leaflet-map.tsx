'use client';

import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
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
  useLayoutEffect(() => {
    const bounds = L.geoJSON(outline).getBounds();
    if (bounds.isValid()) map.fitBounds(bounds.pad(0.12), { animate: false });
    map.setMaxBounds(bounds.pad(0.3));
  }, [map, outline]);
  return null;
}

export default function DailyLeafletMap({ outline, territories, selectedId, onSelect, popupContent }: Props) {
  const [tileFailed, setTileFailed] = useState(false);
  // Esri Dark Gray Base keeps the map quiet so the colorful quiz territories
  // and pins stand out, while retaining the Leaflet overlays and interactions.
  const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
  const tileMaxZoom = Number(process.env.NEXT_PUBLIC_MAP_TILE_MAX_ZOOM || 19);
  const features = useMemo<FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: territories.map((territory) => ({ type: 'Feature', properties: { territoryId: territory.id, color: territory.color, status: territory.status, cityName: territory.cityName, label: territory.label }, geometry: territory.geometry } as Feature)),
  }), [territories]);
  const countryOutline = useMemo<FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: outline.features.map((feature) => {
      const geometry = feature.geometry;
      if (geometry.type === 'Polygon') return { ...feature, geometry: { ...geometry, coordinates: [geometry.coordinates[0]] } };
      if (geometry.type === 'MultiPolygon') return { ...feature, geometry: { ...geometry, coordinates: geometry.coordinates.map((polygon) => [polygon[0]]) } };
      return feature;
    }),
  }), [outline]);
  const byId = useMemo(() => new Map(territories.map((territory) => [territory.id, territory])), [territories]);

  return <div className="daily-map-canvas" aria-label="Interaktivna mapa dnevnih teritorija">
    <MapContainer center={[44.0238466, 20.91029825]} zoom={6} minZoom={6} maxZoom={11} scrollWheelZoom zoomControl={false} attributionControl={false} fadeAnimation={false} maxBoundsViscosity={0.7}>
      <FitOutline outline={outline} />
      <TileLayer url={tileUrl} maxZoom={Number.isInteger(tileMaxZoom) ? tileMaxZoom : 19} eventHandlers={{ tileerror: () => setTileFailed(true), tileload: () => setTileFailed(false) }} />
      <GeoJSON key={features.features.map((feature) => `${feature.properties?.territoryId}-${feature.properties?.status}-${feature.properties?.color}`).join('|')} data={features} style={(feature) => {
        const territory = byId.get(String(feature?.properties?.territoryId));
        const unplayed = territory?.status === 'UNPLAYED';
        const active = territory?.status === 'ACTIVE';
        return { color: '#f4f4f4', opacity: 0.94, weight: active ? 3 : selectedId === territory?.id ? 2.75 : 2, dashArray: '7 5', lineCap: 'butt', fillColor: unplayed ? '#c5ccd7' : active ? '#C5A059' : territory?.color ?? '#737985', fillOpacity: unplayed ? 0.38 : active ? 0.36 : 0.52 };
      }} onEachFeature={(feature, layer) => {
        const id = String(feature.properties?.territoryId ?? '');
        const status = feature.properties?.status;
        const hoverOpacity = status === 'UNPLAYED' ? 0.45 : status === 'ACTIVE' ? 0.42 : 0.58;
        layer.on({ click: () => id && onSelect(id), mouseover: (event) => event.target.setStyle({ weight: status === 'ACTIVE' ? 3.5 : selectedId === id ? 3 : 2.5, fillOpacity: hoverOpacity }), mouseout: (event) => event.target.setStyle({ weight: status === 'ACTIVE' ? 3 : selectedId === id ? 2.75 : 2, fillOpacity: status === 'UNPLAYED' ? 0.38 : status === 'ACTIVE' ? 0.36 : 0.52 }) });
      }} />
      <GeoJSON data={countryOutline} style={{ color: '#f4f4f4', opacity: 0.94, weight: 2.5, fillOpacity: 0 }} interactive={false} />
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
