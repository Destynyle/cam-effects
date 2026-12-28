/*
 * Partage du Photobooth par QR code (photobooth.js)
 * ─────────────────────────────────────────────────
 * Le QR ouvre photo.html sur le téléphone, qui se connecte à cette page et reçoit
 * le PNG en direct (WebRTC, chiffré). La photo n'est stockée nulle part : le serveur
 * public de PeerJS met seulement les deux appareils en relation (et relaie le flux
 * chiffré si le réseau bloque la connexion directe). Il faut donc garder cette page
 * ouverte pendant le transfert.
 */

// chargés à la demande : si le CDN tombe, le reste du Photobooth marche
const PEER_URL = "https://cdn.jsdelivr.net/npm/peerjs@1.5.5/+esm";
const QR_URL   = "https://cdn.jsdelivr.net/npm/qrcode-generator@2.0.4/+esm";

const RETRY_MS = 3000;

// QR noir sur blanc avec sa marge de 4 modules, 1 pixel par module
function qrCanvas(qrcode, text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), c = document.createElement("canvas");
  c.width = c.height = n + 8;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, n + 8, n + 8);
  g.fillStyle = "#000";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect(x + 4, y + 4, 1, 1);
  return c;
}

// partage un canvas → { state: "loading" | "ready" | "error", qr, sent, close() }
export function shareCanvas(canvas) {
  const share = { state: "loading", qr: null, sent: 0, close() { closed = true; peer?.destroy(); } };
  let peer = null, closed = false;
  const fail = (e) => { console.error(e); share.state = "error"; };
  const png = new Promise((resolve, reject) =>   // copie prise tout de suite : le canvas est réutilisé
    canvas.toBlob((b) => (b ? resolve(b.arrayBuffer()) : reject(new Error("PNG impossible"))), "image/png"));

  (async () => {
    const [data, { Peer }, { default: qrcode }] = await Promise.all([png, import(PEER_URL), import(QR_URL)]);
    if (closed) return;
    // identifiant impossible à deviner : seul qui voit le QR peut demander la photo
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map((v) => v.toString(16).padStart(2, "0")).join("");
    // dans le # de l'adresse : jamais transmis au serveur du site
    share.qr = qrCanvas(qrcode, new URL(`../photo.html#${id}`, import.meta.url).href);
    peer = new Peer(id);
    peer.on("open", () => { share.state = "ready"; });
    peer.on("connection", (conn) => {
      conn.on("open", () => conn.send(data));
      conn.on("data", (msg) => { if (msg === "ok") share.sent++; });   // accusé de réception
      conn.on("error", (e) => console.error(e));
    });
    // coupure du serveur de mise en relation : on se réinscrit avec le même identifiant
    peer.on("disconnected", () => {
      if (closed) return;
      share.state = "error";
      setTimeout(() => { if (!closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, RETRY_MS);
    });
    peer.on("error", (e) => { if (peer.destroyed || peer.disconnected) fail(e); else console.error(e); });
  })().catch(fail);

  return share;
}
