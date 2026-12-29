"use strict";
// BrakeCheck — agent spend policy playground (Fly.io Hack-mas)
// Zero dependencies, tiny footprint for the $1 free credit.
const http = require("http");
const { execFile } = require("child_process");
const PORT = process.env.PORT || 8080;

function evaluate(intent) {
  const cap = Number(intent.cap) || 200;
  const spent = Number(intent.spent) || 0;
  const amount = Number(intent.amount) || 0;
  const whitelist = Array.isArray(intent.whitelist) ? intent.whitelist : ["data-provider", "compute-provider"];
  if (intent.paused) return { verdict: "REJECT_PAUSED", reason: "owner pause switch is on" };
  if (!whitelist.includes(intent.recipient)) return { verdict: "REJECT_NON_WHITELIST", reason: intent.recipient + " is not whitelisted" };
  if (spent + amount > cap) return { verdict: "REJECT_OVER_CAP", reason: "spent " + spent + " + " + amount + " exceeds cap " + cap };
  return { verdict: "ACCEPT", reason: "within cap, whitelisted, not paused", remaining: cap - spent - amount };
}

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BrakeCheck — agent spend policy playground</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:#070b16;color:#dbe7f5}
main{max-width:760px;margin:0 auto;padding:40px 20px}h1{font-size:2.6rem;margin:.2em 0}
.gold{color:#d4af37}.blue{color:#5b8cff}.card{background:#0d1b30;border:1px solid rgba(212,175,55,.4);
border-radius:16px;padding:20px;margin:18px 0}label{display:block;margin:12px 0 4px;font-weight:700}
input,select{width:100%;padding:12px;border-radius:10px;border:1px solid #33507e;background:#0a1526;color:#fff;font-size:16px}
button{margin-top:18px;width:100%;padding:14px;border:0;border-radius:999px;background:linear-gradient(135deg,#b8860b,#d4af37);
font-weight:800;font-size:17px;cursor:pointer}#out{white-space:pre-wrap;font-family:ui-monospace,monospace;margin-top:16px}
code{background:#0a1526;padding:2px 6px;border-radius:6px}</style></head><body><main>
<p class="gold"><b>Fly.io Hack-mas 2026</b></p>
<h1>The brake pedal for <span class="gold">autonomous</span> <span class="blue">spending</span>.</h1>
<p>AI agents can pay for data and compute. BrakeCheck is a tiny policy API that decides
<b>ACCEPT</b> or a named <b>REJECT</b> before money moves: daily cap, recipient whitelist, owner pause.</p>
<div class="card">
<label>Recipient</label><select id="recipient">
<option>data-provider</option><option>compute-provider</option><option>unknown-stranger</option></select>
<label>Amount</label><input id="amount" type="number" value="50" min="1">
<label>Spent today</label><input id="spent" type="number" value="0" min="0">
<label>Daily cap</label><input id="cap" type="number" value="200" min="1">
<label><input id="paused" type="checkbox" style="width:auto"> Vault paused</label>
<button id="run">Evaluate intent</button>
<button id="agent">Run agent: 4 spend intents</button>
<button id="voice">Hear the verdict (Deepgram connector)</button>
<div id="out">Try 500, or the stranger, or pause.</div></div>
<p>Runs on a Fly.io Sprite. Voice verdicts come from the Deepgram Sprites connector, key held by the gateway. API: <code>POST /api/evaluate</code> · <code>POST /api/agent-run</code> · <code>POST /api/speak</code> with JSON
<code>{"recipient":"data-provider","amount":50,"spent":0,"cap":200,"paused":false}</code> ·
<code>GET /health</code></p>
<p>Built by Lando (anggiatlandoo). No wallet, no funds, no secrets — a policy playground.</p>
</main><script>
document.getElementById("run").onclick=async()=>{
 const body={recipient:recipient.value,amount:+amount.value,spent:+spent.value,cap:+cap.value,paused:paused.checked};
 const r=await fetch("/api/evaluate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
 out.textContent=JSON.stringify(await r.json(),null,2);};
document.getElementById("agent").onclick=async()=>{
 const r=await fetch("/api/agent-run",{method:"POST"});
 const j=await r.json();
 out.textContent=j.results.map(x=>x.verdict+" — "+x.reason).join("\n")+"\n\n"+j.summary;};
document.getElementById("voice").onclick=async()=>{
 out.textContent="Asking Deepgram to speak the verdict...";
 const r=await fetch("/api/speak",{method:"POST",headers:{"content-type":"application/json"},
 body:JSON.stringify({text:"BrakeCheck verdict. One spend accepted. Three rejected by policy: over cap, non whitelist, and paused."})});
 if(!r.ok){out.textContent=JSON.stringify(await r.json(),null,2);return;}
 const url=URL.createObjectURL(await r.blob());
 out.innerHTML="";const a=document.createElement("audio");a.controls=true;a.autoplay=true;a.src=url;out.appendChild(a);};
</script></body></html>`;

// Deepgram via Sprites connector gateway: the API key never enters this Sprite.
// Discovery: `sprite-env connectors find deepgram --json` inside the Sprite,
// or set DEEPGRAM_GATEWAY_BASE to the gateway_base_url from that output.
let gatewayBase = process.env.DEEPGRAM_GATEWAY_BASE || "";
function discoverGateway() {
  if (gatewayBase) return;
  execFile("sprite-env", ["connectors", "find", "deepgram"], { timeout: 8000 }, (err, stdout) => {
    if (err) return;
    try {
      const walk = (o) => {
        if (!o || typeof o !== "object") return;
        if (typeof o.gateway_base_url === "string" && o.gateway_base_url) gatewayBase = o.gateway_base_url.replace(/\/$/, "");
        Object.values(o).forEach(walk);
      };
      walk(JSON.parse(stdout));
      if (gatewayBase) console.log("Deepgram connector gateway discovered");
    } catch (e) {}
  });
}
discoverGateway();

function speak(text, res) {
  if (!gatewayBase) {
    res.writeHead(503, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: "Deepgram connector not granted yet", hint: "Add the Deepgram connector in the Fly dashboard and grant this Sprite (name prefix brakecheck), then restart." }));
  }
  const url = new URL(gatewayBase + "/v1/speak?model=aura-2-thalia-en");
  const payload = JSON.stringify({ text: String(text).slice(0, 300) });
  const lib = url.protocol === "https:" ? require("https") : http;
  const up = lib.request(url, { method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } }, (r) => {
    const chunks = [];
    r.on("data", c => chunks.push(c));
    r.on("end", () => {
      const buf = Buffer.concat(chunks);
      if (r.statusCode >= 200 && r.statusCode < 300) {
        res.writeHead(200, { "content-type": r.headers["content-type"] || "audio/mpeg", "x-brakecheck-voice": "deepgram-connector" });
        res.end(buf);
      } else {
        res.writeHead(502, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "gateway returned " + r.statusCode, detail: buf.toString().slice(0, 300) }));
      }
    });
  });
  up.on("error", e => { res.writeHead(502, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "gateway unreachable: " + e.message })); });
  up.end(payload);
}

const PRESETS = [
  { name: "ACCEPT", intent: { recipient: "data-provider", amount: 50, spent: 0, cap: 200, paused: false } },
  { name: "REJECT_OVER_CAP", intent: { recipient: "data-provider", amount: 500, spent: 0, cap: 200, paused: false } },
  { name: "REJECT_NON_WHITELIST", intent: { recipient: "unknown-stranger", amount: 50, spent: 0, cap: 200, paused: false } },
  { name: "REJECT_PAUSED", intent: { recipient: "data-provider", amount: 50, spent: 0, cap: 200, paused: true } },
];

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: true, app: "brakecheck", deepgramConnector: gatewayBase ? "granted" : "not-granted-yet" }));
  }
  if (req.url === "/api/agent-run" && req.method === "POST") {
    // The personal agent loop: it receives four spend intents from other
    // agents, decides each against policy, and reports named verdicts.
    const results = PRESETS.map(p => ({ preset: p.name, intent: p.intent, ...evaluate(p.intent) }));
    const accepted = results.filter(r => r.verdict === "ACCEPT").length;
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ agent: "brakecheck", results, summary: accepted + " accepted, " + (results.length - accepted) + " rejected by policy" }, null, 2));
  }
  if (req.url === "/api/speak" && req.method === "POST") {
    let data = "";
    req.on("data", c => { data += c; if (data.length > 10000) req.destroy(); });
    req.on("end", () => {
      let text = "BrakeCheck verdict ready.";
      try { text = JSON.parse(data || "{}").text || text; } catch (e) {}
      speak(text, res);
    });
    return;
  }
  if (req.url === "/api/evaluate" && req.method === "POST") {
    let data = "";
    req.on("data", c => { data += c; if (data.length > 10000) req.destroy(); });
    req.on("end", () => {
      try {
        const intent = JSON.parse(data || "{}");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(evaluate(intent)));
      } catch (e) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "invalid JSON" }));
      }
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(PAGE);
});
server.listen(PORT, () => console.log("BrakeCheck listening on " + PORT));
