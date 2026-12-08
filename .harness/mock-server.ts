const store = new Map<string, any>();
export const context: any = { postId: 't3_test', subredditName: 'TPOdaily', postData: { day: 1 } };
let currentUser: string | null = 'tester';
export const setUser = (u: string | null) => { currentUser = u; };
const comments = new Map<string, { score: number; author: string }>();
export const setScore = (id: string, score: number) => { const c = comments.get(id); if (c) c.score = score; else comments.set(id, { score, author: '' }); };
export const allComments = () => [...comments.keys()];
let cid = 0;
export const media = { upload: async (o: any) => ({ mediaId: 'm' + (++cid), mediaUrl: o.url }) };
export const reddit = {
  getCommentById: async (id: string) => ({ id, score: comments.get(id)?.score ?? 1, removed: false, spam: false }),
  getCurrentUsername: async () => currentUser,
  getCurrentUser: async () => (currentUser ? { username: currentUser, getModPermissionsForSubreddit: async () => (currentUser === 'mod' || currentUser === 'tester' ? ['all'] : []) } : undefined),
  submitComment: async (o: any) => { const id = 't1_c' + (++cid); comments.set(id, { score: 1, author: currentUser ?? '' }); console.log('COMMENT', o.runAs ?? 'APP', (o.text ?? JSON.stringify(o.richtext?.build ? o.richtext.build() : (o.richtext ?? ''))).slice(0, 200)); return { id, authorName: o.runAs === 'USER' ? (currentUser ?? undefined) : 'fitcheck-daily', distinguish: async (sticky?: boolean) => { console.log('PIN', id, sticky); }, permalink: `/r/FitCheck/comments/abc/x/${id.slice(3)}/` }; },
  setUserFlair: async (o: any) => { console.log('FLAIR', JSON.stringify(o)); },
  getSnoovatarUrl: async (_u: string) => undefined,
  subscribeToCurrentSubreddit: async () => { console.log('SUBSCRIBE', currentUser); },
  submitCustomPost: async (o: any) => { console.log('POST', JSON.stringify(o)); return { id: 't3_new' }; },
};
const h = (k: string) => { if (!store.has(k)) store.set(k, new Map()); return store.get(k); };
export const redis = {
  get: async (k: string) => store.get(k),
  set: async (k: string, v: string) => { store.set(k, v); return 'OK'; },
  del: async (...ks: string[]) => { for (const x of ks) store.delete(x); return ks.length; },
  hGetAll: async (k: string) => Object.fromEntries(h(k)),
  hGet: async (k: string, f: string) => h(k).get(f),
  hLen: async (k: string) => h(k).size,
  hSet: async (k: string, o: Record<string, string>) => { for (const [a, b] of Object.entries(o)) h(k).set(a, b); return 1; },
  hDel: async (k: string, f: string[]) => { for (const x of f) h(k).delete(x); return f.length; },
  hMGet: async (k: string, f: string[]) => f.map((x) => h(k).get(x) ?? null),
  zRem: async (k: string, m: string[]) => { for (const x of m) h(k).delete(x); return m.length; },
  hSetNX: async (k: string, f: string, v: string) => { if (h(k).has(f)) return 0; h(k).set(f, v); return 1; },
  hIncrBy: async (k: string, f: string, n: number) => { const v = Number(h(k).get(f) ?? 0) + n; h(k).set(f, String(v)); return v; },
  zAdd: async (k: string, ...m: { member: string; score: number }[]) => { for (const x of m) h(k).set(x.member, x.score); return m.length; },
  zIncrBy: async (k: string, mem: string, n: number) => { const v = (h(k).get(mem) ?? 0) + n; h(k).set(mem, v); return v; },
  zScore: async (k: string, mem: string) => h(k).get(mem),
  zCard: async (k: string) => h(k).size,
  zRank: async (k: string, mem: string) => { const a = [...h(k).entries()].sort((x: any, y: any) => x[1] - y[1]); const i = a.findIndex((e: any) => e[0] === mem); return i < 0 ? undefined : i; },
  zRange: async (k: string, s: number, e: number, o: any) => { let a = [...h(k).entries()].sort((x: any, y: any) => x[1] - y[1]); if (o?.reverse) a.reverse(); return a.slice(s, e < 0 ? a.length + e + 1 : e + 1).map(([member, score]: any) => ({ member, score })); },
};
export const createServer = undefined;
export const getServerPort = () => 0;

export const scheduler = { listJobs: async () => [], runJob: async (o: any) => { console.log('RUNJOB', JSON.stringify(o)); return 'job1'; } };
