// Polite JSON fetching for the free Open-Meteo services: two at a time, waits out short limits.
let live = 0, notify = null; const q = []; export const onWait = f => { notify = f; }; const nap = s => new Promise(r => setTimeout(r, s * 1000));
const slot = () => live < 2 ? (live++, Promise.resolve()) : new Promise(r => q.push(r)), done = () => { const n = q.shift(); n ? n() : live--; };
export async function getJSON(url) {
  await slot(); try {
    for (let k = 0; ; k++) {
      const r = await fetch(url), j = await r.json().catch(() => ({ reason: 'bad reply' })); if (r.ok && !j.error) return j; const why = j.reason || String(r.status); if (r.status !== 429) throw new Error('Weather service: ' + why);
      const w = /concurrent/i.test(why) ? 1.5 + 2 * k : +r.headers.get('retry-after') || (/minut/i.test(why) ? 61 : 0); if (k > 3 || !w || w > 70) throw new Error('The free weather service has reached its limit. ' + why); if (w > 5) notify?.(w); await nap(w + Math.random());
    }
  } finally { done(); }
}
