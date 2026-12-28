// Test-only stand-in for web-push. By default every send fails like a network error (as before).
// globalThis.webPush = { ok: true } makes sends succeed; { gone: [endpoints] } answers 410 for those.
globalThis.webPushSent = [];
const send = async (sub, payload) => {
  const w = globalThis.webPush || {};
  if (w.gone?.includes(sub.endpoint)) { const e = new Error("gone"); e.statusCode = 410; throw e; }
  if (!w.ok) throw new Error("network");
  globalThis.webPushSent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  return { statusCode: 201 };
};
const generateVAPIDKeys = () => ({ publicKey: "BPub" + "x".repeat(83), privateKey: "priv" + "y".repeat(39) });
export default { sendNotification: send, generateVAPIDKeys };
export { send as sendNotification, generateVAPIDKeys };
