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
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;800&family=Noto+Sans+Telugu:wght@400;600&family=Noto+Sans+Devanagari:wght@400;600;800&display=swap"
          rel="stylesheet"
        />
        {/* Light by default for everyone; a customer who taps 🌙 on the menu gets dark mode (remembered on this phone). */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("pt_theme")!=="dark")document.documentElement.classList.add("pt-light")}catch(e){document.documentElement.classList.add("pt-light")}` }} />
        {/* Safety net: if a page is still empty after 10 s (a stuck load), reload it once; if it is still empty, show a Reload button. */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){function empty(){var b=document.body;return !!b&&!(b.innerText||"").trim()&&!b.querySelector("img,svg,canvas,video,iframe");}function check(){if(!empty())return;var k="pt_blank_reload";var n=0;try{n=+sessionStorage.getItem(k)||0}catch(e){}if(n<1){try{sessionStorage.setItem(k,n+1)}catch(e){}location.reload();return;}if(document.getElementById("pt-blank"))return;var d=document.createElement("div");d.id="pt-blank";d.setAttribute("style","position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;background:#f6f7f9;color:#111;font:16px system-ui,sans-serif;text-align:center;padding:20px");d.innerHTML="<b style='font-size:20px'>The page didn't load fully</b><span>Please check your internet and tap Reload.</span><button style='min-height:46px;padding:0 22px;border:0;border-radius:12px;background:#e8344f;color:#fff;font-weight:700;font-size:16px' onclick='location.reload()'>Reload</button>";document.body.appendChild(d);}function stuck(){var l=document.querySelector(".pt-loader");if(l&&!l.querySelector(".pt-loader-slow")&&!document.getElementById("pt-blank")){var d=document.createElement("div");d.id="pt-blank";d.setAttribute("style","margin-top:8px;display:grid;gap:8px;justify-items:center;text-align:center");d.innerHTML="<span>Taking longer than usual.</span><button style='min-height:44px;padding:0 20px;border:0;border-radius:12px;background:#e8344f;color:#fff;font-weight:700' onclick='location.reload()'>Reload</button>";l.appendChild(d);}}function later(){setTimeout(check,10000);setTimeout(stuck,20000);}later();document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")setTimeout(check,4000);});window.addEventListener("load",function(){setTimeout(function(){if(!empty())try{sessionStorage.removeItem("pt_blank_reload")}catch(e){}},12000);});})();` }} />
      </head>
      <body><AuthLinkCatcher />{children}<UpdateWatcher /></body>
    </html>
  );
}
