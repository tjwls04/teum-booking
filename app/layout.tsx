import type { Metadata, Viewport } from "next";

import "./globals.css";

export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: {
    default: "틈예약 | 1인 샵 예약 관리",
    template: "%s | 틈예약",
  },
  description: "샵인샵과 1인 프리랜서 사업자를 위한 예약 관리 서비스.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
