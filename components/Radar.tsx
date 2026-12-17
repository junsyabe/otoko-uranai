// 5本のゲージを五角形で描く。点線＝素のゲージ、塗り＝今日のゲージ。
export function Radar({
  title,
  names,
  base,
  today,
  max = 120,
  short = {},
}: {
  title: string;
  names: string[];
  base: Record<string, number>;
  today: Record<string, number>;
  max?: number;
  short?: Record<string, string>;
}) {
  const size = 240;
  const c = size / 2;
  const r = 78;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / names.length;
    const k = (Math.max(0, v) / max) * r;
    return [c + Math.cos(a) * k, c + Math.sin(a) * k];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(",")).join(" ");
  const rings = [30, 60, 90, 120];
  return (
    <figure className="radar">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={title}>
        {rings.map((v) => (
          <polygon key={v} points={poly(names.map(() => v))} className="ring" />
        ))}
        {names.map((_, i) => {
          const [x, y] = pt(i, max);
          return <line key={i} x1={c} y1={c} x2={x} y2={y} className="spoke" />;
        })}
        <polygon points={poly(names.map((n) => base[n] ?? 0))} className="base" />
        <polygon points={poly(names.map((n) => today[n] ?? 0))} className="today" />
        {names.map((n, i) => {
          const [x, y] = pt(i, max + 22);
          const d = (today[n] ?? 0) - (base[n] ?? 0);
          return (
            <text key={n} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="label">
              <tspan x={x} dy="-0.5em">{short[n] ?? n}</tspan>
              <tspan x={x} dy="1.2em" className={d > 0 ? "up" : d < 0 ? "down" : "flat"}>
                {today[n] ?? 0}
                {d > 0 ? ` ↑${d}` : d < 0 ? ` ↓${-d}` : ""}
              </tspan>
            </text>
          );
        })}
      </svg>
    </figure>
  );
}
