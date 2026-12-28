import { COMPANY } from "@/lib/site";

// Public pages for search engines.
const PAGES = ["", "/features", "/pricing", "/why-paytoken", "/about", "/demo", "/contact", "/refer", "/roadmap", "/shop-agreement", "/privacy", "/terms", "/refund-policy"];

export default function sitemap() {
  return PAGES.map((p) => ({ url: `${COMPANY.site}${p}`, changeFrequency: p ? "monthly" : "weekly", priority: p ? 0.6 : 1 }));
}
