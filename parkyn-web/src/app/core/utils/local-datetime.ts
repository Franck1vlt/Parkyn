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
