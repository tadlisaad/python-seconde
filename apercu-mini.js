/* Aperçu des mini-tests dans le tableau de bord enseignant : on choisit un mini-test et une version (A, B ou C),
 * on voit les 5 questions comme l'élève, on peut exécuter le code, le vérifier avec les tests, voir la solution
 * et corriger la copie entière (note sur 10). Rien n'est enregistré. */
(function (global) {
  "use strict";
  const STYLE = `
.ap-barre { display: flex; flex-wrap: wrap; gap: .6rem 1rem; align-items: end; }
.ap-barre label { display: grid; gap: .2rem; font-weight: 700; font-size: .9rem; }
.ap-barre select { border: 1.5px solid var(--trait); border-radius: 8px; padding: .4rem .6rem; background: var(--papier); }
.ap-versions { display: flex; gap: .4rem; }
.ap-versions button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--papier); }
.ap-cases { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; }
.ap-cases label { display: flex; gap: .4rem; align-items: center; font-weight: 400; }
.ap-liste { display: grid; gap: .9rem; margin-top: .9rem; }
.ap-q { border: 1px solid var(--trait); border-radius: 10px; overflow: hidden; background: var(--papier); }
.ap-q > header { display: flex; justify-content: space-between; gap: .5rem; flex-wrap: wrap; padding: .5rem .8rem; background: var(--fond); font-weight: 700; }
.ap-q > header small { font-weight: 400; color: var(--doux); margin-left: .5rem; }
.ap-q.juste > header { background: var(--ok-doux); }
.ap-q.faux > header { background: var(--ko-doux); }
.ap-corps { padding: .7rem .8rem; display: grid; gap: .6rem; }
.ap-corps .enonce p { margin: 0 0 .4rem; }
.ap-corps code { font-family: var(--f-code); background: var(--fond); padding: 0 .25rem; border-radius: 4px; }
.ap-corps pre { margin: 0; padding: .5rem .7rem; border: 1px solid var(--trait); border-radius: 8px; background: var(--fond); font-family: var(--f-code); font-size: .88rem; white-space: pre-wrap; overflow-x: auto; }
.ap-corps textarea { width: 100%; border: 1.5px solid var(--trait); border-radius: 8px; padding: .5rem .7rem; background: var(--papier); font-family: var(--f-code); font-size: .9rem; line-height: 1.45; resize: vertical; min-height: 2.6rem; }
.ap-corps textarea.code { min-height: 9rem; tab-size: 4; }
.ap-choix { display: grid; gap: .3rem; }
.ap-choix label { display: flex; gap: .5rem; align-items: center; border: 1.5px solid var(--trait); border-radius: 8px; padding: .35rem .6rem; cursor: pointer; }
.ap-choix label.bon { border-color: var(--ok); background: var(--ok-doux); }
.ap-choix label.mauvais { border-color: var(--ko); background: var(--ko-doux); }
.ap-actions { display: flex; gap: .5rem; flex-wrap: wrap; align-items: center; }
.ap-etiquette { font-size: .75rem; text-transform: uppercase; letter-spacing: .06em; color: var(--doux); font-weight: 700; }
.ap-sortie { white-space: pre-wrap; }
.ap-res { display: grid; gap: .3rem; font-size: .9rem; }
.ap-res .ligne { display: grid; gap: .1rem; border-left: 4px solid var(--trait); padding: .2rem .6rem; }
.ap-res .ligne.ok { border-color: var(--ok); }
.ap-res .ligne.ko { border-color: var(--ko); }
.ap-solution { border: 1px dashed var(--accent); border-radius: 8px; padding: .5rem .7rem; display: grid; gap: .4rem; }
.ap-note { font-weight: 700; padding: .6rem .8rem; border-radius: 10px; background: var(--surligne-doux); }
.ap-info { color: var(--doux); }
`;
  const el = (nom, props, ...enfants) => {
    const e = document.createElement(nom);
    Object.entries(props || {}).forEach(([k, v]) => { if (k === "className") e.className = v; else if (k === "texte") e.textContent = v; else e.setAttribute(k, v); });
    enfants.forEach(x => e.append(x));
    return e;
  };
  const normaliserReponse = t => String(t || "").replace(/\r/g, "").split("\n").map(l => l.trim().replace(/\s+/g, " ")).filter((l, i, a) => l !== "" || (i > 0 && i < a.length - 1)).join("\n").trim().toLowerCase();
  const derniereLigne = t => { const l = String(t).replace(/\r/g, "").split("\n").map(x => x.trimEnd()).filter(x => x !== ""); return l.length ? l[l.length - 1] : ""; };
  /* Mélange reproductible : les choix d'un QCM sont dans le même ordre à chaque ouverture. */
  function melanger(liste, graine) {
    let g = graine >>> 0;
    const alea = () => { g = (g + 0x6D2B79F5) >>> 0; let t = g; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const r = [...liste];
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    return r;
  }

  /* Python (Pyodide) lancé seulement au premier besoin : l'onglet reste léger tant qu'on ne teste pas de code. */
  class Python {
    constructor() { this.attente = new Map(); this.n = 0; this.demarrer(); }
    demarrer() {
      this.pret = new Promise((ok, ko) => { this._ok = ok; this._ko = ko; });
      this.w = new Worker("worker.js?v=20261014d");
      this.w.onmessage = e => {
        const d = e.data;
        if (d.type === "pret") this._ok();
        else if (d.type === "echec") this._ko(d.message);
        else if (d.type === "resultat") { const f = this.attente.get(d.id); if (f) { this.attente.delete(d.id); f(d); } }
      };
    }
    async lancer(params, delai = 3000) {
      await this.pret;
      const id = ++this.n;
      return new Promise(res => {
        const m = setTimeout(() => { this.attente.delete(id); this.w.terminate(); this.demarrer(); res({ sortie: "", erreur: { type: "Expire", message: "", ligne: null } }); }, delai);
        this.attente.set(id, d => { clearTimeout(m); res(d); });
        this.w.postMessage({ id, ...params });
      });
    }
  }

  function monter(zone, opts) {
    if (!document.getElementById("ap-style")) { const s = document.createElement("style"); s.id = "ap-style"; s.textContent = STYLE; document.head.appendChild(s); }
    const liste = opts.liste;
    let python = null;
    const py = () => python || (python = new Python());
    const etat = { id: liste[0] && liste[0].id, version: 0, questions: null, cartes: [], jeton: 0 };

    const sel = el("select", { id: "ap-choix", "aria-label": "Mini-test" });
    liste.forEach(m => sel.appendChild(el("option", { value: m.id, texte: m.titre })));
    const boutonsV = [0, 1, 2].map(i => { const b = el("button", { type: "button", className: "bouton", "aria-pressed": String(i === 0), texte: "ABC"[i] }); b.addEventListener("click", () => { etat.version = i; majVersions(); dessiner(); }); return b; });
    const majVersions = () => boutonsV.forEach((b, i) => b.setAttribute("aria-pressed", String(i === etat.version)));
    const caseSol = el("input", { type: "checkbox", id: "ap-sol" });
    const bCorriger = el("button", { type: "button", className: "bouton plein", texte: "Corriger la copie (note sur 10)" });
    const barre = el("div", { className: "ap-barre" },
      el("label", {}, "Mini-test", sel),
      el("div", {}, el("div", { className: "ap-etiquette", texte: "Version" }), el("div", { className: "ap-versions", role: "group", "aria-label": "Version" }, ...boutonsV)),
      el("div", { className: "ap-cases" }, el("label", {}, caseSol, "Afficher toutes les solutions")),
      bCorriger);
    const message = el("p", { className: "ap-info" });
    const corps = el("div", { className: "ap-liste" });
    const note = el("div", { className: "ap-note", hidden: "" });
    zone.replaceChildren(barre, message, corps, note);

    sel.addEventListener("change", () => { etat.id = sel.value; dessiner(); });
    caseSol.addEventListener("change", () => etat.cartes.forEach(c => c.montrerSolution(caseSol.checked)));
    bCorriger.addEventListener("click", corrigerTout);

    async function dessiner() {
      const meta = liste.find(m => m.id === etat.id);
      const jeton = ++etat.jeton;   // un rafraîchissement plus récent annule celui-ci
      corps.replaceChildren(); note.hidden = true; note.textContent = ""; etat.cartes = [];
      message.textContent = "Chargement des questions…"; message.className = "ap-info";
      let questions;
      try { questions = await opts.questions(meta); }
      catch (e) { if (jeton !== etat.jeton) return; message.textContent = "Questions indisponibles (" + (e && e.message || e) + ") : mettez à jour le script Google (Code.gs), puis rechargez cette page."; message.className = "erreur"; return; }
      if (jeton !== etat.jeton) return;
      message.className = "ap-info";
      message.textContent = `Version ${"ABC"[etat.version]} : vous voyez ce qu'un élève qui a tiré cette version verrait. Rien n'est enregistré.`;
      etat.questions = questions;
      questions.forEach((q, i) => {
        const v = q.variantes[etat.version];
        const carte = carteQuestion(i, q, v, meta, py);
        etat.cartes.push(carte);
        corps.appendChild(carte.racine);
        carte.montrerSolution(caseSol.checked);
      });
    }

    async function corrigerTout() {
      bCorriger.disabled = true;
      let total = 0, max = 0;
      for (const c of etat.cartes) { const r = await c.corriger(); total += r.points; max += r.max; }
      const sur10 = max ? Math.round(total / max * 10 * 2) / 2 : 0;
      note.hidden = false; note.textContent = `Votre copie : ${String(sur10).replace(".", ",")} / 10 (${String(total).replace(".", ",")} points sur ${max}).`;
      bCorriger.disabled = false;
    }
    dessiner();
    return { rafraichir: dessiner };
  }

  function carteQuestion(i, q, v, meta, py) {
    const racine = el("article", { className: "ap-q" });
    const pts = el("span", { className: "num", texte: `${q.points} points` });
    const titre = el("span", {}, `Question ${i + 1}`, el("small", { texte: q.titre }));
    racine.appendChild(el("header", {}, titre, pts));
    const corps = el("div", { className: "ap-corps" });
    racine.appendChild(corps);
    const en = el("div", { className: "enonce" }); en.innerHTML = v.enonce; corps.appendChild(en);
    const solution = el("div", { className: "ap-solution", hidden: "" });
    const retour = el("div", { className: "ap-res" });
    let lireReponse, corrigerCarte, afficher;

    if (v.type === "qcm") {
      if (v.programme) corps.appendChild(el("pre", { texte: v.programme }));
      const ordre = melanger(v.choix, (i + 1) * 7919 + meta.chapitre * 104729 + 17);
      let choisi;
      const zone = el("div", { className: "ap-choix" });
      const dessinerChoix = (revele) => {
        zone.replaceChildren();
        ordre.forEach(c => {
          const l = el("label", { className: revele ? (c === v.choix[v.bonne] ? "bon" : (c === choisi ? "mauvais" : "")) : "" });
          const r = el("input", { type: "radio", name: `ap-${meta.id}-${i}` }); r.checked = c === choisi;
          r.addEventListener("change", () => { choisi = c; });
          l.append(r, el("code", { texte: c }));
          zone.appendChild(l);
        });
      };
      dessinerChoix(false);
      corps.appendChild(zone);
      lireReponse = () => choisi;
      corrigerCarte = async () => {
        const ok = choisi === v.choix[v.bonne]; dessinerChoix(true);
        return { points: ok ? q.points : 0, max: q.points, juste: ok };
      };
      afficher = (on) => { dessinerChoix(on || racine.classList.contains("juste") || racine.classList.contains("faux")); if (on) solution.replaceChildren(el("div", { className: "ap-etiquette", texte: "Bonne réponse" }), el("pre", { texte: v.choix[v.bonne] })); };
    } else if (v.type === "prediction") {
      corps.appendChild(el("pre", { texte: v.programme }));
      const ta = el("textarea", { "aria-label": "Réponse", placeholder: "Ce que le programme affiche (une ligne par ligne)" });
      corps.appendChild(ta);
      lireReponse = () => ta.value;
      corrigerCarte = async () => {
        const ok = [v.attendu, ...(v.accepte || [])].some(a => normaliserReponse(a) === normaliserReponse(ta.value));
        return { points: ok ? q.points : 0, max: q.points, juste: ok };
      };
      afficher = (on) => { if (on) solution.replaceChildren(el("div", { className: "ap-etiquette", texte: "Réponse attendue" }), el("pre", { texte: v.attendu })); };
    } else {
      const code = el("textarea", { className: "code", "aria-label": "Programme", spellcheck: "false" }); code.value = v.depart || "";
      const entree = el("textarea", { "aria-label": "Entrée clavier", placeholder: "Entrée clavier : une valeur par ligne (si le programme utilise input)", rows: "2" });
      const sortie = el("pre", { className: "ap-sortie", hidden: "" });
      const bExec = el("button", { type: "button", className: "bouton", texte: "Exécuter" });
      const bVerif = el("button", { type: "button", className: "bouton plein", texte: "Vérifier avec les tests" });
      const bDepart = el("button", { type: "button", className: "bouton", texte: "Remettre le départ" });
      corps.append(code, entree, el("div", { className: "ap-actions" }, bExec, bVerif, bDepart), sortie);
      lireReponse = () => code.value;
      const vide = () => !String(code.value).trim();
      bDepart.addEventListener("click", () => { code.value = v.depart || ""; });
      bExec.addEventListener("click", async () => {
        bExec.disabled = true; sortie.hidden = false; sortie.textContent = "…";
        const r = await py().lancer({ code: code.value, entree: entree.value.replace(/\n+$/, ""), echo: true });
        const m = global.VERIF.messageErreur(r.erreur);
        sortie.textContent = (r.sortie || (r.erreur ? "(rien n'a été affiché)" : "(le programme n'affiche rien)")) + (m ? "\n\nProblème : " + m.texte : "");
        bExec.disabled = false;
      });
      const verifier = async (afficherDetail) => {
        const texte = vide() ? (v.depart || "") : code.value;
        const regles = global.VERIF.problemesDeCode(v, texte);
        let ok = 0; const lignes = [];
        for (const t of v.tests) {
          const r = await py().lancer({ code: texte, entree: t.entree || "", ajout: t.ajout || "", echo: false });
          const obtenu = t.ajout ? derniereLigne(r.sortie) : global.VERIF.normaliser(r.sortie);
          const attendu = t.ajout ? derniereLigne(t.attendu) : global.VERIF.normaliser(t.attendu);
          const bon = !r.erreur && obtenu === attendu;
          if (bon) ok++;
          const m = global.VERIF.messageErreur(r.erreur);
          lignes.push({ bon, t, obtenu: r.erreur ? (m ? "Problème : " + m.texte : "erreur") : obtenu, attendu });
          if (r.erreur && (r.erreur.type === "Expire" || /SyntaxError|IndentationError|TabError/.test(r.erreur.type))) { for (let k = lignes.length; k < v.tests.length; k++) lignes.push({ bon: false, t: v.tests[k], obtenu: "(non testé)", attendu: "" }); break; }
        }
        let p = q.points * ok / v.tests.length; if (regles.length) p = p / 2; p = Math.round(p * 2) / 2;
        if (afficherDetail) {
          retour.replaceChildren(el("strong", { texte: `Tests réussis : ${ok} sur ${v.tests.length}` + (regles.length ? " — consigne non respectée : " + regles.join(" ") : "") }),
            ...lignes.map(l => el("div", { className: "ligne " + (l.bon ? "ok" : "ko") },
              el("span", { texte: (l.t.entree !== undefined ? "Entrée : " + (l.t.entree === "" ? "(aucune)" : l.t.entree.replace(/\n/g, " ⏎ ")) : "Appel : " + l.t.ajout) }),
              el("span", { texte: "Attendu : " + l.attendu.replace(/\n/g, " ⏎ ") + (l.bon ? "" : "   Obtenu : " + String(l.obtenu).replace(/\n/g, " ⏎ ")) }))));
        }
        return { points: p, max: q.points, tests: `${ok}/${v.tests.length}` };
      };
      bVerif.addEventListener("click", async () => { bVerif.disabled = true; retour.textContent = "…"; const r = await verifier(true); marquer(r); bVerif.disabled = false; });
      corrigerCarte = () => verifier(true);
      afficher = (on) => { if (on) solution.replaceChildren(el("div", { className: "ap-etiquette", texte: "Une solution" }), el("pre", { texte: v.corrige })); };
    }
    function marquer(r) { racine.classList.toggle("juste", r.points === r.max); racine.classList.toggle("faux", r.points < r.max); pts.textContent = `${String(r.points).replace(".", ",")} / ${r.max} points`; }
    const bSol = el("button", { type: "button", className: "bouton", texte: "Voir la solution" });
    const bCorr = el("button", { type: "button", className: "bouton", texte: "Vérifier" });
    if (v.type === "code") bCorr.hidden = true;
    bCorr.addEventListener("click", async () => { const r = await corrigerCarte(); marquer(r); });
    corps.append(retour);
    corps.append(el("div", { className: "ap-actions" }, bCorr, bSol));
    corps.append(solution);
    const expl = v.explication ? el("div", {}) : null;
    if (expl) expl.innerHTML = v.explication;
    function montrerSolution(on) {
      solution.hidden = !on;
      bSol.textContent = on ? "Masquer la solution" : "Voir la solution";
      afficher(on);
      if (on && expl) solution.append(el("div", { className: "ap-etiquette", texte: "Explication donnée à l'élève" }), expl);
    }
    bSol.addEventListener("click", () => montrerSolution(solution.hidden));
    return {
      racine, montrerSolution,
      corriger: async () => { const r = await corrigerCarte(); marquer(r); return r; },
    };
  }

  global.ApercuMini = { monter };
})(window);
