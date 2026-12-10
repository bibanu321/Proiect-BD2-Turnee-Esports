// ==========================================================
// MODUL STEAM OPENID 2.0 + FACEIT LIVE STATS + MATCH HISTORY
// Card extins + Istoric 5 meciuri expandabil doar pe Matchroom,
// badge ELO compact in navbar pe restul tab-urilor.
// ==========================================================

const STEAM_STATS_CACHE_KEY = 'esports_steam_stats_map_v1';
const PRE_STEAM_SESSION_KEY = 'esports_pre_steam_session';
let paginaCurentaSteam = 'meciuri';
let faceitMatchesCache = {};

function escHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getSteamStatsMap() {
    try {
        return JSON.parse(localStorage.getItem(STEAM_STATS_CACHE_KEY) || '{}');
    } catch (e) {
        return {};
    }
}

function saveSteamStatsForPlayer(dbPlayerId, data) {
    if (!dbPlayerId) return;
    const map = getSteamStatsMap();
    map[String(dbPlayerId)] = {
        steamId: data.steam.steamId,
        avatar: data.steam.avatar,
        status: data.steam.status,
        cs2Hours: data.steam.cs2Hours,
        vacBanned: data.steam.vacBanned,
        faceitLevel: data.faceit?.level || null,
        kd: data.faceit?.kd || null,
        winRate: data.faceit?.winRate || null,
        hsPercent: data.faceit?.hsPercent || null,
        matches: data.faceit?.matches || null
    };
    try {
        localStorage.setItem(STEAM_STATS_CACHE_KEY, JSON.stringify(map));
    } catch (e) {}
}

// Afiseaza ELO-ul compact in navbar pe toate tab-urile in afara de Matchroom
function actualizeazaVizibilitateEloNav(pagina) {
    if (pagina) paginaCurentaSteam = pagina;
    const eloBadge = document.getElementById('nav-steam-elo');
    if (!eloBadge) return;

    const cardVizibil = Boolean(document.getElementById('steam-telemetry-banner'));
    if (paginaCurentaSteam === 'meciuri' && cardVizibil) {
        eloBadge.classList.add('hidden');
    } else {
        eloBadge.classList.remove('hidden');
    }
}

window.ascundeCardSteam = function () {
    document.getElementById('steam-telemetry-banner')?.remove();
    actualizeazaVizibilitateEloNav();
};

function actualizeazaBadgeSteamNavbar(data) {
    const badge = document.getElementById('badge-user');
    if (!badge || typeof sesiune === 'undefined' || !sesiune) return;

    const permText = {
        ADMIN: 'Acces complet CRUD (Echipe, Meciuri, Jucători), Live Score, Benchmark și Rapoarte.',
        ORGANIZATOR: 'Programează meciuri și actualizează scoruri. Fără drept de DELETE.',
        JUCATOR: 'Autentificat prin Steam. Vizualizare clasament și gestionare echipă.'
    };

    const eloVal = data.faceit?.elo;
    const lvlVal = data.faceit?.level;
    const eloText = eloVal
        ? `${lvlVal ? `LVL ${lvlVal} · ` : ''}${eloVal} ELO`
        : (data.steam.cs2Hours !== null ? `${data.steam.cs2Hours}h CS2` : 'STEAM');

    badge.innerHTML = `
        <img src="${escHtml(data.steam.avatar)}" class="w-4 h-4 rounded-full object-cover">
        <span>${escHtml(sesiune.username)}</span>
        <span class="text-white/30">/</span>
        <span class="text-emerald-400">${escHtml(sesiune.rol)}</span>
        <span id="nav-steam-elo" class="hidden ml-1 pl-2 border-l border-white/15 font-mono text-[11px] font-semibold text-emerald-400">${escHtml(eloText)}</span>
    `;
    badge.setAttribute('data-title', `SESIUNE STEAM: ${sesiune.rol}`);
    badge.setAttribute('data-desc', permText[sesiune.rol] || '');
    actualizeazaVizibilitateEloNav();
}

// 1. Porneste redirect-ul real Steam OpenID 2.0
function conecteazaCuSteam() {
    if (typeof sesiune !== 'undefined' && sesiune) {
        sessionStorage.setItem(PRE_STEAM_SESSION_KEY, JSON.stringify(sesiune));
    } else {
        sessionStorage.removeItem(PRE_STEAM_SESSION_KEY);
    }

    const returnUrl = window.location.origin + window.location.pathname;
    const realmUrl = window.location.origin + '/';
    const params = new URLSearchParams({
        'openid.ns': 'http://specs.openid.net/auth/2.0',
        'openid.mode': 'checkid_setup',
        'openid.return_to': returnUrl,
        'openid.realm': realmUrl,
        'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
        'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
    });

    window.location.href = `https://steamcommunity.com/openid/login?${params.toString()}`;
}

// 2. Injecteaza butoanele Steam in Login si in Navbar
function injecteazaButoaneSteam() {
    const steamSvg = `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658a3.387 3.387 0 0 1 1.912-.59c.064 0 .127.003.19.008l2.861-4.142V8.91a4.528 4.528 0 0 1 4.524-4.524c2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.606 0 11.979 0z"/></svg>`;

    const loginForm = document.querySelector('#view-login form');
    if (loginForm && !document.getElementById('btn-steam-login')) {
        const wrap = document.createElement('div');
        wrap.className = 'mt-4';
        wrap.innerHTML = `
            <div class="flex items-center gap-3 my-4">
                <div class="h-px flex-1 bg-white/10"></div>
                <span class="tech-label text-white/35">SAU</span>
                <div class="h-px flex-1 bg-white/10"></div>
            </div>
            <button id="btn-steam-login" type="button" onclick="conecteazaCuSteam()"
                class="w-full py-3 rounded-full border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold transition flex items-center justify-center gap-2.5">
                ${steamSvg}
                <span>Conectează-te cu Steam</span>
            </button>
        `;
        loginForm.insertAdjacentElement('afterend', wrap);
    }

    const badgeUser = document.getElementById('badge-user');
    if (badgeUser && !document.getElementById('btn-nav-steam')) {
        const btn = document.createElement('button');
        btn.id = 'btn-nav-steam';
        btn.type = 'button';
        btn.onclick = conecteazaCuSteam;
        btn.className = 'px-3.5 py-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-medium transition flex items-center gap-2';
        btn.innerHTML = `${steamSvg}<span class="hidden sm:inline">Steam Sync</span>`;
        badgeUser.insertAdjacentElement('beforebegin', btn);
    }
}

// 2B. Formatare tabel Scoreboard pentru o echipa din meci
function construiesteTabelEchipa(team, label) {
    const rows = (team.players || []).map(p => `
        <tr class="${p.isMe ? 'bg-emerald-500/15 text-white' : 'text-white/75 hover:bg-white/[0.02]'} border-t border-white/[0.05] transition">
            <td class="py-2 pl-3 pr-2 font-mono text-[11px] ${p.teamRank === 1 ? 'text-amber-400 font-bold' : 'text-white/40'}">#${p.teamRank}</td>
            <td class="py-2 pr-3 font-display text-xs font-medium">
                <span class="${p.isMe ? 'text-emerald-300 font-semibold' : ''}">${escHtml(p.nickname)}</span>
                ${p.isMe ? '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 font-mono text-[9px]">TU</span>' : ''}
            </td>
            <td class="py-2 px-2 text-center font-mono text-xs font-semibold text-white">${p.kills}</td>
            <td class="py-2 px-2 text-center font-mono text-xs text-white/60">${p.assists}</td>
            <td class="py-2 px-2 text-center font-mono text-xs text-white/60">${p.deaths}</td>
            <td class="py-2 px-2 text-center font-mono text-xs ${p.kd >= 1 ? 'text-emerald-400' : 'text-red-400'}">${p.kd.toFixed(2)}</td>
            <td class="py-2 px-2 text-center font-mono text-xs text-white/80">${p.adr ? p.adr.toFixed(0) : '-'}</td>
            <td class="py-2 px-2 text-center font-mono text-xs text-white/60">${p.hsPercent}%</td>
            <td class="py-2 pr-3 pl-2 text-center font-mono text-xs text-amber-300/80">${p.mvps}</td>
        </tr>
    `).join('');

    return `
        <div class="rounded-2xl border ${team.won ? 'border-emerald-500/25 bg-emerald-500/[0.02]' : 'border-white/10 bg-white/[0.01]'} overflow-x-auto">
            <div class="flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.06]">
                <div class="flex items-center gap-2">
                    <span class="tech-label ${team.won ? 'text-emerald-400' : 'text-white/45'}">${escHtml(label)}</span>
                    <span class="font-display font-semibold text-xs text-white">${escHtml(team.name)}</span>
                </div>
                <span class="font-mono font-bold text-sm ${team.won ? 'text-emerald-400' : 'text-white/60'}">${team.score}</span>
            </div>
            <table class="w-full text-left border-collapse">
                <thead>
                    <tr class="text-[10px] font-mono text-white/35 uppercase">
                        <th class="py-1.5 pl-3 pr-2">Loc</th>
                        <th class="py-1.5 pr-3">Jucător</th>
                        <th class="py-1.5 px-2 text-center">K</th>
                        <th class="py-1.5 px-2 text-center">A</th>
                        <th class="py-1.5 px-2 text-center">D</th>
                        <th class="py-1.5 px-2 text-center">K/D</th>
                        <th class="py-1.5 px-2 text-center">ADR</th>
                        <th class="py-1.5 px-2 text-center">HS%</th>
                        <th class="py-1.5 pr-3 pl-2 text-center">MVP</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
        </div>
    `;
}

// 2C. Randare lista meciuri recente + toggle individual pe fiecare scoreboard 5v5
function randeazaListaMeciuriFaceit(matches) {
    const body = document.getElementById('faceit-matches-body');
    if (!body) return;

    if (!matches || !matches.length) {
        body.innerHTML = `<div class="text-xs text-white/45 py-4 text-center">Nu s-au găsit meciuri CS2 recente pe FACEIT pentru acest profil.</div>`;
        return;
    }

    body.innerHTML = matches.map((m, idx) => {
        const s = m.myStats;
        const dataTxt = m.finishedAt
            ? new Date(m.finishedAt * 1000).toLocaleDateString('ro-RO', { day: '2-digit', month: 'short' })
            : '';
        const isTopTeam = s && s.teamRank === 1;
        const isTopLobby = s && s.lobbyRank === 1;

        return `
            <div class="rounded-2xl border border-white/10 bg-white/[0.02] overflow-hidden">
                <button type="button" onclick="toggleScoreboardMeci(${idx})"
                    class="w-full px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-white/[0.03] transition text-left">
                    <div class="flex items-center gap-3 min-w-[200px]">
                        <span class="px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold ${m.won ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-red-500/15 text-red-400 border border-red-500/35'}">
                            ${m.won ? 'WIN' : 'LOSS'}
                        </span>
                        <div>
                            <div class="flex items-center gap-2">
                                <span class="font-display font-bold text-sm text-white">${escHtml(m.map)}</span>
                                <span class="font-mono font-bold text-sm ${m.won ? 'text-emerald-400' : 'text-red-400'}">${m.myScore} : ${m.enemyScore}</span>
                            </div>
                            <div class="text-[11px] font-mono text-white/40">${dataTxt} · ${escHtml(m.myTeam.name)} vs ${escHtml(m.enemyTeam.name)}</div>
                        </div>
                    </div>

                    ${s ? `
                        <div class="flex flex-wrap items-center gap-4 font-mono text-xs">
                            <div class="text-center">
                                <div class="text-[9px] text-white/35">K / D / A</div>
                                <div class="text-white font-semibold">${s.kills} / ${s.deaths} / ${s.assists}</div>
                            </div>
                            <div class="text-center">
                                <div class="text-[9px] text-white/35">K/D</div>
                                <div class="${parseFloat(s.kd) >= 1 ? 'text-emerald-400' : 'text-red-400'} font-semibold">${s.kd}</div>
                            </div>
                            <div class="text-center">
                                <div class="text-[9px] text-white/35">ADR</div>
                                <div class="text-white/85">${s.adr}</div>
                            </div>
                            <div class="text-center">
                                <div class="text-[9px] text-white/35">HS%</div>
                                <div class="text-white/75">${s.hsPercent}%</div>
                            </div>
                            <div class="flex items-center gap-1.5">
                                <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold ${isTopTeam ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40' : 'bg-white/[0.05] text-white/80 border border-white/10'}">
                                    #${s.teamRank}/${s.teamSize} Echipă
                                </span>
                                ${s.lobbyRank ? `
                                    <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold ${isTopLobby ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-white/[0.04] text-white/60 border border-white/10'}">
                                        #${s.lobbyRank}/${s.lobbySize} Meci
                                    </span>
                                ` : ''}
                            </div>
                        </div>
                    ` : ''}

                    <span id="sb-chevron-${idx}" class="font-mono text-[11px] text-emerald-400 shrink-0">Scoreboard ▾</span>
                </button>

                <div id="sb-match-${idx}" class="hidden px-4 pb-4 pt-2 border-t border-white/[0.06] space-y-3 bg-black/30">
                    <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
                        ${construiesteTabelEchipa(m.myTeam, 'ECHIPA TA')}
                        ${construiesteTabelEchipa(m.enemyTeam, 'ADVERSARI')}
                    </div>
                    ${m.faceitUrl ? `
                        <div class="flex justify-end">
                            <a href="${escHtml(m.faceitUrl)}" target="_blank" rel="noopener" class="font-mono text-[11px] text-emerald-400 hover:underline">Deschide Matchroom pe FACEIT ↗</a>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');
}

window.toggleScoreboardMeci = function (idx) {
    const el = document.getElementById(`sb-match-${idx}`);
    const ch = document.getElementById(`sb-chevron-${idx}`);
    if (!el) return;
    const isHidden = el.classList.toggle('hidden');
    if (ch) ch.innerText = isHidden ? 'Scoreboard ▾' : 'Ascunde ▴';
};

window.toggleIstoricMeciuriFaceit = async function (playerId) {
    const panel = document.getElementById('faceit-matches-panel');
    const lbl = document.getElementById('btn-toggle-history-label');
    if (!panel) return;

    const nowHidden = panel.classList.toggle('hidden');
    if (lbl) lbl.innerText = nowHidden ? 'Extinde ▾' : 'Restrânge ▴';
    if (nowHidden) return;

    if (faceitMatchesCache[playerId]) {
        randeazaListaMeciuriFaceit(faceitMatchesCache[playerId]);
        return;
    }

    const body = document.getElementById('faceit-matches-body');
    if (body) {
        body.innerHTML = `<div class="py-6 text-center font-mono text-xs text-white/50">Se încarcă ultimele 5 meciuri și scoreboard-urile din FACEIT API...</div>`;
    }

    const res = await EsportsAPI.request('GET', `/api/faceit/matches/${playerId}`, null, sesiune?.rol);
    if (res.status !== 200 || !Array.isArray(res.data)) {
        if (body) body.innerHTML = `<div class="py-4 text-center text-xs text-red-400">${escHtml(res.error || 'Nu s-au putut încărca meciurile recente.')}</div>`;
        return;
    }

    faceitMatchesCache[playerId] = res.data;
    randeazaListaMeciuriFaceit(res.data);
};

// 3. Randeaza cardul extins + bara expandabila de meciuri STRICT in Matchroom (#page-meciuri)
function randeazaCardSteam(data) {
    const matchroomEl = document.getElementById('page-meciuri') || document.querySelector('#app-shell main');
    if (!matchroomEl) return;

    let banner = document.getElementById('steam-telemetry-banner');
    if (!banner) {
        banner = document.createElement('section');
        banner.id = 'steam-telemetry-banner';
        banner.className = 'space-y-3';
        matchroomEl.prepend(banner);
    }

    const s = data.steam;
    const f = data.faceit;
    const recentHtml = (f?.recentResults || []).map(r =>
        `<span class="w-5 h-5 rounded-full text-[10px] font-mono font-bold inline-flex items-center justify-center ${r === '1' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-red-500/15 text-red-400 border border-red-500/35'}">${r === '1' ? 'W' : 'L'}</span>`
    ).join('');

    banner.innerHTML = `
        <div class="cyber-card shimmer-border p-6 md:p-7">
            <div class="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
                <div class="flex items-center gap-4">
                    <img src="${escHtml(s.avatar)}" alt="${escHtml(s.nickname)}" class="w-16 h-16 rounded-2xl border border-emerald-500/40 object-cover shrink-0">
                    <div>
                        <div class="flex flex-wrap items-center gap-2 mb-1">
                            <span class="tech-label text-emerald-400">STEAM + FACEIT • NEON SYNCED</span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono ${s.vacBanned ? 'bg-red-500/20 text-red-400 border border-red-500/40' : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'}">
                                ${s.vacBanned ? 'VAC BAN' : 'VAC CLEAN'}
                            </span>
                            <span class="text-[11px] font-mono text-white/45">${escHtml(s.status)}</span>
                        </div>
                        <div class="flex items-center gap-3">
                            <h2 class="font-display font-bold text-2xl text-white">${escHtml(f?.nickname || s.nickname)}</h2>
                            ${f?.level ? `<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 font-mono text-xs font-semibold text-emerald-400">FACEIT LVL ${f.level}</span>` : ''}
                        </div>
                        <div class="flex flex-wrap items-center gap-3 mt-1 text-[11px] font-mono text-white/45">
                            <span>SteamID: ${escHtml(s.steamId)}</span>
                            <a href="${escHtml(s.profileUrl)}" target="_blank" rel="noopener" class="text-emerald-400 hover:underline">Steam ↗</a>
                            ${f?.profileUrl ? `<a href="${escHtml(f.profileUrl)}" target="_blank" rel="noopener" class="text-emerald-400 hover:underline">FACEIT ↗</a>` : ''}
                        </div>
                    </div>
                </div>

                <div class="grid grid-cols-3 sm:grid-cols-6 gap-3 w-full lg:w-auto">
                    <div class="bg-white/[0.03] border border-white/10 rounded-2xl px-3.5 py-2.5 text-center">
                        <div class="tech-label text-white/40">ORE CS2</div>
                        <div class="font-mono text-base font-semibold text-white mt-0.5">${s.cs2Hours !== null ? s.cs2Hours + 'h' : 'Privat'}</div>
                    </div>
                    <div class="bg-white/[0.03] border border-white/10 rounded-2xl px-3.5 py-2.5 text-center">
                        <div class="tech-label text-white/40">ELO</div>
                        <div class="font-mono text-base font-semibold text-emerald-400 mt-0.5">${f?.elo ?? 'N/A'}</div>
                    </div>
                    <div class="bg-white/[0.03] border border-white/10 rounded-2xl px-3.5 py-2.5 text-center">
                        <div class="tech-label text-white/40">K/D</div>
                        <div class="font-mono text-base font-semibold text-white mt-0.5">${f?.kd ?? '-'}</div>
                    </div>
                    <div class="bg-white/[0.03] border border-white/10 rounded-2xl px-3.5 py-2.5 text-center">
                        <div class="tech-label text-white/40">WIN RATE</div>
                        <div class="font-mono text-base font-semibold text-emerald-400 mt-0.5">${f?.winRate ? f.winRate + '%' : '-'}</div>
                    </div>
                    <div class="bg-white/[0.03] border border-white/10 rounded-2xl px-3.5 py-2.5 text-center">
                        <div class="tech-label text-white/40">HS %</div>
                        <div class="font-mono text-base font-semibold text-white mt-0.5">${f?.hsPercent ? f.hsPercent + '%' : '-'}</div>
                    </div>
                    <div class="bg-white/[0.03] border border-white/10 rounded-2xl px-3.5 py-2.5 text-center">
                        <div class="tech-label text-white/40">MECIURI</div>
                        <div class="font-mono text-base font-semibold text-white mt-0.5">${f?.matches ?? '-'}</div>
                    </div>
                </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 mt-4 pt-4 border-t border-white/[0.06]">
                <div class="flex items-center gap-2">
                    <span class="tech-label text-white/40">ULTIMELE MECIURI FACEIT:</span>
                    <div class="flex items-center gap-1.5">${recentHtml || '<span class="text-xs text-white/35">Indisponibil</span>'}</div>
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" onclick="incarcaDateSteam('${escHtml(s.steamId)}', true)" class="px-3.5 py-1 rounded-full border border-white/15 hover:border-emerald-400/50 text-[11px] text-white/70 hover:text-emerald-300 transition">Refresh Stats</button>
                    <button type="button" onclick="ascundeCardSteam()" class="px-3 py-1 rounded-full border border-white/10 text-[11px] text-white/40 hover:text-white transition">Ascunde</button>
                </div>
            </div>
        </div>

        ${f?.playerId ? `
            <div class="cyber-card overflow-hidden">
                <button type="button" onclick="toggleIstoricMeciuriFaceit('${escHtml(f.playerId)}')"
                    class="w-full px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition text-left">
                    <div class="flex items-center gap-3">
                        <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                        <span class="font-display font-semibold text-sm text-white">Statistici Ultimele 5 Meciuri FACEIT</span>
                        <span class="hidden sm:inline font-mono text-[11px] text-white/40">Hartă · Scor · Loc în clasament · Scoreboard 5v5</span>
                    </div>
                    <span id="btn-toggle-history-label" class="px-3.5 py-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 font-mono text-[11px] text-emerald-300">Extinde ▾</span>
                </button>
                <div id="faceit-matches-panel" class="hidden px-6 pb-6 pt-2 border-t border-white/[0.06]">
                    <div id="faceit-matches-body" class="space-y-3"></div>
                </div>
            </div>
        ` : ''}
    `;

    actualizeazaVizibilitateEloNav();
}

// 4. Apeleaza ruta reala /api/steam/:steamid din Vercel (care scrie si in Neon)
async function incarcaDateSteam(steamId, doarRefresh = false) {
    if (typeof afiseazaToast === 'function') {
        afiseazaToast('Se încarcă datele Steam & FACEIT...', 'info');
    }

    const res = await EsportsAPI.request('GET', `/api/steam/${steamId}`, null, sesiune?.rol);
    if (res.status !== 200 || !res.data) {
        if (typeof afiseazaToast === 'function') afiseazaToast(res.error || 'Eroare la citirea datelor Steam.', 'eroare');
        return;
    }

    const data = res.data;
    if (doarRefresh && data.faceit?.playerId) {
        delete faceitMatchesCache[data.faceit.playerId];
    }
    saveSteamStatsForPlayer(data.dbPlayerId, data);

    if (!doarRefresh) {
        const savedPre = sessionStorage.getItem(PRE_STEAM_SESSION_KEY);
        sessionStorage.removeItem(PRE_STEAM_SESSION_KEY);

        if (savedPre) {
            sesiune = JSON.parse(savedPre);
        } else {
            const nick = data.faceit?.nickname || data.steam.nickname;
            sesiune = { username: nick, rol: 'JUCATOR', nume: nick, steamId, token: btoa(`steam:${steamId}`) };
        }

        document.getElementById('view-login')?.classList.add('hidden');
        const shell = document.getElementById('app-shell');
        shell?.classList.remove('hidden');
        shell?.classList.add('flex');

        await schimbaPagina('meciuri');
        pornesteAutoScoreInterval();
    } else {
        await sincronizeazaTot();
    }

    randeazaCardSteam(data);
    actualizeazaBadgeSteamNavbar(data);

    if (typeof afiseazaToast === 'function') {
        afiseazaToast(`Profil sincronizat în Neon: ${data.faceit?.nickname || data.steam.nickname}`, 'succes');
    }
}

// 5. Hover card imbogatit in tabelul Jucatori pt profilurile sincronizate prin Steam
document.addEventListener('mouseover', (e) => {
    const entityEl = e.target.closest('[data-entity-type="jucator"]');
    if (!entityEl || typeof jucatoriCache === 'undefined') return;

    const id = String(entityEl.getAttribute('data-entity-id'));
    const st = getSteamStatsMap()[id];
    const j = jucatoriCache.find(x => String(x.id) === id);
    if (!j || !st) return;

    const hoverCard = document.getElementById('floating-hover-card');
    if (!hoverCard) return;

    hoverCard.innerHTML = `
        <div class="flex items-center gap-3 mb-3">
            <img src="${escHtml(st.avatar)}" class="w-10 h-10 rounded-xl border border-emerald-500/40 object-cover">
            <div>
                <div class="tech-label text-emerald-400">STEAM • LVL ${st.faceitLevel || calculeazaNivelFaceit(j.elo)}</div>
                <div class="font-display font-bold text-base text-white leading-tight">${escHtml(j.nickname)}</div>
                <div class="text-[10px] font-mono text-white/45">${escHtml(st.status)}</div>
            </div>
        </div>
        <div class="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/10 text-center font-mono">
            <div><div class="tech-label text-white/35">ELO</div><div class="text-emerald-400 font-semibold">${j.elo}</div></div>
            <div><div class="tech-label text-white/35">K/D</div><div class="text-white">${st.kd ?? '-'}</div></div>
            <div><div class="tech-label text-white/35">CS2</div><div class="text-white/80">${st.cs2Hours !== null ? st.cs2Hours + 'h' : 'Privat'}</div></div>
        </div>
    `;
});

// 6. Hook pe schimbaPagina ca sa afiseze ELO-ul compact in navbar pe restul tab-urilor
if (typeof window.schimbaPagina === 'function') {
    const _origSchimbaSteam = window.schimbaPagina;
    window.schimbaPagina = async function (pagina) {
        await _origSchimbaSteam(pagina);
        actualizeazaVizibilitateEloNav(pagina);
    };
}

// 7. Curata bannerul la Logout
const _origDeconectare = window.deconectare;
window.deconectare = function () {
    sessionStorage.removeItem(PRE_STEAM_SESSION_KEY);
    faceitMatchesCache = {};
    document.getElementById('steam-telemetry-banner')?.remove();
    if (typeof _origDeconectare === 'function') _origDeconectare();
};

// 8. Detecteaza automat intoarcerea de la Steam OpenID
(function initSteamIntegration() {
    injecteazaButoaneSteam();

    const params = new URLSearchParams(window.location.search);
    const mode = params.get('openid.mode');
    const claimedId = params.get('openid.claimed_id') || '';

    if (mode === 'id_res' && claimedId) {
        const match = claimedId.match(/\/openid\/id\/(\d{17})$/);
        window.history.replaceState({}, document.title, window.location.pathname);
        if (match && match[1]) {
            incarcaDateSteam(match[1], false);
        }
    }
})();
