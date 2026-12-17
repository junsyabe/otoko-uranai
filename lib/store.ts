"use client";
// ブラウザ側の保存（localStorage）。サーバーやDBはまだ使わない。
import defaultConfig from "@/data/kan_uranai.json";
import type { Config, DailyResult, Profile } from "./engine";
import { todayKey } from "./engine";

const K = {
  override: "kan.config.override",
  profile: "kan.profile",
  daily: (d: string) => `kan.daily.${d}`,
  kotoba: (d: string) => `kan.kotoba.${d}`,
  date: "kan.dateOverride",
};

const isBrowser = () => typeof window !== "undefined";
const read = <T,>(k: string): T | null => {
  if (!isBrowser()) return null;
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

export const getDefaultConfig = () => defaultConfig as unknown as Config;
export const getConfig = (): Config => read<Config>(K.override) ?? getDefaultConfig();
export const hasOverride = () => isBrowser() && !!localStorage.getItem(K.override);
export const setOverride = (c: Config) => write(K.override, c);
export const clearOverride = () => localStorage.removeItem(K.override);

export const getProfile = () => read<Profile>(K.profile);
export const setProfile = (p: Profile) => write(K.profile, p);
export const clearProfile = () => localStorage.removeItem(K.profile);

export const getDateOverride = () => (isBrowser() ? localStorage.getItem(K.date) : null);
export const setDateOverride = (d: string | null) =>
  d ? localStorage.setItem(K.date, d) : localStorage.removeItem(K.date);
export const currentDate = (c: Config) => getDateOverride() || todayKey(c);

export const getDaily = (d: string) => read<DailyResult>(K.daily(d));
export const setDaily = (r: DailyResult) => write(K.daily(r.date), r);
export const clearDaily = (d: string) => {
  localStorage.removeItem(K.daily(d));
  localStorage.removeItem(K.kotoba(d));
};

export interface KotobaRecord { text: string; source: "claude" | "fallback"; used_eps?: number[]; model?: string; note?: string }
export const getKotoba = (d: string) => read<KotobaRecord>(K.kotoba(d));
export const setKotoba = (d: string, k: KotobaRecord) => write(K.kotoba(d), k);

export function clearAll() {
  Object.keys(localStorage)
    .filter((k) => k.startsWith("kan."))
    .forEach((k) => localStorage.removeItem(k));
}
