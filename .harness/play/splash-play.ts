import { dayInfo } from '../../src/server/core/day';
import BOTS from '../bots.json';
const imgs = Object.values(BOTS as unknown as Record<string, string>);
const day = Number(new URLSearchParams(location.hash.slice(1)).get('day') ?? 1);
window.fetch = async () =>
  new Response(JSON.stringify({ type: 'splash', info: dayInfo(day), entries: 8, posted: false, topImage: imgs[0], winnerImage: null, winnerName: null }), { headers: { 'content-type': 'application/json' } });
await import('../../src/client/splash');
