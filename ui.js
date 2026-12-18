// Mission Million – Oberfläche v1.0 (Zimmer, Wunsch, schnelle Monate)
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const SPEICHER = 'missionMillion.stand', OPT = 'missionMillion.optionen', BESTEN = 'missionMillion.besten';
  let s = null, phase = null, auszug = null, auswahl = -1, figurWahl = 'lena', busy = false;
  let opt = Object.assign({ hinweise: true, ton: true, musik: true }, JSON.parse(localStorage.getItem(OPT) || '{}'));

  // Hintergrundmusik (Suno, Manu 16.12.): zwei Songs im Wechsel, leise. Startet erst nach einem Antippen (Handy-Regel).
  const musik = (() => {
    const LIEDER = ['musik/song1.mp3', 'musik/song2.mp3'], LAUT = 0.35;
    let a = null, nr = Math.floor(Math.random() * LIEDER.length), an = false;
    function spiele() {
      if (!a) { a = new Audio(); a.preload = 'auto'; a.addEventListener('ended', () => { nr = (nr + 1) % LIEDER.length; a.src = LIEDER[nr]; a.play().catch(() => {}); }); }
      if (!a.src) a.src = LIEDER[nr];
      a.volume = LAUT; a.play().catch(() => {});
    }
    return {
      start() { an = true; if (opt.musik) spiele(); },
      stopp() { if (a) a.pause(); },
      umschalten() { if (opt.musik && an) spiele(); else if (a) a.pause(); },
      sichtbar(v) { if (!a || !opt.musik || !an) return; if (v) a.play().catch(() => {}); else a.pause(); }
    };
  })();
  document.addEventListener('visibilitychange', () => musik.sichtbar(!document.hidden));
  let alt = null; // letzte Balkenwerte, für Aufblinken

  const TYPNAME = { Alltag: 'Alltag', Kette: 'Entscheidung', Bonus: 'Geldsegen 🎁', Falle: 'Achtung, Falle!', Abzocke: 'Vorsicht, Abzocke!', Pech: 'Pech gehabt', 'Side-Hustle': 'Geld verdienen', Wissen: 'Wusstest du?', Gesundheit: 'Gesundheit', Laune: 'Laune', Ehrlichkeit: 'Ehrlich?' };
  const MKURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => MM.fmt(n);
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));
  const zeige = (id) => ['start', 'spiel', 'ende'].forEach((x) => $(x).classList.toggle('hidden', x !== id));
  const stufe = (alter) => (alter < 13 ? '08' : alter < 22 ? '15' : alter < 36 ? '27' : alter < 58 ? '45' : '70');
  const bild = (figur, alter) => 'bilder/' + figur + '_' + stufe(alter) + '.webp';
  const bildFrei = (figur, alter) => 'bilder/' + figur + '_' + stufe(alter) + '_frei.webp';

  // ---------- Ton (WebAudio, keine Dateien) ----------
  let ac = null;
  function ton(art) {
    if (!opt.ton) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const noten = { tipp: [660], ok: [523, 784], geld: [784, 988, 1319], muenze: [1175, 1568], pech: [330, 247], kauf: [523, 659, 784, 1046, 1318], erfolg: [784, 988, 1175, 1568], blaetter: [440] }[art] || [600];
      noten.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.08;
        o.type = art === 'blaetter' ? 'sine' : 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(art === 'blaetter' ? 0.05 : 0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.16);
      });
    } catch (e) { /* ohne Ton weiter */ }
  }

  // ---------- Speichern ----------
  function speichern() { if (s) localStorage.setItem(SPEICHER, JSON.stringify({ s, phase, auszug, auswahl })); }
  function laden() { try { return JSON.parse(localStorage.getItem(SPEICHER)); } catch (e) { return null; } }
  function nachruesten(x) { if (x.freunde == null) x.freunde = 50; x.zimmer = x.zimmer || []; x.erfolge = x.erfolge || {}; if (x.wunsch === undefined) x.wunsch = null; return x; }

  // ---------- Kopf, Balken, Zimmer ----------
  function kopf() {
    const alter = MM.alter(s);
    $('avatarImg').src = bild(s.figur, alter);
    $('kName').textContent = s.name;
    $('kInfo').textContent = alter + ' Jahre · ' + MM.MONATE[MM.kalender(s)];
    $('kRunde').textContent = 'Monat ' + MM.rundeNr(s) + ' von ' + MM.rundenGesamt();
    const v = MM.vermoegen(s);
    $('bVerm').textContent = fmt(v);
    const anteil = v <= 0 ? 0 : Math.min(1, Math.log10(1 + v) / 6);
    $('barVerm').style.width = (anteil * 100) + '%';
    $('barVerm').classList.toggle('rot', v < 0);
    $('bLaune').textContent = Math.round(s.laune); $('barLaune').style.width = s.laune + '%'; $('barLaune').classList.toggle('rot', s.laune < 25);
    const fz = MM.freundeZahl(s);
    // Freunde oben als 0–100 wie die Laune (v1.7); die Anzahl Freunde steht im Zimmer
    const fp = Math.round(s.freunde != null ? s.freunde : 50);
    $('bGes').textContent = fp; $('barGes').style.width = fp + '%'; $('barGes').classList.toggle('rot', fp < 25);
    // Aufblinken bei Änderung
    const neu = { v, l: Math.round(s.laune), g: fz, fp };
    if (alt) {
      blink('bVerm', neu.v - alt.v); blink('bLaune', neu.l - alt.l); blink('bGes', neu.fp - alt.fp);
      if (neu.g !== alt.g) freundWechsel(neu.g - alt.g, neu.g);
    }
    alt = neu;
    zimmer(); wunschLeiste(); traumZeile();
  }
  const FREUNDNAMEN = ['Tim', 'Mia', 'Noah', 'Emma', 'Paul', 'Lina', 'Elias', 'Sophie', 'Ali', 'Hannah', 'Luca', 'Mila'];
  function freundWechsel(d, zahl) {
    const n = FREUNDNAMEN[(s.monat * 7 + zahl * 3) % FREUNDNAMEN.length];
    if (d > 0) { blase('🎉 ' + n + ' ist jetzt dein Freund! Du hast ' + zahl + ' Freunde.', 'wichtig'); ton('erfolg'); }
    else blase('😢 ' + n + ' hat kaum noch Zeit für dich. Nur noch ' + zahl + (zahl === 1 ? ' Freund.' : ' Freunde.'), 'wichtig');
  }
  function traumZeile() {
    const T = $('traumZeile'); if (!T) return;
    if (!s.traum) { T.innerHTML = ''; T.classList.add('hidden'); return; }
    const v = MM.vermoegen(s), p = Math.max(0, Math.min(1, v / s.traum.preis));
    T.classList.remove('hidden'); T.classList.toggle('geschafft', p >= 1);
    T.innerHTML = '<span>🌟 Traum mit 18: ' + s.traum.emoji + ' ' + esc(s.traum.name) + '</span><span class="tz-bar"><i style="width:' + (p * 100) + '%"></i></span><b>' + fmt(Math.max(0, Math.floor(v))) + ' / ' + fmt(s.traum.preis) + '</b>';
  }
  function blink(id, d) {
    if (Math.abs(d) < 0.5) return;
    const el = $(id); el.classList.remove('hoch', 'runter'); void el.offsetWidth; el.classList.add(d > 0 ? 'hoch' : 'runter');
  }

  function stimmung() {
    if (s.gesundheit < 30) return { k: 'krank', e: '🤒' };
    if (s.laune >= 75) return { k: 'froh', e: '😄' };
    if (s.laune >= 45) return { k: 'normal', e: '🙂' };
    if (s.laune >= 25) return { k: 'muede', e: '😕' };
    return { k: 'traurig', e: '😢' };
  }
  // Fenster zeigt die Jahreszeit
  function wetter(m) { return m === 11 || m <= 1 ? { k: 'winter', e: '❄️' } : m <= 4 ? { k: 'fruehling', e: '🌸' } : m <= 7 ? { k: 'sommer', e: '☀️' } : { k: 'herbst', e: '🍂' }; }
  // feste Plätze im Zimmer (in %): erst Regal, dann Boden
  const PLATZ = [[27, 46], [37, 46], [47, 46], [57, 46], [8, 82], [20, 86], [32, 82], [44, 86], [56, 82], [17, 46], [28, 16], [7, 50]];
  function zimmer() {
    const alter = MM.alter(s), m = MM.kalender(s), st = stimmung(), w = wetter(m);
    // Stimmungsbild (froh/traurig/krank), sonst das normale Bild
    const img = $('figurImg'), normal = bildFrei(s.figur, alter);
    const src = ['froh', 'traurig', 'krank'].includes(st.k) && alter < 18 ? normal.replace('_frei', '_' + st.k + '_frei') : normal;
    if (img.dataset.src !== src) { img.dataset.src = src; img.onerror = () => { img.onerror = null; img.src = normal; }; img.src = src; }
    $('figurBox').className = 'figurbox ' + st.k;
    $('stimmung').textContent = st.e;
    $('fenster').className = 'fenster ' + w.k; $('fensterWetter').textContent = w.e;
    $('kalM').textContent = MKURZ[m]; $('kalJ').textContent = alter;
    const fz = MM.freundeZahl(s);
    $('freundeZimmer').innerHTML = '<span class="fzk">' + (fz ? '🧒'.repeat(fz) : '🫥') + '</span><b>' + fz + (fz === 1 ? ' Freund' : ' Freunde') + '</b>';
    const neu = (s.akt && s.akt.neueDinge) || [];
    $('dinge').innerHTML = (s.zimmer || []).slice(-PLATZ.length).map((d, i) =>
      `<button class="ding${neu.includes(d.id) ? ' neu' : ''}" style="left:${PLATZ[i][0]}%;top:${PLATZ[i][1]}%" data-name="${esc(d.name)}">${d.emoji}</button>`).join('');
    $('dinge').querySelectorAll('.ding').forEach((b) => b.onclick = (e) => { e.stopPropagation(); blase('🏠 ' + b.dataset.name, 'info'); ton('tipp'); });
  }
  function wunschLeiste() {
    const L = $('wunschLeiste'), w = s.wunsch;
    if (MM.zimmerVoll(s)) { L.innerHTML = '<span class="wl-ziel">🧹</span><span class="wl-text"><b>Zimmer voll!</b> Tipp hier und verkauf alte Sachen.</span><span class="wl-zahl">' + s.zimmer.length + ' / ' + MM.zimmerPlatz() + '</span>'; L.classList.remove('bereit'); return; }
    if (!w) { L.innerHTML = '<span class="wl-ziel">🎯</span><span class="wl-text">Wünsch dir was! Tipp hier.</span>'; L.classList.remove('bereit'); return; }
    const da = MM.geldDa(s), p = Math.min(1, da / w.preis);
    L.classList.toggle('bereit', MM.wunschBereit(s));
    L.innerHTML = `<span class="wl-ziel">${w.emoji}</span><span class="wl-text"><b>${esc(w.name)}</b><span class="wl-bar"><i style="width:${p * 100}%"></i></span></span><span class="wl-zahl">${MM.wunschBereit(s) ? 'Kaufen! 🎉' : fmt(Math.floor(da)) + ' / ' + fmt(w.preis)}</span>`;
  }

  // ---------- Effekte: schwebende Zahlen, Sprechblasen, Toasts, Konfetti ----------
  function schwebe(text, art, verz) {
    setTimeout(() => {
      const el = document.createElement('div'); el.className = 'schwebe ' + (art || ''); el.textContent = text;
      el.style.left = (18 + Math.random() * 40) + '%';
      $('schweber').appendChild(el); setTimeout(() => el.remove(), 1900);
    }, verz || 0);
  }
  function blase(text, art) {
    const el = document.createElement('div'); el.className = 'blase ' + (art || ''); el.textContent = text;
    el.onclick = () => el.remove();
    $('blasen').appendChild(el);
    while ($('blasen').children.length > 3) $('blasen').firstChild.remove();
    // lange genug zum Lesen für Leseanfänger: je Zeichen 0,15 s, mindestens 6 s (wichtig 9 s); antippen schließt sie
    const ms = Math.max(art === 'wichtig' ? 9000 : 6000, text.length * 150);
    setTimeout(() => { el.classList.add('weg'); setTimeout(() => el.remove(), 400); }, ms);
  }
  function toast(html) {
    const el = document.createElement('div'); el.className = 'toast'; el.innerHTML = html;
    $('toasts').appendChild(el); setTimeout(() => { el.classList.add('weg'); setTimeout(() => el.remove(), 500); }, 3200);
  }
  function konfetti(zeichen) {
    const box = $('konfetti'), Z = zeichen || ['🎉', '✨', '⭐', '💛', '🎊'];
    for (let i = 0; i < 36; i++) {
      const el = document.createElement('span'); el.textContent = Z[i % Z.length];
      el.style.left = Math.random() * 100 + '%'; el.style.animationDelay = Math.random() * 0.5 + 's'; el.style.fontSize = (16 + Math.random() * 18) + 'px';
      box.appendChild(el); setTimeout(() => el.remove(), 2600);
    }
  }
  function erfolgeZeigen() {
    MM.neueErfolge(s).forEach((e, i) => setTimeout(() => { toast(`<b>🏅 Erfolg: ${esc(e.name)}</b><br>${e.emoji} ${esc(e.text)}`); ton('erfolg'); }, 600 + i * 900));
  }
  function notizenZeigen(L) {
    (L || []).forEach((n, i) => setTimeout(() => blase(n, /Pleite|fehlen|Betrüger|nicht gereicht/.test(n) ? 'wichtig' : ''), i * 350));
  }

  // ---------- Monat ----------
  async function naechsterMonat() {
    if (s.ende) return ende();
    busy = true;
    const geburtstag = s.monat > 0 && s.monat % 12 === 0;
    $('buehne').innerHTML = '';
    const k = MM.monatStart(s);
    auswahl = -1;
    // Kalender blättert, Geld klimpert
    const kal = $('kal'); kal.classList.remove('blaettern'); void kal.offsetWidth; kal.classList.add('blaettern'); ton('blaettern');
    kopf();
    s.akt.rein.forEach((p, i) => schwebe('+' + fmt(p.betrag) + ' ' + (p.label === 'Taschengeld' ? '💶' : p.label), 'plus', 150 + i * 280));
    s.akt.raus.forEach((p, i) => schwebe('−' + fmt(p.betrag) + ' ' + p.label, 'minus', 450 + i * 280));
    if (s.akt.rein.length) setTimeout(() => ton('muenze'), 200);
    notizenZeigen(s.akt.notizen);
    phase = k ? 'karte' : 'geld';
    speichern();
    if (geburtstag) await party();
    await warte(k ? 450 : 250);
    busy = false;
    if (k) karte(); else geldwahl();
  }

  function party() {
    return new Promise((fertig) => {
      const alter = MM.alter(s), tgAlt = MM.daten.regeln.taschengeld[String(Math.min(alter - 1, 17))], tg = MM.taschengeld(s);
      $('partyInhalt').innerHTML = `<div class="partyKopf">🎂</div><h2>Happy Birthday!</h2><p>Du bist jetzt <b>${alter}</b>!</p>
        ${tg > tgAlt ? `<p class="mehr">💶 Mehr Taschengeld: <s>${fmt(tgAlt)}</s> <b>${fmt(tg)}</b></p>` : `<p class="klein">Taschengeld bleibt bei ${fmt(tg)}.</p>`}
        ${(s.zimmer || []).some((d) => MM.zuAlt(s, d)) ? `<p class="mehr">🧹 Dafür bist du eigentlich zu groß: ${s.zimmer.filter((d) => MM.zuAlt(s, d)).map((d) => d.emoji).join(' ')}<br><small>Verkauf es auf dem Flohmarkt, dann hast du Platz und Geld!</small></p>` : ''}
        <p class="klein">Mit dem neuen Alter kommen neue Wünsche und neue Versuchungen.</p>
        <button class="btn gold gross" id="partyOk">Weiter ▶</button>`;
      oeffne('party'); konfetti(['🎂', '🎈', '🎉', '🎁', '✨']); ton('kauf');
      $('partyOk').onclick = () => { $('party').classList.add('hidden'); fertig(); };
    });
  }

  // Wirkung einer Antwort als kleine Symbole (wie bei Reigns: man sieht, WAS sich bewegt)
  function chips(k, i) {
    const eff = k.antworten[i].eff || {}, L = [];
    const kosten = MM.kosten(s, eff);
    if (kosten > 0.001) L.push(`<span class="chip minus">−${fmt(kosten)}</span>`);
    else if (kosten < -0.001) L.push(`<span class="chip plus">+${fmt(-kosten)}</span>`);
    if (eff.laufend && Number(eff.laufend.betrag)) { const b = Number(eff.laufend.betrag); L.push(`<span class="chip ${b < 0 ? 'minus' : 'plus'}">${b < 0 ? '−' : '+'}${fmt(Math.abs(b))}/Monat</span>`); }
    const pfeil = (v) => (v >= 10 ? (v > 0 ? '▲▲' : '▼▼') : v <= -10 ? '▼▼' : v > 0 ? '▲' : '▼');
    const laune = (eff.laune || 0) + ((eff.laufend && eff.laufend.laune) ? eff.laufend.laune * 3 : 0);
    const ges = (eff.gesundheit || 0) + ((eff.laufend && eff.laufend.gesundheit) ? eff.laufend.gesundheit * 3 : 0);
    if (laune) L.push(`<span class="chip ${laune > 0 ? 'gut' : 'schlecht'}">😊${pfeil(laune)}</span>`);
    if (ges && MM.alter(s) >= 18) L.push(`<span class="chip ${ges > 0 ? 'gut' : 'schlecht'}">❤️${pfeil(ges)}</span>`); // Kinderversion ohne Gesundheit
    if (eff.freunde) L.push(`<span class="chip ${eff.freunde > 0 ? 'gut' : 'schlecht'}">👫${pfeil(eff.freunde)}</span>`);
    if (eff.ding) L.push(`<span class="chip chipding">+${eff.ding.emoji} ins Zimmer</span>`);
    if (eff.zufall) L.push('<span class="chip zufall">🎲</span>');
    if (eff.folge || eff.spaeter) L.push('<span class="chip zufall">⏳</span>');
    return L.join('');
  }

  function karte() {
    const k = MM.karten[s.akt.karte], t = MM.karteText(s, k);
    const leist = t.antworten.map((a, i) => MM.leistbar(s, k, i));
    const wisch = t.antworten.length === 2 && leist[0] && leist[1];
    $('buehne').innerHTML = `<div class="karte spielkarte t-rand-${esc(k.typ)}" id="spielkarte">
      <div class="kbild t-${esc(k.typ)}"><span class="typ">${esc(TYPNAME[k.typ] || k.typ)}</span><span class="kemoji">${k.emoji || '🃏'}</span>
        ${wisch ? `<div class="wischlabel links">${esc(t.antworten[0].text)}</div><div class="wischlabel rechts">${esc(t.antworten[1].text)}</div>` : ''}</div>
      <div class="kinhalt"><h2>${esc(t.titel)}</h2><p>${esc(t.text)}</p>
      ${t.antworten.map((a, i) => leist[i]
        ? `<button class="antwort${i === auswahl ? ' aktiv' : ''}" data-i="${i}"><span class="atext">${esc(a.text)}</span><span class="chips">${chips(k, i)}</span></button>${i === auswahl && opt.hinweise ? `<div class="hinweis">💡 ${esc(a.hinweis)}</div>` : ''}`
        : `<button class="antwort gesperrt" disabled>🔒 ${esc(a.text)}<small>Dir fehlen noch ${fmt(MM.kosten(s, k.antworten[i].eff) - MM.geldDa(s))}.</small></button>`).join('')}
      ${auswahl >= 0 && opt.hinweise ? '<button class="btn gold gross bestaetigen" id="okBtn">✔ Das nehme ich</button>' : wisch ? '<div class="klein wischtipp">← Karte wischen oder antippen →</div>' : ''}
      </div></div>`;
    $('buehne').querySelectorAll('.antwort:not(.gesperrt)').forEach((b) => b.onclick = () => tippe(+b.dataset.i));
    if ($('okBtn')) { $('okBtn').onclick = () => bestaetige(); $('okBtn').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    if (wisch) wischen($('spielkarte'));
  }

  // Wischen wie bei Reigns: links = erste Antwort, rechts = zweite
  function wischen(el) {
    let x0 = null, dx = 0, id = null;
    const bild = el.querySelector('.kbild');
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; x0 = e.clientX; dx = 0; id = e.pointerId; el.setPointerCapture(id); el.style.transition = 'none'; });
    el.addEventListener('pointermove', (e) => {
      if (x0 == null) return; dx = e.clientX - x0;
      el.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
      bild.classList.toggle('zeigtLinks', dx < -30); bild.classList.toggle('zeigtRechts', dx > 30);
    });
    const los = () => {
      if (x0 == null) return; x0 = null; el.style.transition = 'transform .25s';
      if (Math.abs(dx) > 90) { el.style.transform = `translateX(${dx > 0 ? 500 : -500}px) rotate(${dx > 0 ? 25 : -25}deg)`; setTimeout(() => bestaetige(dx > 0 ? 1 : 0), 180); }
      else { el.style.transform = ''; bild.classList.remove('zeigtLinks', 'zeigtRechts'); }
    };
    el.addEventListener('pointerup', los); el.addEventListener('pointercancel', los);
  }

  function tippe(i) {
    if (busy) return;
    if (!opt.hinweise) return bestaetige(i);
    if (i === auswahl) return;
    auswahl = i; ton('tipp'); karte(); speichern();
  }

  function bestaetige(i) {
    if (busy) return; busy = true;
    if (i != null) auswahl = i;
    const k = MM.karten[s.akt.karte], t = MM.karteText(s, k), vorher = s.akt.notizen.length;
    MM.waehle(s, auswahl);
    s.akt.wahl = { emoji: k.emoji, titel: t.titel, antwort: t.antworten[auswahl].text };
    const neu = s.akt.notizen.slice(vorher);
    ton(k.typ === 'Pech' || k.typ === 'Abzocke' ? 'ok' : 'ok');
    kopf();
    const raus = MM.kosten(s, k.antworten[auswahl].eff);
    if (raus > 0.001) schwebe('−' + fmt(raus), 'minus'); else if (raus < -0.001) { schwebe('+' + fmt(-raus), 'plus'); ton('muenze'); }
    if ((s.akt.neueDinge || []).length) { konfetti(['✨', '⭐']); ton('kauf'); }
    notizenZeigen(neu);
    erfolgeZeigen();
    phase = 'geld'; speichern();
    const karteEl = $('spielkarte');
    if (karteEl && !karteEl.style.transform) karteEl.classList.add('raus');
    setTimeout(() => { busy = false; geldwahl(); }, 380);
  }

  // Monatsende: 6 Kiosk-Kacheln (4 Laune, 2 Freunde), beliebig oft antippen, dann Rest in die Spardose
  function geldwahl() {
    const da = MM.geldDa(s), w = s.wunsch, bereit = MM.wunschBereit(s);
    const gekauft = MM.gegoennt(s); // dann kostet Sparen keine Laune
    const minus = Math.min(16, Math.pow(2, (s.verzicht || 0) + 1));
    const angebot = MM.kioskAngebot(s);
    const wirk = (v, e) => (v >= 0.5 ? `<span class="kw ${e === '👫' ? 'fr' : 'la'}">${e}+${Math.round(v)}</span>` : '');
    $('buehne').innerHTML = `<div class="geldwahl">
      ${bereit ? `<button class="btn gold gross kaufbtn" id="kaufBtn">🎉 ${w.emoji} ${esc(w.name)} kaufen (${fmt(w.preis)})</button>` : ''}
      <div class="restfrage">Du hast <b>${fmt(da)}</b>${s.gespart > 0 && s.tasche > 0 ? ` <small>(👛 ${fmt(s.tasche)} + 🐷 ${fmt(s.gespart)})</small>` : ''}. Gönnst du dir was?</div>
      <div class="kiosk">${angebot.map((x) => {
        const wk = MM.kioskWirkung(s, x), n = wk.mal, zuTeuer = da + 0.001 < x.preis;
        return `<button class="kachel${x.freunde ? ' freundlich' : ''}${zuTeuer ? ' zuteuer' : ''}" data-kiosk="${x.id}" ${zuTeuer ? 'disabled' : ''}>
          ${n ? `<span class="anzahl">${n}×</span>` : ''}<span class="ke">${x.emoji}</span><b>${esc(x.name)}</b>
          <span class="kp">${fmt(x.preis)}</span><span class="kws">${wirk(wk.laune, '😊')}${wirk(wk.freunde, '👫')}</span></button>`;
      }).join('')}</div>
      <button class="btn gross sparbtn" id="sparBtn">🐷 ${da >= 0.5 ? 'Rest (' + fmt(da) + ') sparen' : 'Weiter'} und Monat beenden</button>
      <div class="klein">${gekauft ? '✅ Du hast dir diesen Monat schon was gegönnt.' : '🙁 Nichts kaufen kostet diesen Monat Laune −' + minus + '.'}
      ${w && !bereit ? `<br>🎯 Für ${w.emoji} ${esc(w.name)} fehlen noch ${fmt(Math.ceil(w.preis - da))}.` : ''}</div>
    </div>`;
    $('buehne').querySelectorAll('[data-kiosk]').forEach((b) => b.onclick = () => kioskKauf(b.dataset.kiosk, b));
    $('sparBtn').onclick = () => monatAbschluss('sparen', $('sparBtn'));
    if ($('kaufBtn')) $('kaufBtn').onclick = wunschKaufen;
  }

  function kioskKauf(id, knopf) {
    if (busy) return;
    const w = s.wunsch, warBereit = w && MM.wunschBereit(s);
    const r = MM.kioskKaufen(s, id);
    if (!r) return;
    ton('muenze');
    schwebe(r.x.emoji + ' −' + fmt(r.x.preis), 'minus');
    if (r.laune >= 0.5) schwebe('😊 +' + Math.round(r.laune), 'plus', 180);
    if (r.freunde >= 0.5) schwebe('👫 +' + Math.round(r.freunde), 'plus', 360);
    if (r.ausDose) blase('🐷 Portemonnaie leer: ' + fmt(r.ausDose) + ' aus der Spardose genommen.' + (w ? ' Dein Wunsch rückt weiter weg!' : ''), 'wichtig');
    else if (warBereit && !MM.wunschBereit(s)) blase('Oh! Jetzt reicht es nicht mehr für ' + w.emoji + ' ' + w.name + '.', 'wichtig');
    kopf(); erfolgeZeigen(); speichern();
    geldwahl();
    const neu = $('buehne').querySelector(`[data-kiosk="${id}"]`); if (neu) { neu.classList.add('gekauft'); }
  }

  async function monatAbschluss(wahl, knopf) {
    if (busy) return; busy = true;
    if (knopf) knopf.classList.add('gedrueckt');
    const vorher = MM.geldDa(s);
    auszug = MM.monatEnde(s, 'sparen');
    ton('geld');
    if (vorher >= 0.5) schwebe('🐷 ' + fmt(s.gespart), 'spar');
    notizenZeigen((auszug.endNotizen || []).filter((n) => !/^😊|^🤩/.test(n)));
    kopf();
    erfolgeZeigen();
    phase = 'naechster'; speichern();
    await warte(650);
    busy = false;
    if (s.ende) return ende();
    naechsterMonat();
  }

  // ---------- Wunsch ----------
  function wunschKaufen() {
    if (busy) return;
    const w = s.wunsch, plus = MM.wunschLaunePlus(s, w);
    if (!MM.wunschKaufen(s)) return;
    konfetti(); ton('kauf');
    blase('🎉 Du hast dir ' + w.emoji + ' ' + w.name + ' selbst erspart! 😊 Laune +' + plus + '!', 'info');
    kopf(); erfolgeZeigen(); speichern();
    setTimeout(() => wunschWaehlen(true), 4000);
    geldwahl();
  }
  function wunschWaehlen(nachKauf) {
    if (MM.zimmerVoll(s)) return flohmarkt(() => wunschWaehlen(nachKauf));
    const L = MM.wunschOptionen(s, 4), tg = Math.max(5, MM.taschengeld(s)), da = MM.geldDa(s);
    const monate = (p) => { const m = Math.ceil(Math.max(0, p - da) / (tg * 0.7)); return m <= 0 ? 'sofort kaufbar!' : m === 1 ? 'ca. 1 Monat sparen' : 'ca. ' + m + ' Monate sparen'; };
    $('wunschInhalt').innerHTML = `<h2>${nachKauf ? '✨ Neuer Wunsch?' : '🎯 Was wünschst du dir?'}</h2>
      <p class="klein" style="text-align:left">Spar darauf! Wenn genug in der Spardose ist, kannst du es kaufen. Es steht dann in deinem Zimmer.</p>
      <div class="wunschgitter">${L.map((w) => `<button class="wunschkarte${s.wunsch && s.wunsch.id === w.id ? ' aktiv' : ''}" data-id="${w.id}"><span class="we">${w.emoji}</span><b>${esc(w.name)}</b><span class="wp">${fmt(w.preis)}</span><small>${monate(w.preis)}</small></button>`).join('')}</div>
      ${L.length ? '' : '<div class="leer">Gerade keine neuen Wünsche. Du hast schon alles! 😎</div>'}
      <button class="btn zweit" id="keinWunsch">${s.wunsch ? 'Wunsch behalten' : 'Erst mal keinen Wunsch'}</button>
      ${(s.zimmer || []).length ? `<button class="btn zweit" id="zumFloh">🧹 Zimmer ausmisten (${s.zimmer.length} / ${MM.zimmerPlatz()})</button>` : ''}`;
    if ($('zumFloh')) $('zumFloh').onclick = () => flohmarkt(null);
    $('wunschInhalt').querySelectorAll('.wunschkarte').forEach((b) => b.onclick = () => { MM.wunschSetzen(s, b.dataset.id); ton('ok'); $('wunschWahl').classList.add('hidden'); kopf(); speichern(); if (phase === 'geld') geldwahl(); });
    $('keinWunsch').onclick = () => $('wunschWahl').classList.add('hidden');
    oeffne('wunschWahl');
  }
  // Der große Traum mit 18: wird einmal am Anfang gewählt
  function traumWaehlen(weiter) {
    $('wunschInhalt').innerHTML = `<h2>🌟 Dein großer Traum mit 18</h2>
      <p class="klein" style="text-align:left">Was willst du an deinem 18. Geburtstag haben? Dafür brauchst du dann so viel Geld. Kleine Wünsche zwischendurch kosten auch, also klug einteilen!</p>
      <div class="wunschgitter">${MM.traeume().map((t) => `<button class="wunschkarte" data-id="${t.id}"><span class="we">${t.emoji}</span><b>${esc(t.name)}</b><span class="wp">${fmt(t.preis)}</span><small>${esc(t.text)}</small></button>`).join('')}</div>
      <p class="klein">⭐ Am Ende gibt es bis zu 3 Sterne: Traum geschafft, gute Laune, viele Freunde.</p>`;
    $('wunschInhalt').querySelectorAll('.wunschkarte').forEach((b) => b.onclick = () => {
      MM.traumSetzen(s, b.dataset.id); ton('ok'); $('wunschWahl').classList.add('hidden'); kopf(); speichern(); if (weiter) weiter();
    });
    oeffne('wunschWahl');
  }
  // Flohmarkt: selbst entscheiden, was aus dem Zimmer rausfliegt
  function flohmarkt(weiter) {
    const Z = s.zimmer || [], voll = MM.zimmerVoll(s);
    $('wunschInhalt').innerHTML = `<h2>🧹 Zimmer ausmisten</h2>
      <p class="klein" style="text-align:left">${voll ? '<b>Dein Zimmer ist voll!</b> Neue Wünsche gehen erst, wenn wieder Platz ist. ' : ''}Tipp an, was auf den Flohmarkt soll. Du bekommst ein bisschen Geld dafür. Platz: <b>${Z.length} / ${MM.zimmerPlatz()}</b></p>
      <div class="flohgitter">${Z.map((d) => `<button class="flohding${MM.zuAlt(s, d) ? ' zualt' : ''}" data-id="${d.id}" ${MM.verkaufbar(d) ? '' : 'disabled'}><span>${d.emoji}</span><b>${esc(d.name)}</b><small>${MM.verkaufbar(d) ? (MM.zuAlt(s, d) ? '👶 zu klein für dich · ' : '') + '+' + fmt(MM.flohmarktPreis(d)) : '💛 behalten'}</small></button>`).join('') || '<div class="leer">Dein Zimmer ist leer.</div>'}</div>
      <button class="btn zweit" id="flohFertig">${voll ? 'Später' : 'Fertig'}</button>`;
    $('wunschInhalt').querySelectorAll('.flohding:not([disabled])').forEach((b) => b.onclick = () => {
      const d = (s.zimmer || []).find((x) => x.id === b.dataset.id), g = MM.verkaufen(s, b.dataset.id);
      if (!g) return;
      ton('muenze'); schwebe('+' + fmt(g) + ' Flohmarkt', 'plus'); blase('🏷️ ' + d.emoji + ' ' + d.name + ' verkauft: +' + fmt(g), 'info');
      kopf(); speichern(); if (phase === 'geld') geldwahl(); flohmarkt(weiter);
    });
    $('flohFertig').onclick = () => { $('wunschWahl').classList.add('hidden'); if (weiter && !MM.zimmerVoll(s)) weiter(); };
    oeffne('wunschWahl');
  }
  $('wunschLeiste').onclick = () => { if (!s) return; if (MM.zimmerVoll(s)) flohmarkt(() => wunschWaehlen(false)); else if (MM.wunschBereit(s) && phase === 'geld') wunschKaufen(); else wunschWaehlen(false); };

  // ---------- Ende ----------
  function ende() {
    phase = 'ende'; speichern();
    eintragBestenliste();
    const alter = MM.alter(s), v = MM.vermoegen(s);
    const mit65 = MM.projektion(Math.max(0, v), 0, alter, 65), mit65plus = MM.projektion(Math.max(0, v), 300, alter + 2, 65);
    const million = s.ende === 'million';
    const planText = { Ausbildung: 'Ausbildung', Studium: 'Studium', offen: 'noch offen' }[s.flags.plan] || 'noch offen';
    const erf = Object.keys(s.erfolge || {}).length;
    $('ende').innerHTML = `<div class="endkopf"><img src="${bildFrei(s.figur, alter)}" alt="">
      <h1>${million ? '🎉 Millionär!' : '🎂 Happy Birthday, ' + esc(s.name) + '!'}</h1>
      <p class="sub">${million ? esc(s.name) + ' hat die Million geschafft!' : 'Du bist 18! 🎉 Die ganze Familie feiert mit dir. Ab heute bist du erwachsen.'}</p></div>
      <div class="karte"><div class="kinhalt">
        <div class="sterne">${MM.sterne(s).map((x) => '<span class="' + (x.ok ? 'an' : 'aus') + '">⭐</span>').join('')}</div>
        <ul class="sternliste">${MM.sterne(s).map((x) => '<li>' + (x.ok ? '✅ ' : '❌ ') + esc(x.text) + '</li>').join('')}</ul>
        ${s.traum ? '<div class="aha">' + (MM.vermoegen(s) >= s.traum.preis ? '🌟 <b>Geschafft!</b> Dein Traum ' + s.traum.emoji + ' ' + esc(s.traum.name) + ' ist bezahlt. Du hast sogar ' + fmt(Math.max(0, MM.vermoegen(s) - s.traum.preis)) + ' übrig!' : '💭 Für ' + s.traum.emoji + ' ' + esc(s.traum.name) + ' haben ' + fmt(Math.ceil(s.traum.preis - Math.max(0, MM.vermoegen(s)))) + ' gefehlt. Beim nächsten Mal klappt es!') + '</div>' : ''}
        <h2>Dein Rückblick</h2>
        <div class="uebersicht"><div>Dein Geld<b>${fmt(v)}</b></div><div>Laune<b>${Math.round(s.laune)}</b></div><div>Freunde<b>${MM.freundeZahl(s)}</b></div></div>
        <div class="uebersicht"><div>Wünsche erfüllt<b>${s.flags.wuensche || 0}</b></div><div>Erfolge<b>${erf} / ${MM.ERFOLGE.length}</b></div><div>Dein Plan<b>${esc(planText)}</b></div></div>
        ${(s.zimmer || []).length ? `<h3>Dein Zimmer</h3><div class="endzimmer">${s.zimmer.map((d) => `<span title="${esc(d.name)}">${d.emoji}</span>`).join('')}</div>` : ''}
        <div class="aha">✨ <b>Aha!</b> Wenn deine ${fmt(Math.max(0, v))} mit ca. 7 % im Jahr weiterwachsen, sind es mit 65 rund <b>${fmt(mit65)}</b>. Mit 300 € im Monat dazu ab 20: <b>${fmt(mit65plus)}</b>. Das ist der Zinseszins!</div>
        <h2>Das hast du gelernt</h2>
        <ul class="gelernt">${MM.gelernt(s).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        ${million ? '' : `<div class="aha">🔓 <b>Bald geht's weiter: Das große Leben ab 18!</b><br>Ausziehen? Ausbildung oder Studium? Dein erstes Gehalt, die ersten Steuern und dein erster ETF-Sparplan. Dein Erspartes nimmst du mit!</div>`}
      </div></div>
      <button class="btn zweit" id="eErfolge">🏅 Deine Erfolge</button>
      <button class="btn zweit" id="eLebenslauf">📜 Dein Lebenslauf</button>
      <button class="btn zweit" id="eBesten">🏆 Bestenliste</button>
      <button class="btn gross" id="eNeu">Neues Leben starten</button>`;
    $('eLebenslauf').onclick = lebenslauf; $('eBesten').onclick = besten; $('eErfolge').onclick = erfolge;
    $('eNeu').onclick = () => { localStorage.removeItem(SPEICHER); s = null; startBildschirm(); };
    zeige('ende'); window.scrollTo(0, 0); ton('kauf'); konfetti(['🎂', '🎉', '🎈', '⭐']);
  }

  function eintragBestenliste() {
    if (s.eingetragen) return;
    const L = JSON.parse(localStorage.getItem(BESTEN) || '[]');
    L.push({ name: s.name, figur: s.figur, million: s.ende === 'million', monat: s.ende === 'million' ? s.millionMonat : s.monat,
      vermoegen: MM.vermoegen(s), laune: Math.round(s.laune), gesundheit: Math.round(s.gesundheit), freunde: Math.round(s.freunde || 0), fz: MM.freundeZahl(s), sterne: MM.sterne(s).filter((x) => x.ok).length, traum: s.traum ? s.traum.emoji : '', datum: new Date().toLocaleDateString('de-DE') });
    localStorage.setItem(BESTEN, JSON.stringify(L)); s.eingetragen = true; speichern();
  }

  function besten() {
    const L = JSON.parse(localStorage.getItem(BESTEN) || '[]');
    const mil = L.filter((x) => x.million).sort((a, b) => a.monat - b.monat || (b.laune + b.gesundheit) - (a.laune + a.gesundheit));
    const p18 = L.filter((x) => !x.million).sort((a, b) => (b.sterne || 0) - (a.sterne || 0) || b.vermoegen - a.vermoegen || (b.laune + b.gesundheit) - (a.laune + a.gesundheit)).slice(0, 10);
    const alterTxt = (m) => (8 + Math.floor(m / 12)) + ' J. ' + (m % 12) + ' M.';
    $('bestenInhalt').innerHTML = `<h2>🏆 Bestenliste</h2>
      <h3>Jüngste Millionäre</h3>
      ${mil.length ? `<table class="liste"><tr><th>#</th><th>Name</th><th>Alter</th><th>😊</th><th>👫</th></tr>${mil.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.name)}</td><td>${alterTxt(x.monat)}</td><td>${x.laune}</td><td>${x.freunde != null ? x.freunde : '–'}</td></tr>`).join('')}</table>` : '<div class="leer">Noch niemand. Die Million geht erst in der Vollversion (bis 80 Jahre).</div>'}
      <h3>Bester Stand mit 18</h3>
      ${p18.length ? `<table class="liste"><tr><th>#</th><th>Name</th><th>⭐</th><th>Geld</th><th>👫</th></tr>${p18.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.name)} ${x.traum || ''}</td><td>${x.sterne != null ? '⭐'.repeat(x.sterne) || '–' : '–'}</td><td>${fmt(x.vermoegen)}</td><td>${x.fz != null ? x.fz : '–'}</td></tr>`).join('')}</table>` : '<div class="leer">Noch leer. Spiel ein Leben bis 18!</div>'}
      <button class="btn zu">Schließen</button>`;
    oeffne('besten');
  }

  function erfolge() {
    const e = (s && s.erfolge) || {};
    $('erfolgeInhalt').innerHTML = `<h2>🏅 Erfolge (${Object.keys(e).length} / ${MM.ERFOLGE.length})</h2>
      ${MM.ERFOLGE.map((x) => `<div class="erfolg${e[x.id] != null ? ' hat' : ''}"><span>${e[x.id] != null ? x.emoji : '🔒'}</span><div><b>${esc(x.name)}</b><small>${esc(x.text)}</small></div></div>`).join('')}
      <button class="btn zu">Schließen</button>`;
    oeffne('erfolgeListe');
  }

  function lebenslauf() {
    const L = (s && s.lebenslauf) || [];
    $('lebenslaufInhalt').innerHTML = `<h2>📜 Lebenslauf</h2>${L.length ? L.slice().reverse().map((x) => `<div class="ll"><b>${x.alter} J.</b> ${esc(x.titel)}: ${esc(x.antwort)}</div>`).join('') : '<div class="leer">Noch keine Entscheidungen.</div>'}<button class="btn zu">Schließen</button>`;
    oeffne('lebenslauf');
  }

  // ---------- Overlays ----------
  // Das Geburtstagsfenster bleibt offen, bis man "Weiter" tippt (der Monat wartet darauf)
  function oeffne(id) { document.querySelectorAll('.overlay').forEach((o) => { if (o.id !== 'party') o.classList.add('hidden'); }); $(id).classList.remove('hidden'); }
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('zu') || (e.target.classList.contains('overlay') && e.target.id !== 'party')) e.target.closest('.overlay').classList.add('hidden');
  });
  const figurGross = () => {
    const alter = MM.alter(s), st = stimmung();
    $('figurGrossImg').src = bild(s.figur, alter);
    $('figurGrossText').innerHTML = esc(s.name) + ', ' + alter + ' Jahre ' + st.e + '<br><small style="font-weight:400;color:#a3a6c4">' + fmt(MM.vermoegen(s)) + ' · 😊 ' + Math.round(s.laune) + ' · 👫 ' + MM.freundeZahl(s) + ' · 🏠 ' + (s.zimmer || []).length + ' Dinge</small>';
    oeffne('figurGross'); ton('tipp');
  };
  $('avatarBtn').onclick = figurGross; $('figurBox').onclick = figurGross;
  $('zahnradBtn').onclick = () => { $('optHinweise').checked = opt.hinweise; $('optTon').checked = opt.ton; $('optMusik').checked = opt.musik; oeffne('einstellungen'); };
  $('optMusik').onchange = (e) => { opt.musik = e.target.checked; localStorage.setItem(OPT, JSON.stringify(opt)); musik.umschalten(); };
  $('optHinweise').onchange = (e) => { opt.hinweise = e.target.checked; localStorage.setItem(OPT, JSON.stringify(opt)); if (phase === 'karte') { auswahl = -1; karte(); } };
  $('optTon').onchange = (e) => { opt.ton = e.target.checked; localStorage.setItem(OPT, JSON.stringify(opt)); };
  $('lebenslaufBtn').onclick = lebenslauf;
  $('erfolgeBtn').onclick = erfolge;
  document.querySelectorAll('.bestenBtn').forEach((b) => b.onclick = besten);
  $('neuBtn').onclick = () => {
    if (!confirm('Wirklich ein neues Leben starten? Der aktuelle Spielstand geht verloren.')) return;
    localStorage.removeItem(SPEICHER); s = null; $('einstellungen').classList.add('hidden'); startBildschirm();
  };

  // ---------- Start ----------
  function startBildschirm() {
    zeige('start');
    const g = laden();
    $('weiterBtn').classList.toggle('hidden', !(g && g.s && g.phase !== 'ende'));
    if (g && g.s) { $('weiterBtn').textContent = 'Weiterspielen: ' + g.s.name + ', ' + MM.alter(g.s) + ' Jahre'; }
  }
  document.querySelectorAll('.figurwahl').forEach((b) => b.onclick = () => {
    figurWahl = b.dataset.figur; document.querySelectorAll('.figurwahl').forEach((x) => x.classList.toggle('aktiv', x === b)); ton('tipp');
    if (!$('nameEingabe').value || ['Lena', 'Ben'].includes($('nameEingabe').value)) $('nameEingabe').value = figurWahl === 'lena' ? 'Lena' : 'Ben';
  });
  // Intro-Video (Ben und Lena erklären die Regeln) vor jedem neuen Leben, mit „Video überspringen“
  function introZeigen(weiter) {
    const box = $('intro'), v = $('introVideo'); let fertig = false;
    const ende = () => { if (fertig) return; fertig = true; v.pause(); v.removeAttribute('src'); v.load(); box.classList.add('hidden'); weiter(); };
    v.onended = ende; v.onerror = ende; $('introSkip').onclick = ende;
    v.src = 'intro/intro.mp4'; box.classList.remove('hidden');
    v.play().catch(() => { v.muted = true; v.play().catch(ende); }); // ohne Tipp-Freigabe stumm, sonst überspringen
  }
  $('losBtn').onclick = () => {
    const name = ($('nameEingabe').value || '').trim() || (figurWahl === 'lena' ? 'Lena' : 'Ben');
    introZeigen(() => {
      s = MM.neuesSpiel({ name, figur: figurWahl }); alt = null; phase = null; musik.start();
      zeige('spiel'); kopf(); ton('ok');
      traumWaehlen(() => naechsterMonat().then(() => setTimeout(() => { if (!s.wunsch) wunschWaehlen(false); }, 300)));
    });
  };
  $('weiterBtn').onclick = () => {
    musik.start();
    const g = laden(); s = nachruesten(g.s); phase = g.phase; auszug = g.auszug; auswahl = g.auswahl != null ? g.auswahl : -1; alt = null;
    zeige('spiel'); kopf();
    if (!s.traum && MM.alter(s) < 18) setTimeout(() => traumWaehlen(null), 400);
    if (phase === 'karte' && s.akt) karte();
    else if ((phase === 'geld' || phase === 'abschluss') && s.akt) { phase = 'geld'; geldwahl(); }
    else { if (s.akt) s.akt = null; naechsterMonat(); }
  };

  fetch('daten/karten.json').then((r) => r.json()).then((d) => {
    MM.laden(d);
    document.querySelector('.figurwahl').click();
    startBildschirm();
    window.__mm = { get s() { return s; }, get phase() { return phase; }, MM };
  }).catch(() => { document.body.innerHTML = '<p style="padding:20px">Bitte über „Spiel starten.bat“ öffnen (die Kartendatei braucht den kleinen Server).</p>'; });
})();
