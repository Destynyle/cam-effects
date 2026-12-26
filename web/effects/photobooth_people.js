/*
 * Personnes du Photobooth (photobooth.js)
 * ───────────────────────────────────────
 * Suit les visages d'une image à l'autre (plus proche voisin) pour que chacun
 * garde SON accessoire, rattache chaque main au visage le plus proche, et gère :
 *   - les accessoires : un nouveau visage reçoit le premier accessoire libre ;
 *     chacun change le sien en maintenant 🤟 (ses propres mains seulement) ;
 *   - le chef d'orchestre : la première personne dont les mains font un geste
 *     pilote les étapes ; les gestes des autres sont ignorés. Le rôle se libère
 *     si le chef sort du champ plus de LOST_S secondes (ou via release()).
 * Sans visage détecté, tout le monde pilote (les deux plus grandes mains).
 */

import { clamp01, handSize, palmCenter } from "./common.js";

const LOST_S = 1.5;        // visage disparu depuis plus longtemps = personne partie
const CONDUCTOR_LOST_S = 2.5;
const MATCH = 0.9;         // déplacement max d'un visage entre deux images (en largeurs de visage)
const OWNER_MAX = 5;       // main rattachée à un visage à moins de 5 largeurs de visage

const faceWidth = (px) => Math.hypot(px[234].x - px[454].x, px[234].y - px[454].y) || 1;

export function createPeople(accessoryCount, holdS) {
  const tracks = [];   // { id, px, c, w, acc, seen, changedAt, love: { since, fired } }
  let nextId = 1, nextAcc = 1, conductor = null;

  // premier accessoire (hors « sans ») qu'aucune personne présente n'a
  function freeAccessory() {
    for (let k = 0; k < accessoryCount - 1; k++) {
      const a = 1 + ((nextAcc - 1 + k) % (accessoryCount - 1));
      if (!tracks.some((tr) => tr.acc === a)) { nextAcc = a + 1; return a; }
    }
    const a = 1 + ((nextAcc - 1) % (accessoryCount - 1));
    nextAcc = a + 1;
    return a;
  }

  const P = {
    // faces = tableaux de 478 points (pixels)
    update(faces, t) {
      const free = new Set(tracks);
      for (const px of faces || []) {
        const c = px[1], w = faceWidth(px);
        let best = null, bd = Infinity;
        for (const tr of free) {
          const d = Math.hypot(tr.c.x - c.x, tr.c.y - c.y);
          if (d < bd && d < MATCH * Math.max(w, tr.w)) { best = tr; bd = d; }
        }
        if (best) { free.delete(best); Object.assign(best, { px, c, w, seen: t }); }
        else tracks.push({ id: nextId++, px, c, w, acc: freeAccessory(), seen: t, changedAt: t, love: { since: 0, fired: false } });
      }
      for (let i = tracks.length - 1; i >= 0; i--) if (t - tracks[i].seen > LOST_S) tracks.splice(i, 1);
      const chef = P.conductor();
      if (conductor !== null && (!chef || t - chef.seen > CONDUCTOR_LOST_S)) conductor = null;
    },

    visible(t) { return tracks.filter((tr) => tr.seen === t); },
    conductor() { return tracks.find((tr) => tr.id === conductor) ?? null; },
    release() { conductor = null; },
    hasFaces() { return tracks.length > 0; },

    // visage le plus proche d'un point de la main (ou null s'il est trop loin)
    ownerOf(c) {
      let best = null, bd = Infinity;
      for (const tr of tracks) {
        const d = Math.hypot(tr.c.x - c.x, tr.c.y - c.y) / tr.w;
        if (d < bd && d < OWNER_MAX) { best = tr; bd = d; }
      }
      return best;
    },

    // mains → { id du propriétaire, h, c, size }
    assign(hands) {
      return (hands || []).map((h) => {
        const c = palmCenter(h.px);
        return { h, c, size: handSize(h.px), owner: P.ownerOf(c)?.id ?? null };
      });
    },

    // mains qui pilotent : celles du chef ; sans chef, la première personne qui
    // fait un geste (keyOf(mains) non nul) le devient
    controllers(infos, keyOf) {
      if (!P.hasFaces()) return infos;
      if (conductor === null) {
        const byOwner = new Map();
        for (const m of infos) if (m.owner !== null) byOwner.set(m.owner, [...(byOwner.get(m.owner) || []), m]);
        for (const [id, ms] of byOwner) if (keyOf(ms)) { conductor = id; break; }
      }
      return infos.filter((m) => m.owner === conductor);
    },

    // 🤟 maintenu par une personne (ses mains) → accessoire suivant pour elle
    // renvoie { tr, progress } de la personne la plus avancée, pour l'anneau
    updateLove(infos, isLove, t) {
      let shown = null;
      for (const tr of tracks) {
        const mine = infos.filter((m) => m.owner === tr.id && isLove(m.h));
        const L = tr.love;
        if (!mine.length) { L.since = 0; L.fired = false; continue; }
        if (!L.since) L.since = t;
        const progress = L.fired ? 0 : clamp01((t - L.since) / holdS);
        if (progress >= 1) { L.fired = true; P.cycle(tr, t); }
        if (progress > (shown?.progress ?? 0)) shown = { tr, progress, at: mine[0].c, size: mine[0].size };
      }
      return shown;
    },

    cycle(tr, t, step = 1) {
      tr.acc = (tr.acc + step + accessoryCount) % accessoryCount;
      tr.changedAt = t;
    },
    cycleAll(t) { for (const tr of tracks) P.cycle(tr, t); },
  };
  return P;
}
