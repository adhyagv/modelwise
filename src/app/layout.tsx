import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ModelWise | Savings you can trust",
  description:
    "Understand your AI API spending and discover smarter ways to optimise costs.",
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
