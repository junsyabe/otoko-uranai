// 今日の言葉：ジュンの脳みそ（発言メモ＋思想）を通して生成する。
// ANTHROPIC_API_KEY が無いときは {source:"none"} を返し、画面側が予備の一言を出す。
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import corpus from "@/data/jun_brain_corpus.json";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = process.env.KAN_MODEL || "claude-opus-5-5";
const EFFORT = (process.env.KAN_EFFORT || "medium") as "low" | "medium" | "high";

const dataPath = (...p: string[]) => path.join(process.cwd(), "data", ...p);
const readText = (...p: string[]) => {
  try {
    return fs.readFileSync(dataPath(...p), "utf8");
  } catch {
    return "";
  }
};

type Statement = { ep: number; text: string };
const statements = corpus as Statement[];

// 毎回同じ中身にする（キャッシュが効くように、日付やランダム要素は入れない）
let systemCache: string | null = null;
function systemPrompt() {
  if (systemCache && process.env.NODE_ENV === "production") return systemCache;
  const philosophy = readText("jun_philosophy.md").trim();
  const body = statements.map((s) => `#${s.ep} ${s.text}`).join("\n");
  systemCache = readText("prompt", "system.md")
    .replace("{{philosophy}}", philosophy)
    .replace("{{statements}}", body);
  return systemCache;
}

interface Payload {
  typeCode: string;
  typeName: string;
  rankName: string;
  kando: number;
  gaugeGroups: Record<string, string[]>;
  gauges: Record<string, { value: number; delta: number }>;
  answers: { text: string; chosen: string; isKan: boolean; src?: string }[];
  debug?: boolean;
}

function epsOf(src?: string) {
  return (src || "").match(/\d+/g)?.map(Number) ?? [];
}

function userPrompt(p: Payload) {
  const g = (name: string) => {
    const v = p.gauges[name];
    if (!v) return `${name} ?`;
    const s = v.delta > 0 ? `↑${v.delta}` : v.delta < 0 ? `↓${-v.delta}` : "そのまま";
    return `${name} ${v.value}（${s}）`;
  };
  const groups = Object.values(p.gaugeGroups);
  const answers = p.answers
    .map((a, i) => `${i + 1}. ${a.text} → ${a.chosen}（${a.isKan ? "漢側" : "漢側じゃない方"}）`)
    .join("\n");
  const eps = [...new Set(p.answers.flatMap((a) => epsOf(a.src)))];
  // 元ネタ回ごとに最大8本
  const related = eps
    .flatMap((ep) => statements.filter((s) => s.ep === ep).slice(0, 8))
    .map((s) => `#${s.ep} ${s.text}`)
    .join("\n");
  return readText("prompt", "user.md")
    .replace("{{type_code}}", p.typeCode)
    .replace("{{type_name}}", p.typeName)
    .replace("{{rank_name}}", p.rankName)
    .replace("{{kando}}", String(p.kando))
    .replace("{{gauges_majime}}", (groups[0] ?? []).map(g).join("／"))
    .replace("{{gauges_baka}}", (groups[1] ?? []).map(g).join("／"))
    .replace("{{answers}}", answers)
    .replace("{{related}}", related || "（なし）");
}

export async function GET() {
  return Response.json({ enabled: !!process.env.ANTHROPIC_API_KEY, model: MODEL });
}

export async function POST(req: Request) {
  const p = (await req.json()) as Payload;
  const user = userPrompt(p);
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ source: "none", ...(p.debug ? { prompt: user } : {}) });
  }
  const client = new Anthropic();
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: EFFORT },
      system: [{ type: "text", text: systemPrompt(), cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    });
    if (res.stop_reason === "refusal") throw new Error("refusal");
    const raw = res.content
      .filter((b: any) => b.type === "text")
      .map((b: any) => b.text)
      .join("")
      .trim();
    const m = raw.match(/\{[\s\S]*\}/);
    const parsed = m ? JSON.parse(m[0]) : { text: raw };
    if (!parsed.text) throw new Error("empty");
    return Response.json({
      source: "claude",
      text: String(parsed.text),
      used_eps: parsed.used_eps ?? [],
      model: res.model,
      usage: res.usage,
      ...(p.debug ? { prompt: user } : {}),
    });
  } catch (e) {
    let note = "生成に失敗";
    if (e instanceof Anthropic.AuthenticationError) note = "APIキーが無効";
    else if (e instanceof Anthropic.RateLimitError) note = "混雑（レート制限）";
    else if (e instanceof Anthropic.APIError) note = `APIエラー ${e.status ?? ""}`;
    else if (e instanceof Error) note = e.message;
    console.error("kotoba error", e);
    return Response.json({ source: "error", note, ...(p.debug ? { prompt: user } : {}) });
  }
}
