// ==========================================================
// MODUL EXTINS ESPORTS ARENA (features.js)
// 1. Register (Cont Nou SHA-256)
// 2. Pagina Turnee & Bracket vizual de Playoff
// 3. Map Veto CS2 (Ban/Pick harti oficiale)
// 4. Management Roster (Adaugare + Transfer M:N membri_echipa)
// 5. Grafice interactive Chart.js (Benchmark + Rapoarte)
// ==========================================================

const CS2_MAPS = [
    { name: 'Mirage', code: 'de_mirage', accent: 'from-amber-500/20 to-black/60' },
    { name: 'Inferno', code: 'de_inferno', accent: 'from-orange-500/20 to-black/60' },
    { name: 'Nuke', code: 'de_nuke', accent: 'from-sky-500/20 to-black/60' },
    { name: 'Ancient', code: 'de_ancient', accent: 'from-emerald-500/20 to-black/60' },
    { name: 'Dust2', code: 'de_dust2', accent: 'from-yellow-500/20 to-black/60' },
    { name: 'Train', code: 'de_train', accent: 'from-cyan-500/20 to-black/60' },
    { name: 'Anubis', code: 'de_anubis', accent: 'from-teal-500/20 to-black/60' }
];

let turneeCache = [];
let turneuActivId = 1;
let vetoState = { matchId: null, banned: [], picked: null, turn: 1, team1: '', team2: '' };
let benchChartInstance = null;
let eloChartInstance = null;
let tariChartInstance = null;

// ============================================================
// 1. REGISTER TAB PE PAGINA DE LOGIN
// ============================================================
function injecteazaTabRegister() {
    const loginForm = document.querySelector('#view-login form');
    if (!loginForm || document.getElementById('auth-mode-tabs')) return;

    const tabs = document.createElement('div');
    tabs.id = 'auth-mode-tabs';
    tabs.className = 'grid grid-cols-2 gap-1.5 p-1 rounded-full bg-white/[0.04] border border-white/10 mb-6';
    tabs.innerHTML = `
        <button type="button" id="tab-auth-login" onclick="comutaAuthTab('login')" class="py-2 rounded-full text-xs font-display font-semibold bg-white text-black transition">Conectare</button>
        <button type="button" id="tab-auth-register" onclick="comutaAuthTab('register')" class="py-2 rounded-full text-xs font-display font-semibold text-white/60 hover:text-white transition">Cont Nou</button>
    `;
    loginForm.insertAdjacentElement('beforebegin', tabs);

    const regForm = document.createElement('form');
    regForm.id = 'register-form';
    regForm.className = 'hidden space-y-3.5';
    regForm.onsubmit = executaRegister;
    regForm.innerHTML = `
        <div>
            <label class="tech-label text-white/45 block mb-1.5 pl-3">Username / Nickname</label>
            <input id="reg-username" type="text" required minlength="3" placeholder="ex: ropz_gl" class="cyber-input w-full px-5 py-2.5 text-sm font-mono">
        </div>
        <div>
            <label class="tech-label text-white/45 block mb-1.5 pl-3">Parolă (min. 4 caractere)</label>
            <input id="reg-password" type="password" required minlength="4" placeholder="••••••••" class="cyber-input w-full px-5 py-2.5 text-sm font-mono">
        </div>
        <div class="grid grid-cols-2 gap-3">
            <div>
                <label class="tech-label text-white/45 block mb-1.5 pl-3">Țară</label>
                <select id="reg-tara" class="cyber-input w-full px-4 py-2.5 text-xs">
                    <option value="Romania">Romania</option>
                    <option value="Germania">Germania</option>
                    <option value="Suedia">Suedia</option>
                    <option value="Polonia">Polonia</option>
                    <option value="Franta">Franta</option>
                    <option value="Danemarca">Danemarca</option>
                </select>
            </div>
            <div>
                <label class="tech-label text-white/45 block mb-1.5 pl-3">ELO Inițial</label>
                <input id="reg-elo" type="number" value="1400" min="100" max="4000" class="cyber-input w-full px-4 py-2.5 text-sm font-mono">
            </div>
        </div>
        <div id="reg-error" class="hidden text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-full px-4 py-2 text-center"></div>
        <button type="submit" class="pill-pulse w-full mt-1 py-3.5 rounded-full bg-white text-black text-sm font-semibold hover:bg-emerald-50 transition">
            Creează Cont (Rol Jucător)
        </button>
    `;
    loginForm.insertAdjacentElement('afterend', regForm);
}

window.comutaAuthTab = function (mode) {
    const loginForm = document.querySelector('#view-login form:not(#register-form)');
    const regForm = document.getElementById('register-form');
    const bLogin = document.getElementById('tab-auth-login');
    const bReg = document.getElementById('tab-auth-register');
    const heading = document.querySelector('#view-login .cyber-card h2');

    if (mode === 'register') {
        loginForm?.classList.add('hidden');
        regForm?.classList.remove('hidden');
        bReg.className = 'py-2 rounded-full text-xs font-display font-semibold bg-white text-black transition';
        bLogin.className = 'py-2 rounded-full text-xs font-display font-semibold text-white/60 hover:text-white transition';
        if (heading) heading.innerText = 'Înregistrare';
    } else {
        regForm?.classList.add('hidden');
        loginForm?.classList.remove('hidden');
        bLogin.className = 'py-2 rounded-full text-xs font-display font-semibold bg-white text-black transition';
        bReg.className = 'py-2 rounded-full text-xs font-display font-semibold text-white/60 hover:text-white transition';
        if (heading) heading.innerText = 'Conectare';
    }
};

async function executaRegister(e) {
    e.preventDefault();
    const username = document.getElementById('reg-username').value.trim();
    const parola = document.getElementById('reg-password').value.trim();
    const tara = document.getElementById('reg-tara').value;
    const elo = parseInt(document.getElementById('reg-elo').value) || 1400;
    const errEl = document.getElementById('reg-error');

    const res = await EsportsAPI.request('POST', '/api/auth/register', { username, parola, tara, elo });
    if (res.status !== 201) {
        errEl.innerText = res.error || 'Eroare la înregistrare.';
        errEl.classList.remove('hidden');
        return;
    }

    errEl.classList.add('hidden');
    sesiune = res.data;

    const badge = document.getElementById('badge-user');
    if (badge) {
        badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>${sesiune.username} <span class="text-white/30">/</span> <span class="text-emerald-400">${sesiune.rol}</span>`;
        badge.setAttribute('data-title', 'SESIUNE ACTIVĂ: JUCATOR');
        badge.setAttribute('data-desc', 'Cont nou creat în Neon (SHA-256). Poți vizualiza clasamentul și gestiona echipe/roster.');
    }

    document.getElementById('view-login').classList.add('hidden');
    const shell = document.getElementById('app-shell');
    shell.classList.remove('hidden');
    shell.classList.add('flex');
    window.scrollTo({ top: 0 });

    afiseazaToast(`Cont creat cu succes! Bine ai venit, ${sesiune.username}`, 'succes');
    await schimbaPagina('meciuri');
    pornesteAutoScoreInterval();
}

// ============================================================
// 2. PAGINA TURNEE & BRACKET VIZUAL DE PLAYOFF
// ============================================================
function injecteazaPaginaTurnee() {
    const nav = document.querySelector('#app-navbar nav');
    if (nav && !document.getElementById('nav-turnee')) {
        const btn = document.createElement('button');
        btn.id = 'nav-turnee';
        btn.className = 'emerald-link shrink-0';
        btn.innerText = 'Bracket';
        btn.onclick = () => schimbaPagina('turnee');
        const navEchipe = document.getElementById('nav-echipe');
        if (navEchipe) navEchipe.insertAdjacentElement('beforebegin', btn);
        else nav.appendChild(btn);
    }

    const mainEl = document.querySelector('#app-shell main');
    if (mainEl && !document.getElementById('page-turnee')) {
        const sec = document.createElement('div');
        sec.id = 'page-turnee';
        sec.className = 'page-section hidden space-y-8';
        sec.innerHTML = `
            <div class="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6 pb-6 border-b border-white/[0.08]">
                <div>
                    <div class="tech-label text-emerald-400 mb-3">TOURNAMENTS // PLAYOFF BRACKET</div>
                    <h1 class="font-display font-bold text-4xl md:text-5xl tracking-tight text-white">
                        Turnee &amp; <span class="text-emerald-400">Bracket</span>
                    </h1>
                    <p class="text-white/45 text-sm font-light mt-2.5 max-w-2xl">
                        Selectează turneul activ, înscrie echipe prin relația <span class="font-mono text-xs text-emerald-400">inscrieri_turneu</span> și urmărește traseul spre trofeu.
                    </p>
                </div>
                <div class="flex flex-wrap items-center gap-3 w-full lg:w-auto">
                    <select id="sel-turneu-activ" onchange="schimbaTurneuActiv(this.value)" class="cyber-input px-5 py-2.5 text-xs font-medium min-w-[240px]"></select>
                    <button onclick="toggleFormTurneuNou()" class="pill-pulse px-5 py-2.5 rounded-full bg-white text-black text-xs font-semibold shrink-0">+ Turneu Nou</button>
                </div>
            </div>

            <!-- Formular colapsabil Turneu Nou -->
            <div id="box-turneu-nou" class="hidden cyber-card shimmer-border p-6">
                <div class="flex items-center justify-between mb-4">
                    <div>
                        <div class="tech-label text-emerald-400">CREARE COMPETIȚIE (ADMIN / ORG)</div>
                        <h3 class="font-display font-semibold text-xl text-white">Turneu CS2 Nou</h3>
                    </div>
                    <button onclick="toggleFormTurneuNou()" class="text-xs text-white/45 hover:text-white">Închide ✕</button>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                    <div class="md:col-span-2">
                        <label class="tech-label text-white/45 block mb-1.5 pl-3">Titlu Turneu</label>
                        <input id="inp-turneu-titlu" type="text" placeholder="ex: Galați CS2 Winter Cup 2026" class="cyber-input w-full px-4 py-2.5 text-sm">
                    </div>
                    <div>
                        <label class="tech-label text-white/45 block mb-1.5 pl-3">Prize Pool ($)</label>
                        <input id="inp-turneu-premii" type="number" value="5000" min="0" class="cyber-input w-full px-4 py-2.5 text-sm font-mono">
                    </div>
                    <button onclick="creeazaTurneuNou()" class="pill-pulse py-2.5 px-5 rounded-full bg-white text-black text-xs font-semibold">Salvează Turneu</button>
                </div>
            </div>

            <!-- Info Turneu Activ + Inscriere Echipa -->
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div id="turneu-info-card" class="lg:col-span-8 cyber-card p-6 flex flex-wrap items-center justify-between gap-4"></div>
                <div class="lg:col-span-4 cyber-card p-6 flex flex-col justify-center">
                    <div class="tech-label text-emerald-400 mb-2">ÎNSCRIERE ECHIPĂ ÎN TURNEU</div>
                    <div class="flex gap-2">
                        <select id="sel-inscriere-echipa" class="cyber-input flex-1 px-3.5 py-2 text-xs"></select>
                        <button onclick="inscrieEchipaInTurneu()" class="px-4 py-2 rounded-full bg-emerald-500/15 border border-emerald-500/45 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold shrink-0 transition">+ Înscrie</button>
                    </div>
                </div>
            </div>

            <!-- Bracket Vizual Playoff -->
            <div class="cyber-card shimmer-border p-6 md:p-10 overflow-x-auto">
                <div class="flex items-center justify-between mb-8">
                    <span class="tech-label text-white/45">ARBORE PLAYOFF — SINGLE ELIMINATION</span>
                    <span class="tech-label text-emerald-400">SINCRONIZAT DIN NEON</span>
                </div>
                <div id="bracket-canvas" class="min-w-[760px] grid grid-cols-11 gap-4 items-center"></div>
            </div>

            <!-- Alte meciuri din turneul selectat -->
            <div id="bracket-extra-meciuri" class="space-y-3"></div>
        `;
        mainEl.appendChild(sec);
    }

    // Adauga selector de Turneu in formularul "Meci Nou" din Matchroom
    const inpRunda = document.getElementById('inp-runda');
    if (inpRunda && !document.getElementById('sel-meci-turneu')) {
        const div = document.createElement('div');
        div.innerHTML = `
            <label class="tech-label text-white/45 block mb-2 pl-3">Turneu</label>
            <select id="sel-meci-turneu" class="cyber-input w-full px-4 py-2.5 text-xs"></select>
        `;
        inpRunda.parentElement.insertAdjacentElement('beforebegin', div);
    }
}

window.toggleFormTurneuNou = function () {
    document.getElementById('box-turneu-nou')?.classList.toggle('hidden');
};

window.schimbaTurneuActiv = function (val) {
    turneuActivId = parseInt(val) || 1;
    randeazaBracketSiTurnee();
};

async function incarcaTurnee() {
    if (!sesiune) return;
    const res = await EsportsAPI.request('GET', '/api/turnee', null, sesiune.rol);
    if (res.status === 200 && Array.isArray(res.data)) {
        turneeCache = res.data;
        if (!turneeCache.some(t => t.id === turneuActivId) && turneeCache[0]) {
            turneuActivId = turneeCache[0].id;
        }
        randeazaBracketSiTurnee();
    }
}

function randeazaBracketSiTurnee() {
    const selActiv = document.getElementById('sel-turneu-activ');
    const selMeci = document.getElementById('sel-meci-turneu');
    if (selActiv) {
        selActiv.innerHTML = turneeCache.map(t => `<option value="${t.id}" ${t.id === turneuActivId ? 'selected' : ''}>${t.titlu} ($${Number(t.fondPremiere || 0).toLocaleString('ro-RO')})</option>`).join('');
    }
    if (selMeci) {
        const prev = selMeci.value;
        selMeci.innerHTML = turneeCache.map(t => `<option value="${t.id}">${t.titlu}</option>`).join('');
        if (prev && turneeCache.some(t => String(t.id) === prev)) selMeci.value = prev;
        else selMeci.value = String(turneuActivId);
    }

    const selInscr = document.getElementById('sel-inscriere-echipa');
    if (selInscr && typeof echipeCache !== 'undefined') {
        selInscr.innerHTML = echipeCache.map(e => `<option value="${e.id}">${e.nume} [${e.tag}]</option>`).join('');
    }

    const tActiv = turneeCache.find(t => t.id === turneuActivId) || turneeCache[0];
    const infoCard = document.getElementById('turneu-info-card');
    if (infoCard && tActiv) {
        const inscriseIds = Array.isArray(tActiv.echipeInscrise) ? tActiv.echipeInscrise : [];
        const badgesEchipe = inscriseIds.map(eid => {
            const ech = echipeCache.find(x => x.id === eid);
            return ech ? `<span class="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 font-mono text-[11px] text-white/80">${ech.tag} · ${ech.nume}</span>` : '';
        }).join('');

        infoCard.innerHTML = `
            <div>
                <div class="flex items-center gap-2 mb-1">
                    <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                    <span class="tech-label text-emerald-400">${tActiv.status || 'ACTIV'} • ${tActiv.joc || 'CS2'}</span>
                </div>
                <h2 class="font-display font-bold text-2xl text-white">${tActiv.titlu}</h2>
                <div class="flex flex-wrap gap-1.5 mt-3">${badgesEchipe || '<span class="text-xs text-white/35">Nicio echipă înscrisă încă</span>'}</div>
            </div>
            <div class="flex gap-6 font-mono">
                <div><div class="tech-label text-white/40">PRIZE POOL</div><div class="text-xl font-bold text-emerald-400">$${Number(tActiv.fondPremiere || 0).toLocaleString('ro-RO')}</div></div>
                <div><div class="tech-label text-white/40">ECHIPE</div><div class="text-xl font-bold text-white">${inscriseIds.length}/${tActiv.maxEchipe || 16}</div></div>
            </div>
        `;
    }

    const canvas = document.getElementById('bracket-canvas');
    if (!canvas || typeof meciuriCache === 'undefined') return;

    const meciuriTurneu = meciuriCache.filter(m => (m.turneuId || 1) === turneuActivId);
    const semis = meciuriTurneu.filter(m => /semi/i.test(m.runda));
    const finala = meciuriTurneu.find(m => /final/i.test(m.runda) && !/semi|sfert/i.test(m.runda));
    const alte = meciuriTurneu.filter(m => !semis.includes(m) && m !== finala);

    const cardMeciBracket = (m, labelFallback) => {
        if (!m) {
            return `
                <div class="rounded-2xl border border-dashed border-white/15 bg-white/[0.01] p-4 text-center">
                    <div class="tech-label text-white/30 mb-1">${labelFallback}</div>
                    <div class="text-xs text-white/35">Programează din Matchroom</div>
                </div>
            `;
        }
        const e1 = echipeCache.find(e => e.id === m.echipa1Id) || { nume: `Echipă #${m.echipa1Id}`, tag: 'T1' };
        const e2 = echipeCache.find(e => e.id === m.echipa2Id) || { nume: `Echipă #${m.echipa2Id}`, tag: 'T2' };
        const isLive = m.status === 'In Desfasurare';
        return `
            <div onclick="deschideMapVeto(${m.id})" class="cursor-pointer rounded-2xl border ${isLive ? 'border-emerald-500/60 bg-emerald-500/[0.05]' : 'border-white/12 bg-white/[0.02] hover:border-emerald-400/45'} p-4 transition">
                <div class="flex items-center justify-between mb-3">
                    <span class="tech-label ${isLive ? 'text-emerald-400' : 'text-white/45'}">${m.runda}</span>
                    <span class="font-mono text-[10px] px-2 py-0.5 rounded-full bg-white/[0.05] text-emerald-300">${m.harta || 'TBD'}</span>
                </div>
                <div class="space-y-2">
                    <div class="flex items-center justify-between px-3 py-1.5 rounded-xl ${m.castigatorId === e1.id ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.03] text-white/80'}">
                        <span class="font-display font-medium text-xs truncate">[${e1.tag}] ${e1.nume}</span>
                        <span class="font-mono font-bold text-sm ml-2">${m.scor1}</span>
                    </div>
                    <div class="flex items-center justify-between px-3 py-1.5 rounded-xl ${m.castigatorId === e2.id ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.03] text-white/80'}">
                        <span class="font-display font-medium text-xs truncate">[${e2.tag}] ${e2.nume}</span>
                        <span class="font-mono font-bold text-sm ml-2">${m.scor2}</span>
                    </div>
                </div>
            </div>
        `;
    };

    const champ = finala && finala.castigatorId ? echipeCache.find(e => e.id === finala.castigatorId) : null;

    canvas.innerHTML = `
        <!-- Coloana Semifinale -->
        <div class="col-span-4 space-y-6">
            <div class="tech-label text-white/40 text-center">SEMIFINALE</div>
            ${cardMeciBracket(semis[0], 'SEMIFINALA 1')}
            ${cardMeciBracket(semis[1], 'SEMIFINALA 2')}
        </div>

        <!-- Conector 1 -->
        <div class="col-span-1 flex flex-col items-center justify-center h-44">
            <div class="w-full h-32 border-y border-r border-emerald-500/30 rounded-r-2xl"></div>
        </div>

        <!-- Coloana Finala Mare -->
        <div class="col-span-3 space-y-4">
            <div class="tech-label text-emerald-400 text-center">FINALA MARE</div>
            ${cardMeciBracket(finala, 'FINALA MARE')}
        </div>

        <!-- Conector 2 -->
        <div class="col-span-1 flex items-center">
            <div class="w-full h-px bg-emerald-500/40"></div>
        </div>

        <!-- Coloana Campioana -->
        <div class="col-span-2">
            <div class="rounded-3xl border ${champ ? 'border-emerald-400/60 bg-emerald-500/10' : 'border-white/10 bg-white/[0.02]'} p-5 text-center">
                <div class="w-10 h-10 mx-auto mb-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-display font-bold">★</div>
                <div class="tech-label text-emerald-400 mb-1">CAMPIOANĂ</div>
                <div class="font-display font-bold text-base text-white">${champ ? champ.nume : 'TBD'}</div>
                <div class="font-mono text-[11px] text-white/45 mt-1">${champ ? `[${champ.tag}] • ${champ.eloMediu} ELO` : 'Se joacă...'}</div>
            </div>
        </div>
    `;

    const extraBox = document.getElementById('bracket-extra-meciuri');
    if (extraBox) {
        extraBox.innerHTML = alte.length
            ? `<div class="tech-label text-white/40 px-2">ALTE PARTIDE DIN TURNEU (${alte.length})</div><div class="grid grid-cols-1 md:grid-cols-3 gap-4">${alte.map(m => cardMeciBracket(m, 'MECI')).join('')}</div>`
            : '';
    }
}

window.creeazaTurneuNou = async function () {
    const titlu = document.getElementById('inp-turneu-titlu').value.trim();
    const fondPremiere = parseFloat(document.getElementById('inp-turneu-premii').value) || 5000;
    const res = await EsportsAPI.request('POST', '/api/turnee', { titlu, fondPremiere, maxEchipe: 16 }, sesiune.rol);
    if (res.status === 201) {
        document.getElementById('inp-turneu-titlu').value = '';
        toggleFormTurneuNou();
        turneuActivId = res.data.id;
        afiseazaToast(`Turneul „${titlu}” a fost creat!`, 'succes');
        await incarcaTurnee();
    } else afiseazaToast(res.error, 'eroare');
};

window.inscrieEchipaInTurneu = async function () {
    const echipaId = parseInt(document.getElementById('sel-inscriere-echipa').value);
    const res = await EsportsAPI.request('POST', `/api/turnee/${turneuActivId}/inscrieri`, { echipaId }, sesiune.rol);
    if (res.status === 201) {
        afiseazaToast('Echipa a fost înscrisă în turneu!', 'succes');
        await incarcaTurnee();
    } else afiseazaToast(res.error, 'eroare');
};

// ============================================================
// 3. MAP VETO CS2 (BAN / PICK MODAL + BADGE PE CARD MECI)
// ============================================================
function injecteazaModalVeto() {
    if (document.getElementById('modal-map-veto')) return;
    const modal = document.createElement('div');
    modal.id = 'modal-map-veto';
    modal.className = 'fixed inset-0 bg-black/85 backdrop-blur-md hidden items-center justify-center z-50 p-4';
    modal.innerHTML = `
        <div class="cyber-card shimmer-border max-w-2xl w-full p-7 md:p-8">
            <div class="flex items-start justify-between mb-6">
                <div>
                    <div class="tech-label text-emerald-400 mb-1">CS2 ACTIVE DUTY // MAP VETO</div>
                    <h3 id="veto-title" class="font-display font-bold text-2xl text-white">Ban / Pick Hărți</h3>
                    <p id="veto-subtitle" class="text-xs text-white/50 mt-1">Apasă pe 6 hărți pentru a le elimina (BAN). Ultima rămasă devine DECIDER.</p>
                </div>
                <button onclick="inchideMapVeto()" class="w-8 h-8 rounded-full border border-white/15 text-white/60 hover:text-white flex items-center justify-center text-xs">✕</button>
            </div>
            <div id="veto-grid" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mb-6"></div>
            <div class="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
                <button type="button" onclick="reseteazaVeto()" class="px-4 py-2 rounded-full border border-white/15 text-xs text-white/65 hover:text-white transition">Resetează Veto</button>
                <div class="flex items-center gap-2.5">
                    <button type="button" onclick="inchideMapVeto()" class="px-5 py-2 rounded-full border border-white/15 text-xs text-white/60 hover:text-white transition">Anulează</button>
                    <button id="btn-save-veto" type="button" onclick="salveazaHartaVeto()" class="pill-pulse px-6 py-2.5 rounded-full bg-white text-black text-xs font-semibold">Salvează Harta</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

window.deschideMapVeto = function (matchId) {
    if (sesiune?.rol === 'JUCATOR') {
        afiseazaToast('Doar ADMIN și ORGANIZATOR pot configura Map Veto.', 'eroare');
        return;
    }
    const m = meciuriCache.find(x => x.id === matchId);
    if (!m) return;
    const e1 = echipeCache.find(e => e.id === m.echipa1Id)?.nume || 'Echipa 1';
    const e2 = echipeCache.find(e => e.id === m.echipa2Id)?.nume || 'Echipa 2';

    vetoState = { matchId, banned: [], picked: m.harta && m.harta !== 'TBD' ? m.harta : null, turn: 1, team1: e1, team2: e2 };
    document.getElementById('veto-title').innerText = `${e1} vs ${e2}`;
    randeazaVetoGrid();

    const modal = document.getElementById('modal-map-veto');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.inchideMapVeto = function () {
    const modal = document.getElementById('modal-map-veto');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
};

window.reseteazaVeto = function () {
    vetoState.banned = [];
    vetoState.picked = null;
    vetoState.turn = 1;
    randeazaVetoGrid();
};

window.apasaHartaVeto = function (mapName) {
    if (vetoState.banned.includes(mapName)) return;
    if (vetoState.banned.length >= CS2_MAPS.length - 1) return;

    vetoState.banned.push(mapName);
    vetoState.turn = vetoState.turn === 1 ? 2 : 1;

    const ramase = CS2_MAPS.filter(m => !vetoState.banned.includes(m.name));
    if (ramase.length === 1) {
        vetoState.picked = ramase[0].name;
    } else {
        vetoState.picked = null;
    }
    randeazaVetoGrid();
};

function randeazaVetoGrid() {
    const grid = document.getElementById('veto-grid');
    const sub = document.getElementById('veto-subtitle');
    const currentTeam = vetoState.turn === 1 ? vetoState.team1 : vetoState.team2;

    if (vetoState.picked && vetoState.banned.length === CS2_MAPS.length - 1) {
        sub.innerHTML = `Hartă decisă: <span class="text-emerald-400 font-semibold">${vetoState.picked}</span> — apasă „Salvează Harta” pentru a salva în Neon.`;
    } else {
        sub.innerHTML = `Rândul lui <span class="text-white font-semibold">${currentTeam}</span> să dea BAN (${vetoState.banned.length}/6 eliminate).`;
    }

    grid.innerHTML = CS2_MAPS.map(m => {
        const isBanned = vetoState.banned.includes(m.name);
        const isPicked = vetoState.picked === m.name;
        return `
            <button type="button" onclick="apasaHartaVeto('${m.name}')"
                class="relative overflow-hidden rounded-2xl p-4 text-left border transition bg-gradient-to-br ${m.accent} ${
                    isPicked
                        ? 'border-emerald-400 ring-2 ring-emerald-500/30'
                        : isBanned
                            ? 'border-red-500/30 opacity-35 grayscale'
                            : 'border-white/12 hover:border-emerald-400/60'
                }">
                <div class="tech-label ${isPicked ? 'text-emerald-400' : isBanned ? 'text-red-400' : 'text-white/45'}">
                    ${isPicked ? 'DECIDER' : isBanned ? 'BANNED' : m.code}
                </div>
                <div class="font-display font-bold text-lg mt-1 ${isBanned ? 'line-through text-white/50' : 'text-white'}">${m.name}</div>
            </button>
        `;
    }).join('');
}

window.salveazaHartaVeto = async function () {
    const ramase = CS2_MAPS.filter(m => !vetoState.banned.includes(m.name));
    const hartaFinala = vetoState.picked || ramase[0]?.name;
    if (!hartaFinala) return afiseazaToast('Selectează o hartă.', 'eroare');

    const res = await EsportsAPI.request('PATCH', `/api/meciuri/${vetoState.matchId}`, { harta: hartaFinala }, sesiune.rol);
    if (res.status === 200) {
        inchideMapVeto();
        afiseazaToast(`Harta ${hartaFinala} salvată pentru meciul #${vetoState.matchId}!`, 'succes');
        await sincronizeazaTot();
    } else afiseazaToast(res.error, 'eroare');
};

// ============================================================
// 4. MANAGEMENT ROSTER (ADAUGARE & TRANSFER M:N PE JUCATORI)
// ============================================================
function injecteazaPanelRoster() {
    const pageJuc = document.getElementById('page-jucatori');
    if (!pageJuc || document.getElementById('roster-mgmt-grid')) return;

    const grid = document.createElement('div');
    grid.id = 'roster-mgmt-grid';
    grid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-6';
    grid.innerHTML = `
        <!-- Adaugare Jucator Nou -->
        <div class="cyber-card shimmer-border p-7">
            <div class="flex items-center justify-between mb-1.5">
                <span class="tech-label text-emerald-400">CREATE PLAYER</span>
                <span class="tech-label text-white/35">ADMIN / CĂPITAN</span>
            </div>
            <h3 class="font-display font-semibold text-xl text-white mb-5">Adaugă Jucător Nou</h3>
            <div class="grid grid-cols-2 gap-3">
                <input id="inp-juc-nick" type="text" placeholder="Nickname (ex: donk_ro)" class="cyber-input px-4 py-2 text-xs">
                <input id="inp-juc-elo" type="number" value="1950" placeholder="ELO" class="cyber-input px-4 py-2 text-xs font-mono">
                <select id="sel-juc-echipa" class="cyber-input px-3.5 py-2 text-xs"></select>
                <select id="sel-juc-rol" class="cyber-input px-3.5 py-2 text-xs">
                    <option value="Rifler">Rifler</option>
                    <option value="AWPer">AWPer</option>
                    <option value="IGL">IGL</option>
                    <option value="Entry Fragger">Entry Fragger</option>
                    <option value="Support">Support</option>
                    <option value="Lurker">Lurker</option>
                </select>
            </div>
            <button onclick="adaugaJucatorNou()" class="pill-pulse w-full mt-4 py-2.5 rounded-full bg-white text-black text-xs font-semibold">+ Adaugă în Neon</button>
        </div>

        <!-- Transfer / Asignare in Echipa (M:N membri_echipa) -->
        <div class="cyber-card shimmer-border p-7">
            <div class="flex items-center justify-between mb-1.5">
                <span class="tech-label text-emerald-400">ROSTER TRANSFER (M:N)</span>
                <span class="tech-label text-white/35">MEMBRI_ECHIPA</span>
            </div>
            <h3 class="font-display font-semibold text-xl text-white mb-5">Transferă Jucător în Echipă</h3>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select id="sel-tr-jucator" class="cyber-input px-3.5 py-2 text-xs"></select>
                <select id="sel-tr-echipa" class="cyber-input px-3.5 py-2 text-xs"></select>
                <select id="sel-tr-rol" class="cyber-input px-3.5 py-2 text-xs">
                    <option value="Rifler">Rifler</option>
                    <option value="AWPer">AWPer</option>
                    <option value="IGL">IGL</option>
                    <option value="Entry Fragger">Entry Fragger</option>
                    <option value="Support">Support</option>
                    <option value="Lurker">Lurker</option>
                </select>
            </div>
            <button onclick="executaTransferJucator()" class="w-full mt-4 py-2.5 rounded-full border border-emerald-500/45 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold transition">Confirmă Transfer</button>
        </div>
    `;

    const firstCard = pageJuc.querySelector('.cyber-card');
    if (firstCard) firstCard.insertAdjacentElement('beforebegin', grid);
}

function populeazaSelecturiRoster() {
    const sEch1 = document.getElementById('sel-juc-echipa');
    const sEch2 = document.getElementById('sel-tr-echipa');
    const sJuc = document.getElementById('sel-tr-jucator');
    if (!sEch1 || typeof echipeCache === 'undefined' || typeof jucatoriCache === 'undefined') return;

    const optEchipe = `<option value="">Free Agent (fără echipă)</option>` +
        echipeCache.map(e => `<option value="${e.id}">${e.nume} [${e.tag}]</option>`).join('');
    const prev1 = sEch1.value, prev2 = sEch2.value;
    sEch1.innerHTML = optEchipe;
    sEch2.innerHTML = optEchipe;
    if (prev1) sEch1.value = prev1;
    else if (echipeCache[0]) sEch1.value = echipeCache[0].id;
    if (prev2) sEch2.value = prev2;
    else if (echipeCache[0]) sEch2.value = echipeCache[0].id;

    // Pastram dropdown-ul rapid chiar si dupa Load Test cu 10.000 profiluri
    const jucReali = jucatoriCache.filter(j => !/^player_\d+$/.test(j.nickname)).slice(0, 60);
    const prevJ = sJuc.value;
    sJuc.innerHTML = jucReali.map(j => `<option value="${j.id}">${j.nickname} (${j.elo} ELO)</option>`).join('');
    if (prevJ && jucReali.some(j => String(j.id) === prevJ)) sJuc.value = prevJ;
}

window.adaugaJucatorNou = async function () {
    const nickname = document.getElementById('inp-juc-nick').value.trim();
    const elo = parseInt(document.getElementById('inp-juc-elo').value) || 1500;
    const echipaId = document.getElementById('sel-juc-echipa').value || null;
    const rol = document.getElementById('sel-juc-rol').value;

    const res = await EsportsAPI.request('POST', '/api/jucatori', { nickname, elo, echipaId, rol, tara: 'Romania' }, sesiune.rol);
    if (res.status === 201) {
        document.getElementById('inp-juc-nick').value = '';
        afiseazaToast(`Jucătorul ${nickname} a fost adăugat!`, 'succes');
        await sincronizeazaTot();
    } else afiseazaToast(res.error, 'eroare');
};

window.executaTransferJucator = async function () {
    const id = parseInt(document.getElementById('sel-tr-jucator').value);
    const echipaId = document.getElementById('sel-tr-echipa').value || null;
    const rol = document.getElementById('sel-tr-rol').value;
    if (!id) return afiseazaToast('Selectează un jucător.', 'eroare');

    const res = await EsportsAPI.request('PUT', `/api/jucatori/${id}/echipa`, { echipaId, rol }, sesiune.rol);
    if (res.status === 200) {
        afiseazaToast('Transfer efectuat în Neon!', 'succes');
        await sincronizeazaTot();
    } else afiseazaToast(res.error, 'eroare');
};

// ============================================================
// 5. GRAFICE INTERACTIVE CHART.JS (BENCHMARK & RAPOARTE)
// ============================================================
function injecteazaContainereGrafice() {
    const pagePerf = document.getElementById('page-performanta');
    if (pagePerf && !document.getElementById('chart-benchmark-card')) {
        const card = document.createElement('div');
        card.id = 'chart-benchmark-card';
        card.className = 'cyber-card shimmer-border p-8';
        card.innerHTML = `
            <div class="flex items-center justify-between mb-6">
                <div>
                    <div class="tech-label text-emerald-400">VIZUALIZARE EXPLAIN ANALYZE</div>
                    <h3 class="font-display font-semibold text-xl text-white">Timp Execuție PostgreSQL (ms)</h3>
                </div>
                <span class="tech-label text-white/40">MAI MIC = MAI RAPID</span>
            </div>
            <div class="h-56"><canvas id="canvas-benchmark"></canvas></div>
        `;
        pagePerf.appendChild(card);
    }

    const pageRep = document.getElementById('page-rapoarte');
    if (pageRep && !document.getElementById('charts-rapoarte-grid')) {
        const grid = document.createElement('div');
        grid.id = 'charts-rapoarte-grid';
        grid.className = 'grid grid-cols-1 lg:grid-cols-12 gap-6';
        grid.innerHTML = `
            <div class="lg:col-span-7 cyber-card p-7">
                <div class="tech-label text-emerald-400 mb-1">ANALYTICS ECHIPE</div>
                <h3 class="font-display font-semibold text-lg text-white mb-5">ELO Mediu pe Echipe</h3>
                <div class="h-60"><canvas id="canvas-elo-echipe"></canvas></div>
            </div>
            <div class="lg:col-span-5 cyber-card p-7">
                <div class="tech-label text-emerald-400 mb-1">DISTRIBUȚIE GEOGRAFICĂ</div>
                <h3 class="font-display font-semibold text-lg text-white mb-5">Jucători pe Țări (Filtrat)</h3>
                <div class="h-60"><canvas id="canvas-tari-jucatori"></canvas></div>
            </div>
        `;
        const exportCards = pageRep.lastElementChild;
        if (exportCards) exportCards.insertAdjacentElement('beforebegin', grid);
        else pageRep.appendChild(grid);
    }
}

function randeazaGraficBenchmark(durataFara, durataCu) {
    if (typeof Chart === 'undefined') return;
    const ctx = document.getElementById('canvas-benchmark');
    if (!ctx) return;

    if (benchChartInstance) benchChartInstance.destroy();
    benchChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['FULL TABLE SCAN (Fără Index)', 'INDEX RANGE SCAN (B-Tree)'],
            datasets: [{
                label: 'Timp execuție (ms)',
                data: [parseFloat(durataFara) || 0, parseFloat(durataCu) || 0],
                backgroundColor: ['rgba(255, 255, 255, 0.22)', 'rgba(16, 185, 129, 0.85)'],
                borderColor: ['rgba(255, 255, 255, 0.45)', '#10B981'],
                borderWidth: 1,
                borderRadius: 10
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: {
                    grid: { color: 'rgba(255,255,255,0.06)' },
                    ticks: { color: '#9ca3af', font: { family: 'JetBrains Mono', size: 11 } }
                },
                y: {
                    grid: { display: false },
                    ticks: { color: '#e5e7eb', font: { family: 'Space Grotesk', size: 12 } }
                }
            }
        }
    });
}

function randeazaGraficeRapoarte(r) {
    if (typeof Chart === 'undefined' || !r) return;

    const ctxElo = document.getElementById('canvas-elo-echipe');
    if (ctxElo) {
        if (eloChartInstance) eloChartInstance.destroy();
        eloChartInstance = new Chart(ctxElo, {
            type: 'bar',
            data: {
                labels: r.echipeAgregate.map(e => e.Nume_Echipa),
                datasets: [{
                    label: 'ELO Mediu',
                    data: r.echipeAgregate.map(e => e.ELO_Mediu),
                    backgroundColor: 'rgba(16, 185, 129, 0.72)',
                    borderColor: '#10B981',
                    borderWidth: 1,
                    borderRadius: 8
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    y: {
                        beginAtZero: false,
                        grid: { color: 'rgba(255,255,255,0.06)' },
                        ticks: { color: '#9ca3af', font: { family: 'JetBrains Mono', size: 11 } }
                    },
                    x: {
                        grid: { display: false },
                        ticks: { color: '#e5e7eb', font: { family: 'Space Grotesk', size: 11 } }
                    }
                }
            }
        });
    }

    const ctxTari = document.getElementById('canvas-tari-jucatori');
    if (ctxTari) {
        const counts = {};
        r.jucatoriFiltrati.forEach(j => {
            counts[j.Tara] = (counts[j.Tara] || 0) + 1;
        });
        const labels = Object.keys(counts);
        const values = Object.values(counts);

        if (tariChartInstance) tariChartInstance.destroy();
        tariChartInstance = new Chart(ctxTari, {
            type: 'doughnut',
            data: {
                labels,
                datasets: [{
                    data: values,
                    backgroundColor: ['#10B981', '#34D399', '#059669', '#047857', '#6EE7B7', '#A7F3D0'],
                    borderColor: '#050505',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '64%',
                plugins: {
                    legend: {
                        position: 'right',
                        labels: { color: '#d4d4d8', font: { family: 'JetBrains Mono', size: 11 }, boxWidth: 12 }
                    }
                }
            }
        });
    }
}

// ============================================================
// 6. HOOK-URI PE FUNCTIILE EXISTENTE (FARA A MODIFICA INDEX.HTML)
// ============================================================
(function initAdvancedFeatures() {
    injecteazaTabRegister();
    injecteazaPaginaTurnee();
    injecteazaModalVeto();
    injecteazaPanelRoster();
    injecteazaContainereGrafice();

    // Hook pe EsportsAPI.request: ataseaza turneuId la creare meci + actualizeaza graficul Benchmark
    if (window.EsportsAPI && !window.EsportsAPI._featuresHooked) {
        const origReq = window.EsportsAPI.request.bind(window.EsportsAPI);
        window.EsportsAPI.request = async function (method, endpoint, body = null, currentRole = null) {
            if (method === 'POST' && endpoint === '/api/meciuri' && body) {
                const tSel = document.getElementById('sel-meci-turneu');
                if (tSel && tSel.value) body.turneuId = parseInt(tSel.value);
            }
            const res = await origReq(method, endpoint, body, currentRole);
            if (method === 'GET' && endpoint === '/api/perf/benchmark' && res.status === 200 && res.data) {
                randeazaGraficBenchmark(res.data.durataFara, res.data.durataCu);
            }
            if (method === 'POST' && endpoint === '/api/perf/reset' && res.status === 200 && benchChartInstance) {
                benchChartInstance.destroy();
                benchChartInstance = null;
            }
            return res;
        };
        window.EsportsAPI._featuresHooked = true;
    }

    // Hook pe schimbaPagina ca sa activeze si tab-ul 'turnee'
    if (typeof window.schimbaPagina === 'function') {
        const origSchimba = window.schimbaPagina;
        window.schimbaPagina = async function (pagina) {
            await origSchimba(pagina);
            document.getElementById('nav-turnee')?.classList.toggle('active-link', pagina === 'turnee');
            if (pagina === 'turnee') await incarcaTurnee();
        };
    }

    // Hook pe sincronizeazaTot: actualizeaza turnee, bracket si select-urile de roster
    if (typeof window.sincronizeazaTot === 'function') {
        const origSync = window.sincronizeazaTot;
        window.sincronizeazaTot = async function (dinAutoTick = false) {
            await origSync(dinAutoTick);
            populeazaSelecturiRoster();
            if (!dinAutoTick) await incarcaTurnee();
            else randeazaBracketSiTurnee();
        };
    }

    // Hook pe randeazaMeciuri: adauga badge-ul de Harta + butonul Map Veto pe fiecare card de meci
    if (typeof window.randeazaMeciuri === 'function') {
        const origMeciuri = window.randeazaMeciuri;
        window.randeazaMeciuri = function (lista) {
            origMeciuri(lista);
            const poateVeto = typeof sesiune !== 'undefined' && (sesiune?.rol === 'ADMIN' || sesiune?.rol === 'ORGANIZATOR');

            lista.forEach(m => {
                const inp = document.getElementById(`scor1-${m.id}`);
                const card = inp?.closest('.cyber-card');
                if (!card) return;

                const headerLeft = card.querySelector('.flex.items-center.gap-3');
                if (headerLeft && !headerLeft.querySelector('.map-pill')) {
                    const pill = document.createElement('span');
                    pill.className = 'map-pill font-mono text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300';
                    pill.innerText = m.harta || 'TBD';
                    headerLeft.appendChild(pill);
                }

                const actionsBar = card.querySelector('.flex.items-center.gap-2');
                if (actionsBar && !actionsBar.querySelector('.btn-map-veto')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = `btn-map-veto ${poateVeto ? '' : 'btn-disabled'} px-3.5 py-1 rounded-full border border-emerald-500/35 hover:border-emerald-400 text-emerald-300 text-[11px] transition`;
                    btn.innerText = 'Map Veto';
                    btn.onclick = () => deschideMapVeto(m.id);
                    actionsBar.prepend(btn);
                }
            });
        };
    }

    // Hook pe actualizeazaPrevizualizareRaport: actualizeaza graficele Chart.js pe pagina Rapoarte
    if (typeof window.actualizeazaPrevizualizareRaport === 'function') {
        const origRep = window.actualizeazaPrevizualizareRaport;
        window.actualizeazaPrevizualizareRaport = async function () {
            await origRep();
            if (typeof obtineDateRaport === 'function' && typeof sesiune !== 'undefined' && sesiune) {
                const r = await obtineDateRaport();
                randeazaGraficeRapoarte(r);
            }
        };
    }
})();
