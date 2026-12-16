/* © 2026 KirByte_Bi · OWNER: KirByte_Bi · Todos los derechos reservados. Ver LICENSE. */
/* Modelo de cuenta y funciones online.
   Las operaciones de datos usan un endpoint de servidor; el juego local funciona sin conexión. */
(function (S) {
  'use strict';
  const CONFIG = window.SGM_CONFIG || {};
  const URL = CONFIG.supabaseUrl || '';
  const ANON_KEY = CONFIG.supabaseAnonKey || '';
  const EMAIL_DOMAIN = CONFIG.accountEmailDomain || '';
  const CDN = CONFIG.supabaseJsUrl || '';
  const EDGE_URL = CONFIG.supabaseFunctionsUrl || '';
  const RPC_IDS = new Set(Array.from({ length: 29 }, (_, i) => 'a' + String(i + 1).padStart(2, '0')));
  const TABLE_IDS = new Set(['r1', 'r2', 'r3', 'r4']);

  // Mismas reglas que el registro de Glob Defenders (Controlador/game.js: getSupabaseAuthEmail,
  // isOffensiveUsername), para que una cuenta creada aquí sea idéntica a una creada en GlD.
  const USER_RE = /^[a-z0-9_.-]{3,24}$/;
  const OFFENSIVE = [
    'dick', 'dig', 'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'bastard',
    'slut', 'whore', 'motherfucker', 'idiot', 'crap', 'damn', 'piss',
    'prick', 'wanker', 'twat', 'dumbass', 'jackass', 'douche', 'douchebag',
    'fuckface', 'fuckwit', 'shithead', 'dipshit', 'bullshit', 'horseshit',
    'arsehole', 'arse', 'tosser', 'bollocks', 'scumbag', 'fucker', 'jerkoff',
    'loser', 'moron', 'stupid', 'cretin', 'imbecile',
    'puta', 'puto', 'mierda', 'cabron', 'joder', 'gilipollas', 'pendejo',
    'maricon', 'imbecil', 'estupido', 'zorra', 'cono', 'jilipollas',
    'cagada', 'cagar', 'cagon', 'culero', 'mamon', 'mamona', 'pinche',
    'chingado', 'chingada', 'chingar', 'carajo', 'mierdero', 'mierdoso',
    'jodido', 'jodete', 'cabrona', 'cabronazo', 'pendeja', 'pendejazo',
    'putisima', 'putazo', 'putero', 'perra', 'marica', 'maricona',
    'capullo', 'retrasado', 'subnormal', 'baboso', 'babosa', 'estupida',
    String.fromCharCode(110, 105, 103, 103, 101, 114)
  ];
  function isOffensive(name) {
    const n = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[013457@$]/g, (c) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' })[c] || c);
    const tokens = n.split(/[^a-z0-9]+/).filter(Boolean), compact = n.replace(/[^a-z0-9]/g, '');
    return tokens.some((tk) => OFFENSIVE.some((w) => (w === 'dig' ? tk === w : tk.includes(w)))) || OFFENSIVE.some((w) => w !== 'dig' && compact.includes(w));
  }

  let client = null, backendClient = null, loading = null;
  const emit = (n, d) => S.events.emit('gld:' + n, d || {});

  // Carga supabase-js una sola vez (si falla, devuelve null y seguimos offline)
  function loadLib() {
    if (!CDN) return Promise.resolve(null);
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    if (loading) return loading;
    loading = new Promise((res) => {
      const s = document.createElement('script'); s.src = CDN;
      s.onload = () => res(window.supabase || null);
      s.onerror = () => res(null);
      document.head.appendChild(s);
    });
    return loading;
  }

  async function getClient() {
    if (backendClient) return backendClient;
    if (!URL || !ANON_KEY || !EDGE_URL) return null;
    const lib = await loadLib();
    if (!lib) return null;
    client = lib.createClient(URL, ANON_KEY, { auth: { persistSession: true, storageKey: 'sgm.gld.session' } });
    backendClient = new Proxy(client, {
      get(target, property) {
        if (property === 'rpc') return (operation, args) => edgeRequest({ kind: 'rpc', operation, args: args || {} });
        if (property === 'from') return (entity) => createRemoteQuery(entity);
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
    return backendClient;
  }

  async function edgeRequest(request) {
    if (!client || !EDGE_URL || !ANON_KEY) return { data: null, error: { message: 'offline' } };
    if (request.kind === 'rpc' && !RPC_IDS.has(request.operation)) return { data: null, error: { message: 'Unknown operation' } };
    if (request.kind === 'table' && !TABLE_IDS.has(request.entity)) return { data: null, error: { message: 'Unknown resource' } };
    try {
      const { data: authData, error: authError } = await client.auth.getSession();
      if (authError) return { data: null, error: authError };
      const token = authData && authData.session && authData.session.access_token || ANON_KEY;
      const response = await fetch(EDGE_URL, {
        method: 'POST',
        headers: {
          apikey: ANON_KEY,
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(request)
      });
      let result;
      try { result = await response.json(); }
      catch (e) { return { data: null, error: { message: 'Invalid Edge Function response' } }; }
      if (!response.ok) return { data: null, error: result && result.error || { message: 'Edge Function request failed (' + response.status + ')' } };
      return result;
    } catch (e) {
      return { data: null, error: { message: e && e.message || 'Edge Function unavailable' } };
    }
  }

  function createRemoteQuery(entity) {
    const query = { kind: 'table', entity, method: 'GET', select: '*', filters: [], orders: [], single: false };
    const builder = {
      select(columns) {
        query.select = columns || '*';
        query.returning = query.method !== 'GET';
        return builder;
      },
      eq(column, value) { query.filters.push({ operator: 'eq', column, value }); return builder; },
      gte(column, value) { query.filters.push({ operator: 'gte', column, value }); return builder; },
      lt(column, value) { query.filters.push({ operator: 'lt', column, value }); return builder; },
      ilike(column, value) { query.filters.push({ operator: 'ilike', column, value }); return builder; },
      order(column, options) {
        options = options || {};
        query.orders.push({ column, ascending: options.ascending !== false, nullsFirst: options.nullsFirst });
        return builder;
      },
      limit(value) { query.limit = value; return builder; },
      range(from, to) { query.range = [from, to]; return builder; },
      upsert(body) { query.method = 'POST'; query.upsert = true; query.body = body; return builder; },
      insert(body) { query.method = 'POST'; query.body = body; return builder; },
      update(body) { query.method = 'PATCH'; query.body = body; return builder; },
      delete() { query.method = 'DELETE'; return builder; },
      maybeSingle() { query.single = true; return edgeRequest(query); },
      then(resolve, reject) { return edgeRequest(query).then(resolve, reject); },
      catch(reject) { return edgeRequest(query).catch(reject); }
    };
    return builder;
  }

  const Gld = {
    configured() { return !!(URL && ANON_KEY && EDGE_URL); },
    // cliente de Supabase (lo usa el multijugador para Realtime); null si no hay red
    client() { return getClient(); },
    // Coronas de torneo.
    async awardCrown(roomSeed) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const { data, error } = await c.rpc('a01', { p_room: roomSeed });
      return error ? { ok: false, error: /function|schema cache/i.test(error.message) ? 'no-mp' : error.message } : { ok: true, crowns: data };
    },
    async crowns(username) {
      const c = await getClient(); if (!c || !username) return 0;
      const { data, error } = await c.rpc('a02', { p_username: username });
      return error ? 0 : (data | 0);
    },
    // ¿hay sesión guardada?
    async user() {
      const c = await getClient(); if (!c) return null;
      const { data } = await c.auth.getUser(); return data && data.user || null;
    },
    async username() {
      const c = await getClient(); if (!c) return null;
      const { data } = await c.from('r2').select('username').maybeSingle();
      return data && data.username || null;
    },
    // Iniciar sesion con la cuenta de GlD y vincular SGM
    async login(username, password) {
      const c = await getClient();
      if (!c) { return { ok: false, error: 'offline' }; }
      if (!USER_RE.test(String(username).trim().toLowerCase())) return { ok: false, error: 'bad-name' };
      const email = String(username).trim().toLowerCase() + EMAIL_DOMAIN;
      const { error } = await c.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, error: error.message };
      await c.rpc('a03', { p_username: username });
      await c.rpc('sgm_register_access').then(() => {}, () => {});
      S.Model.LevelStorage.setLinked(true);
      emit('login', { username }); return { ok: true, username };
    },
    // Verifica una contraseña de una cuenta de GlD SIN tocar la sesion actual (usa un cliente
    // temporal aislado). Se usa para "reclamar" un nivel descargado: demuestra que la cuenta
    // del autor es tuya. Devuelve { ok } o { ok:false, error }.
    async verifyPassword(username, password) {
      const lib = await loadLib(); if (!lib) return { ok: false, error: 'offline' };
      if (!USER_RE.test(String(username).trim().toLowerCase())) return { ok: false, error: 'bad-name' };
      // cliente aparte, sin persistir sesion, para no desloguear al usuario actual
      const tmp = lib.createClient(URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'sgm.gld.verify' } });
      const email = String(username).trim().toLowerCase() + EMAIL_DOMAIN;
      const { error } = await tmp.auth.signInWithPassword({ email, password });
      try { await tmp.auth.signOut(); } catch (e) { /* nada */ }
      return error ? { ok: false, error: 'bad-pass' } : { ok: true };
    },
    // ¿Nombre válido para una cuenta? null = sí; si no, código de error
    checkUsername(username) {
      const u = String(username || '').trim().toLowerCase();
      if (!USER_RE.test(u)) return 'bad-name';
      if (isOffensive(u)) return 'offensive';
      return null;
    },
    // Crear una cuenta de Glob Defenders desde Super Glob Maker (igual que el registro de GlD:
    // auth.signUp con el correo interno y player_name). Luego se vincula como en login().
    async signup(username, password) {
      const bad = Gld.checkUsername(username); if (bad) return { ok: false, error: bad };
      if (String(password || '').length < 6) return { ok: false, error: 'short-pass' };
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const name = String(username).trim();
      const { data, error } = await c.auth.signUp({ email: name.toLowerCase() + EMAIL_DOMAIN, password, options: { data: { player_name: name } } });
      if (error) return { ok: false, error: /already|registered|exists/i.test(error.message) ? 'exists' : /rate limit/i.test(error.message) ? 'rate' : error.message };
      if (!data || !data.session || !data.user) return { ok: false, error: 'confirm' }; // el proyecto pide confirmar correo
      await c.rpc('a03', { p_username: name });
      await c.rpc('sgm_register_access').then(() => {}, () => {});
      S.Model.LevelStorage.setLinked(true);
      emit('login', { username: name, created: true }); return { ok: true, username: name, created: true };
    },
    async logout() {
      const c = await getClient(); if (c) await c.auth.signOut();
      S.Model.LevelStorage.setLinked(false); emit('logout', {});
    },
    // Guardar / publicar / listar niveles en la nube
    async cloudSave(levelJSON, isPublic) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const u = await Gld.user(); if (!u) return { ok: false, error: 'no-session' };
      const row = { user_id: u.id, name: levelJSON.name, data: levelJSON, is_public: !!isPublic, updated_at: new Date().toISOString() };
      const { data, error } = await c.from('r1').upsert(row).select('id').maybeSingle();
      return error ? { ok: false, error: error.message } : { ok: true, id: data && data.id };
    },
    async myCloudLevels() {
      const c = await getClient(); if (!c) return [];
      const { data } = await c.from('r1').select('*').order('updated_at', { ascending: false });
      return data || [];
    },
    async publicLevels(sort) {
      const c = await getClient(); if (!c) return [];
      const col = sort === 'plays' ? 'plays' : 'likes';
      const { data } = await c.from('r1').select('*').eq('is_public', true).order(col, { ascending: false }).limit(50);
      return data || [];
    },
    async play(id, cleared) { const c = await getClient(); if (c) await c.rpc('a04', { p_level: id, p_cleared: !!cleared }); },
    async like(id) { const c = await getClient(); if (c) await c.rpc('a05', { p_level: id }); },
    async unlike(id) { const c = await getClient(); if (c) await c.rpc('a06', { p_level: id }); },

    // ======================= ONLINE (menú 🌐) =======================
    // Compatibilidad gradual con las funciones online disponibles.
    v2: null, // null = sin comprobar; true/false tras la primera consulta

    // id en la nube del nivel local (para volver a publicar sin duplicar)
    cloudIdOf(localId) { try { return (JSON.parse(localStorage.getItem(IDS) || '{}'))[localId] || null; } catch (e) { return null; } },
    setCloudId(localId, cloudId) { try { const m = JSON.parse(localStorage.getItem(IDS) || '{}'); if (cloudId) m[localId] = cloudId; else delete m[localId]; localStorage.setItem(IDS, JSON.stringify(m)); } catch (e) { /* nada */ } },

    // ¿Se puede publicar este nivel local? { ok } o { ok:false, error:'already'|'too-similar', ... }
    //  - Un nivel ya publicado NO se puede volver a publicar (queda marcado con el Glob Cometa).
    //  - Una copia solo se publica si cambia el tema/modo o es bastante distinta del original.
    // Admin (kirbytebi, comprobado por el servidor): sin reglas. Si el nivel ya estaba publicado,
    // se ACTUALIZA su versión online (update = id en la nube) en vez de bloquearlo.
    _admin: false,
    isAdminCached() { return Gld._admin === true; },
    canPublish(levelJSON) {
      if (Gld._admin) return { ok: true, admin: true, update: levelJSON.cloudId || Gld.cloudIdOf(levelJSON.id) || null };
      if (levelJSON.downloaded) return { ok: false, error: 'downloaded', author: levelJSON.downloaded.author };
      if (levelJSON.publishedAt || levelJSON.cloudId || Gld.cloudIdOf(levelJSON.id)) return { ok: false, error: 'already' };
      const chk = S.Model.Level.copyCheck(levelJSON);
      if (!chk.ok) return Object.assign({ error: 'too-similar' }, chk);
      return { ok: true };
    },
    // Publica un nivel local (una sola vez). Devuelve { ok, id, error }
    async publish(levelJSON) {
      const can = Gld.canPublish(levelJSON); if (!can.ok) return can;
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const u = await Gld.user(); if (!u) return { ok: false, error: 'no-session' };
      const Lv = S.Model.Level, data = Lv.content(levelJSON); // sin copyOf ni marcas
      const row = { user_id: u.id, name: String(levelJSON.name || 'Nivel sin nombre').slice(0, 40), data, is_public: true, updated_at: new Date().toISOString(), content_sig: Lv.signature(levelJSON) };
      // admin: actualizar la versión online de un nivel ya publicado (si sigue existiendo)
      if (can.update) {
        const { data: up, error: ue } = await c.from('r1').update(row).eq('id', can.update).select('id').maybeSingle();
        if (!ue && up && up.id) return { ok: true, id: up.id, updated: true };
        if (ue && !/0 rows|no rows/i.test(ue.message)) return { ok: false, error: /modificar|volver a publicar/i.test(ue.message) ? 'no-bypass' : ue.message };
      }
      let { data: out, error } = await c.from('r1').insert(row).select('id').maybeSingle();
      if (error && /content_sig/.test(error.message)) { delete row.content_sig; ({ data: out, error } = await c.from('r1').insert(row).select('id').maybeSingle()); }
      if (error && Gld._admin && /PUB_BLOCKED|120|258|duplicate|unique|sgm_levels_sig/i.test(error.message)) return { ok: false, error: 'no-bypass' };
      if (error) return { ok: false, error: /PUB_BLOCKED/.test(error.message) ? 'pub-blocked' : /120/.test(error.message) ? 'pub-limit' : /258/.test(error.message) ? 'limit' : /duplicate|unique|sgm_levels_sig/i.test(error.message) ? 'duplicate' : error.message };
      if (out && out.id) Gld.setCloudId(levelJSON.id, out.id);
      return { ok: true, id: out && out.id };
    },
    async setPublic(cloudId, isPublic) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const { error } = await c.from('r1').update({ is_public: !!isPublic, updated_at: new Date().toISOString() }).eq('id', cloudId);
      return error ? { ok: false, error: /120/.test(error.message) ? 'pub-limit' : error.message } : { ok: true };
    },
    async removeCloud(cloudId) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const { error } = await c.from('r1').delete().eq('id', cloudId);
      return error ? { ok: false, error: error.message } : { ok: true };
    },

    // Lista de niveles públicos. q = { sort: 'new'|'top'|'plays'|'hard'|'easy', search, author, limit, offset }
    async browse(q) {
      q = q || {};
      const c = await getClient(); if (!c) return { ok: false, error: 'offline', rows: [] };
      const run = async (v2) => {
        const cols = 'id,name,user_id,plays,clears,likes,created_at,updated_at,theme:data->>theme,mode:data->>mode' + (v2 ? ',author,dislikes,score,published_at' : '');
        let r = c.from('r1').select(cols).eq('is_public', true);
        if (q.search) r = r.ilike('name', '%' + String(q.search).replace(/[%_\\]/g, '') + '%');
        if (q.author && v2) r = r.eq('author', q.author);
        if (q.userId) r = r.eq('user_id', q.userId);
        if (q.idRange) { r = r.gte('id', q.idRange.lo); if (q.idRange.hi) r = r.lt('id', q.idRange.hi); }
        if (q.sort === 'hard' || q.sort === 'easy') r = r.gte('plays', 5);
        const order = { new: v2 ? 'published_at' : 'updated_at', top: v2 ? 'score' : 'likes', plays: 'plays', hard: 'clears', easy: 'clears' }[q.sort || 'new'];
        r = r.order(order, { ascending: q.sort === 'hard', nullsFirst: false });
        if (q.sort === 'top') r = r.order('plays', { ascending: false });
        const lim = q.limit || 30, off = q.offset || 0;
        return r.range(off, off + lim - 1);
      };
      let res = Gld.v2 === false ? null : await run(true);
      if (!res || res.error) { res = await run(false); Gld.v2 = !res.error ? false : Gld.v2; } else Gld.v2 = true;
      if (res.error) return { ok: false, error: res.error.message, rows: [] };
      let rows = (res.data || []).map(norm);
      // "más difíciles / fáciles" se ordenan por % de superados (no por superados absolutos)
      if (q.sort === 'hard') rows.sort((a, b) => a.rate - b.rate);
      if (q.sort === 'easy') rows.sort((a, b) => b.rate - a.rate);
      return { ok: true, rows, v2: Gld.v2 };
    },
    // El código corto sale del id del nivel, así que se busca el rango correspondiente.
    async findBySeed(code) {
      const r = S.Model.LevelCode.idRange(code);
      if (!r) return { ok: false, error: 'seed', rows: [] };
      return Gld.browse({ sort: 'new', idRange: r, limit: 5 });
    },
    // Datos completos de un nivel público (para jugarlo)
    async getLevel(id) {
      const c = await getClient(); if (!c) return null;
      const { data } = await c.from('r1').select('data').eq('id', id).maybeSingle();
      return data && data.data || null;
    },
    // Mi voto en un nivel: 1, -1 o 0
    async myVote(id) {
      const c = await getClient(); if (!c) return 0;
      const u = await Gld.user(); if (!u) return 0;
      const r = await c.from('r3').select('vote').eq('level_id', id).maybeSingle();
      if (!r.error) return (r.data && r.data.vote) || 0;
      const l = await c.from('r4').select('level_id').eq('level_id', id).maybeSingle(); // sin v2
      return l.data ? 1 : 0;
    },
    // Votar: 1 me gusta, -1 no me gusta, 0 quitar voto
    async vote(id, v) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      if (!(await Gld.user())) return { ok: false, error: 'no-session' };
      let { error } = await c.rpc('a07', { p_level: id, p_vote: v });
      if (error && /function|schema cache/i.test(error.message)) {
        if (v === -1) return { ok: false, error: 'no-v2' };
        ({ error } = await c.rpc(v === 1 ? 'a05' : 'a06', { p_level: id }));
      }
      return error ? { ok: false, error: /propio/.test(error.message) ? 'own' : error.message } : { ok: true };
    },
    // Funciones sociales y administrativas.
    _v3err(e) { return e && /function|schema cache|column|does not exist/i.test(e.message || '') ? 'no-v3' : (e && e.message) || 'error'; },
    async isAdmin() {
      const c = await getClient(); if (!c || !(await Gld.user())) return false;
      const { data, error } = await c.rpc('a08');
      Gld._admin = !error && data === true; // caché para las reglas del cliente (el servidor decide de verdad)
      return Gld._admin;
    },
    async storyPackLoad() {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const { data, error } = await c.rpc('a09');
      if (error) return { ok: false, error: /function|schema cache/i.test(error.message) ? 'no-story-pack' : error.message };
      return { ok: true, levels: data || {} };
    },
    async storyPackSave(world, node, mode, level) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const { error } = await c.rpc('a10', {
        p_world: world, p_node: node, p_mode: mode === 'corrupt' ? 'corrupt' : 'peace',
        p_data: S.Model.Level.content(level)
      });
      return error ? { ok: false, error: /function|schema cache/i.test(error.message) ? 'no-story-pack' : error.message } : { ok: true };
    },
    async storyProgressLoad() {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      if (!(await Gld.user())) return { ok: false, error: 'no-session' };
      const { data, error } = await c.rpc('a11');
      if (error) return { ok: false, error: /sgm_story_progress_get|function|schema cache/i.test(error.message) ? 'no-story-progress' : error.message };
      return { ok: true, progress: data || {} };
    },
    async storyProgressSave(progress) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      if (!(await Gld.user())) return { ok: false, error: 'no-session' };
      const { data, error } = await c.rpc('a12', { p_progress: progress || {} });
      if (error) return { ok: false, error: /sgm_story_progress_save|function|schema cache/i.test(error.message) ? 'no-story-progress' : error.message };
      return { ok: true, progress: data || {} };
    },
    async adminDelete(id) { const c = await getClient(); if (!c) return { ok: false, error: 'offline' }; const { error } = await c.rpc('a13', { p_level: id }); return error ? { ok: false, error: Gld._v3err(error) } : { ok: true }; },
    async adminGod(id, on) { const c = await getClient(); if (!c) return { ok: false, error: 'offline' }; const { error } = await c.rpc('a14', { p_level: id, p_god: !!on }); return error ? { ok: false, error: Gld._v3err(error) } : { ok: true }; },
    // niveles GOD (destacados por el admin)
    async gods() {
      const c = await getClient(); if (!c) return [];
      const { data, error } = await c.from('r1').select('id,name,user_id,plays,clears,likes,dislikes,score,author,published_at,god,theme:data->>theme,mode:data->>mode').eq('is_public', true).eq('god', true).order('published_at', { ascending: false }).limit(12);
      return error ? [] : (data || []).map(norm);
    },
    // favoritos (máx. 7) de un autor, o los tuyos
    async favorites(author) {
      const c = await getClient(); if (!c) return [];
      let r = c.from('r1').select('id,name,user_id,plays,clears,likes,dislikes,score,author,published_at,favorite,god,theme:data->>theme,mode:data->>mode').eq('is_public', true).eq('favorite', true);
      if (author) r = r.eq('author', author);
      const { data, error } = await r.limit(7); return error ? [] : (data || []).map(norm);
    },
    async setFavorite(id, on) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const { error } = await c.from('r1').update({ favorite: !!on }).eq('id', id);
      return error ? { ok: false, error: /7/.test(error.message) ? 'fav-limit' : Gld._v3err(error) } : { ok: true };
    },
    // amigos y "en línea"
    async touch() { const c = await getClient(); if (c && (await Gld.user())) { await c.rpc('a15').then(() => {}, () => {}); await c.rpc('sgm_register_access').then(() => {}, () => {}); } },
    async friends() { const c = await getClient(); if (!c) return { ok: false, error: 'offline', rows: [] }; const { data, error } = await c.rpc('a16'); return error ? { ok: false, error: Gld._v3err(error), rows: [] } : { ok: true, rows: data || [] }; },
    async addFriend(name) { const c = await getClient(); if (!c) return { ok: false, error: 'offline' }; const { data, error } = await c.rpc('a17', { p_username: name }); return error ? { ok: false, error: Gld._v3err(error) } : data === 'ok' ? { ok: true } : { ok: false, error: data }; },
    async removeFriend(name) { const c = await getClient(); if (!c) return { ok: false, error: 'offline' }; const { error } = await c.rpc('a18', { p_username: name }); return error ? { ok: false, error: Gld._v3err(error) } : { ok: true }; },
    // Mis niveles en la nube (publicados y no publicados) con sus números
    async mine() {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline', rows: [] };
      const u = await Gld.user(); if (!u) return { ok: false, error: 'no-session', rows: [] };
      let r = await c.from('r1').select('id,name,is_public,plays,clears,likes,dislikes,score,author,published_at,updated_at,favorite,god,theme:data->>theme,mode:data->>mode,local:data->>id').eq('user_id', u.id).order('updated_at', { ascending: false });
      if (r.error) r = await c.from('r1').select('id,name,is_public,plays,clears,likes,dislikes,score,author,published_at,updated_at,theme:data->>theme,mode:data->>mode,local:data->>id').eq('user_id', u.id).order('updated_at', { ascending: false });
      if (r.error) r = await c.from('r1').select('id,name,is_public,plays,clears,likes,updated_at,theme:data->>theme,mode:data->>mode,local:data->>id').eq('user_id', u.id).order('updated_at', { ascending: false });
      return r.error ? { ok: false, error: r.error.message, rows: [] } : { ok: true, rows: (r.data || []).map(norm), userId: u.id };
    },

    // Moderación y mensajería.
    _v4err(e) { return e && /function|schema cache|column|does not exist|relation/i.test(e.message || '') ? 'no-v4' : (e && e.message) || 'error'; },
    _v5err(e) { return e && /sgm_admin_edit_news|function|schema cache/i.test(e.message || '') ? 'no-v5' : Gld._v4err(e); },
    // nº de Void Globs (sanciones) de un usuario por nombre (público, para el perfil)
    async warnCount(username) {
      const c = await getClient(); if (!c) return 0;
      const { data, error } = await c.rpc('a19', { p_username: username });
      return error ? 0 : (data | 0);
    },
    // ¿estoy bloqueado para publicar?
    async amIBlocked() {
      const c = await getClient(); if (!c || !(await Gld.user())) return false;
      const { data, error } = await c.rpc('a20'); return !error && data === true;
    },
    // ADMIN: sancionar a un usuario (aviso = 1 Void Glob). Devuelve { ok, blocked } o error.
    async adminWarn(username, reason) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const lang = (S.i18n && S.i18n.lang === 'en') ? 'en' : 'es';
      const { data, error } = await c.rpc('a21', { p_username: username, p_reason: reason || '', p_lang: lang });
      if (error) return { ok: false, error: Gld._v4err(error) };
      if (data === 'not-found') return { ok: false, error: 'not-found' };
      return { ok: true, blocked: data === 'blocked' };
    },
    // ADMIN: quitar el bloqueo de publicación (desbaneo manual)
    async adminUnblock(username) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const { data, error } = await c.rpc('a22', { p_username: username });
      if (error) return { ok: false, error: Gld._v4err(error) };
      return data === 'not-found' ? { ok: false, error: 'not-found' } : { ok: true };
    },
    // ADMIN: publicar una noticia global (✉ para todos)
    async adminNews(title, body, category) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const lang = (S.i18n && S.i18n.lang === 'en') ? 'en' : 'es';
      const cat = (category === 'warn' || category === 'event') ? category : 'update';
      const { error } = await c.rpc('a23', { p_title: title, p_body: body, p_lang: lang, p_category: cat });
      return error ? { ok: false, error: Gld._v4err(error) } : { ok: true };
    },
    // ADMIN: editar una noticia global ya publicada.
    async adminEditNews(id, title, body, category) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const lang = (S.i18n && S.i18n.lang === 'en') ? 'en' : 'es';
      const cat = (category === 'warn' || category === 'event') ? category : 'update';
      const { data, error } = await c.rpc('a24', { p_id: id, p_title: title, p_body: body, p_lang: lang, p_category: cat });
      if (error) return { ok: false, error: Gld._v5err(error) };
      return data === 'not-found' ? { ok: false, error: 'not-found' } : { ok: true };
    },
    // ADMIN: disculpas pendientes (apology con respuesta, sin resolver)
    async adminApologies() {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline', rows: [] };
      const { data, error } = await c.rpc('a25');
      return error ? { ok: false, error: Gld._v4err(error), rows: [] } : { ok: true, rows: data || [] };
    },
    // mi bandeja de ✉ (noticias globales + mis correos)
    async mailInbox() {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline', rows: [] };
      if (!(await Gld.user())) return { ok: false, error: 'no-session', rows: [] };
      const { data, error } = await c.rpc('a26');
      return error ? { ok: false, error: Gld._v4err(error), rows: [] } : { ok: true, rows: data || [] };
    },
    // USUARIO: responder a mi correo rojo de disculpa
    async apologize(mailId, text) {
      const c = await getClient(); if (!c) return { ok: false, error: 'offline' };
      const { data, error } = await c.rpc('a27', { p_id: mailId, p_text: text });
      if (error) return { ok: false, error: Gld._v4err(error) };
      return data === 'not-found' ? { ok: false, error: 'not-found' } : { ok: true };
    },
    // avisos míos sin ver (para mostrarlos al conectarse); y marcarlos vistos
    async unseenWarnings() {
      const c = await getClient(); if (!c || !(await Gld.user())) return [];
      const { data, error } = await c.rpc('a28');
      return error ? [] : (data || []);
    },
    async markWarningsSeen() { const c = await getClient(); if (c) await c.rpc('a29').then(() => {}, () => {}); }
  };
  // fila de la nube -> objeto uniforme para la vista
  function norm(r) {
    const dislikes = r.dislikes || 0, likes = r.likes || 0;
    return Object.assign({}, r, { likes, dislikes, score: r.score != null ? r.score : likes - dislikes, rate: r.plays ? r.clears / r.plays : 0, author: r.author || null, when: r.published_at || r.updated_at || r.created_at });
  }
  const IDS = 'sgm.cloudIds';
  S.Model.Gld = Gld;
})(window.SGM);
