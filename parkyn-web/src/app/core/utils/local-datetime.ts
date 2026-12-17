// Valeur d'un champ datetime-local (yyyy-MM-ddTHH:mm) à partir d'une date locale
export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Instant ISO (UTC) correspondant à la valeur locale d'un champ datetime-local
export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

// Valeur du champ pour la minute pleine égale ou suivante (12:00:30 donne 12:01)
export function ceilToLocalMinute(date: Date): string {
  const rounded = new Date(date.getTime());
  const hasRemainder = rounded.getSeconds() > 0 || rounded.getMilliseconds() > 0;
  rounded.setSeconds(0, 0);
  // setMinutes gère seul le passage d'heure, de jour et de mois
  if (hasRemainder) rounded.setMinutes(rounded.getMinutes() + 1);
  return toLocalInputValue(rounded);
}
