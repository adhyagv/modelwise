import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ModelWise | Savings you can trust",
  description:
    "Understand your AI API spending and discover smarter ways to optimise costs.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  openGraph: {
    title: "ModelWise | Savings you can trust",
    description: "Transparent LLM API cost comparisons and optimization scenarios.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ModelWise | Savings you can trust",
    description: "Transparent LLM API cost comparisons and optimization scenarios.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
