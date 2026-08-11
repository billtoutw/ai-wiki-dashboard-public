import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "AI Wiki Dashboard",
  description: "以 Markdown 內容建立可搜尋、可連結並可對話的 AI Wiki 儀表板。",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="zh-Hant" className="h-full antialiased">
      <body className="min-h-full text-white">
        {children}
      </body>
    </html>
  );
}
