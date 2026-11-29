'use client';

import { useMemo, useState } from 'react';
import { CITY_SUGGESTIONS, cityKey } from '@/domain/city';

const OTHER = '__other__';

export default function CityField({ initialValue = null, required = true }: { initialValue?: string | null; required?: boolean }) {
  const initialChoice = useMemo(() => {
    if (!initialValue) return '';
    return CITY_SUGGESTIONS.find((city) => city !== 'Drugo mesto…' && cityKey(city) === cityKey(initialValue)) ?? OTHER;
  }, [initialValue]);
  const [choice, setChoice] = useState(initialChoice);
  const custom = choice === OTHER;

  return <div className="city-field">
    <label htmlFor="cityChoice">Grad ili opština</label>
    <select id="cityChoice" name="cityChoice" value={choice} onChange={(event) => setChoice(event.target.value)} required={required}>
      <option value="" disabled>Izaberi grad ili opštinu</option>
      {CITY_SUGGESTIONS.filter((city) => city !== 'Drugo mesto…').map((city) => <option key={city} value={city}>{city}</option>)}
      <option value={OTHER}>Drugo mesto…</option>
    </select>
    {custom && <input name="otherCity" type="text" minLength={2} maxLength={60} placeholder="Unesi naziv grada ili opštine" autoComplete="address-level2" required={required} defaultValue={initialChoice === OTHER ? initialValue ?? '' : ''} />}
    <small>Grad se bira jednom i koristi se za tvoju gradsku rang-listu.</small>
  </div>;
}
