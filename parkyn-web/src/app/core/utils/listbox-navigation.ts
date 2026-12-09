let listboxCounter = 0;

// Identifiant de liste unique par instance de composant (plusieurs menus peuvent coexister)
export function createListboxId(prefix: string): string {
  listboxCounter += 1;
  return `${prefix}-listbox-${listboxCounter}`;
}

export function optionId(listboxId: string, index: number): string {
  return `${listboxId}-option-${index}`;
}

// Nouvel index actif : -1 = aucune option ; la première flèche bas active la première option
export function nextActiveIndex(key: string, current: number, count: number): number {
  if (count === 0) {
    return -1;
  }
  if (key === 'ArrowDown') {
    return Math.min(current + 1, count - 1);
  }
  if (key === 'ArrowUp') {
    return Math.max(current - 1, 0);
  }
  return current;
}
