import type { Metadata, Viewport } from "next";
import { Noto_Sans_JP, Noto_Serif_JP } from "next/font/google";
import "./globals.css";

// 日本語フォントを同梱して、どの端末でも同じ見た目にする
const sans = Noto_Sans_JP({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-sans", display: "swap", preload: false });
const serif = Noto_Serif_JP({ weight: ["600", "900"], subsets: ["latin"], variable: "--font-serif", display: "swap", preload: false });

export const metadata: Metadata = { title: "漢占い（試作）", description: "お前の答えだけで決まる、今日の漢。" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f4efe6" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
