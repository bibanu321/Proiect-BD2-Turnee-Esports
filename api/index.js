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

        // 6. GET /api/meciuri
        if (method === 'GET' && endpoint === '/api/meciuri') {
            const rows = await sql`
                SELECT
                    id_meci AS id,
                    runda,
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

        // 7. POST /api/meciuri
        if (method === 'POST' && endpoint === '/api/meciuri') {
            if (role === 'JUCATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): Rolul JUCĂTOR nu poate programa meciuri.' });
            }
            if (Number(body.echipa1Id) === Number(body.echipa2Id)) {
                return res.status(400).json({ error: 'Constrângere CHECK: O echipă nu poate juca împotriva ei însăși.' });
            }
            const status = body.startLive ? 'In Desfasurare' : 'Programat';
            const [m] = await sql`
                INSERT INTO meciuri (id_turneu, id_echipa1, id_echipa2, runda, status_meci)
                VALUES (1, ${body.echipa1Id}, ${body.echipa2Id}, ${body.runda || 'Meci Oficial'}, ${status})
                RETURNING id_meci AS id, runda, id_echipa1 AS "echipa1Id", id_echipa2 AS "echipa2Id",
                          scor_echipa1 AS scor1, scor_echipa2 AS scor2, id_castigator AS "castigatorId", status_meci AS status
            `;
            return res.status(201).json({
                data: m,
                log: `INSERT INTO meciuri (${m.runda}) în Neon DB`
            });
        }

        // 8. PATCH /api/meciuri/:id
        if (method === 'PATCH' && endpoint.startsWith('/api/meciuri/')) {
            if (role === 'JUCATOR') {
                return res.status(403).json({ error: 'Acces interzis (403): Doar ADMIN și ORGANIZATOR pot modifica meciuri.' });
            }
            const id = parseInt(endpoint.split('/').pop());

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

        // 11. GET /api/jucatori
        if (method === 'GET' && endpoint === '/api/jucatori') {
            const rows = await sql`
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
            `;
            return res.status(200).json({ data: rows });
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
            // A. Fortam FULL TABLE SCAN (Seq Scan)
            const resNoIdx = await sql.transaction([
                sql`SET LOCAL enable_indexscan = off`,
                sql`SET LOCAL enable_bitmapscan = off`,
                sql`SET LOCAL enable_indexonlyscan = off`,
                sql`EXPLAIN (ANALYZE, FORMAT JSON) SELECT id_jucator, nickname, rank_elo FROM jucatori WHERE tara = 'Romania' AND rank_elo >= 2200 ORDER BY rank_elo DESC`
            ]);

            // B. Fortam INDEX RANGE SCAN pe idx_jucatori_elo_tara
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
                INSERT INTO meciuri (id_meci, id_turneu, id_echipa1, id_echipa2, runda, scor_echipa1, scor_echipa2, id_castigator, status_meci) VALUES
                (1000, 1, 10, 20, 'Semifinala 1', 13, 9, 10, 'Finalizat'),
                (1001, 1, 10, 30, 'Finala Mare', 8, 7, NULL, 'In Desfasurare'),
                (1002, 1, 20, 30, 'Meci Baraj', 0, 0, NULL, 'Programat')
            `;

            await sql`SELECT setval(pg_get_serial_sequence('jucatori', 'id_jucator'), 6)`;
            await sql`SELECT setval(pg_get_serial_sequence('echipe', 'id_echipa'), 30)`;
            await sql`SELECT setval(pg_get_serial_sequence('meciuri', 'id_meci'), 1002)`;
            await sql`SELECT setval(pg_get_serial_sequence('turnee', 'id_turneu'), 1)`;
            await sql`SELECT setval(pg_get_serial_sequence('utilizatori', 'id_utilizator'), 3)`;

            return res.status(200).json({ log: 'Neon PostgreSQL resetat la fixtures inițiale' });
        }

        return res.status(404).json({ error: `Endpoint inexistent: ${method} ${endpoint}` });
    } catch (err) {
        const isConstraint = err.code === '23505' || err.code === '23514' || err.code === 'P0001';
        return res.status(isConstraint ? 400 : 500).json({
            error: err.message || 'Eroare internă PostgreSQL.'
        });
    }
}
