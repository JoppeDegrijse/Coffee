// Coffee! – systeemmeldingen: een melding van je computer of gsm zelf (Windows-meldingencentrum, macOS,
// Android, iPhone), ook als Coffee! op de achtergrond staat (geminimaliseerd, ander tabblad, gsm op slot).
// Privacy: er is geen server en er gaat niets naar buiten. De browser van dit toestel toont de melding zelf.
// Daardoor moet Coffee! wel open staan (mag op de achtergrond): zonder eigen server kan niemand je toestel "wekken".

export const kan = () => typeof window !== "undefined" && "Notification" in window;
// "granted" | "denied" | "default" | "niet" (deze browser kan het niet)
export const toestemming = () => kan() ? Notification.permission : "niet";
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export async function vraagToestemming() {
  if (!kan()) return "niet";
  try { return await Notification.requestPermission(); } catch (e) { return Notification.permission; }
}

// Een melding tonen. tag: dezelfde tag vervangt een vorige melding (geen dubbels).
// weergave: welk scherm Coffee! opent als je op de melding klikt (bv. "todo"); de service worker regelt dat.
export async function toon(titel, tekst, { tag, weergave } = {}) {
  if (toestemming() !== "granted") return false;
  const opties = { body: tekst || "", tag: tag || undefined, icon: "icons/icon-192.png", badge: "icons/badge-96.png", lang: "nl-BE", data: { weergave: weergave || null } };
  // Via de service worker: dat is de enige manier die ook op Android werkt (new Notification() mag daar niet).
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg && reg.active) { await reg.showNotification(titel, opties); return true; }
  } catch (e) { /* hieronder de gewone manier */ }
  try {
    const n = new Notification(titel, opties);
    n.onclick = () => { window.focus(); n.close(); if (weergave) window.dispatchEvent(new CustomEvent("coffee-meldingklik", { detail: weergave })); };
    return true;
  } catch (e) { return false; }
}
