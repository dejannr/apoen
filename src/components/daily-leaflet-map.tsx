'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { CircleMarker, GeoJSON, MapContainer, Marker, Pane, Polyline, TileLayer, useMap } from 'react-leaflet';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import pointOnFeature from '@turf/point-on-feature';
import { DENOMINATION_IMAGE_PATHS } from '@/domain/denominations';

export type MapTerritory = { id: string; cityName: string; areaLabel: string; latitude: number; longitude: number; geometry: Geometry; status: 'ACTIVE'|'COMPLETED'|'UNPLAYED'|'UNAVAILABLE'; color: string; label: string; basisPoints: number; baseAward: number|null; reward: number|null; jokerUsed: boolean; maxBaseAward: number; attemptId?: string|null; challenge: null|{id:string;position:number;title:string;mode:string;category:string;timeLimitSec:number;maxBaseAward:number;possibleRewards?:{label:string;reward:number}[]} };
type Props = { outline: FeatureCollection; territories: MapTerritory[]; selectedId: string|null; focusedId?: string|null; onSelect: (id: string) => void };
type LabelPlacement = { direction: 'left'|'right'; offset: number };
type QuizRouteSegment = { id: string; positions: L.LatLng[]; completed: boolean };
type QuizRouteStop = { id: string; position: L.LatLng; status: MapTerritory['status'] };
type QuizRoute = { segments: QuizRouteSegment[]; stops: QuizRouteStop[] };

const noRewardColor = '#8d303b';
const banknoteBackgroundColors: Record<number, string> = {
  10: '#a77a22',
  20: '#24736f',
  50: '#73527f',
  100: '#28546d',
  200: '#995b47',
  500: '#647a48',
  1000: '#9a524d',
  2000: '#77733d',
  5000: '#71608b',
};
function banknoteBackgroundColor(amount: number|null) {
  return amount ? banknoteBackgroundColors[amount] ?? noRewardColor : noRewardColor;
}
function mapBanknotePath(amount: number|null) {
  const imagePath = amount ? DENOMINATION_IMAGE_PATHS[amount] : undefined;
  return imagePath && `${process.env.__NEXT_ROUTER_BASEPATH ?? ''}${imagePath.replace('/images/banknotes/', '/images/banknotes/map/').replace(/\.png$/, '.webp')}`;
}

function banknoteIcon(territory: MapTerritory) {
  const image = mapBanknotePath(territory.baseAward);
  if (!image) return null;
  const notes = territory.jokerUsed
    ? `<img class="apoen-map-award-note is-back" src="${image}" alt=""/><img class="apoen-map-award-note is-front" src="${image}" alt=""/>`
    : `<img class="apoen-map-award-note is-single" src="${image}" alt=""/>`;
  return L.divIcon({
    className: 'apoen-map-award-marker',
    html: `<span class="apoen-map-award-notes${territory.jokerUsed ? ' has-joker' : ''}" aria-hidden="true">${notes}</span>`,
    iconSize: territory.jokerUsed ? [180, 84] : [124, 74],
    iconAnchor: territory.jokerUsed ? [90, 42] : [62, 37],
  });
}

function TerritoryAwardMarkers({ territories }: { territories: MapTerritory[] }) {
  return <Pane name="daily-territory-awards" style={{ zIndex: 430, pointerEvents: 'none' }}>
    {territories.filter((territory) => territory.baseAward && territory.baseAward > 0).map((territory) => {
      const location = pointOnFeature(territory.geometry).geometry.coordinates;
      const icon = banknoteIcon(territory);
      if (!icon) return null;
      return <Marker key={`award-${territory.id}`} position={[location[1], location[0]]} icon={icon} interactive={false} keyboard={false} />;
    })}
  </Pane>;
}

function FocusMapOnTerritory({ focusedId, territories }: { focusedId: string|null; territories: MapTerritory[] }) {
  const map = useMap();
  const previousFocus = useRef<string|null>(focusedId);
  const territory = territories.find(({ id }) => id === focusedId);
  const latitude = territory?.latitude;
  const longitude = territory?.longitude;
  useEffect(() => {
    if (previousFocus.current === focusedId) return;
    previousFocus.current = focusedId;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (focusedId && latitude !== undefined && longitude !== undefined) {
      // Recenter only: choosing a city must not alter the user's zoom level.
      map.flyTo([latitude, longitude], map.getZoom(), {
        animate: !reducedMotion,
        duration: reducedMotion ? 0 : 0.65,
        easeLinearity: 0.2,
      });
    }
  }, [focusedId, latitude, longitude, map]);
  return null;
}

function ObserveMapSize() {
  const map = useMap();
  useEffect(() => {
    let frame = 0;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize({ pan: false, debounceMoveend: true }));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(map.getContainer());
    window.addEventListener('resize', resize);
    resize();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [map]);
  return null;
}

function MapZoomControls() {
  const map = useMap();
  return <div className="daily-map-zoom-controls" aria-label="Kontrole zumiranja mape">
    <button type="button" aria-label="Uvećaj mapu" onClick={() => map.zoomIn()}><span aria-hidden="true">+</span></button>
    <button type="button" aria-label="Umanji mapu" onClick={() => map.zoomOut()}><span aria-hidden="true">−</span></button>
  </div>;
}

function buildCurvedRoute(map: L.Map, territories: MapTerritory[]): QuizRoute {
  const ordered = territories.filter((territory) => territory.challenge).sort((a, b) => (a.challenge?.position ?? 0) - (b.challenge?.position ?? 0));
  if (ordered.length === 0) return { segments: [], stops: [] };
  const zoom = map.getZoom();
  // The pin artwork's pointed tip sits about 8 px above its Leaflet anchor.
  const points = ordered.map((territory) => {
    const point = map.project([territory.latitude, territory.longitude], zoom);
    point.y -= 8;
    return point;
  });
  const stops = ordered.map((territory, index) => ({ id: territory.id, position: map.unproject(points[index], zoom), status: territory.status }));
  const segments: QuizRouteSegment[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const before = points[Math.max(0, index - 1)];
    const from = points[index];
    const to = points[index + 1];
    const after = points[Math.min(points.length - 1, index + 2)];
    const samples = 14;
    const positions: L.LatLng[] = [];
    for (let step = 0; step <= samples; step += 1) {
      const t = step / samples;
      const t2 = t * t;
      const t3 = t2 * t;
      const coordinate = (p0: number, p1: number, p2: number, p3: number) => .5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      const point = L.point(coordinate(before.x, from.x, to.x, after.x), coordinate(before.y, from.y, to.y, after.y));
      positions.push(map.unproject(point, zoom));
    }
    segments.push({ id: `${ordered[index].challenge?.id}-${ordered[index + 1].challenge?.id}`, positions, completed: ordered[index].status === 'COMPLETED' });
  }
  return { segments, stops };
}

function CurvedQuizRoute({ territories }: { territories: MapTerritory[] }) {
  const map = useMap();
  const [route, setRoute] = useState<QuizRoute>({ segments: [], stops: [] });
  useEffect(() => {
    const update = () => setRoute(buildCurvedRoute(map, territories));
    update();
    map.on('zoomend', update);
    return () => { map.off('zoomend', update); };
  }, [map, territories]);
  if (route.stops.length === 0) return null;
  return <>
    <Pane name="daily-quiz-route" style={{ zIndex: 420, pointerEvents: 'none' }}>
      {route.segments.map((segment) => <Polyline key={`casing-${segment.id}`} positions={segment.positions} pathOptions={{ color: '#10151c', opacity: .84, weight: 7, lineCap: 'round', lineJoin: 'round', dashArray: segment.completed ? undefined : '9 8', interactive: false }} />)}
      {route.segments.map((segment) => <Polyline key={segment.id} positions={segment.positions} pathOptions={{ color: segment.completed ? '#C5A059' : '#d0d5dd', opacity: segment.completed ? 1 : .8, weight: segment.completed ? 3.5 : 2.5, lineCap: 'round', lineJoin: 'round', dashArray: segment.completed ? undefined : '9 8', interactive: false }} />)}
    </Pane>
    <Pane name="daily-quiz-stops" style={{ zIndex: 610, pointerEvents: 'none' }}>
      {route.stops.map((stop) => {
        const done = stop.status === 'COMPLETED';
        const active = stop.status === 'ACTIVE';
        return <CircleMarker key={stop.id} center={stop.position} radius={done || active ? 4.5 : 3.5} pathOptions={{ color: '#121821', weight: 1.5, fillColor: done || active ? '#C5A059' : '#e3e6ea', fillOpacity: 1, interactive: false }} />;
      })}
    </Pane>
  </>;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

function markerIcon(territory: MapTerritory, selected: boolean, placement: LabelPlacement, isCurrent: boolean) {
  const status = territory.status.toLowerCase();
  const color = /^#[\da-f]{6}$/i.test(territory.color) ? territory.color : '#C5A059';
  const label = territory.challenge
    ? `<span class="apoen-map-city-label is-${placement.direction}${isCurrent ? ' is-current' : ''}${territory.status === 'COMPLETED' ? ' is-completed' : ''}" style="--label-y:${placement.offset}px"><b>${String(territory.challenge.position).padStart(2, '0')}</b><span>${escapeHtml(territory.cityName)}</span></span>`
    : '';
  return L.divIcon({
    className: `apoen-map-marker${selected ? ' is-selected' : ''}`,
    html: `<span class="apoen-map-pin apoen-map-pin-${status}${selected ? ' is-selected' : ''}" style="--pin-color:${color}"><span class="apoen-map-pin-halo"></span><span class="apoen-map-pin-head"><span aria-hidden="true">${territory.status === 'COMPLETED' ? '✓' : territory.status === 'ACTIVE' ? '…' : '•'}</span></span>${label}</span>`,
    iconSize: [36, 46],
    iconAnchor: [18, 43],
    tooltipAnchor: [0, -39],
  });
}

function arrangeCityLabels(map: L.Map, territories: MapTerritory[]): Record<string, LabelPlacement> {
  const size = map.getSize();
  const mobile = size.x < 600;
  const fontSize = mobile ? 12 : 13;
  const labelHeight = mobile ? 25 : 27;
  const step = mobile ? 25 : 29;
  const offsets = [0, -step, step, -step * 2, step * 2, -step * 3, step * 3, -step * 4, step * 4];
  const points = territories.map((territory) => ({ territory, point: map.latLngToContainerPoint([territory.latitude, territory.longitude]) }));
  const challengePoints = points.filter(({ territory }) => territory.challenge);
  const density = (index: number) => challengePoints.reduce((sum, candidate, candidateIndex) => {
    if (candidateIndex === index) return sum;
    const dx = challengePoints[index].point.x - candidate.point.x;
    const dy = challengePoints[index].point.y - candidate.point.y;
    const distance = Math.hypot(dx, dy);
    return sum + Math.max(0, 150 - distance) / 150;
  }, 0);
  const ordered = [...challengePoints].sort((a, b) => density(challengePoints.indexOf(b)) - density(challengePoints.indexOf(a)));
  const placed: Array<{ left: number; top: number; right: number; bottom: number }> = [];
  const result: Record<string, LabelPlacement> = {};
  const pins = points.map(({ point }) => point);

  for (const { territory, point } of ordered) {
    const nameWidth = territory.cityName.length * fontSize * .58;
    const width = Math.ceil(nameWidth + 40);
    const preferred: LabelPlacement['direction'] = point.x < size.x / 2 ? 'left' : 'right';
    let best: { score: number; placement: LabelPlacement; box: (typeof placed)[number] } | null = null;
    for (const direction of [preferred, preferred === 'left' ? 'right' : 'left'] as const) {
      for (const offset of offsets) {
        const left = direction === 'right' ? point.x + 26 : point.x - 26 - width;
        const top = point.y - 26 + offset - labelHeight / 2;
        const box = { left, top, right: left + width, bottom: top + labelHeight };
        const overflow = Math.max(0, 8 - box.left) + Math.max(0, box.right - size.x + 8) + Math.max(0, 8 - box.top) + Math.max(0, box.bottom - size.y + 8);
        const labelOverlap = placed.reduce((sum, other) => {
          const overlapX = Math.max(0, Math.min(box.right, other.right) - Math.max(box.left, other.left));
          const overlapY = Math.max(0, Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top));
          return sum + overlapX * overlapY;
        }, 0);
        const pinOverlap = pins.reduce((sum, other) => {
          if (other.x === point.x && other.y === point.y) return sum;
          return sum + (other.x > box.left - 10 && other.x < box.right + 10 && other.y > box.top - 10 && other.y < box.bottom + 10 ? 1 : 0);
        }, 0);
        const preferredPenalty = direction === preferred ? 0 : 12;
        const score = overflow * 1000 + labelOverlap * 4 + pinOverlap * 1200 + Math.abs(offset) * .2 + preferredPenalty;
        const placement: LabelPlacement = { direction, offset };
        if (!best || score < best.score) best = { score, placement, box };
      }
    }
    if (best) {
      result[territory.id] = best.placement;
      placed.push(best.box);
    }
  }
  return result;
}

function TerritoryMarkers({ territories, selectedId, onSelect }: Pick<Props, 'territories'|'selectedId'|'onSelect'>) {
  const map = useMap();
  const [placements, setPlacements] = useState<Record<string, LabelPlacement>>({});
  const currentId = territories.find((territory) => territory.status === 'ACTIVE')?.id
    ?? territories.filter((territory) => territory.status === 'UNPLAYED' && territory.challenge).sort((a, b) => (a.challenge?.position ?? 0) - (b.challenge?.position ?? 0))[0]?.id;
  useEffect(() => {
    const update = () => {
      const next = arrangeCityLabels(map, territories);
      setPlacements((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    update();
    map.on('moveend zoomend resize', update);
    window.addEventListener('resize', update);
    return () => {
      map.off('moveend zoomend resize', update);
      window.removeEventListener('resize', update);
    };
  }, [map, territories]);

  return <>{territories.map((territory) => <Marker key={territory.id} position={[territory.latitude, territory.longitude]} icon={markerIcon(territory, selectedId === territory.id, placements[territory.id] ?? { direction: territory.longitude < 20.9 ? 'left' : 'right', offset: 0 }, currentId === territory.id)} title={`Grad ${territory.cityName}`} alt={`Otvori grad ${territory.cityName}`} keyboard eventHandlers={{ click: () => onSelect(territory.id) }} />)}</>;
}

function FitOutline({ outline, focusedId, territories }: { outline: FeatureCollection; focusedId: string|null; territories: MapTerritory[] }) {
  const map = useMap();
  const initialized = useRef(false);
  const initialFocus = territories.find(({ id }) => id === focusedId);
  useLayoutEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const bounds = L.geoJSON(outline).getBounds();
    if (initialFocus) map.setView([initialFocus.latitude, initialFocus.longitude], 8.2, { animate: false });
    else if (bounds.isValid()) map.fitBounds(bounds.pad(0.12), { animate: false });
    map.setMaxBounds(bounds.pad(0.3));
  }, [map, outline, initialFocus]);
  return null;
}

export default function DailyLeafletMap({ outline, territories, selectedId, focusedId = selectedId, onSelect }: Props) {
  const [tileFailed, setTileFailed] = useState(false);
  const selectedIdRef = useRef(selectedId);
  useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);
  // Esri Dark Gray Base keeps the map quiet so the colorful quiz territories
  // and pins stand out, while retaining the Leaflet overlays and interactions.
  const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
  const tileMaxZoom = Number(process.env.NEXT_PUBLIC_MAP_TILE_MAX_ZOOM || 19);
  const features = useMemo<FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: territories.map((territory) => ({ type: 'Feature', properties: { territoryId: territory.id, color: territory.color, status: territory.status, cityName: territory.cityName, label: territory.label, baseAward: territory.baseAward, jokerUsed: territory.jokerUsed }, geometry: territory.geometry } as Feature)),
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
    <MapContainer center={[44.0238466, 20.91029825]} zoom={6} minZoom={6} maxZoom={11} dragging={true} scrollWheelZoom={false} doubleClickZoom={false} touchZoom={true} boxZoom={false} keyboard={false} zoomControl={false} attributionControl={false} fadeAnimation={false} maxBoundsViscosity={0.7}>
      <FitOutline outline={outline} focusedId={focusedId} territories={territories} />
      <ObserveMapSize />
      <FocusMapOnTerritory focusedId={focusedId} territories={territories} />
      <TileLayer url={tileUrl} maxZoom={Number.isInteger(tileMaxZoom) ? tileMaxZoom : 19} eventHandlers={{ tileerror: () => setTileFailed(true), tileload: () => setTileFailed(false) }} />
      <GeoJSON key={features.features.map((feature) => `${feature.properties?.territoryId}-${feature.properties?.status}-${feature.properties?.color}-${feature.properties?.baseAward}-${feature.properties?.jokerUsed}`).join('|')} data={features} style={(feature) => {
        const territory = byId.get(String(feature?.properties?.territoryId));
        const selected = selectedId === territory?.id;
        const hasReward = Boolean(territory?.baseAward && territory.baseAward > 0);
        return { color: selected ? '#e8c879' : hasReward ? '#f5f0e2' : '#f0b5b8', opacity: 0.98, weight: selected ? 3.25 : territory?.status === 'ACTIVE' ? 2.75 : 1.8, lineCap: 'round', lineJoin: 'round', fillColor: hasReward ? banknoteBackgroundColor(territory?.baseAward ?? null) : noRewardColor, fillOpacity: hasReward ? 0.72 : 0.9 };
      }} onEachFeature={(feature, layer) => {
        const id = String(feature.properties?.territoryId ?? '');
        const territory = byId.get(id);
        const hasReward = Boolean(territory?.baseAward && territory.baseAward > 0);
        layer.on({
          click: () => id && onSelect(id),
          mouseover: (event) => event.target.setStyle({ weight: selectedIdRef.current === id ? 3.5 : 2.8, color: '#e8c879' }),
          mouseout: (event) => event.target.setStyle({ weight: selectedIdRef.current === id ? 3.25 : territory?.status === 'ACTIVE' ? 2.75 : 1.8, color: selectedIdRef.current === id ? '#e8c879' : hasReward ? '#f5f0e2' : '#f0b5b8' }),
        });
      }} />
      <TerritoryAwardMarkers territories={territories} />
      <CurvedQuizRoute territories={territories} />
      <GeoJSON data={countryOutline} style={{ color: '#f4f4f4', opacity: 0.94, weight: 2.5, fillOpacity: 0 }} interactive={false} />
      <TerritoryMarkers territories={territories} selectedId={selectedId} onSelect={onSelect} />
      <MapZoomControls />
    </MapContainer>
    {tileFailed && <div className="map-tile-fallback" role="status">Kartografski sloj trenutno nije dostupan. Prikazujemo teritorije i gradove na neutralnoj podlozi.</div>}
  </div>;
}
