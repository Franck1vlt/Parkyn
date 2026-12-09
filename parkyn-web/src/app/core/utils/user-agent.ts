const UNKNOWN_DEVICE = 'Appareil inconnu';

// Chaque règle : motif cherché dans le user agent, puis texte affiché (liste fermée, jamais l'entrée)
type Rule = readonly [RegExp, readonly string[]];

// Ordre important : iPhone et iPad annoncent « like Mac OS X », Android annonce « Linux »
const SYSTEM_RULES: readonly Rule[] = [
  [/iPhone/, ['iOS', 'iPhone']],
  [/iPad/, ['iOS', 'iPad']],
  [/Android/, ['Android']],
  [/Windows/, ['Windows']],
  [/Macintosh|Mac OS X/, ['macOS']],
  [/CrOS/, ['ChromeOS']],
  [/Linux/, ['Linux']],
];

// Ordre important : Edge, Opera et Samsung annoncent aussi Chrome, Chrome annonce aussi Safari
const BROWSER_RULES: readonly Rule[] = [
  [/Edg(A|iOS)?\//, ['Edge']],
  [/OPR\//, ['Opera']],
  [/SamsungBrowser\//, ['Samsung Internet']],
  [/Firefox\/|FxiOS\//, ['Firefox']],
  [/Chrome\/|CriOS\//, ['Chrome']],
  [/Safari\//, ['Safari']],
];

function firstMatch(rules: readonly Rule[], userAgent: string): readonly string[] {
  return rules.find(([pattern]) => pattern.test(userAgent))?.[1] ?? [];
}

// Texte lisible de l'appareil (ex. « Windows · Chrome »), « Appareil inconnu » si rien n'est reconnu
export function describeUserAgent(userAgent: string | null | undefined): string {
  if (!userAgent?.trim()) return UNKNOWN_DEVICE;
  const parts = [...firstMatch(SYSTEM_RULES, userAgent), ...firstMatch(BROWSER_RULES, userAgent)];
  return parts.length > 0 ? parts.join(' · ') : UNKNOWN_DEVICE;
}
