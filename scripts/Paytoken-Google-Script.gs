/**
 * Paytoken: payments sheet + emails from your own Gmail.
 *
 * Paste this whole file into: Google Sheet "Paytoken payments received" → Extensions → Apps Script.
 * Then run setup() once (it asks for permission), and deploy it as a Web app (steps are in the chat).
 *
 * What it does:
 *  - Every payment Paytoken receives is added as a row in the "Payments" tab, and you get an email.
 *  - The "Monthly" tab totals each month by itself.
 *  - On the 1st of every month you get an email with last month's total.
 *  - Paytoken can send emails through your Gmail: alerts to you, and plan reminders to shop owners.
 */

const SHEET = "Payments";
const HEADERS = ["Date", "Month", "Shop", "Area", "Amount (₹)", "Method", "Kind", "Plan from", "Plan until", "Payment ref", "Recorded by"];

// Run this once. It sets up the tabs, makes the secret key for Paytoken, and turns on the monthly email.
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET) || ss.getSheets()[0];
  sh.setName(SHEET);
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight("bold").setBackground("#fde8ec");
  sh.setFrozenRows(1);
  sh.getRange("E:E").setNumberFormat("₹#,##0");

  let m = ss.getSheetByName("Monthly");
  if (!m) m = ss.insertSheet("Monthly");
  m.clear();
  m.getRange("A1").setFormula('=QUERY(Payments!B:E, "select B, sum(E), count(E) where B is not null group by B order by B desc label sum(E) \'Total received (₹)\', count(E) \'Payments\'", 1)');
  m.getRange("A1:C1").setFontWeight("bold").setBackground("#fde8ec");
  m.getRange("B:B").setNumberFormat("₹#,##0");

  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty("SECRET");
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
    props.setProperty("SECRET", secret);
  }

  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === "monthlySummary").forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("monthlySummary").timeBased().onMonthDay(1).atHour(9).inTimezone("Asia/Kolkata").create();

  MailApp.getRemainingDailyQuota(); // asks for the email permission now
  Logger.log("✅ Setup done.\n\nYour GOOGLE_SCRIPT_SECRET for Vercel is:\n\n" + secret + "\n\nNext: Deploy → New deployment → Web app.");
}

// Paytoken calls this. Every call must carry the secret.
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: "bad json" }); }
  const secret = PropertiesService.getScriptProperties().getProperty("SECRET");
  if (!secret || body.secret !== secret) return out({ ok: false, error: "not allowed" });

  if (body.action === "ping") return out({ ok: true, owner: Session.getEffectiveUser().getEmail() });

  if (body.action === "payment") {
    const p = body.payment || {};
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET);
      // The same payment twice (a retry) is written once.
      if (p.ref) {
        const refs = sh.getRange(2, 10, Math.max(sh.getLastRow() - 1, 1), 1).getValues().flat();
        if (refs.indexOf(p.ref) >= 0) return out({ ok: true, duplicate: true });
      }
      const day = p.date || Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd");
      sh.appendRow([day, day.slice(0, 7), p.shop || "", p.area || "", Number(p.amount) || 0, p.method || "", p.kind || "plan", p.from || "", p.to || "", p.ref || "", p.by || ""]);
    } finally { lock.releaseLock(); }
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      subject: "💰 " + (p.shop || "A shop") + " paid ₹" + Number(p.amount || 0).toLocaleString("en-IN"),
      htmlBody: "<p><b>" + esc(p.shop) + "</b> paid <b>₹" + Number(p.amount || 0).toLocaleString("en-IN") + "</b> (" + esc(p.method) + ").</p>" +
        (p.to ? "<p>Plan now runs until <b>" + esc(p.to) + "</b>.</p>" : "") +
        '<p><a href="' + SpreadsheetApp.getActiveSpreadsheet().getUrl() + '">Open the payments sheet</a></p>',
      name: "Paytoken",
    });
    return out({ ok: true });
  }

  if (body.action === "email") {
    const to = body.to === "team" ? Session.getEffectiveUser().getEmail() : String(body.to || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return out({ ok: false, error: "bad address" });
    if (MailApp.getRemainingDailyQuota() < 1) return out({ ok: false, error: "daily email limit reached" });
    MailApp.sendEmail({ to: to, subject: String(body.subject || "Paytoken").slice(0, 200), htmlBody: String(body.html || ""), name: "Paytoken" });
    return out({ ok: true });
  }

  return out({ ok: false, error: "unknown action" });
}

// 1st of every month, 9 AM: last month's total by email.
function monthlySummary() {
  const tz = "Asia/Kolkata";
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const month = Utilities.formatDate(last, tz, "yyyy-MM");
  const rows = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET).getDataRange().getValues().slice(1).filter((r) => String(r[1]) === month);
  const total = rows.reduce((n, r) => n + (Number(r[4]) || 0), 0);
  const list = rows.map((r) => "<li>" + esc(r[2]) + ": ₹" + Number(r[4]).toLocaleString("en-IN") + " (" + esc(r[5]) + ")</li>").join("");
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: "📊 Paytoken " + Utilities.formatDate(last, tz, "MMMM yyyy") + ": ₹" + total.toLocaleString("en-IN") + " from " + rows.length + " payment" + (rows.length === 1 ? "" : "s"),
    htmlBody: "<p>Total received: <b>₹" + total.toLocaleString("en-IN") + "</b></p><ul>" + (list || "<li>No payments</li>") + "</ul>" +
      '<p><a href="' + SpreadsheetApp.getActiveSpreadsheet().getUrl() + '">Open the payments sheet</a></p>',
    name: "Paytoken",
  });
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
