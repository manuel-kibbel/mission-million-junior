// Mission Million – Spiel-Engine (ohne Oberfläche). Läuft im Browser (window.MM) und in Node (require) für den Test-Bot.
(function (global) {
  'use strict';
  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const E = { daten: null, karten: {}, rng: Math.random, MONATE };

  E.laden = function (daten) {
    E.daten = daten; E.karten = {};
    for (const k of daten.karten) E.karten[k.id] = k;
  };

  const R = () => E.daten.regeln;
  const klemm = (v, a, b) => Math.max(a, Math.min(b, v));
  const rund = (v) => Math.round(v * 100) / 100;
  E.alter = (s) => R().startAlter + Math.floor(s.monat / 12);
  E.kalender = (s) => (s.geburtsmonat + s.monat) % 12;
  // Anzeige "Monat X von Y": im Prototyp 1 bis 120 (8 bis 18 Jahre)
  E.rundeNr = (s, m) => (m != null ? m : s.monat) + 1;
  E.rundenGesamt = () => (R().endAlterPrototyp - R().startAlter) * 12;
  E.vermoegen = (s) => rund(s.tasche + s.gespart + s.etf - s.schulden);
  E.taschengeld = (s) => R().taschengeld[String(Math.min(E.alter(s), 17))] || 0;
  E.einsen = (s) => klemm(Math.round((s.schule - 35) / 10), 1, 6);
  E.jobEinkommen = (s) => s.laufend.filter((l) => l.job && l.betrag > 0).reduce((a, l) => a + l.betrag, 0);

  E.neuesSpiel = function (opt) {
    opt = opt || {};
    return {
      version: 1, name: opt.name || 'Lena', figur: opt.figur || 'lena',
      geburtsmonat: opt.geburtsmonat != null ? opt.geburtsmonat : 0, // Geburtstag immer am 1. Januar (Manus Wunsch)
      monat: 0, tasche: 0, gespart: 0, etf: 0, etfEingezahlt: 0, schulden: 0,
      laune: R().startLaune || 60, gesundheit: R().startGesundheit || 75, schule: 60, freunde: R().startFreunde || 60,
      regel: 'halb', kinderkonto: false, sparplan: 0,
      laufend: [], plan: [], flags: {}, gesehen: {}, jobPause: 0,
      lebenslauf: [], verlauf: [], akt: null, ende: null, millionMonat: null,
      zimmer: [], wunsch: null, erfolge: {}, sparSerie: 0,
      statistik: { rein: 0, raus: 0, zinsen: 0, etfGewinn: 0, karten: 0 }
    };
  };

  // ---------- Karten ----------
  function text(s, t) {
    const v = (s.akt && s.akt.var) || {};
    return String(t || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m)).replace(/\{name\}/g, s.name).replace(/\{taschengeld\}/g, E.taschengeld(s)).replace(/\{einsen\}/g, E.einsen(s));
  }
  function zahl(s, v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const neg = v[0] === '-', key = v.replace('-', '').replace('$', ''), vars = (s.akt && s.akt.var) || {};
      const n = key === 'einsen' ? E.einsen(s) : Number(vars[key]) || 0;
      return neg ? -n : n;
    }
    return 0;
  }
  function bedingungOk(s, b) {
    if (!b) return true;
    if (b.flag && !s.flags[b.flag]) return false;
    if (b.nichtFlag && (s.flags[b.nichtFlag] || (b.nichtFlag === 'kinderkonto' && s.kinderkonto))) return false;
    if (b.laufend && !s.laufend.some((l) => l.id === b.laufend)) return false;
    if (b.nichtLaufend && s.laufend.some((l) => l.id === b.nichtLaufend)) return false;
    if (b.gesundheitUnter != null && !(s.gesundheit < b.gesundheitUnter)) return false;
    if (b.jobMin != null && E.jobEinkommen(s) < b.jobMin) return false;
    if (b.zimmerMin != null && (s.zimmer || []).length < b.zimmerMin) return false;
    if (b.freundeUnter != null && !((s.freunde != null ? s.freunde : 60) < b.freundeUnter)) return false;
    return true;
  }
  function verfuegbar(s, k) {
    if (k.nurFolge || k.system || k.aus) return false;
    if (s.monat < (k.abMonat != null ? k.abMonat : E.istHart(k) ? (R().schonzeit || 0) : 0)) return false;
    const a = E.alter(s);
    if (k.alter && (a < k.alter[0] || a > k.alter[1])) return false;
    const zuletzt = s.gesehen[k.id];
    if (zuletzt != null) {
      if (k.einmal) return false;
      if (s.monat - zuletzt < (k.pause != null ? k.pause : R().standardPause)) return false;
    }
    if (k.kalender && !k.kalender.includes(E.kalender(s))) return false;
    if (k.geburtstag && E.kalender(s) !== s.geburtsmonat) return false;
    return bedingungOk(s, k.bedingung);
  }
  function waehleZufall(liste, gewicht) {
    const summe = liste.reduce((a, x) => a + gewicht(x), 0);
    let r = E.rng() * summe;
    for (const x of liste) { r -= gewicht(x); if (r <= 0) return x; }
    return liste[liste.length - 1];
  }
  // Wert aus einer Alters-Staffel {"8": x, "12": y}: der höchste Schlüssel <= Alter
  function staffelWert(t, alter, std) {
    let c = std;
    for (const ab of Object.keys(t || {}).map(Number).sort((a, b) => a - b)) if (alter >= ab) c = t[ab];
    return c;
  }
  E.staffelWert = staffelWert;
  function kartenChance(s) { return staffelWert(R().kartenChance, E.alter(s), 0.6); }
  // Pech, Fallen und Abzocke: Schonzeit am Anfang, danach mit dem Alter häufiger
  const HART = ['Pech', 'Falle', 'Abzocke'];
  E.istHart = (k) => HART.includes(k.typ);
  function kartenGewicht(s, k) {
    const g = k.gewicht || 1;
    return E.istHart(k) ? g * staffelWert(R().hartGewicht, E.alter(s), 1) : g;
  }
  function ziehe(s) {
    // 1. fällige Folgekarte
    const i = s.plan.findIndex((p) => p.karte && p.m <= s.monat);
    if (i >= 0) { const p = s.plan.splice(i, 1)[0]; const k = E.karten[p.karte]; if (!(k.einmal && s.gesehen[k.id] != null)) return k; }
    // 2. Systemkarten (rot)
    const pauseOk = (id) => { const k = E.karten[id]; return s.gesehen[id] == null || s.monat - s.gesehen[id] >= k.pause; };
    if (s.gesundheit < R().rot && pauseOk('X02')) return E.karten.X02;
    if (s.laune < R().rot && pauseOk('X01')) return E.karten.X01;
    if (E.karten.X03 && (s.freunde != null ? s.freunde : 60) < R().rot && pauseOk('X03')) return E.karten.X03;
    // 4. Zufallskarte
    if (E.rng() > kartenChance(s)) return null;
    const moegl = E.daten.karten.filter((k) => verfuegbar(s, k));
    if (!moegl.length) return null;
    return waehleZufall(moegl, (k) => kartenGewicht(s, k));
  }

  // ---------- Effekte ----------
  function buche(akt, art, betrag, label) {
    if (!betrag) return;
    akt[art].push({ label, betrag: rund(betrag) });
  }
  // Platzhalter einer Variante jetzt festschreiben (für spätere Ereignisse, wenn die Variante nicht mehr aktiv ist)
  function aufloesen(s, x) {
    if (typeof x === 'string') return /^-?\$\w+$/.test(x) ? zahl(s, x) : text(s, x);
    if (Array.isArray(x)) return x.map((y) => aufloesen(s, y));
    if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = aufloesen(s, x[k]); return o; }
    return x;
  }
  function anwenden(s, eff, label) {
    if (!eff) return;
    const akt = s.akt; label = eff.label || label;
    if (eff.rein != null) { const n = zahl(s, eff.rein); s.tasche += n; buche(akt, 'rein', n, label); }
    if (eff.geld != null) { const n = zahl(s, eff.geld); s.tasche += n; buche(akt, 'raus', -n, label); }
    if (eff.sparen != null) { const n = zahl(s, eff.sparen); s.tasche -= n; s.gespart += n; buche(akt, 'weg', n, 'Spardose / Konto'); }
    if (eff.etf != null) { const n = zahl(s, eff.etf); s.tasche -= n; s.etf += n; s.etfEingezahlt += n; s.flags.etf = true; buche(akt, 'weg', n, 'ETF'); }
    if (eff.schulden) { s.schulden += eff.schulden; akt.notizen.push('Schulden bei den Eltern: ' + fmt(s.schulden) + ' (wird vom Taschengeld abgezogen)'); }
    if (eff.laune) s.laune += eff.laune;
    if (eff.gesundheit) s.gesundheit += eff.gesundheit;
    if (eff.freunde) s.freunde = klemm((s.freunde != null ? s.freunde : 60) + eff.freunde, 0, 100);
    if (eff.schule) s.schule += eff.schule;
    if (eff.regel) { s.regel = eff.regel; }
    if (eff.kinderkonto) s.kinderkonto = true;
    if (eff.sparplan) { s.sparplan += eff.sparplan; s.flags.etf = true; }
    if (eff.flag) Object.assign(s.flags, eff.flag);
    if (eff.ding) E.dingDazu(s, eff.ding);
    if (eff.dingWeg) s.zimmer = (s.zimmer || []).filter((d) => d.id !== eff.dingWeg);
    if (eff.laufend) {
      const l = Object.assign({}, eff.laufend);
      s.laufend = s.laufend.filter((x) => x.id !== l.id);
      if (l.monate) l.bis = s.monat + l.monate + 1; // gilt ab nächstem Monat für l.monate Monate
      s.laufend.push(l);
    }
    if (eff.weg) s.laufend = s.laufend.filter((x) => x.id !== eff.weg);
    if (eff.jobsHalbieren) s.laufend.forEach((l) => { if (l.job) { l.betrag = Math.round(l.betrag / 2); l.name += ' (halbiert)'; if (l.gesundheit) l.gesundheit /= 2; if (l.schule) l.schule /= 2; } });
    if (eff.jobPause) s.jobPause = Math.max(s.jobPause, eff.jobPause);
    if (eff.folge) [].concat(eff.folge).forEach((f) => s.plan.push({ m: s.monat + f.in, karte: f.karte }));
    if (eff.spaeter) [].concat(eff.spaeter).forEach((f) => s.plan.push({ m: s.monat + f.in, text: text(s, f.text), eff: aufloesen(s, f.eff) }));
    if (eff.text) akt.notizen.push(text(s, eff.text));
    s.laune = klemm(s.laune, 0, 100); s.gesundheit = klemm(s.gesundheit, 0, 100);
    if (eff.zufall) {
      const z = waehleZufall(eff.zufall, (x) => x.p);
      if (z.text) akt.notizen.push(text(s, z.text));
      anwenden(s, z.eff, label);
    }
  }

  // ---------- Monatsablauf ----------
  E.monatStart = function (s) {
    if (s.ende) return null;
    s.akt = { monat: s.monat, rein: [], raus: [], weg: [], notizen: [], karte: null, antwort: null, tipp: '' };
    const akt = s.akt;
    // Einkommen
    const tg = E.taschengeld(s);
    s.tasche += tg; buche(akt, 'rein', tg, 'Taschengeld');
    // laufende Posten
    s.laufend = s.laufend.filter((l) => !(l.bis != null && s.monat >= l.bis));
    for (const l of s.laufend) {
      if (l.betrag > 0 && l.job && s.jobPause > 0) { akt.notizen.push(l.name + ': diesen Monat Pause, kein Geld.'); continue; }
      if (l.betrag > 0) { s.tasche += l.betrag; buche(akt, 'rein', l.betrag, l.name); }
      else if (l.betrag < 0) { s.tasche += l.betrag; buche(akt, 'raus', -l.betrag, l.name); }
      if (l.laune) s.laune += l.laune;
      if (l.gesundheit) s.gesundheit += l.gesundheit;
      if (l.schule) s.schule += l.schule;
    }
    if (s.jobPause > 0) s.jobPause--;
    s.laune = klemm(s.laune, 0, 100); s.gesundheit = klemm(s.gesundheit, 0, 100);
    // Schulden bei den Eltern abstottern
    if (s.schulden > 0) {
      const rate = Math.min(s.schulden, Math.max(5, Math.round(tg * R().rueckzahlAnteil)));
      s.schulden -= rate; s.tasche -= rate; buche(akt, 'raus', rate, 'Rückzahlung an die Eltern');
    }
    // ETF-Sparplan
    if (s.sparplan > 0) {
      if (s.tasche >= s.sparplan) { s.tasche -= s.sparplan; s.etf += s.sparplan; s.etfEingezahlt += s.sparplan; buche(akt, 'weg', s.sparplan, 'ETF-Sparplan'); }
      else akt.notizen.push('Sparplan diesen Monat ausgesetzt: zu wenig Geld da.');
    }
    // geplante Ereignisse (keine Karten)
    const faellig = s.plan.filter((p) => !p.karte && p.m <= s.monat);
    s.plan = s.plan.filter((p) => p.karte || p.m > s.monat);
    for (const p of faellig) { if (p.text) akt.notizen.push(p.text); anwenden(s, p.eff, 'Ereignis'); }
    // Karte
    ausSpardose(s);
    const k = ziehe(s);
    if (k) { akt.karte = k.id; s.gesehen[k.id] = s.monat; s.statistik.karten++; if (k.varianten || k.staffel) akt.var = Object.assign({}, staffelWert(k.staffel, E.alter(s), {}), k.varianten ? k.varianten[Math.floor(E.rng() * k.varianten.length)] : {}); }
    return k;
  };

  // Was kostet eine Antwort sofort (ohne Zufall)? Vorschuss/Schulden-Antworten gelten als bezahlbar.
  E.kosten = function (s, eff) {
    if (!eff || eff.schulden) return 0;
    return -zahl(s, eff.rein || 0) - zahl(s, eff.geld || 0) + zahl(s, eff.sparen || 0) + zahl(s, eff.etf || 0);
  };
  E.geldDa = (s) => rund(Math.max(0, s.tasche) + s.gespart);
  E.leistbar = (s, k, i) => {
    const kosten = k.antworten.map((a) => E.kosten(s, a.eff)), min = Math.min(...kosten);
    if (kosten[i] <= E.geldDa(s) + 0.001) return true;
    return min > E.geldDa(s) + 0.001 && kosten[i] === min; // Sicherung: nie alles gesperrt
  };
  E.REGELN = { sparen: 'Alles in die Spardose 🐷', halb: 'Halb und halb ⚖️', ausgeben: 'Alles ausgeben 🍭' };
  E.karteText = (s, k) => ({ titel: text(s, k.titel), text: text(s, k.text), antworten: k.antworten.map((a) => ({ text: text(s, a.text), hinweis: text(s, a.hinweis), art: a.art })) });

  // Reicht das Portemonnaie nicht, wird sofort aus der Spardose bezahlt (kein verwirrendes Minus)
  function ausSpardose(s) {
    if (s.tasche >= 0 || s.gespart <= 0) return;
    const n = rund(Math.min(-s.tasche, s.gespart));
    s.gespart = rund(s.gespart - n); s.tasche = rund(s.tasche + n);
    s.akt.notizen.push('👛 Dein Portemonnaie hat nicht gereicht: ' + fmt(n) + ' aus der Spardose genommen.');
  }
  E.waehle = function (s, idx) {
    const k = E.karten[s.akt.karte]; const a = k.antworten[idx];
    s.akt.antwort = idx;
    anwenden(s, a.eff, k.titel);
    // Zählt als „sich was gönnen“: Ausgeben-Antworten, Dinge fürs Zimmer, Geld für Spaß oder Freunde (Geschenke, Kino …)
    const e = a.eff || {};
    if (a.art === 'ausgeben' || e.ding || (Number(e.geld) < 0 && ((e.laune || 0) > 0 || (e.freunde || 0) > 0))) s.akt.spass = true;
    ausSpardose(s);
    s.lebenslauf.push({ monat: s.monat, alter: E.alter(s), karte: k.id, titel: text(s, k.titel), antwort: text(s, a.text), art: a.art });
  };

  // Hat man sich diesen Monat selbst etwas gegönnt? Laufende Kosten (Handy, Abo, Futter) und Rückzahlungen zählen NICHT (Manu, 16.12.)
  E.gegoennt = (s) => !!(s.akt && ((s.akt.kiosk && Object.keys(s.akt.kiosk).length) || s.akt.wunschGekauft || s.akt.spass));

  // wahl: was mit dem Rest im Portemonnaie passiert ('sparen' | 'halb' | 'ausgeben'), jeden Monat neu
  E.monatEnde = function (s, wahl) {
    const akt = s.akt, r = R(), notizVorher = akt.notizen.length;
    let launeVoll = !!akt.wunschGekauft, launePlus = 0;
    wahl = wahl || 'sparen'; s.regel = wahl; akt.restWahl = null;
    // Monatsende bezieht sich auf ALLES, was man hat: Portemonnaie + Spardose (Manus Wunsch, 15.12.)
    const plan = E.restPlan(s, wahl);
    akt.einkauf = plan.ausgeben >= 1 ? E.einkauf(s, plan.ausgeben) : [];
    if (plan.ausgeben > 0 || s.tasche > 0) {
      const ausSpardose = Math.max(0, plan.ausgeben - Math.max(0, s.tasche));
      const inSpardose = Math.max(0, s.tasche - plan.ausgeben);
      if (plan.ausgeben > 0) buche(akt, 'raus', plan.ausgeben, ausSpardose > 0 ? 'Ausgegeben (auch aus der Spardose)' : 'Ausgegeben (Spaß & Kleinkram)');
      if (inSpardose > 0) buche(akt, 'weg', inSpardose, 'In die Spardose');
      s.gespart = rund(s.gespart + inSpardose - ausSpardose); s.tasche = 0;
      akt.restWahl = wahl === 'sparen' ? (inSpardose > 0 ? fmt(inSpardose) + ' in die Spardose 🐷' : 'Nichts ausgegeben 🐷')
        : wahl === 'halb' ? fmt(plan.ausgeben) + ' ausgegeben, ' + fmt(s.gespart) + ' bleiben in der Spardose ⚖️'
        : fmt(plan.ausgeben) + ' ausgegeben, Spardose leer 🍭';
      // Laune (Manus Wunsch, 15.12.): Alles ausgeben = Laune sofort 100. Halb-halb = +4, +8, +16 … je Monat in Folge
      if (plan.ausgeben >= 3 && wahl === 'ausgeben') { launeVoll = true; s.halbSerie = 0; }
      else if (plan.ausgeben >= 3 && wahl === 'halb') {
        s.halbSerie = (s.halbSerie || 0) + 1;
        const plus = Math.min(r.halbMax || 16, 2 * Math.pow(2, s.halbSerie)); // 4, 8, 16, 16 …
        launePlus = plus; // erst nach dem Einpendeln, damit die angezeigte Zahl stimmt
        akt.notizen.push('😊 Halb ausgegeben, halb gespart: Laune +' + plus + (s.halbSerie > 1 ? ' (' + s.halbSerie + ' Monate in Folge)' : '') + '.');
      } else s.halbSerie = 0;
    }
    if (launeVoll) akt.notizen.push('🤩 Alles ausgegeben: Laune auf 100!');
    // Freunde (Manus Wunsch, 15.12.): Wer teilt und was unternimmt, hat mehr Freunde. Spielsachen locken Besuch an.
    if (s.freunde == null) s.freunde = R().startFreunde || 60;
    const fAlt = s.freunde;
    if (plan.ausgeben >= 3 && wahl === 'ausgeben') s.freunde += r.freundeAusgeben || 4;
    else if (plan.ausgeben >= 3 && wahl === 'halb') s.freunde += r.freundeHalb || 2;
    if (plan.ausgeben >= 3 && wahl !== 'sparen') akt.spass = true; // alte Halb/Alles-Wahl (Bot)
    const gegoennt = E.gegoennt(s);
    if (gegoennt) s.freunde += Math.min(r.freundeZimmerMax || 3, (s.zimmer || []).length * (r.freundeProDing || 0.25)); // Besuch kommt nur, wenn man auch was unternimmt
    // Verzicht: Wer Monat für Monat gar nichts für sich ausgibt, verliert nach und nach Laune
    const ausgegeben = akt.raus.reduce((x, p) => x + p.betrag, 0);
    if (!gegoennt) {
      s.verzicht = (s.verzicht || 0) + 1;
      const minus = Math.min(r.verzichtMax || 16, Math.pow(2, s.verzicht)); // 2, 4, 8, 16, 16 …
      s.laune -= minus;
      s.freunde -= Math.min(r.freundeVerzichtMax || 6, 1 + s.verzicht); // wer nie mitmacht, verliert Freunde: −2, −3, −4 … bis −6
      akt.notizen.push(s.verzicht === 1 ? '🙁 Diesen Monat nichts für dich gekauft: Laune −' + minus + '.'
        : '🙁 Schon ' + s.verzicht + ' Monate nichts Schönes gekauft: Laune −' + minus + '. Gönn dir ab und zu was!');
    } else s.verzicht = 0;
    // Minus ausgleichen: erst Erspartes, dann ETF verkaufen, dann Vorschuss
    if (s.tasche < 0) {
      let fehlt = -s.tasche;
      const ausSpar = Math.min(fehlt, s.gespart); s.gespart -= ausSpar; fehlt -= ausSpar;
      if (ausSpar > 0) akt.notizen.push('Dein Geld hat nicht gereicht: ' + fmt(ausSpar) + ' aus dem Ersparten genommen.');
      const ausEtf = Math.min(fehlt, s.etf); s.etf -= ausEtf; fehlt -= ausEtf;
      if (ausEtf > 0) akt.notizen.push('Notverkauf: ' + fmt(ausEtf) + ' aus dem ETF genommen.');
      if (fehlt > 0) {
        // Pleite, abgemildert: kein Vorschuss, sondern Mithelfen im Haushalt (kostet Laune, kein Geld)
        s.flags.vorschuss = (s.flags.vorschuss || 0) + 1; s.laune -= 3;
        const kosten = s.laufend.filter((l) => l.betrag < 0 && !l.tier);
        if (kosten.length) s.laufend = s.laufend.filter((l) => !kosten.includes(l));
        s.laufend = s.laufend.filter((l) => l.id !== 'haushalt');
        s.laufend.push({ id: 'haushalt', name: 'Im Haushalt mithelfen', betrag: 0, laune: -2, bis: s.monat + 3 });
        akt.notizen.push('Pleite! Dir fehlen ' + fmt(fehlt) + '. Mama und Papa springen ein, dafür hilfst du 2 Monate extra im Haushalt.' + (kosten.length ? ' Gekündigt: ' + kosten.map((l) => l.name).join(', ') + '.' : ''));
      }
      // Notbremse der Eltern: bei hohen Schulden werden Abos und Verträge gekündigt
      if (s.schulden > r.notbremse) {
        const weg = s.laufend.filter((l) => l.betrag < 0 && !l.tier);
        if (weg.length) { s.laufend = s.laufend.filter((l) => !weg.includes(l)); s.laune -= 5; s.flags.notbremse = true;
          akt.notizen.push('Notbremse! Mama und Papa kündigen: ' + weg.map((l) => l.name).join(', ') + '.'); }
      }
      s.tasche = 0;
    }
    // Zinsen und ETF
    if (s.kinderkonto && r.zinsKinderkonto && s.gespart > 0) { const z = rund(s.gespart * r.zinsKinderkonto / 12); s.gespart += z; s.statistik.zinsen += z; if (z >= 0.01) buche(akt, 'rein', z, 'Zinsen (2 %)'); }
    if (s.etf > 0) {
      const mu = Math.log(1 + r.etfRenditeJahr) / 12, sd = r.etfSchwankungJahr / Math.sqrt(12);
      let g = 0; for (let i = 0; i < 6; i++) g += E.rng(); g = (g - 3) / Math.sqrt(0.5); // ~Normalverteilung
      const f = Math.exp(mu - sd * sd / 2 + sd * g);
      const diff = rund(s.etf * (f - 1)); s.etf += diff; s.statistik.etfGewinn += diff; akt.etfDiff = diff;
    }
    // Drift: Laune und Gesundheit pendeln sich ein, Grenzen
    if (!launePlus && !gegoennt && s.laune < r.launeZiel) { /* kein Hochpendeln, wenn man sich nichts gönnt */ } else if (!launePlus && !gegoennt) s.laune += (r.launeZiel - s.laune) * r.drift; // bei Halb-halb kein Einpendeln, damit +4/+8/+16 sichtbar sind
    s.gesundheit += (r.gesundheitZiel - s.gesundheit) * (r.gesundheitDrift || r.drift);
    s.laune += launePlus;
    if (gegoennt || s.freunde > (r.freundeZiel || 50)) s.freunde += ((r.freundeZiel || 50) - s.freunde) * (r.freundeDrift || 0.05);
    if (s.freunde < (r.rot || 25)) s.laune -= 2; // allein sein drückt auf die Laune
    s.freunde = klemm(Math.round(s.freunde * 10) / 10, 0, 100);
    if (Math.round(s.freunde) - Math.round(fAlt) <= -5) akt.notizen.push('👫 Deine Freunde haben dich diesen Monat kaum gesehen.');
    s.laune = launeVoll ? 100 : klemm(Math.round(s.laune * 10) / 10, 0, 100);
    s.gesundheit = klemm(Math.round(s.gesundheit * 10) / 10, 0, 100);
    s.schule = klemm(s.schule, 0, 100);
    ['tasche', 'gespart', 'etf', 'schulden'].forEach((k) => { s[k] = rund(s[k]); });
    // Kontoauszug
    const summe = (l) => rund(l.reduce((a, x) => a + x.betrag, 0));
    const auszug = {
      monat: s.monat, restWahl: akt.restWahl, einkauf: akt.einkauf, ausgegeben: plan.ausgeben, endNotizen: akt.notizen.slice(notizVorher), rein: akt.rein, raus: akt.raus, weg: akt.weg, notizen: akt.notizen,
      summeRein: summe(akt.rein), summeRaus: summe(akt.raus), summeWeg: summe(akt.weg),
      uebrig: s.tasche, vermoegen: E.vermoegen(s), etfDiff: akt.etfDiff || 0
    };
    auszug.tipp = tipp(s, auszug);
    s.statistik.rein += auszug.summeRein; s.statistik.raus += auszug.summeRaus;
    s.verlauf.push({ m: s.monat, v: auszug.vermoegen, l: s.laune, g: s.gesundheit, f: s.freunde });
    if (s.millionMonat == null && E.vermoegen(s) >= r.ziel && s.laune >= r.rot && s.gesundheit >= r.rot) s.millionMonat = s.monat;
    s.monat++;
    s.akt = null;
    if (s.millionMonat != null) s.ende = 'million';
    else if (E.alter(s) >= r.endAlterPrototyp) s.ende = 'prototyp';
    return auszug;
  };

  E.tipp = (s, a) => tipp(s, a);
  // Was würde die Wahl am Monatsende bewirken? Gesamtgeld = Portemonnaie + Spardose (ohne ETF)
  E.restPlan = function (s, wahl) {
    const gesamt = rund(Math.max(0, s.tasche) + s.gespart);
    const ausgeben = wahl === 'ausgeben' ? gesamt : wahl === 'halb' ? Math.floor(gesamt / 2) : 0;
    return { gesamt, ausgeben, bleibt: rund(gesamt - ausgeben) };
  };
  function tipp(s, a) {
    const L = [];
    if (a.notizen.some((n) => n.startsWith('Pleite'))) L.push('Ein kleiner Notgroschen in der Spardose hätte dich gerettet. 🐷');
    if (s.laufend.some((l) => l.id === 'spieleabo')) L.push('Prüf deine Abos: Kleine Beträge jeden Monat läppern sich.');
    if (s.gesundheit < 35) L.push('Deine Gesundheit ist niedrig. Pausen sind billiger als krank werden.');
    if ((s.freunde || 60) < 35) L.push('Deine Freunde sehen dich kaum. Lad mal jemanden ein oder geh mit ins Freibad!');
    if (s.laune < 35) L.push('Deine Laune ist im Keller. Gönn dir mal was Schönes mit Freunden.');
    if (a.etfDiff < -5) L.push('Der ETF ist gefallen. Keine Panik: Langfristig geht es im Schnitt bergauf.');
    if (a.etfDiff > 5) L.push('Dein ETF hat diesen Monat ' + fmt(a.etfDiff) + ' verdient, ganz ohne dein Zutun!');
    if (s.gespart < 20 && E.alter(s) < 13) L.push('Für größere Wünsche (Hamster, Skateboard) musst du ein paar Monate sparen. 🐷');
    const allg = ['Erst sparen, dann kaufen: Dann gehört es wirklich dir.', 'Kleine Beträge jeden Tag werden im Monat ganz schön viel.', 'Wer früh anfängt, braucht später viel weniger.', 'Frag dich vor jedem Kauf: Brauche ich das oder will ich es nur gerade?', 'Bonusgeld ist die beste Gelegenheit zum Sparen.'];
    if (!L.length) L.push(allg[s.monat % allg.length]);
    return L[0];
  }

  function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString('de-DE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €'; }
  E.fmt = fmt;

  // Projektion: so viel würde aus Betrag x bei 7 % bis Alter z
  E.projektion = (betrag, monatlich, vonAlter, bisAlter) => {
    const r = Math.pow(1 + R().etfRenditeJahr, 1 / 12) - 1; let v = betrag;
    for (let m = 0; m < (bisAlter - vonAlter) * 12; m++) v = v * (1 + r) + monatlich;
    return Math.round(v);
  };

  // Rückblick „Das hast du gelernt“
  E.gelernt = function (s) {
    const L = [], f = s.flags, ll = s.lebenslauf, hat = (art) => ll.filter((x) => x.art === art).length;
    if (s.gespart >= 500) L.push('🐷 Du startest mit ' + fmt(s.gespart) + ' Rücklage ins Erwachsenenleben. Das ist ein echter Vorsprung!');
    else L.push('🐷 Mit 18 wird alles teurer. Wer jetzt schon eine Rücklage hat, startet entspannter.');
    if (f.zinsWissen) L.push('📈 Zinseszins: Ab 18 kann dein Geld für dich arbeiten. Je früher, desto mehr.');
    if (f.aboGelernt || s.laufend.some((l) => l.id === 'spieleabo')) L.push('🔁 Gratis-Tests werden oft zu Abos. Immer eine Erinnerung zum Kündigen stellen!');
    if (hat('zocken') >= 2) L.push('🎰 Zocken (Schatzkisten, Packs, Hype-Coins) kostet fast immer mehr, als es bringt.');
    else if (f.abzockeErkannt) L.push('🕵️ Du hast Abzocke erkannt. Was zu gut klingt, ist meistens nicht wahr.');
    if (f.vorschuss) L.push('🐷 Ohne Rücklage warst du pleite. Ein Notgroschen schützt dich vor Haushaltsdienst.');
    if (f.warKrank) L.push('🛌 Zu viel Arbeit macht krank. Pausen sind Teil des Plans.');
    if (f.steuerWissen) L.push('🏛️ Steuern: Erst ab rund 12.000 € im Jahr fällig. Selbstständige legen 30 % zurück.');
    if ((s.freunde || 0) >= 70) L.push('👫 Du hast viele Freunde: Wer teilt und mitmacht, ist selten allein.');
    else if ((s.freunde || 0) < 40) L.push('👫 Nur sparen macht einsam. Ab und zu mit Freunden was unternehmen gehört dazu.');
    L.push('💡 Glück und Freunde zählen mit: Geld ist ein Werkzeug, nicht das Ziel.');
    return L.slice(0, 6);
  };

  // ---------- v1.0: Wunsch, Zimmer, Erfolge, Einkaufsliste ----------
  // Dinge im Zimmer: {id, emoji, name, monat}
  E.dingDazu = function (s, d) {
    s.zimmer = s.zimmer || [];
    if (s.zimmer.some((x) => x.id === d.id)) return false;
    s.zimmer.push({ id: d.id, emoji: d.emoji, name: d.name, monat: s.monat, preis: d.preis || 0 });
    s.gehabt = s.gehabt || []; if (!s.gehabt.includes(d.id)) s.gehabt.push(d.id); // verkaufte Dinge kommen nicht wieder auf die Wunschliste
    if (s.akt) (s.akt.neueDinge = s.akt.neueDinge || []).push(d.id);
    return true;
  };
  // Zimmer mit begrenztem Platz (Manu, 16.12.): Ist es voll, gibt es keine neuen Wünsche. Man entscheidet selbst, was auf den Flohmarkt kommt.
  const BEHALTEN = ['hamster', 'andenken', 'fahrtfoto', 'fuehrerschein']; // Tiere und Erinnerungen verkauft man nicht
  E.zimmerPlatz = () => R().zimmerPlatz || 12;
  E.zimmerVoll = (s) => (s.zimmer || []).length >= E.zimmerPlatz();
  E.verkaufbar = (d) => !BEHALTEN.includes(d.id);
  E.flohmarktPreis = (d) => Math.max(1, Math.round((d.preis || 5) * (R().flohmarktAnteil || 0.2)));
  // Wofür man zu alt ist: Wunsch-Dinge nach ihrem Wunschalter, Karten-Dinge nach 2 Jahren
  E.zuAlt = function (s, d) {
    if (!E.verkaufbar(d) || ['handy', 'konsole', 'roller', 'laptop', 'gitarre'].includes(d.id)) return false;
    const kauf = E.alter({ monat: d.monat || 0 }), w = (E.daten.wuensche || []).find((x) => x.id === d.id);
    return Math.max(kauf + 2, w ? w.alter[1] : 0) < E.alter(s);
  };
  E.verkaufen = function (s, id) {
    const d = (s.zimmer || []).find((x) => x.id === id);
    if (!d || !E.verkaufbar(d)) return 0;
    const geld = E.flohmarktPreis(d);
    s.zimmer = s.zimmer.filter((x) => x !== d);
    s.tasche = rund(s.tasche + geld); if (s.akt) buche(s.akt, 'rein', geld, 'Flohmarkt: ' + d.name);
    s.statistik.verkauft = (s.statistik.verkauft || 0) + 1;
    return geld;
  };
  E.wunschOptionen = function (s, n) {
    const a = E.alter(s), hat = new Set([...(s.zimmer || []).map((d) => d.id), ...(s.gehabt || [])]);
    const L = (E.daten.wuensche || []).filter((w) => a >= w.alter[0] && a <= w.alter[1] && !hat.has(w.id));
    L.sort((x, y) => x.preis - y.preis);
    if (L.length <= (n || 4)) return L;
    // günstig, mittel, teuer, sehr teuer: damit es kurze und lange Sparziele gibt
    const out = [], k = n || 4;
    for (let i = 0; i < k; i++) out.push(L[Math.round(i * (L.length - 1) / (k - 1))]);
    return [...new Set(out)];
  };
  E.wunschSetzen = function (s, id) { const w = (E.daten.wuensche || []).find((x) => x.id === id); s.wunsch = w ? Object.assign({}, w) : null; };
  E.wunschBereit = (s) => !!(s.wunsch && !E.zimmerVoll(s) && E.geldDa(s) + 0.001 >= s.wunsch.preis);
  // Laune durch einen Wunsch: je teurer im Verhältnis zum Taschengeld, desto mehr (v1.7, Manus Feedback)
  // Bezug = wunschLauneMonate × Taschengeld (8 Monate: mit 10 rund 144 €, Gitarre 150 € = +100, Drachen 25 € = +17)
  E.wunschLaunePlus = function (s, w) {
    const r = R(), bezug = Math.max(1, (r.wunschLauneMonate || 8) * (staffelWert(r.taschengeld, E.alter(s), 15) || 15));
    return Math.max(r.wunschLauneMin || 5, Math.min(100, Math.round(100 * w.preis / bezug)));
  };
  E.wunschKaufen = function (s) {
    if (!E.wunschBereit(s)) return false;
    const w = s.wunsch; let rest = w.preis;
    const ausTasche = Math.min(Math.max(0, s.tasche), rest); s.tasche = rund(s.tasche - ausTasche); rest -= ausTasche;
    s.gespart = rund(s.gespart - rest);
    const plus = E.wunschLaunePlus(s, w);
    s.laune = klemm(s.laune + plus, 0, 100);
    s.verzicht = 0;
    if (s.akt) { buche(s.akt, 'raus', w.preis, 'Wunsch: ' + w.name); s.akt.wunschGekauft = true; }
    E.dingDazu(s, w); s.wunsch = null;
    s.flags.wuensche = (s.flags.wuensche || 0) + 1;
    s.lebenslauf.push({ monat: s.monat, alter: E.alter(s), karte: 'wunsch', titel: 'Wunsch erfüllt', antwort: w.emoji + ' ' + w.name + ' (' + fmt(w.preis) + ')', art: 'sparen' });
    return true;
  };

  // Freunde als Anzahl (0–10): je 10 Punkte ein Freund
  // mit Puffer, damit die Zahl nicht an der Grenze hin- und herspringt
  E.freundeZahl = function (s) {
    const raw = Math.max(0, Math.min(10, (s.freunde != null ? s.freunde : 50) / 10));
    if (s.fz == null) s.fz = Math.round(raw);
    if (raw >= s.fz + 0.8) s.fz = Math.min(10, Math.floor(raw + 0.2));
    else if (raw <= s.fz - 0.8) s.fz = Math.max(0, Math.ceil(raw - 0.2));
    return s.fz;
  };
  // Traum mit 18 und Sterne am Ende
  E.traeume = () => R().traeume || [];
  E.traumSetzen = function (s, id) { const t = E.traeume().find((x) => x.id === id); if (t) s.traum = Object.assign({}, t); return !!t; };
  E.sterne = function (s) {
    const r = R(), L = [];
    L.push({ k: 'traum', ok: !!s.traum && E.vermoegen(s) >= s.traum.preis, text: s.traum ? 'Traum: ' + s.traum.emoji + ' ' + s.traum.name : 'Traum mit 18' });
    L.push({ k: 'laune', ok: s.laune >= (r.sterneLaune || 50), text: 'Gute Laune (ab ' + (r.sterneLaune || 50) + ')' });
    L.push({ k: 'freunde', ok: E.freundeZahl(s) >= (r.sterneFreunde || 5), text: 'Mindestens ' + (r.sterneFreunde || 5) + ' Freunde' });
    return L;
  };

  // Kiosk-Kacheln: 6 Sachen je Alter (4 für Laune, 2 für Freunde), mehrfach kaufbar, jedes weitere Mal im Monat halb so viel Freude
  E.kioskAngebot = (s) => staffelWert(R().kiosk, E.alter(s), []);
  E.kioskWirkung = function (s, x) {
    const n = (s.akt && s.akt.kiosk && s.akt.kiosk[x.id]) || 0, f = Math.pow(0.5, n);
    return { laune: Math.round(x.laune * f * 10) / 10, freunde: Math.round(x.freunde * f * 10) / 10, mal: n };
  };
  E.kioskKaufen = function (s, id) {
    const x = E.kioskAngebot(s).find((k) => k.id === id);
    if (!x || !s.akt || E.geldDa(s) + 0.001 < x.preis) return null;
    const w = E.kioskWirkung(s, x);
    s.tasche = rund(s.tasche - x.preis); const ausDose = s.tasche < 0 ? -s.tasche : 0;
    if (ausDose) { s.gespart = rund(s.gespart - ausDose); s.tasche = 0; }
    buche(s.akt, 'raus', x.preis, x.emoji + ' ' + x.name);
    s.akt.kiosk = s.akt.kiosk || {}; s.akt.kiosk[x.id] = (s.akt.kiosk[x.id] || 0) + 1;
    s.laune = klemm(s.laune + w.laune, 0, 100);
    s.freunde = klemm((s.freunde != null ? s.freunde : 60) + w.freunde, 0, 100);
    s.statistik.kiosk = (s.statistik.kiosk || 0) + 1;
    return { x, laune: w.laune, freunde: w.freunde, ausDose };
  };

  // Erfolge: einmal pro Leben, die UI zeigt sie als Pokal-Toast
  const ERFOLGE = [
    { id: 'hunderter', emoji: '💯', name: 'Erster Hunderter', text: '100 € auf einmal gehabt', t: (s) => E.geldDa(s) >= 100 },
    { id: 'tausender', emoji: '🤑', name: 'Tausender-Club', text: '1.000 € angespart', t: (s) => E.geldDa(s) >= 1000 },
    { id: 'zehntausend', emoji: '🏦', name: 'Kleine Bank', text: '10.000 € angespart', t: (s) => E.geldDa(s) >= 10000 },
    { id: 'wunsch1', emoji: '🎯', name: 'Wunsch erfüllt', text: 'Auf etwas gespart und es gekauft', t: (s) => (s.flags.wuensche || 0) >= 1 },
    { id: 'wunsch5', emoji: '🌟', name: 'Wunsch-Profi', text: '5 Wünsche selbst erspart', t: (s) => (s.flags.wuensche || 0) >= 5 },
    { id: 'zimmer5', emoji: '🏠', name: 'Schickes Zimmer', text: '5 Dinge im Zimmer', t: (s) => (s.zimmer || []).length >= 5 },
    { id: 'zimmer10', emoji: '🏰', name: 'Traumzimmer', text: '10 Dinge im Zimmer', t: (s) => (s.zimmer || []).length >= 10 },
    { id: 'serie3', emoji: '⚖️', name: 'Goldene Mitte', text: '3 Monate hintereinander halb-halb', t: (s) => (s.halbSerie || 0) >= 3 },
    { id: 'abzocke', emoji: '🕵️', name: 'Abzock-Detektiv', text: 'Eine Abzocke durchschaut', t: (s) => !!s.flags.abzockeErkannt },
    { id: 'stopp', emoji: '✋', name: 'Stopp gesagt', text: 'Beim Zocken rechtzeitig aufgehört', t: (s) => !!s.flags.stoppGelernt },
    { id: 'abo', emoji: '✂️', name: 'Abo-Killer', text: 'Ein vergessenes Abo gekündigt', t: (s) => !!s.flags.aboGelernt },
    { id: 'beliebt', emoji: '👫', name: 'Mega beliebt', text: 'Freunde auf 90', t: (s) => (s.freunde || 0) >= 90 },
    { id: 'party', emoji: '🥳', name: 'Party-König', text: 'Eine große Geburtstagsparty gefeiert', t: (s) => !!s.flags.grossParty },
    { id: 'laune100', emoji: '🤩', name: 'Bestens gelaunt', text: 'Laune auf 100', t: (s) => s.monat > 2 && s.laune >= 100 },
    { id: 'job', emoji: '💼', name: 'Erster Job', text: 'Dein erstes eigenes Geld verdient', t: (s) => E.jobEinkommen(s) > 0 },
    { id: 'pleite', emoji: '🧹', name: 'Aus Fehlern gelernt', text: 'Pleite gewesen und weitergemacht', t: (s) => !!s.flags.vorschuss },
    { id: 'zinsen', emoji: '🧮', name: 'Zinseszins-Wissen', text: 'Onkel Ralfs Trick verstanden', t: (s) => !!s.flags.zinsWissen }
  ];
  E.ERFOLGE = ERFOLGE;
  E.neueErfolge = function (s) {
    s.erfolge = s.erfolge || {};
    const neu = ERFOLGE.filter((e) => !s.erfolge[e.id] && e.t(s));
    neu.forEach((e) => { s.erfolge[e.id] = s.monat; });
    return neu;
  };

  // Was man fürs "Ausgeben" bekommt: lustige Einkaufsliste nach Betrag und Alter
  E.einkauf = function (s, betrag) {
    const a = E.alter(s);
    const kat = a < 11 ? [['🍭', 'Lolli', 1], ['🧃', 'Saft', 1.5], ['🌟', 'Sticker', 2], ['🍦', 'Eis', 2], ['🎈', 'Furzkissen', 3], ['📒', 'Comic', 5], ['🧸', 'Glibber-Schleim', 4], ['🃏', 'Sammelkarten', 3]]
      : a < 14 ? [['🥤', 'Bubble Tea', 5], ['🍟', 'Pommes', 4], ['🎮', 'In-Game-Skin', 8], ['🎧', 'Handy-Ständer', 6], ['🍫', 'Schoki', 2], ['🎬', 'Kino', 9], ['💅', 'Glitzer-Zeug', 5], ['🃏', 'Sammelkarten', 3]]
      : [['🍔', 'Burger', 9], ['☕', 'Iced Latte', 5], ['🎮', 'Spiel im Sale', 20], ['👕', 'T-Shirt', 15], ['🎟️', 'Party-Eintritt', 12], ['🍕', 'Pizza mit allen', 10], ['💄', 'Make-up / Gel', 8], ['🎧', 'Ohrstöpsel', 15]];
    let rest = betrag; const L = []; let n = 0;
    while (rest >= 1 && n++ < 30) {
      const pass = kat.filter((x) => x[2] <= rest); if (!pass.length) break;
      const x = pass[Math.floor(E.rng() * pass.length)]; rest -= x[2];
      const f = L.find((y) => y[1] === x[1]); if (f) f[3]++; else L.push([x[0], x[1], x[2], 1]);
    }
    return L.map((x) => x[0] + ' ' + (x[3] > 1 ? x[3] + '× ' : '') + x[1]);
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = E; else global.MM = E;
})(typeof window !== 'undefined' ? window : globalThis);
