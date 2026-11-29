export const CITY_SUGGESTIONS = [
  'Beograd', 'Novi Sad', 'Niš', 'Kragujevac', 'Subotica', 'Zrenjanin', 'Pančevo', 'Čačak', 'Novi Pazar', 'Kraljevo',
  'Smederevo', 'Leskovac', 'Valjevo', 'Kruševac', 'Vranje', 'Šabac', 'Užice', 'Sombor', 'Požarevac', 'Pirot',
  'Sremska Mitrovica', 'Zaječar', 'Kikinda', 'Vršac', 'Jagodina', 'Loznica', 'Bor', 'Prokuplje', 'Aranđelovac', 'Bačka Palanka',
  'Bačka Topola', 'Bečej', 'Inđija', 'Ruma', 'Stara Pazova', 'Smederevska Palanka', 'Vrbas', 'Trstenik', 'Gornji Milanovac',
  'Aleksinac', 'Negotin', 'Priboj', 'Prijepolje', 'Senta', 'Kula', 'Apatin', 'Odžaci', 'Kanjiža', 'Novi Bečej',
  'Petrovac na Mlavi', 'Sjenica', 'Tutin', 'Bajina Bašta', 'Knjaževac', 'Ćuprija', 'Paraćin', 'Mladenovac', 'Lazarevac',
  'Obrenovac', 'Kovin', 'Kovačica', 'Bela Crkva', 'Sokobanja', 'Topola', 'Bujanovac', 'Preševo', 'Dimitrovgrad', 'Svilajnac',
  'Bački Petrovac', 'Beočin', 'Temerin', 'Žabalj', 'Kostolac', 'Lajkovac', 'Mali Zvornik', 'Novi Kneževac', 'Srbobran',
  'Velika Plana', 'Vrnjačka Banja', 'Žitište', 'Drugo mesto…',
] as const;

const cyrillicToLatin: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj',
  м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's',
};

export function cityKey(value: string) {
  return [...value.normalize('NFKC').toLocaleLowerCase('sr')]
    .map((character) => cyrillicToLatin[character] ?? character)
    .join('')
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeCity(value: string) {
  const name = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 60 || !/^[\p{L}][\p{L} .’'-]*$/u.test(name)) return null;
  const key = cityKey(name);
  if (key.length < 2 || key.length > 60) return null;
  const canonical = CITY_SUGGESTIONS.find((option) => option !== 'Drugo mesto…' && cityKey(option) === key);
  return { name: canonical ?? name, key };
}
