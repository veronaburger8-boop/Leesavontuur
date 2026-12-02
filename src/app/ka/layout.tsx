import type { Metadata, Viewport } from "next";

// Klankavontuur's own name, icon and app details (its own address: klankavontuur.co.za).
export const metadata: Metadata = {
  title: { absolute: "Klankavontuur – speel met klanke, letters en woorde", template: "%s · Klankavontuur" },
  description:
    "Klankavontuur is 'n klankprogram met speletjies vir jong kinders, in Afrikaans en Engels. A phonics programme with games for young children, in Afrikaans and English.",
  applicationName: "Klankavontuur",
  keywords: ["klanke", "klankprogram", "phonics", "Afrikaans klanke", "Grade R", "graad 1"],
  manifest: "/ka/manifest.webmanifest",
  icons: { icon: "/klank/icons/icon-64.png", apple: "/klank/icons/apple-180.png" },
  appleWebApp: { capable: true, title: "Klankavontuur", statusBarStyle: "default" },
  openGraph: { siteName: "Klankavontuur", title: "Klankavontuur", locale: "af_ZA" },
};

export const viewport: Viewport = { themeColor: "#d6ecf8" };

export default function KlankLayout({ children }: LayoutProps<"/ka">) {
  return children;
}
