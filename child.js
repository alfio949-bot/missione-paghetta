import { sb, $, esc, avviso, registraSW, richiediConfig, festa } from './shared.js';

registraSW();
if (!richiediConfig()) throw new Error('config');

const CHIAVE = 'paghetta_bambino';
let sessione = leggiSessione();
let dati = { bambina: null, missioni: [], premi: [], riscatti: [] };
let tab = 'missioni';

function leggiSessione() {
  try { return JSON.parse(localStorage.getItem(CHIAVE) || 'null'); } catch (e) { return null; }
}
function salvaSessione(s) {
  sessione = s;
  if (s) localStorage.setItem(CHIAVE, JSON.stringify(s));
  else localStorage.removeItem(CHIAVE);
}

/* ---------- accesso ---------- */
const parametri = new URLSearchParams(location.search);
const codiceDaLink = parametri.get('family');
if (codiceDaLink) $('#codice').value = codiceDaLink.toUpperCase();

$('#codice').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
$('#pin').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 4); });
$('#pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#entra').click(); });

$('#entra').addEventListener('click', async () => {
  const codice = $('#codice').value.trim();
  const pin = $('#pin').value.trim();
  const msg = $('#msg');
  msg.textContent = '';
  if (codice.length < 4) { msg.textContent = 'Il codice famiglia è quello che vedi sul telefono di mamma o papà.'; return; }
  if (pin.length !== 4) { msg.textContent = 'Il PIN ha 4 cifre.'; return; }
  $('#entra').disabled = true;
  try {
    const { data, error } = await sb.rpc('child_login', { p_family_code: codice, p_pin: pin });
    if (error) throw error;
    if (!data || data.ok === false) { msg.textContent = (data && data.error) || 'Non riesco a entrare.'; return; }
    salvaSessione({ token: data.token, family_code: data.family_code, nickname: data.child.nickname, avatar_emoji: data.child.avatar_emoji });
    festa();
    await avvia();
  } catch (e) {
    msg.textContent = String(e.message || e);
  } finally {
    $('#entra').disabled = false;
  }
});

$('#esci').addEventListener('click', async () => {
  try { if (sessione) await sb.rpc('child_logout', { p_token: sessione.token }); } catch (e) {}
  salvaSessione(null);
  location.href = './index.html';
});

/* ---------- caricamento ---------- */
async function carica() {
  const { data, error } = await sb.rpc('child_state', { p_token: sessione.token });
  if (error) throw error;
  if (!data || data.ok === false) throw new Error((data && data.error) || 'Sessione non valida');
  dati.bambina = data.child;
  dati.missioni = data.missions || [];
  dati.premi = data.rewards || [];
  dati.riscatti = data.redemptions || [];
  salvaSessione(Object.assign({}, sessione, { nickname: data.child.nickname, avatar_emoji: data.child.avatar_emoji }));
}

async function avvia() {
  if (!sessione || !sessione.token) { mostraAccesso(); return; }
  try {
    await carica();
    mostraGioco();
  } catch (e) {
    salvaSessione(null);
    mostraAccesso();
    $('#msg').textContent = 'La sessione è scaduta: rientra con il PIN.';
  }
}

function mostraAccesso() {
  $('#accesso').classList.remove('hidden');
  $('#gioco').classList.add('hidden');
}

function mostraGioco() {
  $('#accesso').classList.add('hidden');
  $('#gioco').classList.remove('hidden');
  $('#avatar').textContent = dati.bambina.avatar_emoji;
  $('#saluto').textContent = 'Ciao, ' + dati.bambina.nickname + '!';
  $('#squadra').textContent = sessione.family_code ? 'Squadra ' + sessione.family_code : 'Missione Paghetta';
  $('#monete').textContent = dati.bambina.coins_balance;
  disegna();
}

/* ---------- viste ---------- */
function disegna() {
  const v = $('#vista');
  v.innerHTML = tab === 'missioni' ? vistaMissioni() : vistaPremi();
  document.querySelectorAll('[data-btab]').forEach((b) => b.classList.toggle('attivo', b.dataset.btab === tab));
  collega();
}

function vistaMissioni() {
  const mie = dati.missioni.filter((m) => m.status !== 'completed' || m.frequency === 'daily');
  if (!mie.length) {
    return '<div class="b-card" style="justify-content:center; text-align:center; flex-direction:column; padding:34px 18px">' +
      '<div style="font-size:40px">🌙</div><div class="titolo">Nessuna missione adesso</div>' +
      '<div class="sotto">Chiedi a mamma o papà di aggiungerne una!</div></div>';
  }
  return mie.map((m) => {
    const attesa = m.status === 'pending_approval';
    const fatta = m.status === 'completed';
    const classe = attesa ? ' attesa' : (fatta ? ' fatto' : '');
    const bottone = attesa
      ? '<span class="pill pill-gold" style="background:rgba(255,197,61,.18); color:#FDE68A">In attesa di verifica ⏳</span>'
      : (fatta
        ? '<span class="pill pill-green" style="background:rgba(16,185,129,.18); color:#6EE7B7">Fatta ✅</span>'
        : `<button class="btn btn-green btn-sm" data-fatto="${m.id}">Fatto! 🎯</button>`);
    return `<div class="b-card${classe}">
      <div class="em">${esc(m.emoji)}</div>
      <div style="flex:1; min-width:0">
        <div class="titolo">${esc(m.title)}</div>
        <div class="sotto">${m.frequency === 'daily' ? 'Ogni giorno' : 'Una volta sola'} · <strong style="color:#FDE68A">+${m.coins_reward} 🪙</strong></div>
      </div>
      <div>${bottone}</div>
    </div>`;
  }).join('');
}

function vistaPremi() {
  if (!dati.premi.length) {
    return '<div class="b-card" style="justify-content:center; text-align:center; flex-direction:column; padding:34px 18px">' +
      '<div style="font-size:40px">🛒</div><div class="titolo">Il negozio è vuoto</div>' +
      '<div class="sotto">Torna più tardi: mamma e papà stanno preparando i premi.</div></div>';
  }
  const saldo = dati.bambina.coins_balance;
  return '<div class="b-grid">' + dati.premi.map((p) => {
    const puo = saldo >= p.coins_cost;
    const mancano = p.coins_cost - saldo;
    return `<div class="b-premio${puo ? '' : ' bloccato'}">
      <div class="em">${esc(p.emoji)}</div>
      <div class="titolo">${esc(p.title)}</div>
      <div class="costo">${p.coins_cost} 🪙</div>
      ${puo
        ? `<button class="btn btn-gold btn-sm" data-riscatta="${p.id}">Riscatta 🎁</button>`
        : `<button class="btn btn-sm" disabled>Ti servono ${mancano}</button>`}
    </div>`;
  }).join('') + '</div>';
}

/* ---------- azioni ---------- */
function collega() {
  document.querySelectorAll('[data-fatto]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { data, error } = await sb.rpc('child_complete_mission', { p_token: sessione.token, p_mission_id: b.dataset.fatto });
    if (error || (data && data.ok === false)) { avviso((data && data.error) || 'Riprova', 'errore'); b.disabled = false; return; }
    festa();
    avviso('Missione segnata! Ora aspetta il via libera ⏳');
    await aggiorna();
  });

  document.querySelectorAll('[data-riscatta]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const { data, error } = await sb.rpc('child_redeem', { p_token: sessione.token, p_reward_id: b.dataset.riscatta });
    if (error || (data && data.ok === false)) { avviso((data && data.error) || 'Riprova', 'errore'); b.disabled = false; return; }
    festa();
    avviso('Premio riscattato! Avvisa mamma o papà 🎉');
    await aggiorna();
  });
}

async function aggiorna() {
  try {
    await carica();
    $('#monete').textContent = dati.bambina.coins_balance;
    disegna();
  } catch (e) {
    avviso('Connessione persa, riprovo…', 'errore');
  }
}

document.querySelectorAll('[data-btab]').forEach((b) => {
  b.addEventListener('click', () => { tab = b.dataset.btab; window.scrollTo({ top: 0 }); disegna(); });
});

setInterval(() => { if (sessione && sessione.token && !document.hidden) aggiorna(); }, 20000);
avvia();
