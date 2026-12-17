"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  type Config, type DailyAnswer, type DailyResult, type Profile,
  fallbackKotoba, findRank, findType, pickDaily, scoreDaily, scoreProfile,
} from "@/lib/engine";
import * as store from "@/lib/store";
import { Radar } from "@/components/Radar";

type Stage = "loading" | "intro" | "shindan" | "typeReveal" | "today" | "result";

export default function Home() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [date, setDate] = useState("");
  const [stage, setStage] = useState<Stage>("loading");
  const [result, setResult] = useState<DailyResult | null>(null);

  useEffect(() => {
    const c = store.getConfig();
    const d = store.currentDate(c);
    const p = store.getProfile();
    const r = store.getDaily(d);
    setCfg(c);
    setDate(d);
    setProfile(p);
    setResult(r);
    setStage(!p ? "intro" : r ? "result" : "today");
  }, []);

  if (!cfg || stage === "loading") return <main className="wrap"><p className="muted">…</p></main>;

  return (
    <main className="wrap">
      <header className="masthead">
        <div className="kan">漢</div>
        <div>
          <h1>{cfg.ui.title}</h1>
          <p className="muted small">{cfg.ui.subtitle}</p>
        </div>
        <Link href="/lab" className="lablink">ラボ</Link>
      </header>
      {store.hasOverride() && <p className="banner">ラボで書き換えた設定で動いています</p>}
      {store.getDateOverride() && <p className="banner">日付を {date} に固定中</p>}

      {stage === "intro" && (
        <section className="card center">
          <p className="lead">{cfg.ui.intro}</p>
          <p>{cfg.ui.shindan_lead}</p>
          <button className="primary" onClick={() => setStage("shindan")}>はじめる</button>
        </section>
      )}

      {stage === "shindan" && (
        <Shindan
          cfg={cfg}
          onDone={(answers) => {
            const p = scoreProfile(cfg, answers);
            store.setProfile(p);
            setProfile(p);
            setStage("typeReveal");
          }}
        />
      )}

      {stage === "typeReveal" && profile && (
        <section className="card center">
          <p className="muted">お前の男タイプは</p>
          <TypeBlock cfg={cfg} code={profile.typeCode} big />
          <p className="muted small">このタイプは変わらない。強い弱いは、毎日の占いで決まる。</p>
          <button className="primary" onClick={() => setStage("today")}>今日の占いへ</button>
        </section>
      )}

      {stage === "today" && profile && (
        <Today
          cfg={cfg}
          date={date}
          onDone={(answers) => {
            const r = scoreDaily(cfg, profile, date, answers);
            store.setDaily(r);
            setResult(r);
            setStage("result");
          }}
        />
      )}

      {stage === "result" && profile && result && <ResultCard cfg={cfg} profile={profile} result={result} />}
    </main>
  );
}

// ---------- 初回15問 ----------
function Shindan({ cfg, onDone }: { cfg: Config; onDone: (a: Record<string, number>) => void }) {
  const qs = cfg.fixed_questions;
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const q = qs[i];
  const choose = (k: number) => {
    const next = { ...answers, [q.id]: k };
    setAnswers(next);
    if (i + 1 < qs.length) setI(i + 1);
    else onDone(next);
  };
  return (
    <section className="card">
      <Progress n={i} total={qs.length} label="性格診断" />
      <h2 className="q">{q.text}</h2>
      <div className="choices">
        {q.options.map((o, k) => (
          <button key={k} className="choice" onClick={() => choose(k)}>{o.label}</button>
        ))}
      </div>
      {i > 0 && <button className="ghost" onClick={() => setI(i - 1)}>← ひとつ戻る</button>}
    </section>
  );
}

// ---------- 毎日の5問 ----------
function Today({ cfg, date, onDone }: { cfg: Config; date: string; onDone: (a: DailyAnswer[]) => void }) {
  const items = useMemo(() => pickDaily(cfg, date), [cfg, date]);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<DailyAnswer[]>([]);
  const it = items[i];
  const opts = it.kanFirst ? [[it.q.kan, true], [it.q.other, false]] : [[it.q.other, false], [it.q.kan, true]];
  const choose = (label: string, isKan: boolean) => {
    const a: DailyAnswer = { qid: it.q.id, gauge: it.q.gauge, text: it.q.text, chosen: label, isKan, src: it.q.src };
    const next = [...answers.slice(0, i), a];
    setAnswers(next);
    if (i + 1 < items.length) setI(i + 1);
    else onDone(next);
  };
  return (
    <section className="card">
      <Progress n={i} total={items.length} label={`今日のお題 ${date}`} />
      {i === 0 && <p className="muted small">{cfg.ui.today_lead}</p>}
      <h2 className="q">{it.q.text}</h2>
      <div className="choices">
        {opts.map(([label, isKan]) => (
          <button key={String(label)} className="choice" onClick={() => choose(label as string, isKan as boolean)}>
            {label as string}
          </button>
        ))}
      </div>
      {i > 0 && <button className="ghost" onClick={() => setI(i - 1)}>← ひとつ戻る</button>}
    </section>
  );
}

function Progress({ n, total, label }: { n: number; total: number; label: string }) {
  return (
    <div className="progress">
      <span className="muted small">{label}</span>
      <span className="muted small">{n + 1} / {total}</span>
      <div className="bar"><div style={{ width: `${((n + 1) / total) * 100}%` }} /></div>
    </div>
  );
}

function TypeBlock({ cfg, code, big }: { cfg: Config; code: string; big?: boolean }) {
  const t = findType(cfg, code);
  return (
    <div className={big ? "type big" : "type"}>
      <div className="code">{t.code}</div>
      <div className="tname">{t.name}</div>
      {t.line && <p className="tline">{t.line}</p>}
    </div>
  );
}

// ---------- 結果カード ----------
function ResultCard({ cfg, profile, result }: { cfg: Config; profile: Profile; result: DailyResult }) {
  const rank = findRank(cfg, result.rankId);
  const groups = Object.entries(cfg.gauges);
  return (
    <section className="result">
      <div className="card">
        <p className="muted small">男タイプ</p>
        <TypeBlock cfg={cfg} code={profile.typeCode} />
      </div>
      <div className="card rank">
        <p className="muted small">今日の漢ランク　{result.date}</p>
        <div className="rname">{rank.name}</div>
        <p className="rline">{rank.line}</p>
        <p className="muted small">今日の漢度 {result.kando}</p>
      </div>
      <div className="card radars">
        {groups.map(([k, names]) => (
          <Radar
            key={k}
            title={cfg.ui.meter_labels?.[k] ?? k}
            names={names}
            base={profile.base}
            today={result.today}
            short={cfg.ui.gauge_short}
          />
        ))}
        <p className="muted small legend">点線＝素のゲージ　塗り＝今日</p>
      </div>
      <Kotoba cfg={cfg} profile={profile} result={result} />
      <details className="card answers">
        <summary>今日の答え</summary>
        <ol>
          {result.answers.map((a) => (
            <li key={a.qid}>
              {a.text} → <b>{a.chosen}</b> <span className={a.isKan ? "up" : "down"}>{a.isKan ? "漢" : "—"}</span>
              <span className="muted small">（{a.gauge}）</span>
            </li>
          ))}
        </ol>
      </details>
      <p className="center muted small">また明日。</p>
    </section>
  );
}

function Kotoba({ cfg, profile, result }: { cfg: Config; profile: Profile; result: DailyResult }) {
  const [k, setK] = useState<store.KotobaRecord | null>(() => store.getKotoba(result.date));
  useEffect(() => {
    if (k) return;
    const t = findType(cfg, profile.typeCode);
    const rank = findRank(cfg, result.rankId);
    const gauges = Object.fromEntries(
      Object.keys(result.today).map((g) => [g, { value: result.today[g], delta: result.delta[g] ?? 0 }]),
    );
    fetch("/api/kotoba", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        typeCode: t.code, typeName: t.name, rankName: rank.name, kando: result.kando,
        gaugeGroups: cfg.gauges, gauges, answers: result.answers,
      }),
    })
      .then((r) => r.json())
      .catch(() => ({ source: "error", note: "通信エラー" }))
      .then((res) => {
        const rec: store.KotobaRecord =
          res.source === "claude"
            ? { text: res.text, source: "claude", used_eps: res.used_eps, model: res.model }
            : { text: fallbackKotoba(cfg, result).text, source: "fallback", note: res.note ?? "APIキー未設定" };
        store.setKotoba(result.date, rec);
        setK(rec);
      });
  }, [k, cfg, profile, result]);
  return (
    <div className="card kotoba">
      <p className="muted small">{cfg.ui.kotoba_title}</p>
      {k ? <p className="ktext">{k.text}</p> : <p className="muted">ジュンが考えています…</p>}
      {k && <p className="muted tiny">{k.source === "claude" ? `生成：${k.model}` : `予備の一言（${k.note}）`}</p>}
    </div>
  );
}
