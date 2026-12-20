import "./globals.css";
import UpdateWatcher from "@/components/UpdateWatcher";
import AuthLinkCatcher from "@/components/site/AuthLinkCatcher";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

export const metadata = {
  metadataBase: new URL(SITE),
  applicationName: "Paytoken",
  openGraph: { siteName: "Paytoken", type: "website" },
  title: "Paytoken · Pay first. Collect with a token. No more khata.",
  description: "QR ordering for tea stalls, tiffin centres and small food shops. Customers scan, pay by UPI and get a token. No khata, no rush-hour chaos.",
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#E8344F" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;800&family=Noto+Sans+Telugu:wght@400;600&family=Noto+Sans+Devanagari:wght@400;600;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body><AuthLinkCatcher />{children}<UpdateWatcher /></body>
    </html>
  );
}
