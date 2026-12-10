import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';

function hashPassword(pwd) {
    return crypto.createHash('sha256').update(String(pwd)).digest('hex');
}

export default async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');

    if (!process.env.DATABASE_URL) {
        return res.status(500).json({ error: 'Lipsește variabila DATABASE_URL din setările Vercel.' });
    }

    const sql = neon(process.env.DATABASE_URL);
    const method = req.method;
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const subPath = urlObj.searchParams.get('__path');
    const endpoint = subPath ? `/api/${subPath}` : urlObj.pathname;
    const role = (req.headers['x-user-role'] || '').toString().toUpperCase();
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    try {
        // 1. POST /api/auth/login (verificare reala SHA-256 in Neon)
        if (method === 'POST' && endpoint === '/api/auth/login') {
            const passHash = hashPassword(body.parola || '');
            const rows = await sql`
                SELECT id_utilizator, username, rol
                FROM utilizatori
                WHERE username = ${body.username} AND parola_hash = ${passHash}
                LIMIT 1
            `;
            if (!rows.length) {
                return res.status(401).json({ error: 'Username sau parolă incorectă.' });
            }
            const u = rows[0];
            await sql`UPDATE utilizatori SET ultimul_login = NOW() WHERE id_utilizator = ${u.id_utilizator}`;
            const token = Buffer.from(`${u.username}:${u.rol}:${Date.now()}`).toString('base64');
            return res.status(200).json({
                data: { username: u.username, rol: u.rol, nume: u.username, token },
                log: `Autentificat din Neon PostgreSQL: ${u.username} (${u.rol})`
            });
        }

        // 1B. POST /api/auth/register (Cont nou -> INSERT in jucatori + utilizatori SHA-256)
        if (method === 'POST' && endpoint === '/api/auth/register') {
            const username = (body.username || '').trim();
            const parola = (body.parola || '').trim();
            const tara = (body.tara || 'Romania').trim();
            const elo = Math.max(0, parseInt(body.elo) || 1200);

            if (username.length < 3 || parola.length < 4) {
                return res.status(400).json({ error: 'Username minim 3 caractere și parolă minim 4 caractere.' });
            }

            const exista = await sql`SELECT 1 FROM utilizatori WHERE LOWER(username) = LOWER(${username}) LIMIT 1`;
            if (exista.length) {
                return res.status(409).json({ error: 'Acest username este deja folosit.' });
            }

            const email = (body.email || '').trim() || `${username.toLowerCase().replace(/[^a-z0-9]/g, '')}_${Date.now()}@arena.gg`;
            const passHash = hashPassword(parola);

            const [juc] = await sql`
                INSERT INTO jucatori (nickname, email, rank_elo, tara)
                VALUES (${username}, ${email}, ${elo}, ${tara})
                ON CONFLICT (nickname) DO UPDATE SET rank_elo = EXCLUDED.rank_elo
                RETURNING id_jucator
            `;

            const [u] = await sql`
                INSERT INTO utilizatori (username, parola_hash, rol, id_jucator_asociat)
                VALUES (${username}, ${passHash}, 'JUCATOR', ${juc.id_jucator})
                RETURNING id_utilizator, username, rol
            `;

            const token = Buffer.from(`${u.username}:${u.rol}:${Date.now()}`).toString('base64');
            return res.status(201).json({
                data: { username: u.username, rol: u.rol, nume: u.username, token },
                log: `Cont creat în Neon (SHA-256): ${u.username} (JUCATOR)`
            });
        }

        // 2. GET /api/echipe (din vederea v_clasament_echipe)
        if (method === 'GET' && endpoint === '/api/echipe') {
            const rows = await sql`
                SELECT
                    id_echipa AS id,
                    nume_echipa AS nume,
                    tag,
                    capitan,
                    nr_jucatori AS "nrJucatori",
                    elo_mediu AS "eloMediu",
                    victorii
                FROM v_clasament_echipe
                ORDER BY elo_mediu DESC, id_echipa ASC
            `;
            return res.status(200).json({ data: rows });
        }

        // 3. POST /api/echipe (CREATE Echipa + Capitan + Membri_Echipa)
        if (method === 'POST' && endpoint === '/api/echipe') {
            if (role === 'ORGANIZATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN și JUCĂTOR pot crea echipe.' });
            }
            if (!body.nume || !body.tag || !body.capitan) {
                return res.status(400).json({ error: 'Completează toate câmpurile obligatorii.' });
            }

            const emailCap = `${body.capitan.toLowerCase().replace(/[^a-z0-9]/g, '')}_${Date.now()}@arena.gg`;
            const eloInit = parseInt(body.elo) || 1800;

            const [juc] = await sql`
                INSERT INTO jucatori (nickname, email, rank_elo, tara)
                VALUES (${body.capitan}, ${emailCap}, ${eloInit}, 'Romania')
                ON CONFLICT (nickname) DO UPDATE SET rank_elo = EXCLUDED.rank_elo
                RETURNING id_jucator
            `;

            const [ech] = await sql`
                INSERT INTO echipe (nume_echipa, tag, id_capitan)
                VALUES (${body.nume}, ${body.tag.toUpperCase()}, ${juc.id_jucator})
                RETURNING id_echipa AS id, nume_echipa AS nume, tag
            `;

            await sql`
                INSERT INTO membri_echipa (id_echipa, id_jucator, rol)
                VALUES (${ech.id}, ${juc.id_jucator}, 'IGL')
                ON CONFLICT DO NOTHING
            `;
            await sql`
                INSERT INTO inscrieri_turneu (id_turneu, id_echipa)
                VALUES (1, ${ech.id})
                ON CONFLICT DO NOTHING
            `;

            return res.status(201).json({
                data: { ...ech, capitan: body.capitan },
                log: `INSERT INTO echipe (${body.nume}) în Neon DB`
            });
        }

        // 4. PUT /api/echipe/:id
        if (method === 'PUT' && endpoint.startsWith('/api/echipe/')) {
            if (role === 'ORGANIZATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): ORGANIZATOR nu poate edita echipe.' });
            }
            const id = parseInt(endpoint.split('/').pop());
            const rows = await sql`
                UPDATE echipe SET nume_echipa = ${body.nume}
                WHERE id_echipa = ${id}
                RETURNING id_echipa AS id, nume_echipa AS nume, tag
            `;
            if (!rows.length) return res.status(404).json({ error: 'Echipa nu a fost găsită.' });
            return res.status(200).json({
                data: rows[0],
                log: `UPDATE echipe SET nume_echipa='${body.nume}' WHERE id_echipa=${id}`
            });
        }

        // 5. DELETE /api/echipe/:id (CASCADE)
        if (method === 'DELETE' && endpoint.startsWith('/api/echipe/')) {
            if (role !== 'ADMIN') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN poate șterge echipe.' });
            }
            const id = parseInt(endpoint.split('/').pop());
            await sql`DELETE FROM echipe WHERE id_echipa = ${id}`;
            return res.status(200).json({ log: `DELETE FROM echipe WHERE id_echipa=${id} (CASCADE)` });
        }

        // 5B. GET /api/turnee (Lista turnee + echipe inscrise)
        if (method === 'GET' && endpoint === '/api/turnee') {
            const rows = await sql`
                SELECT
                    t.id_turneu AS id,
                    t.titlu,
                    t.joc,
                    t.max_echipe AS "maxEchipe",
                    t.fond_premiere::float AS "fondPremiere",
                    t.status,
                    COALESCE(array_agg(it.id_echipa) FILTER (WHERE it.id_echipa IS NOT NULL), '{}') AS "echipeInscrise"
                FROM turnee t
                LEFT JOIN inscrieri_turneu it ON it.id_turneu = t.id_turneu
                GROUP BY t.id_turneu
                ORDER BY t.id_turneu ASC
            `;
            return res.status(200).json({ data: rows });
        }

        // 5C. POST /api/turnee (Creeaza turneu nou)
        if (method === 'POST' && endpoint === '/api/turnee') {
            if (role === 'JUCATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN și ORGANIZATOR pot crea turnee.' });
            }
            if (!body.titlu || !body.titlu.trim()) {
                return res.status(400).json({ error: 'Introdu titlul turneului.' });
            }
            const maxEch = Math.max(2, parseInt(body.maxEchipe) || 8);
            const fond = Math.max(0, parseFloat(body.fondPremiere) || 5000);
            const [t] = await sql`
                INSERT INTO turnee (titlu, joc, max_echipe, fond_premiere, status)
                VALUES (${body.titlu.trim()}, 'Counter-Strike 2', ${maxEch}, ${fond}, 'Activ')
                RETURNING id_turneu AS id, titlu, joc, max_echipe AS "maxEchipe", fond_premiere::float AS "fondPremiere", status
            `;
            return res.status(201).json({
                data: { ...t, echipeInscrise: [] },
                log: `INSERT INTO turnee (${t.titlu}) — Prize Pool $${fond}`
            });
        }

        // 5D. POST /api/turnee/:id/inscrieri (Inscrie o echipa intr-un turneu - M:N)
        if (method === 'POST' && /^\/api\/turnee\/\d+\/inscrieri$/.test(endpoint)) {
            const turneuId = parseInt(endpoint.split('/')[3]);
            const echipaId = parseInt(body.echipaId);
            if (!echipaId) return res.status(400).json({ error: 'Selectează o echipă validă.' });

            await sql`
                INSERT INTO inscrieri_turneu (id_turneu, id_echipa, seed_nr)
                VALUES (
                    ${turneuId},
                    ${echipaId},
                    (SELECT COALESCE(MAX(seed_nr), 0) + 1 FROM inscrieri_turneu WHERE id_turneu = ${turneuId})
                )
                ON CONFLICT (id_turneu, id_echipa) DO NOTHING
            `;
            return res.status(201).json({
                data: { turneuId, echipaId },
                log: `INSERT INTO inscrieri_turneu (turneu #${turneuId}, echipa #${echipaId})`
            });
        }

        // 6. GET /api/meciuri (include turneuId + harta CS2)
        if (method === 'GET' && endpoint === '/api/meciuri') {
            const rows = await sql`
                SELECT
                    id_meci AS id,
                    id_turneu AS "turneuId",
                    runda,
                    COALESCE(harta, 'TBD') AS harta,
                    id_echipa1 AS "echipa1Id",
                    id_echipa2 AS "echipa2Id",
                    scor_echipa1 AS scor1,
                    scor_echipa2 AS scor2,
                    id_castigator AS "castigatorId",
                    status_meci AS status
                FROM meciuri
                ORDER BY id_meci DESC
            `;
            return res.status(200).json({ data: rows });
        }

        // 7. POST /api/meciuri (suporta turneuId + harta)
        if (method === 'POST' && endpoint === '/api/meciuri') {
            if (role === 'JUCATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): Rolul JUCĂTOR nu poate programa meciuri.' });
            }
            if (Number(body.echipa1Id) === Number(body.echipa2Id)) {
                return res.status(400).json({ error: 'Constrângere CHECK: O echipă nu poate juca împotriva ei însăși.' });
            }
            const turneuId = parseInt(body.turneuId) || 1;
            const harta = body.harta || 'TBD';
            const status = body.startLive ? 'In Desfasurare' : 'Programat';
            const [m] = await sql`
                INSERT INTO meciuri (id_turneu, id_echipa1, id_echipa2, runda, harta, status_meci)
                VALUES (${turneuId}, ${body.echipa1Id}, ${body.echipa2Id}, ${body.runda || 'Meci Oficial'}, ${harta}, ${status})
                RETURNING id_meci AS id, id_turneu AS "turneuId", runda, COALESCE(harta, 'TBD') AS harta,
                          id_echipa1 AS "echipa1Id", id_echipa2 AS "echipa2Id",
                          scor_echipa1 AS scor1, scor_echipa2 AS scor2, id_castigator AS "castigatorId", status_meci AS status
            `;
            return res.status(201).json({
                data: m,
                log: `INSERT INTO meciuri (${m.runda}, turneu #${turneuId}) în Neon DB`
            });
        }

        // 8. PATCH /api/meciuri/:id (Scoruri, LIVE sau Map Veto harta)
        if (method === 'PATCH' && endpoint.startsWith('/api/meciuri/')) {
            if (role === 'JUCATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN și ORGANIZATOR pot modifica meciuri.' });
            }
            const id = parseInt(endpoint.split('/').pop());

            if (body.harta && body.scor1 === undefined && body.status === undefined) {
                const [m] = await sql`
                    UPDATE meciuri SET harta = ${body.harta}
                    WHERE id_meci = ${id}
                    RETURNING id_meci AS id, harta
                `;
                if (!m) return res.status(404).json({ error: 'Meci inexistent.' });
                return res.status(200).json({
                    data: m,
                    log: `MAP VETO: Meci #${id} -> harta ${m.harta} salvată în Neon`
                });
            }

            if (body.status === 'In Desfasurare') {
                const [m] = await sql`
                    UPDATE meciuri SET status_meci = 'In Desfasurare'
                    WHERE id_meci = ${id}
                    RETURNING id_meci AS id, status_meci AS status
                `;
                return res.status(200).json({ data: m, log: `Meci #${id} trecut în modul LIVE` });
            }

            const s1 = parseInt(body.scor1) || 0;
            const s2 = parseInt(body.scor2) || 0;
            if (s1 === s2 && (s1 > 0 || s2 > 0)) {
                return res.status(400).json({ error: 'Trigger SQL: Meciul nu se poate termina la egalitate.' });
            }

            const newStatus = (s1 > 0 || s2 > 0) ? 'Finalizat' : 'Programat';
            const [m] = await sql`
                UPDATE meciuri
                SET scor_echipa1 = ${s1}, scor_echipa2 = ${s2}, status_meci = ${newStatus}
                WHERE id_meci = ${id}
                RETURNING id_meci AS id, scor_echipa1 AS scor1, scor_echipa2 AS scor2, status_meci AS status, id_castigator AS "castigatorId"
            `;
            return res.status(200).json({
                data: m,
                log: `UPDATE meciuri SET scor=${s1}:${s2} WHERE id_meci=${id}`
            });
        }

        // 9. DELETE /api/meciuri/:id
        if (method === 'DELETE' && endpoint.startsWith('/api/meciuri/')) {
            if (role !== 'ADMIN') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN poate șterge meciuri.' });
            }
            const id = parseInt(endpoint.split('/').pop());
            await sql`DELETE FROM meciuri WHERE id_meci = ${id}`;
            return res.status(200).json({ log: `DELETE FROM meciuri WHERE id_meci=${id}` });
        }

        // 10. POST /api/live/tick (Update automat scoruri in Neon + Trigger ELO)
        if (method === 'POST' && endpoint === '/api/live/tick') {
            const liveMatches = await sql`
                SELECT id_meci, runda, scor_echipa1, scor_echipa2
                FROM meciuri
                WHERE status_meci = 'In Desfasurare'
            `;

            const modificari = [];
            for (const m of liveMatches) {
                let s1 = m.scor_echipa1;
                let s2 = m.scor_echipa2;
                if (Math.random() < 0.52) s1++;
                else s2++;

                let status = 'In Desfasurare';
                if (s1 >= 13 || s2 >= 13) {
                    if (s1 === s2) s1++;
                    status = 'Finalizat';
                    modificari.push(`Meci #${m.id_meci} FINALIZAT (${s1}:${s2}) -> Trigger ELO executat`);
                } else {
                    modificari.push(`Meci #${m.id_meci} (${m.runda}) -> ${s1}:${s2}`);
                }

                await sql`
                    UPDATE meciuri
                    SET scor_echipa1 = ${s1}, scor_echipa2 = ${s2}, status_meci = ${status}
                    WHERE id_meci = ${m.id_meci}
                `;
            }

            return res.status(200).json({
                data: { updated: modificari.length },
                log: modificari.length ? modificari.join(' | ') : null
            });
        }

        // 11. GET /api/jucatori (Jucatorii reali apar primii, inaintea celor de Load Test)
        if (method === 'GET' && endpoint === '/api/jucatori') {
            const rows = await sql`
                SELECT * FROM (
                    SELECT DISTINCT ON (j.id_jucator)
                        j.id_jucator AS id,
                        j.nickname,
                        j.tara,
                        me.id_echipa AS "echipaId",
                        COALESCE(me.rol, 'Rifler') AS rol,
                        j.rank_elo AS elo
                    FROM jucatori j
                    LEFT JOIN membri_echipa me ON me.id_jucator = j.id_jucator
                    ORDER BY j.id_jucator ASC
                ) sub
                ORDER BY (CASE WHEN sub.nickname LIKE 'player_%' THEN 1 ELSE 0 END) ASC, sub.id DESC
            `;
            return res.status(200).json({ data: rows });
        }

        // 11B. POST /api/jucatori (Adaugare jucator nou + asignare optionala in echipa)
        if (method === 'POST' && endpoint === '/api/jucatori') {
            if (role === 'ORGANIZATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN și JUCĂTOR pot gestiona roster-ul.' });
            }
            const nickname = (body.nickname || '').trim();
            if (!nickname) return res.status(400).json({ error: 'Introdu nickname-ul jucătorului.' });

            const tara = (body.tara || 'Romania').trim();
            const elo = Math.max(0, parseInt(body.elo) || 1500);
            const rolCS2 = (body.rol || 'Rifler').trim();
            const echipaId = parseInt(body.echipaId) || null;
            const email = `${nickname.toLowerCase().replace(/[^a-z0-9]/g, '')}_${Date.now()}@arena.gg`;

            const [juc] = await sql`
                INSERT INTO jucatori (nickname, email, rank_elo, tara)
                VALUES (${nickname}, ${email}, ${elo}, ${tara})
                RETURNING id_jucator AS id, nickname, tara, rank_elo AS elo
            `;

            if (echipaId) {
                await sql`
                    INSERT INTO membri_echipa (id_echipa, id_jucator, rol)
                    VALUES (${echipaId}, ${juc.id}, ${rolCS2})
                    ON CONFLICT DO NOTHING
                `;
            }

            return res.status(201).json({
                data: { ...juc, echipaId, rol: rolCS2 },
                log: `INSERT INTO jucatori (${nickname})${echipaId ? ` + membri_echipa (#${echipaId})` : ''}`
            });
        }

        // 11C. PUT /api/jucatori/:id/echipa (Transfer / Asignare in membri_echipa)
        if (method === 'PUT' && /^\/api\/jucatori\/\d+\/echipa$/.test(endpoint)) {
            if (role === 'ORGANIZATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN și JUCĂTOR pot transfera jucători.' });
            }
            const id = parseInt(endpoint.split('/')[3]);
            const echipaId = parseInt(body.echipaId) || null;
            const rolCS2 = (body.rol || 'Rifler').trim();

            await sql`DELETE FROM membri_echipa WHERE id_jucator = ${id}`;
            if (echipaId) {
                await sql`
                    INSERT INTO membri_echipa (id_echipa, id_jucator, rol)
                    VALUES (${echipaId}, ${id}, ${rolCS2})
                    ON CONFLICT (id_echipa, id_jucator) DO UPDATE SET rol = EXCLUDED.rol
                `;
            }

            return res.status(200).json({
                data: { id, echipaId, rol: rolCS2 },
                log: echipaId
                    ? `TRANSFER: Jucător #${id} asignat la Echipa #${echipaId} (${rolCS2})`
                    : `TRANSFER: Jucător #${id} trecut Free Agent`
            });
        }

        // 12. DELETE /api/jucatori/:id
        if (method === 'DELETE' && endpoint.startsWith('/api/jucatori/')) {
            if (role !== 'ADMIN') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN poate șterge jucători.' });
            }
            const id = parseInt(endpoint.split('/').pop());
            await sql`DELETE FROM jucatori WHERE id_jucator = ${id}`;
            return res.status(200).json({ log: `DELETE FROM jucatori WHERE id_jucator=${id}` });
        }

        // 13. POST /api/perf/generate (Etapa 4: Load Test real 10.000 randuri in Neon)
        if (method === 'POST' && endpoint === '/api/perf/generate') {
            const count = Math.min(20000, parseInt(body.count) || 10000);
            const t0 = performance.now();

            await sql`
                INSERT INTO jucatori (nickname, email, rank_elo, tara)
                SELECT
                    'player_' || gs,
                    'player_' || gs || '_' || floor(random() * 1000000)::int || '@arena.gg',
                    (800 + floor(random() * 2200))::int,
                    (ARRAY['Romania', 'Germania', 'Suedia', 'Polonia', 'Franta', 'Danemarca'])[(gs % 6) + 1]
                FROM generate_series(
                    (SELECT COALESCE(MAX(id_jucator), 0) + 1 FROM jucatori),
                    (SELECT COALESCE(MAX(id_jucator), 0) + ${count} FROM jucatori)
                ) AS gs
                ON CONFLICT DO NOTHING
            `;
            await sql`ANALYZE jucatori`;

            const [{ total }] = await sql`SELECT COUNT(*)::int AS total FROM jucatori`;
            const insertMs = (performance.now() - t0).toFixed(2);

            return res.status(201).json({
                data: { total, insertMs },
                log: `Neon INSERT generate_series(${count}) — ${insertMs} ms (Total: ${total})`
            });
        }

        // 14. GET /api/perf/benchmark (Etapa 4: EXPLAIN ANALYZE real in PostgreSQL)
        if (method === 'GET' && endpoint === '/api/perf/benchmark') {
            const resNoIdx = await sql.transaction([
                sql`SET LOCAL enable_indexscan = off`,
                sql`SET LOCAL enable_bitmapscan = off`,
                sql`SET LOCAL enable_indexonlyscan = off`,
                sql`EXPLAIN (ANALYZE, FORMAT JSON) SELECT id_jucator, nickname, rank_elo FROM jucatori WHERE tara = 'Romania' AND rank_elo >= 2200 ORDER BY rank_elo DESC`
            ]);

            const resIdx = await sql.transaction([
                sql`SET LOCAL enable_seqscan = off`,
                sql`EXPLAIN (ANALYZE, FORMAT JSON) SELECT id_jucator, nickname, rank_elo FROM jucatori WHERE tara = 'Romania' AND rank_elo >= 2200 ORDER BY rank_elo DESC`
            ]);

            const rawNo = resNoIdx[3][0]['QUERY PLAN'];
            const rawYes = resIdx[1][0]['QUERY PLAN'];
            const planNo = (typeof rawNo === 'string' ? JSON.parse(rawNo) : rawNo)[0];
            const planYes = (typeof rawYes === 'string' ? JSON.parse(rawYes) : rawYes)[0];

            const durataFara = Number(planNo['Execution Time']).toFixed(2);
            const durataCu = Math.max(0.05, Number(planYes['Execution Time'])).toFixed(2);
            const gasiti = planYes['Plan']?.['Actual Rows'] ?? 0;
            const factor = (Number(durataFara) / Math.max(0.05, Number(durataCu))).toFixed(1);
            const [{ total }] = await sql`SELECT COUNT(*)::int AS total FROM jucatori`;

            return res.status(200).json({
                data: { durataFara, durataCu, factor, gasiti, total },
                log: `PostgreSQL EXPLAIN ANALYZE: ${durataFara}ms (Seq Scan) vs ${durataCu}ms (Index Scan) -> ${factor}x`
            });
        }

        // 15. POST /api/perf/reset (Reseteaza Neon la fixtures initiale)
        if (method === 'POST' && endpoint === '/api/perf/reset') {
            await sql`TRUNCATE TABLE meciuri, inscrieri_turneu, membri_echipa, utilizatori, echipe, turnee, jucatori RESTART IDENTITY CASCADE`;

            await sql`
                INSERT INTO jucatori (id_jucator, nickname, email, rank_elo, tara) VALUES
                (1, 's1mple_ro', 's1mple@arena.gg', 2150, 'Romania'),
                (2, 'iM_legend', 'im@arena.gg', 2080, 'Romania'),
                (3, 'karrigan_gl', 'karrigan@arena.gg', 1920, 'Romania'),
                (4, 'm0NESY_peek', 'monesy@arena.gg', 2210, 'Romania'),
                (5, 'niko_deagle', 'niko@arena.gg', 1990, 'Romania'),
                (6, 'zywoo_ace', 'zywoo@arena.gg', 2180, 'Romania')
            `;
            await sql`
                INSERT INTO utilizatori (username, parola_hash, rol, id_jucator_asociat) VALUES
                ('cr255', encode(sha256('Humijo90'::bytea), 'hex'), 'ADMIN', NULL),
                ('org_faceit', encode(sha256('org123'::bytea), 'hex'), 'ORGANIZATOR', NULL),
                ('capitan_s1mple', encode(sha256('jucator123'::bytea), 'hex'), 'JUCATOR', 1)
            `;
            await sql`
                INSERT INTO echipe (id_echipa, nume_echipa, tag, id_capitan) VALUES
                (10, 'Danube Wolves', 'DW', 1),
                (20, 'Vortex Gaming', 'VTX', 4),
                (30, 'Nexus Titans', 'NXS', 6)
            `;
            await sql`
                INSERT INTO membri_echipa (id_echipa, id_jucator, rol) VALUES
                (10, 1, 'AWPer'), (10, 2, 'Entry Fragger'), (10, 3, 'IGL'),
                (20, 4, 'AWPer'), (20, 5, 'Entry Fragger'),
                (30, 6, 'IGL')
            `;
            await sql`
                INSERT INTO turnee (id_turneu, titlu, joc, max_echipe, fond_premiere, status) VALUES
                (1, 'Danube CS2 Major 2026', 'Counter-Strike 2', 16, 10000.00, 'Activ')
            `;
            await sql`
                INSERT INTO inscrieri_turneu (id_turneu, id_echipa, seed_nr) VALUES
                (1, 10, 1), (1, 20, 2), (1, 30, 3)
            `;
            await sql`
                INSERT INTO meciuri (id_meci, id_turneu, id_echipa1, id_echipa2, runda, harta, scor_echipa1, scor_echipa2, id_castigator, status_meci) VALUES
                (1000, 1, 10, 20, 'Semifinala 1', 'Mirage', 13, 9, 10, 'Finalizat'),
                (1001, 1, 10, 30, 'Finala Mare', 'Inferno', 8, 7, NULL, 'In Desfasurare'),
                (1002, 1, 20, 30, 'Meci Baraj', 'TBD', 0, 0, NULL, 'Programat')
            `;

            await sql`SELECT setval(pg_get_serial_sequence('jucatori', 'id_jucator'), 6)`;
            await sql`SELECT setval(pg_get_serial_sequence('echipe', 'id_echipa'), 30)`;
            await sql`SELECT setval(pg_get_serial_sequence('meciuri', 'id_meci'), 1002)`;
            await sql`SELECT setval(pg_get_serial_sequence('turnee', 'id_turneu'), 1)`;
            await sql`SELECT setval(pg_get_serial_sequence('utilizatori', 'id_utilizator'), 3)`;

            return res.status(200).json({ log: 'Neon PostgreSQL resetat la fixtures inițiale' });
        }

        // 16. GET /api/steam/:steamid (Steam Web API + FACEIT Data API v4 + Upsert in Neon)
        if (method === 'GET' && endpoint.startsWith('/api/steam/')) {
            const steamid = endpoint.split('/').pop();
            if (!steamid || !/^\d{17}$/.test(steamid)) {
                return res.status(400).json({ error: 'SteamID64 invalid (trebuie 17 cifre).' });
            }
            if (!process.env.STEAM_API_KEY) {
                return res.status(500).json({ error: 'Lipsește variabila STEAM_API_KEY din setările Vercel.' });
            }

            const steamSummaryUrl = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${process.env.STEAM_API_KEY}&steamids=${steamid}`;
            const steamBansUrl = `https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/?key=${process.env.STEAM_API_KEY}&steamids=${steamid}`;
            const steamGamesUrl = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${process.env.STEAM_API_KEY}&steamid=${steamid}&include_played_free_games=true&format=json`;
            const faceitHeaders = process.env.FACEIT_API_KEY
                ? { Authorization: `Bearer ${process.env.FACEIT_API_KEY}` }
                : null;

            const [summaryRes, bansRes, gamesRes, faceitPlayerRes] = await Promise.allSettled([
                fetch(steamSummaryUrl).then(r => r.json()),
                fetch(steamBansUrl).then(r => r.json()),
                fetch(steamGamesUrl).then(r => r.json()),
                faceitHeaders
                    ? fetch(`https://open.faceit.com/data/v4/players?game=cs2&game_player_id=${steamid}`, { headers: faceitHeaders })
                        .then(async r => (r.ok ? r.json() : null))
                    : Promise.resolve(null)
            ]);

            const player = summaryRes.status === 'fulfilled' ? summaryRes.value?.response?.players?.[0] : null;
            if (!player) {
                return res.status(404).json({ error: 'Profilul Steam nu a fost găsit.' });
            }

            const bans = bansRes.status === 'fulfilled' ? bansRes.value?.players?.[0] : null;
            const gamesList = gamesRes.status === 'fulfilled' ? gamesRes.value?.response?.games : null;
            const cs2Game = Array.isArray(gamesList) ? gamesList.find(g => g.appid === 730) : null;

            let faceitPlayer = faceitPlayerRes.status === 'fulfilled' ? faceitPlayerRes.value : null;
            let faceitStats = null;

            if (!faceitPlayer && faceitHeaders) {
                try {
                    const fb = await fetch(`https://open.faceit.com/data/v4/players?game=csgo&game_player_id=${steamid}`, { headers: faceitHeaders });
                    if (fb.ok) faceitPlayer = await fb.json();
                } catch (e) {}
            }

            if (faceitPlayer?.player_id && faceitHeaders) {
                try {
                    const stRes = await fetch(`https://open.faceit.com/data/v4/players/${faceitPlayer.player_id}/stats/cs2`, { headers: faceitHeaders });
                    if (stRes.ok) faceitStats = await stRes.json();
                } catch (e) {}
            }

            const stateMap = { 0: 'Offline', 1: 'Online', 2: 'Busy', 3: 'Away', 4: 'Snooze', 5: 'Trading', 6: 'Looking to Play' };
            const statusText = player.gameextrainfo ? `In-Game: ${player.gameextrainfo}` : (stateMap[player.personastate] || 'Offline');
            const cs2Faceit = faceitPlayer?.games?.cs2 || faceitPlayer?.games?.csgo || null;
            const life = faceitStats?.lifetime || null;

            const countryMap = { RO: 'Romania', DE: 'Germania', SE: 'Suedia', PL: 'Polonia', FR: 'Franta', DK: 'Danemarca' };
            const rawCountry = (faceitPlayer?.country || player.loccountrycode || 'RO').toUpperCase();
            const tara = countryMap[rawCountry] || rawCountry;
            const nick = (faceitPlayer?.nickname || player.personaname || `steam_${steamid}`).slice(0, 50);
            const eloReal = Number(cs2Faceit?.faceit_elo) || 1500;
            const steamEmail = `steam_${steamid}@steam.arena.gg`;

            let dbPlayerId = null;
            try {
                const existing = await sql`
                    SELECT id_jucator FROM jucatori
                    WHERE email = ${steamEmail} OR LOWER(nickname) = LOWER(${nick})
                    LIMIT 1
                `;
                if (existing.length) {
                    dbPlayerId = existing[0].id_jucator;
                    await sql`
                        UPDATE jucatori
                        SET rank_elo = ${eloReal}, tara = ${tara}
                        WHERE id_jucator = ${dbPlayerId}
                    `;
                } else {
                    const [inserted] = await sql`
                        INSERT INTO jucatori (nickname, email, rank_elo, tara)
                        VALUES (${nick}, ${steamEmail}, ${eloReal}, ${tara})
                        RETURNING id_jucator
                    `;
                    dbPlayerId = inserted.id_jucator;
                }
            } catch (dbErr) {}

            const payload = {
                dbPlayerId,
                steam: {
                    steamId: player.steamid,
                    nickname: player.personaname,
                    avatar: player.avatarfull,
                    profileUrl: player.profileurl,
                    country: player.loccountrycode || null,
                    status: statusText,
                    createdAt: player.timecreated ? new Date(player.timecreated * 1000).getFullYear() : null,
                    cs2Hours: cs2Game ? Math.round((cs2Game.playtime_forever || 0) / 60) : null,
                    vacBanned: bans ? Boolean(bans.VACBanned) : false,
                    vacCount: bans ? (bans.NumberOfVACBans || 0) : 0,
                    gameBans: bans ? (bans.NumberOfGameBans || 0) : 0
                },
                faceit: faceitPlayer ? {
                    playerId: faceitPlayer.player_id,
                    nickname: faceitPlayer.nickname,
                    country: faceitPlayer.country ? faceitPlayer.country.toUpperCase() : null,
                    level: cs2Faceit?.skill_level || null,
                    elo: cs2Faceit?.faceit_elo || null,
                    profileUrl: faceitPlayer.faceit_url ? faceitPlayer.faceit_url.replace('{lang}', 'en') : null,
                    matches: life?.Matches || null,
                    winRate: life?.['Win Rate %'] || null,
                    kd: life?.['Average K/D Ratio'] || null,
                    hsPercent: life?.['Average Headshots %'] || null,
                    winStreak: life?.['Current Win Streak'] || null,
                    recentResults: Array.isArray(life?.['Recent Results']) ? life['Recent Results'] : []
                } : null
            };

            return res.status(200).json({
                data: payload,
                log: `Steam + FACEIT sincronizat în Neon DB: ${nick} | ELO ${eloReal} | CS2 ${payload.steam.cs2Hours ?? 'Privat'}h`
            });
        }
        // 17. GET /api/faceit/matches/:playerId (Ultimele 5 meciuri + scoreboard complet 5v5)
        if (method === 'GET' && endpoint.startsWith('/api/faceit/matches/')) {
            const playerId = endpoint.split('/').pop();
            if (!playerId) return res.status(400).json({ error: 'Lipsește FACEIT player_id.' });
            if (!process.env.FACEIT_API_KEY) {
                return res.status(500).json({ error: 'Lipsește variabila FACEIT_API_KEY din Vercel.' });
            }

            const headers = { Authorization: `Bearer ${process.env.FACEIT_API_KEY}` };
            let histRes = await fetch(
                `https://open.faceit.com/data/v4/players/${encodeURIComponent(playerId)}/history?game=cs2&offset=0&limit=5`,
                { headers }
            );
            let histData = histRes.ok ? await histRes.json() : { items: [] };
            if (!Array.isArray(histData.items) || !histData.items.length) {
                const fb = await fetch(
                    `https://open.faceit.com/data/v4/players/${encodeURIComponent(playerId)}/history?game=csgo&offset=0&limit=5`,
                    { headers }
                );
                if (fb.ok) histData = await fb.json();
            }

            const items = Array.isArray(histData.items) ? histData.items.slice(0, 5) : [];
            if (!items.length) {
                return res.status(200).json({ data: [], log: 'Niciun meci recent găsit pe FACEIT.' });
            }

            const details = await Promise.allSettled(
                items.map(it =>
                    fetch(`https://open.faceit.com/data/v4/matches/${encodeURIComponent(it.match_id)}/stats`, { headers })
                        .then(r => (r.ok ? r.json() : null))
                )
            );

            const cleanMap = (raw) => {
                if (!raw) return 'Unknown';
                const stripped = String(raw).replace(/^de_/i, '');
                return stripped.charAt(0).toUpperCase() + stripped.slice(1);
            };

            const sortPlayers = (arr) => [...arr].sort((a, b) => {
                if (b.kills !== a.kills) return b.kills - a.kills;
                if (b.adr !== a.adr) return b.adr - a.adr;
                if (b.kd !== a.kd) return b.kd - a.kd;
                return a.deaths - b.deaths;
            });

            const matches = [];
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                const statJson = details[i].status === 'fulfilled' ? details[i].value : null;
                const round = statJson?.rounds?.[0];
                if (!round || !Array.isArray(round.teams) || round.teams.length < 2) continue;

                const parsedTeams = round.teams.map(t => {
                    const players = (t.players || []).map(p => {
                        const ps = p.player_stats || {};
                        return {
                            playerId: p.player_id,
                            nickname: p.nickname || 'Unknown',
                            kills: Number(ps.Kills) || 0,
                            assists: Number(ps.Assists) || 0,
                            deaths: Number(ps.Deaths) || 0,
                            kd: parseFloat(ps['K/D Ratio']) || 0,
                            adr: parseFloat(ps.ADR) || 0,
                            hsPercent: Number(ps['Headshots %']) || 0,
                            mvps: Number(ps.MVPs) || 0,
                            isMe: p.player_id === playerId
                        };
                    });
                    const sorted = sortPlayers(players).map((p, idx) => ({ ...p, teamRank: idx + 1 }));
                    return {
                        teamId: t.team_id,
                        name: t.team_stats?.Team || 'Team',
                        score: Number(t.team_stats?.['Final Score']) || 0,
                        won: String(t.team_stats?.['Team Win']) === '1' || round.round_stats?.Winner === t.team_id,
                        hasMe: sorted.some(p => p.isMe),
                        players: sorted
                    };
                });

                const myTeam = parsedTeams.find(t => t.hasMe) || parsedTeams[0];
                const enemyTeam = parsedTeams.find(t => t !== myTeam) || parsedTeams[1];
                const allSorted = sortPlayers([...myTeam.players, ...enemyTeam.players]);
                const myPlayer = myTeam.players.find(p => p.isMe) || null;
                const lobbyRank = myPlayer ? allSorted.findIndex(p => p.playerId === playerId) + 1 : null;

                matches.push({
                    matchId: item.match_id,
                    map: cleanMap(round.round_stats?.Map),
                    finishedAt: item.finished_at || item.started_at || null,
                    faceitUrl: item.faceit_url ? item.faceit_url.replace('{lang}', 'en') : null,
                    won: myTeam.won,
                    myScore: myTeam.score,
                    enemyScore: enemyTeam.score,
                    myStats: myPlayer ? {
                        kills: myPlayer.kills,
                        assists: myPlayer.assists,
                        deaths: myPlayer.deaths,
                        kd: myPlayer.kd.toFixed(2),
                        adr: myPlayer.adr ? myPlayer.adr.toFixed(1) : '-',
                        hsPercent: myPlayer.hsPercent,
                        mvps: myPlayer.mvps,
                        teamRank: myPlayer.teamRank,
                        teamSize: myTeam.players.length,
                        lobbyRank,
                        lobbySize: allSorted.length
                    } : null,
                    myTeam: { name: myTeam.name, score: myTeam.score, won: myTeam.won, players: myTeam.players },
                    enemyTeam: { name: enemyTeam.name, score: enemyTeam.score, won: enemyTeam.won, players: enemyTeam.players }
                });
            }

            return res.status(200).json({
                data: matches,
                log: `FACEIT Match History încărcat: ${matches.length} meciuri detaliate (5v5 Scoreboard)`
            });
        }

        return res.status(404).json({ error: `Endpoint inexistent: ${method} ${endpoint}` });
    } catch (err) {
        const isConstraint = err.code === '23505' || err.code === '23514' || err.code === 'P0001';
        return res.status(isConstraint ? 400 : 500).json({
            error: err.message || 'Eroare internă PostgreSQL.'
        });
    }
}
