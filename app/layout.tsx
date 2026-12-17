import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "漢占い（試作）", description: "お前の答えだけで決まる、今日の漢。" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f4efe6" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
