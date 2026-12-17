import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 今日の言葉のAPIが data/ のプロンプトと思想ファイルを読めるように同梱する
  outputFileTracingIncludes: { "/api/kotoba": ["./data/**/*"] },
};
export default nextConfig;
