// ==========================================================
// CLIENT REST API -> VERCEL SERVERLESS + NEON POSTGRESQL
// Trimite cereri HTTP reale (fetch) catre backend-ul /api/*
// ==========================================================

class EsportsRestAPI {
    constructor() {
        this.onLog = null;
    }

    _emitLog(method, endpoint, status, detail, type = 'succes') {
        if (typeof this.onLog === 'function') {
            this.onLog(`[HTTP ${status}] ${method} ${endpoint} — ${detail}`, type);
        }
    }

    async request(method, endpoint, body = null, currentRole = null) {
        try {
            const options = {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    ...(currentRole ? { 'X-User-Role': currentRole } : {})
                }
            };

            if (body && method !== 'GET' && method !== 'DELETE') {
                options.body = JSON.stringify(body);
            }

            const response = await fetch(endpoint, options);
            const payload = await response.json().catch(() => ({}));

            if (!response.ok) {
                const errMsg = payload.error || `Eroare HTTP ${response.status}`;
                this._emitLog(method, endpoint, response.status, errMsg, 'eroare');
                return { status: response.status, error: errMsg };
            }

            if (payload.log) {
                const logType = endpoint.includes('/perf/') || endpoint.includes('/live/')
                    ? 'perf'
                    : (method === 'PUT' || method === 'PATCH' ? 'update' : (method === 'DELETE' ? 'eroare' : 'succes'));
                this._emitLog(method, endpoint, response.status, payload.log, logType);
            }

            return { status: response.status, data: payload.data };
        } catch (err) {
            const msg = 'Nu se poate contacta backend-ul /api (verifică link-ul Vercel).';
            this._emitLog(method, endpoint, 503, msg, 'eroare');
            return { status: 503, error: msg };
        }
    }
}

window.EsportsAPI = new EsportsRestAPI();
