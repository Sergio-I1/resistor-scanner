// Keeps the saved readings on the phone. Nothing is sent anywhere.
const KEY = 'ohmsnap.saved.v1';
const prefs = () => window.Capacitor?.Plugins?.Preferences;

export async function loadSaved() {
  try {
    const p = prefs();
    const raw = p ? (await p.get({ key: KEY })).value : localStorage.getItem(KEY);
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list.filter(x => Array.isArray(x.bands) && x.bands.length >= 3 && x.bands.length <= 6) : [];
  } catch (e) { return []; }
}
export async function saveAll(list) {
  try {
    const raw = JSON.stringify(list), p = prefs();
    if (p) await p.set({ key: KEY, value: raw }); else localStorage.setItem(KEY, raw);
  } catch (e) { }
}
