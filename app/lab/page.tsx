"use client";
// 試行錯誤ラボ：設定の書き換え、日付の固定、シミュレーション、今日の言葉のテスト。
// ここでの書き換えはこのブラウザの中だけ。良ければ「JSONを書き出す」で data/kan_uranai.json に反映する。
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { type Config, allGauges, downAmount, fallbackKotoba, findRank, findType, pickDaily, simulate, upAmount } from "@/lib/engine";
import * as store from "@/lib/store";

const SECTIONS: [string, string][] = [
  ["fixed_questions", "初回の15問"],
  ["daily_questions", "毎日のお題"],
  ["types", "男タイプ"],
  ["axes", "4つの軸"],
  ["ranks", "漢ランク"],
  ["gauges", "ゲージ"],
  ["daily_copy", "予備の一言"],
  ["params", "点数の数字"],
  ["ui", "画面の文言"],
];

export default function Lab() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => setCfg(store.getConfig()), [tick]);
  const refresh = () => setTick((t) => t + 1);
  if (!cfg) return null;
  return (
    <main className="wrap lab">
      <header className="masthead">
        <div className="kan">験</div>
        <div>
          <h1>試行錯誤ラボ</h1>
          <p className="muted small">ここでの変更はこのブラウザだけに効く。設定 {cfg.version}{store.hasOverride() ? "（書き換え中）" : ""}</p>
        </div>
        <Link href="/" className="lablink">占いへ</Link>
      </header>
      <Checks cfg={cfg} />
      <PlayControls cfg={cfg} onChange={refresh} />
      <Editor cfg={cfg} onChange={refresh} />
      <Sim cfg={cfg} />
      <DailyPreview cfg={cfg} />
      <KotobaTest cfg={cfg} />
    </main>
  );
}

// ---------- 設定の整合チェック ----------
function Checks({ cfg }: { cfg: Config }) {
  const issues = useMemo(() => {
    const out: string[] = [];
    const gauges = allGauges(cfg);
    const codes = new Set(cfg.types.map((t) => t.code));
    const combos = cfg.axes.reduce<string[]>((acc, a) => acc.flatMap((p) => a.poles.map((x) => p + x.k)), [""]);
    combos.filter((c) => !codes.has(c)).forEach((c) => out.push(`タイプ ${c} の名前がない`));
    for (const a of cfg.axes) {
      const n = cfg.fixed_questions.filter((q) => q.axis === a.id).length;
      if (n % 2 === 0) out.push(`軸「${a.name}」の問いが${n}問（偶数だと引き分けが出る）`);
    }
    const cnt: Record<string, number> = Object.fromEntries(gauges.map((g) => [g, 0]));
    cfg.fixed_questions.forEach((q) => q.options.forEach((o) => {
      if (!(o.gauge in cnt)) out.push(`${q.id} のゲージ「${o.gauge}」が一覧にない`);
      else cnt[o.gauge]++;
    }));
    const vals = Object.values(cnt);
    if (Math.min(...vals) !== Math.max(...vals)) out.push(`初回の選択肢のゲージ配分が不均等：${Object.entries(cnt).map(([g, n]) => `${g}${n}`).join(" ")}`);
    gauges.forEach((g) => {
      if (!cfg.daily_questions.some((q) => q.gauge === g)) out.push(`ゲージ「${g}」の毎日のお題がない`);
    });
    cfg.daily_questions.filter((q) => !gauges.includes(q.gauge)).forEach((q) => out.push(`${q.id} のゲージ「${q.gauge}」が一覧にない`));
    const ids = cfg.daily_questions.map((q) => q.id);
    ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => out.push(`お題ID ${id} が重複`));
    return out;
  }, [cfg]);
  return (
    <section className="card">
      <h2>設定チェック</h2>
      {issues.length ? <ul className="warn">{issues.map((s) => <li key={s}>{s}</li>)}</ul> : <p>問題なし</p>}
      <p className="muted small">
        お題 {cfg.daily_questions.length}問／初回 {cfg.fixed_questions.length}問／タイプ {cfg.types.length}／ランク {cfg.ranks.length}
      </p>
    </section>
  );
}

// ---------- 遊び方の操作（日付・やり直し） ----------
function PlayControls({ cfg, onChange }: { cfg: Config; onChange: () => void }) {
  const [d, setD] = useState(store.getDateOverride() ?? "");
  const date = store.currentDate(cfg);
  const profile = store.getProfile();
  return (
    <section className="card">
      <h2>自分で試す</h2>
      <p>今の日付：<b>{date}</b>{store.getDateOverride() ? "（固定中）" : ""}　タイプ：<b>{profile ? `${profile.typeCode} ${findType(cfg, profile.typeCode).name}` : "未診断"}</b></p>
      <div className="row">
        <input type="date" value={d} onChange={(e) => setD(e.target.value)} />
        <button onClick={() => { store.setDateOverride(d || null); onChange(); }}>この日付にする</button>
        <button onClick={() => { setD(""); store.setDateOverride(null); onChange(); }}>今日に戻す</button>
      </div>
      <div className="row">
        <button onClick={() => { store.clearDaily(date); onChange(); }}>今日の占いをやり直す</button>
        <button onClick={() => { store.clearProfile(); store.clearDaily(date); onChange(); }}>性格診断からやり直す</button>
        <button className="danger" onClick={() => { if (confirm("保存した結果と書き換えた設定を全部消します")) { store.clearAll(); onChange(); } }}>全部消す</button>
      </div>
      {profile && (
        <p className="muted small">素のゲージ：{Object.entries(profile.base).map(([g, v]) => `${g} ${v}`).join("／")}</p>
      )}
    </section>
  );
}

// ---------- 設定エディタ ----------
function Editor({ cfg, onChange }: { cfg: Config; onChange: () => void }) {
  const [sec, setSec] = useState(SECTIONS[0][0]);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { setText(JSON.stringify(cfg[sec], null, 2)); setMsg(""); }, [sec, cfg]);
  const save = () => {
    try {
      const v = JSON.parse(text);
      store.setOverride({ ...cfg, [sec]: v });
      setMsg("保存した。占い画面に反映される（今日の結果をやり直すと新しい設定で計算）");
      onChange();
    } catch (e) {
      setMsg(`JSONの形がおかしい：${(e as Error).message}`);
    }
  };
  const download = () => {
    const blob = new Blob([JSON.stringify(cfg, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "kan_uranai.json";
    a.click();
  };
  const upload = (f: File) => f.text().then((t) => {
    try { store.setOverride(JSON.parse(t)); setMsg("読み込んだ"); onChange(); } catch { setMsg("読み込めないJSON"); }
  });
  return (
    <section className="card">
      <h2>設定を書き換える</h2>
      <div className="tabs">
        {SECTIONS.map(([k, label]) => (
          <button key={k} className={k === sec ? "on" : ""} onClick={() => setSec(k)}>{label}</button>
        ))}
      </div>
      {sec === "params" && <ParamsHelp cfg={cfg} />}
      <textarea className="code" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      <div className="row">
        <button className="primary" onClick={save}>保存して試す</button>
        <button onClick={download}>JSONを書き出す</button>
        <label className="filebtn">JSONを読み込む<input type="file" accept=".json" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
        <button onClick={() => { store.clearOverride(); setMsg("元の設定に戻した"); onChange(); }}>元に戻す</button>
      </div>
      {msg && <p className="small">{msg}</p>}
    </section>
  );
}

function ParamsHelp({ cfg }: { cfg: Config }) {
  const p = cfg.params;
  const bases = [20, 40, 60, 80].map((b) => `${b}→+${upAmount(p, b)}/−${downAmount(p, b)}`).join("　");
  return (
    <p className="muted small">
      素のゲージ＝base_start＋base_step×点数。漢側で +round(up.a＋up.b×(100−素)/up.div)、逆で −round(down.a＋down.b×素/down.div)。
      今の値だと {bases}。ランクの境目は「漢ランク」の min、隠しランクは all_between。
    </p>
  );
}

// ---------- シミュレーション ----------
function Sim({ cfg }: { cfg: Config }) {
  const [n, setN] = useState(20000);
  const [rate, setRate] = useState(50);
  const [res, setRes] = useState<ReturnType<typeof simulate> | null>(null);
  return (
    <section className="card">
      <h2>ランクの出方を試算する</h2>
      <div className="row">
        <label>人数 <input type="number" value={n} onChange={(e) => setN(+e.target.value)} /></label>
        <label>漢側を選ぶ割合 <input type="number" value={rate} onChange={(e) => setRate(+e.target.value)} />%</label>
        <button className="primary" onClick={() => setRes(simulate(cfg, n, rate / 100))}>回す</button>
      </div>
      {res && (
        <>
          <table>
            <thead><tr><th>ランク</th><th>境目</th><th>割合</th><th /></tr></thead>
            <tbody>
              {cfg.ranks.map((r) => {
                const pct = ((res.rankCount[r.id] ?? 0) / res.n) * 100;
                return (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td className="muted small">{r.all_between ? `全部${r.all_between[0]}〜${r.all_between[1]}` : r.min ?? "それ未満"}</td>
                    <td>{pct.toFixed(1)}%</td>
                    <td><div className="hbar" style={{ width: `${pct * 2}px` }} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted small">平均の漢度 {res.avgKando.toFixed(1)}　タイプの出方 {Math.min(...Object.values(res.typeCount).map((v) => (v / res.n) * 100)).toFixed(1)}〜{Math.max(...Object.values(res.typeCount).map((v) => (v / res.n) * 100)).toFixed(1)}%</p>
        </>
      )}
    </section>
  );
}

// ---------- 日替わりのお題の確認 ----------
function DailyPreview({ cfg }: { cfg: Config }) {
  const [d, setD] = useState(store.currentDate(cfg));
  const items = useMemo(() => pickDaily(cfg, d), [cfg, d]);
  return (
    <section className="card">
      <h2>日替わりのお題を見る</h2>
      <input type="date" value={d} onChange={(e) => setD(e.target.value)} />
      <ol>
        {items.map(({ q }) => (
          <li key={q.id}>
            <span className="muted small">{q.id}・{q.gauge}</span> {q.text}　<b>漢：{q.kan}</b>／{q.other}
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------- 今日の言葉のテスト ----------
function KotobaTest({ cfg }: { cfg: Config }) {
  const [status, setStatus] = useState<{ enabled: boolean; model: string } | null>(null);
  const [out, setOut] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/kotoba").then((r) => r.json()).then(setStatus).catch(() => setStatus(null)); }, []);
  const date = store.currentDate(cfg);
  const profile = store.getProfile();
  const result = store.getDaily(date);
  const run = async () => {
    if (!profile || !result) return;
    setBusy(true);
    const t = findType(cfg, profile.typeCode);
    const rank = findRank(cfg, result.rankId);
    const gauges = Object.fromEntries(Object.keys(result.today).map((g) => [g, { value: result.today[g], delta: result.delta[g] ?? 0 }]));
    const res = await fetch("/api/kotoba", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ typeCode: t.code, typeName: t.name, rankName: rank.name, kando: result.kando, gaugeGroups: cfg.gauges, gauges, answers: result.answers, debug: true }),
    }).then((r) => r.json());
    setOut({ ...res, fallback: fallbackKotoba(cfg, result).text });
    if (res.source === "claude") store.setKotoba(date, { text: res.text, source: "claude", used_eps: res.used_eps, model: res.model });
    setBusy(false);
  };
  return (
    <section className="card">
      <h2>今日の言葉を試す</h2>
      <p>
        Claude：{status ? (status.enabled ? <b className="up">オン（{status.model}）</b> : <b>オフ（APIキー未設定。予備の一言で動く）</b>) : "確認中"}
      </p>
      {!result ? (
        <p className="muted small">先に今日の占いを1回やると、その結果で試せる。</p>
      ) : (
        <button className="primary" disabled={busy} onClick={run}>{busy ? "生成中…" : "今日の結果でもう一度生成"}</button>
      )}
      {out && (
        <div className="small">
          {out.source === "claude" && <p className="ktext">{out.text}<br /><span className="muted tiny">使った回：{(out.used_eps ?? []).join(", ")}　入力 {out.usage?.input_tokens} / キャッシュ読 {out.usage?.cache_read_input_tokens} / 出力 {out.usage?.output_tokens}</span></p>}
          {out.source !== "claude" && <p>生成なし（{out.note ?? "APIキー未設定"}）。予備：{out.fallback}</p>}
          <details><summary>送った材料（ユーザーメッセージ）</summary><pre>{out.prompt}</pre></details>
        </div>
      )}
    </section>
  );
}
