// Paste this entire file into the separate private Data Bridge widget's JS tab.
// Optional field syncKey allows auto-start on OBS/browser reload.
// No StreamElements writes, no JWT, no service role key.
window.addEventListener("onWidgetLoad", (event) => {
  const root = document.getElementById("bridge") || document.body;
  root.replaceChildren();
  const heading = document.createElement("h1");
  heading.textContent = "Cherry Gacha Auto Bridge";
  const status = document.createElement("p");
  status.style.cssText = "font:24px Arial;color:#382436;overflow-wrap:anywhere";
  const input = document.createElement("input");
  input.type = "password";
  input.autocomplete = "off";
  input.placeholder = "Auto Sync Key";
  input.style.cssText = "width:90%;padding:16px;font:24px Arial;background:white;color:black;";
  const start = document.createElement("button");
  start.textContent = "START AUTO SYNC";
  const stop = document.createElement("button");
  stop.textContent = "STOP";
  root.append(heading, input, start, stop, status);
  let key = "", timer = null, busy = false, running = false, generation = 0;
  const isMap = v => v && typeof v === "object" && !Array.isArray(v);
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const timeout = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(Error("Store timeout")), ms))]);
  const stable = v => Array.isArray(v) ? v.map(stable) : isMap(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  async function read() {
    const [revealedCardsByUser, revealedCountsByUser] = await timeout(Promise.all([
      SE_API.store.get("revealedCardsByUser"), SE_API.store.get("revealedCountsByUser")
    ]), 15000);
    if (!isMap(revealedCardsByUser) || !isMap(revealedCountsByUser)) throw Error("Incomplete store");
    if (!new Set([...Object.keys(revealedCardsByUser), ...Object.keys(revealedCountsByUser)]).size) throw Error("Empty store");
    return {revealedCardsByUser, revealedCountsByUser};
  }
  async function tick() {
    if (!running || busy) return;
    busy = true;
    const run = generation;
    try {
      const first = await read();
      await pause(1500);
      const second = await read();
      if (JSON.stringify(stable(first)) !== JSON.stringify(stable(second))) throw Error("Store changing; retry next cycle");
      if (!running || run !== generation) return;
      const response = await fetch("https://ejejmzcasgmkzuhygmoe.supabase.co/functions/v1/gacha-auto-sync", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({...second, code:key}), signal:AbortSignal.timeout(30000)
      });
      const result = await response.json();
      if (run !== generation) return;
      if (!response.ok || !result.ok) {
        if (result.error === "invalid_or_expired_key" || result.error === "season_closed") {
          halt(); status.textContent = "STOPPED: " + result.error; return;
        }
        throw Error(result.error || "Sync rejected");
      }
      status.textContent = "OK · " + result.users + " gyűjtő · " + result.total + " kártya · " + new Date().toLocaleTimeString() + (result.changed ? " · Frissítve" : " · Nincs változás");
    } catch (e) {
      if (run === generation) status.textContent = "HIBA: " + e.message + " · Következő próba 5 perc múlva.";
    } finally {
      busy = false;
      if (running) timer = setTimeout(tick, 300000);
    }
  }
  function halt() { running = false; generation++; clearTimeout(timer); key = ""; start.disabled = false; }
  function begin(value) {
    const candidate = String(value || "").trim().toLowerCase();
    if (!/^[a-f0-9]{32}$/.test(candidate)) { status.textContent = "Érvénytelen Auto Sync Key"; return; }
    if (busy) { status.textContent = "Az előző kérés még fut."; return; }
    halt(); key = candidate; input.value = ""; running = true; start.disabled = true;
    status.textContent = "Automatikus mentés indul...";
    tick();
  }
  start.onclick = () => begin(input.value);
  stop.onclick = () => { halt(); status.textContent = "Automatikus mentés leállítva."; };
  const saved = event?.detail?.fieldData?.syncKey;
  if (saved) begin(saved);
  else status.textContent = "Add meg az Auto Sync Key-t. Az overlaynek nyitva kell maradnia.";
});
