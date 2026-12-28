import { sb, cfg, $, esc, avviso, registraSW, richiediConfig, festa, EMOJI_MISSIONI, EMOJI_PREMI, AVATAR } from './shared.js';

registraSW();
if (!richiediConfig()) throw new Error('config');

let stato = { famiglia: null, figli: [], missioni: [], premi: [], riscatti: [], tab: 'home', modo: 'accedi' };

/* ---------------- accesso ---------------- */
function mostraAccesso() {
  $('#accesso').classList.remove('hidden');
  $('#app').classList.add('hidden');
  $('#esci').classList.add('hidden');
}

function mostraApp() {
  $('#accesso').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#esci').classList.remove('hidden');
  disegna();
}

function setModo(modo) {
  stato.modo = modo;
  const accedi = modo === 'accedi';
  $('#tab-accedi').className = 'btn btn-sm' + (accedi ? '' : ' btn-ghost');
  $('#tab-registrati').className = 'btn btn-sm' + (accedi ? ' btn-ghost' : '');
  $('#campo-famiglia').classList.toggle('hidden', accedi);
  $('#invia').textContent = accedi ? 'Entra' : 'Crea famiglia';
  $('#password').autocomplete = accedi ? 'current-password' : 'new-password';
}

$('#tab-accedi').addEventListener('click', () => setModo('accedi'));
$('#tab-registrati').addEventListener('click', () => setModo('registrati'));

$('#invia').addEventListener('click', async () => {
  const email = $('#email').value.trim();
  const password = $('#password').value;
  const msg = $('#msg-auth');
  msg.textContent = '';
  if (!email || password.length < 6) { msg.textContent = 'Inserisci email e una password di almeno 6 caratteri.'; return; }
  $('#invia').disabled = true;
  try {
    if (stato.modo === 'registrati') {
      const nome = $('#nome-famiglia').value.trim();
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) {
        msg.textContent = 'Ti abbiamo inviato una email di conferma: aprila e poi accedi.';
        $('#invia').disabled = false;
        return;
      }
      await preparaFamiglia(nome);
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
    await avvia();
  } catch (e) {
    msg.textContent = traduciErrore(e);
  } finally {
    $('#invia').disabled = false;
  }
});

function traduciErrore(e) {
  const m = String(e && e.message ? e.message : e);
  if (/Invalid login credentials/i.test(m)) return 'Email o password non corretti.';
  if (/already registered/i.test(m)) return 'Questa email è già registrata: prova ad accedere.';
  if (/Password should be/i.test(m)) return 'La password deve avere almeno 6 caratteri.';
  if (/Email not confirmed/i.test(m)) return 'Devi prima confermare la email.';
  return m;
}

$('#esci').addEventListener('click', async () => {
  await sb.auth.signOut();
  location.reload();
});

/* ---------------- dati ---------------- */
async function preparaFamiglia(nome) {
  const { data, error } = await sb.rpc('bootstrap_family', { p_family_name: nome || 'La mia famiglia' });
  if (error) throw error;
  if (data && data.ok === false) throw new Error(data.error);
  return data;
}

async function caricaTutto() {
  const { data: famiglia, error: e1 } = await sb.from('families').select('*').limit(1).maybeSingle();
  if (e1) throw e1;
  if (!famiglia) {
    const creato = await preparaFamiglia('La mia famiglia');
    stato.famiglia = creato.family;
  } else {
    stato.famiglia = famiglia;
  }
  const idFam = stato.famiglia.id;
  const [figli, missioni, premi, riscatti] = await Promise.all([
    sb.from('children').select('*').eq('family_id', idFam).order('created_at'),
    sb.from('missions').select('*').eq('family_id', idFam).order('created_at', { ascending: false }),
    sb.from('rewards').select('*').eq('family_id', idFam).order('coins_cost'),
    sb.from('redemptions').select('*').eq('family_id', idFam).order('redeemed_at', { ascending: false }).limit(50)
  ]);
  stato.figli = figli.data || [];
  stato.missioni = missioni.data || [];
  stato.premi = premi.data || [];
  stato.riscatti = riscatti.data || [];
}

async function avvia() {
  const { data } = await sb.auth.getSession();
  if (!data.session) { mostraAccesso(); return; }
  try {
    await caricaTutto();
    mostraApp();
  } catch (e) {
    avviso(traduciErrore(e), 'errore');
    mostraAccesso();
  }
}

async function ricarica() {
  try { await caricaTutto(); disegna(); } catch (e) { avviso(traduciErrore(e), 'errore'); }
}

/* ---------------- helper vista ---------------- */
function nomeFiglio(id) {
  if (!id) return 'Tutti i bambini';
  const f = stato.figli.find((x) => x.id === id);
  return f ? f.avatar_emoji + ' ' + f.nickname : 'Bambino';
}

function figlio(id) { return stato.figli.find((x) => x.id === id); }

function etichettaFrequenza(m) {
  return m.frequency === 'daily' ? 'Ogni giorno' : 'Una volta sola';
}

function badgeStato(m) {
  if (m.status === 'pending_approval') return '<span class="pill pill-gold">In attesa ⏳</span>';
  if (m.status === 'completed') return '<span class="pill pill-green">Completata</span>';
  return '<span class="pill pill-gray">Da fare</span>';
}

/* ---------------- disegno ---------------- */
function disegna() {
  const v = $('#vista');
  if (stato.tab === 'home') v.innerHTML = vistaHome();
  if (stato.tab === 'missioni') v.innerHTML = vistaMissioni();
  if (stato.tab === 'premi') v.innerHTML = vistaPremi();
  if (stato.tab === 'famiglia') v.innerHTML = vistaFamiglia();
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('attivo', b.dataset.tab === stato.tab));
  collegaAzioni();
}

function vistaHome() {
  const attese = stato.missioni.filter((m) => m.status === 'pending_approval');
  const daConsegnare = stato.riscatti.filter((r) => r.status === 'pending_delivery');
  let h = '<div class="sezione-titolo"><h2>Da approvare</h2><span class="conta">' + attese.length + '</span></div>';
  if (!attese.length) {
    h += '<div class="card vuoto">Nessuna missione in attesa.<br>Quando i bambini segnano un lavoro fatto, lo trovi qui.</div>';
  } else {
    h += attese.map((m) => `
      <div class="card" style="margin-bottom:12px">
        <div class="missione" style="border:0; box-shadow:none; padding:0">
          <div class="em">${esc(m.emoji)}</div>
          <div class="testo">
            <div class="titolo">${esc(m.title)}</div>
            <div class="sotto">${esc(nomeFiglio(m.child_id))} · ${esc(etichettaFrequenza(m))}</div>
          </div>
          <div class="monete">+${m.coins_reward} 🪙</div>
        </div>
        <div class="azioni">
          <button class="btn btn-green" data-approva="${m.id}">Approva ✅</button>
          <button class="btn btn-danger" data-rifiuta="${m.id}">Rifiuta ❌</button>
        </div>
      </div>`).join('');
  }

  h += '<div class="sezione-titolo"><h2>Premi da consegnare</h2><span class="conta">' + daConsegnare.length + '</span></div>';
  if (!daConsegnare.length) {
    h += '<div class="card vuoto">Nessun premio da consegnare.</div>';
  } else {
    h += daConsegnare.map((r) => `
      <div class="card" style="margin-bottom:12px">
        <div class="missione" style="border:0; box-shadow:none; padding:0">
          <div class="em" style="background:var(--blue-soft)">🎁</div>
          <div class="testo">
            <div class="titolo">${esc(r.reward_title)}</div>
            <div class="sotto">${esc(nomeFiglio(r.child_id))} · ${r.coins_spent} monete</div>
          </div>
        </div>
        <div class="azioni"><button class="btn btn-primary" data-consegna="${r.id}">Segna come consegnato</button></div>
      </div>`).join('');
  }
  return h;
}

function vistaMissioni() {
  let h = '<div class="sezione-titolo"><h2>Missioni</h2><span class="conta">' + stato.missioni.length + '</span></div>';
  h += '<button class="btn btn-primary btn-block" data-nuova-missione="1">+ Nuova missione</button>';
  h += '<button class="btn btn-ghost btn-block" style="margin-top:10px" data-reset-daily="1">↺ Reset missioni giornaliere</button>';
  if (!stato.missioni.length) {
    h += '<div class="card vuoto" style="margin-top:14px">Ancora nessuna missione: creane una per iniziare.</div>';
    return h;
  }
  h += '<div class="stack" style="margin-top:14px">' + stato.missioni.map((m) => `
    <div class="missione">
      <div class="em">${esc(m.emoji)}</div>
      <div class="testo">
        <div class="titolo">${esc(m.title)}</div>
        <div class="sotto">${esc(nomeFiglio(m.child_id))} · ${esc(etichettaFrequenza(m))}</div>
      </div>
      <div style="display:flex; flex-direction:column; align-items:flex-end; gap:6px">
        <div class="monete">+${m.coins_reward} 🪙</div>
        ${badgeStato(m)}
      </div>
      <button class="btn btn-ghost btn-sm" data-modifica-missione="${m.id}" aria-label="Modifica">✏️</button>
    </div>`).join('') + '</div>';
  return h;
}

function vistaPremi() {
  let h = '<div class="sezione-titolo"><h2>Premi</h2><span class="conta">' + stato.premi.length + '</span></div>';
  h += '<button class="btn btn-primary btn-block" data-nuovo-premio="1">+ Nuovo premio</button>';
  if (!stato.premi.length) {
    h += '<div class="card vuoto" style="margin-top:14px">Nessun premio nel negozio.</div>';
    return h;
  }
  h += '<div class="stack" style="margin-top:14px">' + stato.premi.map((p) => `
    <div class="premio-card">
      <div class="em">${esc(p.emoji)}</div>
      <div class="testo" style="flex:1; min-width:0">
        <div class="titolo" style="font-weight:650; font-size:14.5px">${esc(p.title)}</div>
        <div class="sotto" style="font-size:12px; color:var(--ink-4); margin-top:2px">
          ${p.is_active ? 'Attivo nel negozio' : 'Disattivato'}
        </div>
      </div>
      <div class="monete" style="font-weight:750; color:var(--gold-deep); font-size:13.5px">${p.coins_cost} 🪙</div>
      <button class="btn btn-ghost btn-sm" data-modifica-premio="${p.id}" aria-label="Modifica">✏️</button>
    </div>`).join('') + '</div>';
  return h;
}

function vistaFamiglia() {
  const f = stato.famiglia;
  const link = location.origin + location.pathname.replace(/parent\.html$/, '') + 'child.html?family=' + encodeURIComponent(f.family_code);
  let h = '<div class="sezione-titolo"><h2>La tua famiglia</h2></div>';
  h += `<div class="card">
      <div class="muted">Codice famiglia</div>
      <div class="codice-famiglia">${esc(f.family_code)}</div>
      <p class="muted" style="margin-top:10px">Il bambino entra con questo codice e il suo PIN.</p>
      <button class="btn btn-ghost btn-block" style="margin-top:12px" data-copia="${esc(link)}">🔗 Copia link rapido per il bambino</button>
    </div>`;

  h += '<div class="sezione-titolo"><h2>Profili bambini</h2><span class="conta">' + stato.figli.length + '</span></div>';
  if (!stato.figli.length) {
    h += '<div class="card vuoto">Aggiungi il primo profilo per far entrare tuo figlio.</div>';
  } else {
    h += '<div class="stack">' + stato.figli.map((c) => `
      <div class="figlio-card">
        <div class="av">${esc(c.avatar_emoji)}</div>
        <div style="flex:1; min-width:0">
          <div style="font-weight:700">${esc(c.nickname)}</div>
          <div class="saldo">🪙 ${c.coins_balance}</div>
        </div>
        <div style="display:flex; gap:6px">
          <button class="btn btn-ghost btn-sm" data-bonus="${c.id}" aria-label="Monete">🪙</button>
          <button class="btn btn-ghost btn-sm" data-modifica-figlio="${c.id}" aria-label="Modifica">✏️</button>
        </div>
      </div>`).join('') + '</div>';
  }
  h += '<button class="btn btn-primary btn-block" style="margin-top:14px" data-nuovo-figlio="1">+ Aggiungi un bambino</button>';
  return h;
}

/* ---------------- modale ---------------- */
function apriModale(titolo, corpo, testoSalva, onSalva, onElimina) {
  const f = $('#foglio');
  f.innerHTML = `
    <div class="testata"><h3>${esc(titolo)}</h3><button class="btn btn-ghost btn-sm" id="chiudi-modale" type="button">Chiudi</button></div>
    ${corpo}
    <button class="btn btn-primary btn-block" id="salva-modale" type="button">${esc(testoSalva || 'Salva')}</button>
    ${onElimina ? '<button class="btn btn-danger btn-block" id="elimina-modale" type="button" style="margin-top:10px">Elimina</button>' : ''}`;
  $('#modale').hidden = false;
  $('#chiudi-modale').onclick = () => { $('#modale').hidden = true; };
  $('#modale').onclick = (ev) => { if (ev.target.id === 'modale') $('#modale').hidden = true; };
  if (onElimina) $('#elimina-modale').onclick = async () => { $('#elimina-modale').disabled = true; await onElimina(); $('#modale').hidden = true; await ricarica(); };
  $('#salva-modale').onclick = async () => {
    $('#salva-modale').disabled = true;
    try { const esito = await onSalva(); if (esito !== false) { $('#modale').hidden = true; await ricarica(); } }
    catch (e) { avviso(traduciErrore(e), 'errore'); }
    finally { $('#salva-modale').disabled = false; }
  };
  const primo = f.querySelector('input, select');
  if (primo) setTimeout(() => primo.focus(), 120);
}

function scelteEmoji(lista, attuale) {
  return '<div class="chip-scelta" data-picker>' + lista.map((e) =>
    `<button type="button" data-em="${e}" class="${e === attuale ? 'sel' : ''}">${e}</button>`).join('') + '</div>';
}

function collegaPicker() {
  document.querySelectorAll('[data-picker]').forEach((box) => {
    box.addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-em]');
      if (!b) return;
      box.querySelectorAll('button').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel');
    });
  });
}

function emojiScelta(selettore, fallback) {
  const sel = document.querySelector(selettore + ' .chip-scelta button.sel');
  return sel ? sel.dataset.em : fallback;
}

/* ---------------- azioni ---------------- */
async function collegaAzioni() {
  document.querySelectorAll('[data-approva]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { data, error } = await sb.rpc('parent_approve_mission', { p_mission_id: b.dataset.approva });
    if (error || (data && data.ok === false)) { avviso((data && data.error) || traduciErrore(error), 'errore'); b.disabled = false; return; }
    festa(); avviso('Missione approvata: monete aggiunte 🪙'); ricarica();
  });

  document.querySelectorAll('[data-rifiuta]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { data, error } = await sb.rpc('parent_reject_mission', { p_mission_id: b.dataset.rifiuta });
    if (error || (data && data.ok === false)) { avviso((data && data.error) || traduciErrore(error), 'errore'); b.disabled = false; return; }
    avviso('Missione rimandata al bambino'); ricarica();
  });

  document.querySelectorAll('[data-consegna]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { error } = await sb.from('redemptions').update({ status: 'delivered' }).eq('id', b.dataset.consegna);
    if (error) { avviso(traduciErrore(error), 'errore'); b.disabled = false; return; }
    avviso('Premio segnato come consegnato ✅'); ricarica();
  });

  document.querySelectorAll('[data-reset-daily]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { data, error } = await sb.rpc('parent_reset_daily');
    if (error || (data && data.ok === false)) { avviso((data && data.error) || traduciErrore(error), 'errore'); b.disabled = false; return; }
    avviso('Missioni giornaliere azzerate: ' + (data.reset || 0)); ricarica();
  });

  document.querySelectorAll('[data-copia]').forEach((b) => b.onclick = async () => {
    const testo = b.dataset.copia;
    try { await navigator.clipboard.writeText(testo); avviso('Link copiato: aprilo sul telefono del bambino'); }
    catch (e) { avviso('Copia a mano: ' + testo); }
  });

  document.querySelectorAll('[data-nuova-missione]').forEach((b) => b.onclick = () => formMissione(null));
  document.querySelectorAll('[data-modifica-missione]').forEach((b) => b.onclick = () =>
    formMissione(stato.missioni.find((m) => m.id === b.dataset.modificaMissione)));

  document.querySelectorAll('[data-nuovo-premio]').forEach((b) => b.onclick = () => formPremio(null));
  document.querySelectorAll('[data-modifica-premio]').forEach((b) => b.onclick = () =>
    formPremio(stato.premi.find((p) => p.id === b.dataset.modificaPremio)));

  document.querySelectorAll('[data-nuovo-figlio]').forEach((b) => b.onclick = () => formFiglio(null));
  document.querySelectorAll('[data-modifica-figlio]').forEach((b) => b.onclick = () =>
    formFiglio(stato.figli.find((c) => c.id === b.dataset.modificaFiglio)));
  document.querySelectorAll('[data-bonus]').forEach((b) => b.onclick = () =>
    formBonus(stato.figli.find((c) => c.id === b.dataset.bonus)));
}

/* ---------------- form missione ---------------- */
function formMissione(m) {
  const nuovo = !m;
  const corpo = `
    <div class="field"><label>Cosa deve fare</label>
      <input id="f-titolo" type="text" maxlength="80" placeholder="Es. Rifare il letto" value="${m ? esc(m.title) : ''}">
    </div>
    <div class="field"><label>Icona</label><div id="p-emoji">${scelteEmoji(EMOJI_MISSIONI, m ? m.emoji : '⭐')}</div></div>
    <div class="field"><label>Monete in palio</label>
      <input id="f-monete" type="number" min="1" max="999" inputmode="numeric" value="${m ? m.coins_reward : 10}">
    </div>
    <div class="field"><label>Frequenza</label>
      <select id="f-freq">
        <option value="daily"${m && m.frequency === 'daily' ? ' selected' : ''}>Ogni giorno</option>
        <option value="one_time"${!m || m.frequency === 'one_time' ? ' selected' : ''}>Una volta sola</option>
      </select>
    </div>
    <div class="field"><label>Per chi</label>
      <select id="f-figlio">
        <option value="">Tutti i bambini</option>
        ${stato.figli.map((c) => `<option value="${c.id}"${m && m.child_id === c.id ? ' selected' : ''}>${esc(c.avatar_emoji + ' ' + c.nickname)}</option>`).join('')}
      </select>
    </div>`;
  apriModale(nuovo ? 'Nuova missione' : 'Modifica missione', corpo, nuovo ? 'Crea missione' : 'Salva', async () => {
    const titolo = $('#f-titolo').value.trim();
    const monete = parseInt($('#f-monete').value, 10);
    if (!titolo) { avviso('Scrivi il titolo della missione', 'errore'); return false; }
    if (!monete || monete < 1) { avviso('Le monete devono essere almeno 1', 'errore'); return false; }
    const dati = {
      title: titolo, emoji: emojiScelta('#p-emoji', '⭐'), coins_reward: monete,
      frequency: $('#f-freq').value, child_id: $('#f-figlio').value || null,
      family_id: stato.famiglia.id
    };
    if (nuovo) {
      const { error } = await sb.from('missions').insert(dati);
      if (error) throw error;
      avviso('Missione creata 🎯');
    } else {
      const { error } = await sb.from('missions').update(dati).eq('id', m.id);
      if (error) throw error;
      avviso('Missione aggiornata');
    }
  }, nuovo ? null : async () => {
    await sb.from('missions').delete().eq('id', m.id);
    avviso('Missione eliminata');
  });
  collegaPicker();
}

/* ---------------- form premio ---------------- */
function formPremio(p) {
  const nuovo = !p;
  const corpo = `
    <div class="field"><label>Nome del premio</label>
      <input id="f-titolo" type="text" maxlength="80" placeholder="Es. 30 min extra di videogiochi" value="${p ? esc(p.title) : ''}">
    </div>
    <div class="field"><label>Icona</label><div id="p-emoji">${scelteEmoji(EMOJI_PREMI, p ? p.emoji : '🎁')}</div></div>
    <div class="field"><label>Costo in monete</label>
      <input id="f-costo" type="number" min="1" max="9999" inputmode="numeric" value="${p ? p.coins_cost : 50}">
    </div>
    <div class="field"><label style="display:flex; align-items:center; gap:9px; font-size:14px">
      <input id="f-attivo" type="checkbox" style="width:20px; height:20px" ${!p || p.is_active ? 'checked' : ''}> Visibile nel negozio
    </label></div>`;
  apriModale(nuovo ? 'Nuovo premio' : 'Modifica premio', corpo, nuovo ? 'Crea premio' : 'Salva', async () => {
    const titolo = $('#f-titolo').value.trim();
    const costo = parseInt($('#f-costo').value, 10);
    if (!titolo) { avviso('Scrivi il nome del premio', 'errore'); return false; }
    if (!costo || costo < 1) { avviso('Il costo deve essere almeno 1 moneta', 'errore'); return false; }
    const dati = {
      title: titolo, emoji: emojiScelta('#p-emoji', '🎁'), coins_cost: costo,
      is_active: $('#f-attivo').checked, family_id: stato.famiglia.id
    };
    if (nuovo) {
      const { error } = await sb.from('rewards').insert(dati);
      if (error) throw error;
      avviso('Premio aggiunto al negozio 🎁');
    } else {
      const { error } = await sb.from('rewards').update(dati).eq('id', p.id);
      if (error) throw error;
      avviso('Premio aggiornato');
    }
  }, nuovo ? null : async () => {
    await sb.from('rewards').delete().eq('id', p.id);
    avviso('Premio eliminato');
  });
  collegaPicker();
}

/* ---------------- form figlio ---------------- */
function formFiglio(c) {
  const nuovo = !c;
  const corpo = `
    <div class="field"><label>Soprannome</label>
      <input id="f-nome" type="text" maxlength="24" placeholder="Es. Leo" value="${c ? esc(c.nickname) : ''}">
    </div>
    <div class="field"><label>Avatar</label><div id="p-avatar">${scelteEmoji(AVATAR, c ? c.avatar_emoji : '🦊')}</div></div>
    <div class="field"><label>PIN di 4 cifre</label>
      <input id="f-pin" type="tel" inputmode="numeric" maxlength="4" placeholder="1234" value="${c ? esc(c.pin_code) : ''}">
      <span class="hint">Il bambino entra con il codice famiglia e questo PIN. Usa PIN diversi per ogni figlio.</span>
    </div>`;
  apriModale(nuovo ? 'Nuovo bambino' : 'Modifica bambino', corpo, nuovo ? 'Aggiungi' : 'Salva', async () => {
    const nome = $('#f-nome').value.trim();
    const pin = $('#f-pin').value.trim();
    if (!nome) { avviso('Scrivi il soprannome', 'errore'); return false; }
    if (!/^[0-9]{4}$/.test(pin)) { avviso('Il PIN deve avere esattamente 4 cifre', 'errore'); return false; }
    const dati = {
      nickname: nome, avatar_emoji: emojiScelta('#p-avatar', '🦊'), pin_code: pin,
      family_id: stato.famiglia.id
    };
    if (nuovo) {
      const { error } = await sb.from('children').insert(dati);
      if (error) throw error;
      avviso('Profilo creato: ora può entrare 🎮');
    } else {
      const { error } = await sb.from('children').update(dati).eq('id', c.id);
      if (error) throw error;
      avviso('Profilo aggiornato');
    }
  }, nuovo ? null : async () => {
    await sb.from('children').delete().eq('id', c.id);
    avviso('Profilo eliminato');
  });
  collegaPicker();
}

function formBonus(c) {
  const corpo = `
    <p class="muted" style="margin-bottom:14px">Saldo attuale di ${esc(c.avatar_emoji + ' ' + c.nickname)}: <strong>${c.coins_balance} 🪙</strong></p>
    <div class="field"><label>Quante monete aggiungere o togliere</label>
      <input id="f-quante" type="number" inputmode="numeric" value="10">
      <span class="hint">Usa un numero negativo per togliere, per esempio -5.</span>
    </div>`;
  apriModale('Monete di ' + c.nickname, corpo, 'Applica', async () => {
    const quante = parseInt($('#f-quante').value, 10);
    if (!quante) { avviso('Scrivi quante monete', 'errore'); return false; }
    const nuovoSaldo = Math.max(0, c.coins_balance + quante);
    const { error } = await sb.from('children').update({ coins_balance: nuovoSaldo }).eq('id', c.id);
    if (error) throw error;
    avviso('Saldo aggiornato: ' + nuovoSaldo + ' 🪙');
  });
}

/* ---------------- navigazione ---------------- */
document.querySelectorAll('#tabbar button').forEach((b) => {
  b.addEventListener('click', () => { stato.tab = b.dataset.tab; window.scrollTo({ top: 0 }); disegna(); });
});

document.addEventListener('visibilitychange', () => { if (!document.hidden && stato.famiglia) ricarica(); });

setModo('accedi');
avvia();

/* aggiornamento leggero quando il pannello resta aperto */
setInterval(() => { if (stato.famiglia && !document.hidden && $('#modale').hidden) ricarica(); }, 25000);
