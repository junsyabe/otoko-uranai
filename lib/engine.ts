// 漢占いの計算エンジン。画面から切り離した純粋な関数だけを置く。
// 点数の仕組みを変えたいときは、まず data/kan_uranai.json の params を触り、
// それで足りなければこのファイルを直す。

export type Pole = string;

export interface Option { label: string; pole: Pole | null; gauge: string }
export interface FixedQuestion { id: string; axis: string | null; text: string; options: Option[]; src?: string }
export interface DailyQuestion { id: string; gauge: string; text: string; kan: string; other: string; src?: string }
export interface Axis { id: string; name: string; poles: { k: string; desc: string }[] }
export interface KanType { code: string; name: string; line: string; src?: string }
export interface Rank { id: string; name: string; old?: string; line: string; min?: number | null; all_between?: [number, number] }
export interface Params {
  base_start: number; base_step: number; daily_count: number;
  up: { a: number; b: number; div: number };
  down: { a: number; b: number; div: number };
  clamp: [number, number];
  shuffle_daily_options: boolean;
  day_starts_hour: number;
}
export interface Config {
  version: string;
  params: Params;
  gauges: Record<string, string[]>; // { まじめ: [...5], バカ: [...5] }
  axes: Axis[];
  types: KanType[];
  fixed_questions: FixedQuestion[];
  daily_questions: DailyQuestion[];
  ranks: Rank[];
  daily_copy: Record<string, Record<string, string>>;
  ui: Record<string, any>;
  [k: string]: any;
}

export interface Profile {
  answers: Record<string, number>; // 初回の問いID → 選んだ選択肢の番号
  typeCode: string;
  base: Record<string, number>;
  createdAt: string;
  configVersion: string;
}

export interface DailyItem { q: DailyQuestion; kanFirst: boolean }
export interface DailyAnswer { qid: string; gauge: string; text: string; chosen: string; isKan: boolean; src?: string }
export interface DailyResult {
  date: string;
  answers: DailyAnswer[];
  today: Record<string, number>;
  delta: Record<string, number>;
  kando: number;
  rankId: string;
}

export const allGauges = (c: Config) => Object.values(c.gauges).flat();

// ---------- 初回診断 ----------

export function scoreProfile(c: Config, answers: Record<string, number>): Profile {
  const counts: Record<string, number> = Object.fromEntries(allGauges(c).map((g) => [g, 0]));
  const poleCounts: Record<string, number> = {};
  for (const q of c.fixed_questions) {
    const i = answers[q.id];
    if (i === undefined) continue;
    const o = q.options[i];
    if (o.gauge in counts) counts[o.gauge] += 1;
    if (o.pole) poleCounts[o.pole] = (poleCounts[o.pole] ?? 0) + 1;
  }
  // 各軸、多く選ばれた側。同数なら1つ目の極（軸あたり奇数問にしておけば起きない）
  const typeCode = c.axes
    .map((a) => {
      const [p, q] = a.poles;
      return (poleCounts[q.k] ?? 0) > (poleCounts[p.k] ?? 0) ? q.k : p.k;
    })
    .join("");
  const base = Object.fromEntries(
    Object.entries(counts).map(([g, n]) => [g, c.params.base_start + c.params.base_step * n]),
  );
  return { answers, typeCode, base, createdAt: new Date().toISOString(), configVersion: c.version };
}

export const findType = (c: Config, code: string) =>
  c.types.find((t) => t.code === code) ?? { code, name: "（未定義のタイプ）", line: "" };

// ---------- 日付と日替わりのお題 ----------

// 朝4時（params.day_starts_hour）までは前の日扱い
export function todayKey(c: Config, now = new Date()): string {
  const d = new Date(now.getTime() - c.params.day_starts_hour * 3600_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// 文字列から決まる乱数。同じ日付なら全員同じ並びになる
function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickDaily(c: Config, date: string): DailyItem[] {
  const rnd = seeded(`kan-${c.version}-${date}`);
  const gauges = shuffle(allGauges(c), rnd).slice(0, c.params.daily_count);
  return gauges.map((g) => {
    const pool = c.daily_questions.filter((q) => q.gauge === g);
    const q = pool[Math.floor(rnd() * pool.length)];
    const kanFirst = c.params.shuffle_daily_options ? rnd() < 0.5 : true;
    return { q, kanFirst };
  }).filter((x) => x.q);
}

// ---------- 今日の計算 ----------

// 偶数丸め（草案の表 20→−8、60→−12 と合わせるため）
function roundHalfEven(x: number) {
  const f = Math.floor(x);
  const d = x - f;
  if (Math.abs(d - 0.5) > 1e-9) return Math.round(x);
  return f % 2 === 0 ? f : f + 1;
}

export function upAmount(p: Params, base: number) {
  return roundHalfEven(p.up.a + (p.up.b * (100 - base)) / p.up.div);
}
export function downAmount(p: Params, base: number) {
  return roundHalfEven(p.down.a + (p.down.b * base) / p.down.div);
}

export function scoreDaily(c: Config, profile: Profile, date: string, answers: DailyAnswer[]): DailyResult {
  const p = c.params;
  const today: Record<string, number> = { ...profile.base };
  const delta: Record<string, number> = Object.fromEntries(allGauges(c).map((g) => [g, 0]));
  for (const a of answers) {
    const b = profile.base[a.gauge] ?? 50;
    const d = a.isKan ? upAmount(p, b) : -downAmount(p, b);
    delta[a.gauge] += d;
    today[a.gauge] = Math.min(p.clamp[1], Math.max(p.clamp[0], b + delta[a.gauge]));
  }
  const vals = allGauges(c).map((g) => today[g] ?? 0);
  const kando = Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10;
  return { date, answers, today, delta, kando, rankId: decideRank(c, today, kando).id };
}

export function decideRank(c: Config, today: Record<string, number>, kando: number): Rank {
  const vals = allGauges(c).map((g) => today[g] ?? 0);
  // 隠しランク（all_between を持つもの）を先に見る
  for (const r of c.ranks) {
    if (r.all_between && vals.every((v) => v >= r.all_between![0] && v <= r.all_between![1])) return r;
  }
  const normal = c.ranks
    .filter((r) => !r.all_between)
    .sort((a, b) => (b.min ?? -Infinity) - (a.min ?? -Infinity));
  return normal.find((r) => r.min === null || r.min === undefined || kando >= r.min) ?? normal[normal.length - 1];
}

export const findRank = (c: Config, id: string) => c.ranks.find((r) => r.id === id) ?? c.ranks[0];

// ---------- 予備の一言（APIキーがないとき・生成に失敗したとき） ----------

export function fallbackKotoba(c: Config, r: DailyResult): { text: string; gauge?: string } {
  const copy = c.daily_copy[r.rankId];
  if (!copy) return { text: findRank(c, r.rankId).line };
  const keys = Object.keys(copy);
  // 今日聞かれたゲージのうち一番大きく動いたもの、なければ今日一番高いもの
  const asked = keys.filter((g) => r.delta[g]);
  const g = (asked.length ? asked.sort((a, b) => Math.abs(r.delta[b]) - Math.abs(r.delta[a])) : keys.sort((a, b) => (r.today[b] ?? 0) - (r.today[a] ?? 0)))[0];
  return { text: copy[g], gauge: g };
}

// ---------- シミュレーション（ラボ用） ----------

export function simulate(c: Config, n: number, kanRate: number) {
  const rankCount: Record<string, number> = {};
  const typeCount: Record<string, number> = {};
  let kandoSum = 0;
  const date = "sim";
  for (let i = 0; i < n; i++) {
    const ans: Record<string, number> = {};
    for (const q of c.fixed_questions) ans[q.id] = Math.random() < 0.5 ? 0 : 1;
    const prof = scoreProfile(c, ans);
    typeCount[prof.typeCode] = (typeCount[prof.typeCode] ?? 0) + 1;
    const gauges = shuffle(allGauges(c), Math.random).slice(0, c.params.daily_count);
    const answers: DailyAnswer[] = gauges.map((g) => ({ qid: "", gauge: g, text: "", chosen: "", isKan: Math.random() < kanRate }));
    const r = scoreDaily(c, prof, date, answers);
    rankCount[r.rankId] = (rankCount[r.rankId] ?? 0) + 1;
    kandoSum += r.kando;
  }
  return { rankCount, typeCount, avgKando: kandoSum / n, n };
}
