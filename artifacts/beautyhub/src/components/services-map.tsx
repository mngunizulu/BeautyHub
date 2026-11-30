import { useEffect, useRef, useState } from 'react';
import { circleMarker, latLngBounds, map, tileLayer, type CircleMarker, type Map as LeafletMap } from 'leaflet';
import type { Business } from '@workspace/api-client-react';
import 'leaflet/dist/leaflet.css';
import { useLanguage } from '@/lib/language';

export type MappedBusiness = Business & { latitude: number; longitude: number };
export function hasCoordinates(business: Business): business is MappedBusiness {
  const { latitude, longitude } = business;
  return typeof latitude === 'number' && Number.isFinite(latitude) && Math.abs(latitude) <= 85
    && typeof longitude === 'number' && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

export function ServicesMap({ points, selected, onSelect }: {
  points: MappedBusiness[]; selected?: string; onSelect: (id: string) => void;
}) {
  const { t } = useLanguage();
  const host = useRef<HTMLDivElement>(null);
  const leaflet = useRef<LeafletMap>(null);
  const markers = useRef(new Map<string, CircleMarker>());
  const select = useRef(onSelect);
  const [tileError, setTileError] = useState(false);
  useEffect(() => { select.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!host.current) return;
    const instance = map(host.current, { scrollWheelZoom: false }).setView([51.16, 10.45], 6);
    leaflet.current = instance;
    const tiles = tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    tiles.on('tileerror', () => setTileError(true)).on('tileload', () => setTileError(false));
    let wasVisible = !!host.current.clientWidth;
    if (wasVisible) tiles.addTo(instance);
    const observer = new ResizeObserver(([entry]) => {
      const visible = !!entry?.contentRect.width;
      if (visible) {
        instance.invalidateSize({ pan: false });
        if (!instance.hasLayer(tiles)) tiles.addTo(instance);
        if (!wasVisible && markers.current.size) {
          const pins = [...markers.current.values()];
          const active = pins.find((pin) => pin.getElement()?.getAttribute('aria-pressed') === 'true');
          if (active) instance.setView(active.getLatLng(), 13);
          else instance.fitBounds(latLngBounds(pins.map((pin) => pin.getLatLng())), { maxZoom: 13, padding: [28, 28] });
        }
      } else if (instance.hasLayer(tiles)) {
        tiles.remove();
      }
      wasVisible = visible;
    });
    observer.observe(host.current);
    return () => { observer.disconnect(); instance.remove(); leaflet.current = null; };
  }, []);

  useEffect(() => {
    const instance = leaflet.current;
    if (!instance) return;
    const visible = markers.current;
    for (const marker of visible.values()) marker.remove();
    visible.clear();
    for (const point of points) {
      const label = document.createElement('span');
      label.textContent = point.name;
      const marker = circleMarker([point.latitude, point.longitude], {
        radius: 9, color: '#fff', weight: 2, fillColor: '#782f49', fillOpacity: 1,
      }).bindTooltip(label).addTo(instance).on('click', () => select.current(point.id));
      const element = marker.getElement();
      element?.setAttribute('role', 'button');
      element?.setAttribute('tabindex', '0');
      element?.setAttribute('aria-label', point.name);
      element?.addEventListener('keydown', (event) => {
        if (event instanceof KeyboardEvent && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          select.current(point.id);
        }
      });
      visible.set(point.id, marker);
    }
    if (points.length) instance.fitBounds(latLngBounds(points.map((p) => [p.latitude, p.longitude])), { maxZoom: 13, padding: [28, 28] });
    else instance.setView([51.16, 10.45], 6);
  }, [points]);

  useEffect(() => {
    for (const [id, marker] of markers.current) {
      marker.setStyle({ fillColor: id === selected ? '#2447a8' : '#782f49' });
      marker.getElement()?.setAttribute('aria-pressed', String(id === selected));
      if (id === selected) {
        marker.bringToFront().openTooltip();
        leaflet.current?.panTo(marker.getLatLng(), { animate: false });
      }
    }
  }, [points, selected]);

  return <section className="relative isolate" aria-label={t('Karte der Betriebe', 'Map of businesses')}>
    <div ref={host} className="h-[28rem] rounded-xl border border-border bg-secondary lg:h-[min(68vh,42rem)]" />
    {(tileError || !points.length) && <p role="status" className="mt-2 text-sm text-muted-foreground">
      {tileError ? t('Die Karte konnte nicht vollständig geladen werden. Die Ergebnisliste bleibt verfügbar.', 'Some map tiles could not load. The result list is still available.')
        : t('Für diese Ergebnisse sind keine Kartenpositionen verfügbar.', 'These results do not have map locations.')}
    </p>}
  </section>;
}
