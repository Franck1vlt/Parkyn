import { describeUserAgent } from './user-agent';

const UNKNOWN_DEVICE = 'Appareil inconnu';

// Vrais user agents relevés sur des navigateurs courants
const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const WINDOWS_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.2478.67';
const WINDOWS_OPERA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 OPR/110.0.0.0';
const WINDOWS_FIREFOX =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0';
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const IPAD_CHROME =
  'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.6367.88 Mobile/15E148 Safari/604.1';
const ANDROID_SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36';

describe('describeUserAgent', () => {
  it.each<[string, string, string]>([
    ['Chrome on Windows', WINDOWS_CHROME, 'Windows · Chrome'],
    ['Edge on Windows', WINDOWS_EDGE, 'Windows · Edge'],
    ['Opera on Windows', WINDOWS_OPERA, 'Windows · Opera'],
    ['Firefox on Windows', WINDOWS_FIREFOX, 'Windows · Firefox'],
    ['Safari on macOS', MAC_SAFARI, 'macOS · Safari'],
    ['Safari on an iPhone', IPHONE_SAFARI, 'iOS · iPhone · Safari'],
    ['Chrome on an iPad', IPAD_CHROME, 'iOS · iPad · Chrome'],
    ['Samsung Internet on Android', ANDROID_SAMSUNG, 'Android · Samsung Internet'],
  ])('describes %s', (_label: string, userAgent: string, expected: string) => {
    expect(describeUserAgent(userAgent)).toBe(expected);
  });

  // Samsung Internet annonce aussi Chrome : le navigateur propre à la marque l'emporte
  it('prefers Samsung Internet over Chrome', () => {
    const description = describeUserAgent(ANDROID_SAMSUNG);

    expect(description).toBe('Android · Samsung Internet');
    expect(description).not.toContain('Chrome');
  });

  // Ces user agents contiennent « like Mac OS X » sans être des Mac
  it.each([IPHONE_SAFARI, IPAD_CHROME])('never describes an iOS device as macOS', (ua: string) => {
    const description = describeUserAgent(ua);

    expect(description).toMatch(/^iOS/);
    expect(description).not.toContain('macOS');
  });

  it.each<[string, string | null | undefined]>([
    ['null', null],
    ['undefined', undefined],
    ['an empty string', ''],
    ['a blank string', '   '],
    ['an unrecognised client', 'curl/8.4.0'],
    ['an unrecognised bot', 'Parkyn-Monitor/1.0 (+https://example.com/status)'],
  ])('answers the unknown device label for %s', (_label: string, input) => {
    expect(describeUserAgent(input)).toBe(UNKNOWN_DEVICE);
  });

  // Une seule partie reconnue : on n'affiche que celle-là, sans séparateur orphelin
  it('shows only the system when the browser is not recognised', () => {
    expect(describeUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Windows');
  });

  it('shows only the browser when the system is not recognised', () => {
    expect(describeUserAgent('Mozilla/5.0 Gecko/20100101 Firefox/125.0')).toBe('Firefox');
  });

  // Le texte vient d'une liste fermée : une entrée hostile ne ressort jamais
  it('answers the unknown device label and never echoes a hostile input', () => {
    const description = describeUserAgent('<img src=x onerror=alert(1)>');

    expect(description).toBe(UNKNOWN_DEVICE);
    expect(description).not.toContain('<');
  });
});
