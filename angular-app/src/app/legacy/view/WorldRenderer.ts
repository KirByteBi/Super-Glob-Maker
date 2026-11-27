/* © 2026 KirByte_Bi · OWNER: KirByte_Bi · Todos los derechos reservados. Ver LICENSE. */
/* Vista: dibuja una partida (GameModel) en el canvas */
(function (S) {
  'use strict';
  const T = S.TILE;
  const U = S.util;
  const W = S.VIEW_W, H = S.VIEW_H;
  const TT = S.Model.Catalog.T;

  // Meta con condición de victoria sin cumplir: candado sobre la Medalla y lo que falta encima
  function lockMark(ctx, gg, g, t) {
    const cx = gg.x + gg.w / 2 - 20, cy = gg.y + 20 + (gg.medalY || 0), Sp = S.View.Sprites;
    ctx.save();
    ctx.lineWidth = 3; ctx.strokeStyle = '#1a1033';
    ctx.beginPath(); ctx.arc(cx, cy + 2, 6, Math.PI, 0); ctx.stroke();
    Sp.rr(ctx, cx - 9, cy + 1, 18, 14, 3); Sp.fillStroke(ctx, '#ff4f4f', 2.5);
    ctx.fillStyle = '#1a1033'; ctx.fillRect(cx - 1.5, cy + 5, 3, 6);
    const gate = g.fx.medalGate && g.starTotal > 0 && g.stars < g.starTotal;
    const prog = gate ? { have: g.stars, need: g.starTotal } : (g.level.win ? g.winProgress() : { have: 0, need: 0 }), label = prog.need > 0 ? prog.have + '/' + prog.need : '🔒';
    ctx.font = '900 14px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
    const ly = gg.y - 18 + Math.sin(t * 3) * 2;
    ctx.strokeText(label, gg.x + gg.w / 2, ly); ctx.fillStyle = '#ffe600'; ctx.fillText(label, gg.x + gg.w / 2, ly);
    ctx.restore();
  }

  function drawTiles(ctx, level, pal, cam, t, opt) {
    opt = opt || {};
    const Sp = S.View.Sprites;
    const x0 = Math.max(0, Math.floor(cam.x / T) - 1), x1 = Math.min(level.width - 1, Math.ceil((cam.x + cam.w) / T) + 1);
    const y0 = Math.max(0, Math.floor(cam.y / T) - 1), y1 = Math.min(level.height - 1, Math.ceil((cam.y + cam.h) / T) + 1);
    const bumps = {};
    (opt.bumps || []).forEach((b) => { bumps[b.x + ',' + b.y] = -Math.sin((b.t / 0.25) * Math.PI) * 8; });
    // estilos de semisólido del tema (A = semis[0], B = semis[1]); en Darkness Forest Corrupto son setas
    const theme = S.Model.Themes.get(level.theme);
    const sm = (theme && theme.semis) || [];
    const semiStyle = [sm[0] && sm[0][1], sm[1] && sm[1][1]];
    // primero líquidos/agua (detrás), luego el resto
    for (let pass = 0; pass < 2; pass++) {
      // entre el fondo y el suelo: NPC (opt.midPass). Así nunca tapan suelo ni personajes
      if (pass === 1 && opt.midPass) opt.midPass(ctx);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const tt = level.get(x, y);
        if (!tt || tt === TT.PIPEX || tt === TT.SEMIX) continue; // partes invisibles: las dibuja su objeto (tubería / seta-árbol)
        // agua, raíles y fondos (cueva, cuerpo de semisólido de fondo) van por detrás
        const back = tt === TT.WATER || tt === TT.WATERCOIN || tt === TT.RAIL || tt === TT.BGFILL || tt === TT.CAVEBG || tt === TT.SEMIBG;
        if ((pass === 0) !== back) continue;
        Sp.drawTile(ctx, level, x, y, tt, pal, t, { bump: bumps[x + ',' + y] || 0, editor: opt.editor, convDir: opt.convDir, semi: semiStyle, mush: opt.mush, waveH: opt.waveH, theme: level.theme, mode: level.mode, liquidCol: opt.liquidCol, liquidTopCol: opt.liquidTopCol });
        if (opt.editor && opt.contents && opt.contents[x + ',' + y]) drawContentBadge(ctx, x, y, opt.contents[x + ',' + y], pal, opt.ch);
      }
    }
  }
  function drawContentBadge(ctx, x, y, type, pal, ch) {
    const Sp = S.View.Sprites;
    ctx.save(); ctx.translate(x * T + T - 12, y * T - 4);
    ctx.beginPath(); ctx.arc(6, 6, 9, 0, 7); Sp.fillStroke(ctx, '#ffffff', 2);
    ctx.translate(-3, -3);
    if (type === 'coin') { Sp.coin(ctx, 9, 9, 6, 0); }
    else Sp.drawIcon(ctx, { kind: 'obj', type }, 18, pal, ch);
    ctx.restore();
  }

  // NPC (objetos type 'npc'): solo los que están en pantalla. Sin colisión.
  function drawNpcs(ctx, level, cam, t) {
    try {
      level.objects.forEach((o) => {
        if (o.type === 'npc' && o.x >= cam.x / T - 2 && o.x <= (cam.x + cam.w) / T + 2) S.View.Npcs.drawObject(ctx, o, t);
      });
    } catch (e) { /* un NPC roto no debe romper el render */ }
  }

  // Burbuja con la frase por defecto (primera línea) de los NPC cercanos al Glob (3 casillas).
  // Las demás líneas son para cuando el NPC esté enlazado a algo (aún no implementado).
  // Burbuja de texto encima de un NPC: (cx, top) es el punto de encima de su cabeza
  // "words" es una lista de { s, c } (texto con color opcional) o { icon } (tipo de objeto),
  // o un texto plano. Se parte en líneas por espacios; un icono cuenta como una palabra.
  function drawBubble(ctx, words, cx, top) {
    const Sp = S.View.Sprites, MAX = 240, LH = 18, ICON = 16;
    const items = typeof words === 'string' ? String(words).split(/( )/).filter(Boolean).map((s) => ({ s })) : words;
    ctx.save();
    ctx.font = '800 14px "Trebuchet MS",sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const wid = (it) => (it.icon ? ICON : ctx.measureText(it.s).width);
    const lines = [];
    let cur = [], curW = 0;
    const flush = () => {
      while (cur.length && cur[cur.length - 1].s === ' ') { curW -= wid(cur[cur.length - 1]); cur.pop(); }
      if (cur.length) lines.push({ items: cur, w: curW });
      cur = []; curW = 0;
    };
    items.forEach((it) => {
      if (it.s === ' ') { if (cur.length) { cur.push(it); curW += wid(it); } return; }
      const w = wid(it);
      if (cur.length && curW + w > MAX) flush();
      cur.push(it); curW += w;
    });
    flush();
    if (!lines.length) { ctx.restore(); return; }
    const widest = Math.max.apply(null, lines.map((l) => l.w));
    const w = Math.min(MAX, widest) + 22, h = lines.length * LH + 10, x = cx - w / 2, y = top - h - 8;
    Sp.rr(ctx, x, y, w, h, 8);
    Sp.fillStroke(ctx, '#ffffff', 2.5);
    ctx.beginPath(); ctx.moveTo(cx - 6, y + h); ctx.lineTo(cx, y + h + 8); ctx.lineTo(cx + 6, y + h); ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    lines.forEach((ln, i) => {
      let px = cx - ln.w / 2;
      const cy = y + 5 + LH * i + LH / 2;
      ln.items.forEach((it) => {
        if (it.icon) {
          ctx.save(); ctx.translate(px, cy - ICON / 2);
          if (it.icon === 'coin') Sp.coin(ctx, ICON / 2, ICON / 2, ICON / 2 - 1, 0);
          else Sp.drawIcon(ctx, { kind: 'obj', type: it.icon }, ICON, null, null);
          ctx.restore();
        } else {
          ctx.fillStyle = it.c || '#1a1033';
          ctx.fillText(it.s, px, cy);
        }
        px += wid(it);
      });
    });
    ctx.restore();
  }

  function drawNpcTalk(ctx, g, t) {
    try {
      // Reacción a un enlace (salir, derrotar, daño, bloque): tiene prioridad unos segundos
      const b = g.npcBubble;
      if (b && Date.now() < b.until) { drawBubble(ctx, b.text, b.x, b.y); return; }
      const p = g.player;
      if (!p) return;
      const px = p.x + p.w / 2, py = p.y + p.h / 2, Sp = S.View.Sprites;
      g.level.objects.forEach((o) => {
        if (o.type !== 'npc') return;
        const cx = o.x * T + T / 2, top = o.y * T - 40;
        if (Math.hypot(cx - px, (top + 20) - py) > 3 * T) return;
        const words = g.npcWords(o, g.npcSpeech(o));
        if (!words.length) return;
        drawBubble(ctx, words, cx, top);
      });
    } catch (e) { /* una frase no debe romper la partida */ }
  }

  function drawPlayer(ctx, p, t, game) {
    const Sp = S.View.Sprites;
    if (p.inv > 0 && Math.floor(p.inv * 15) % 2 === 0 && !p.dead) return;
    const D = p.drawSize();
    let path = p.formPath();
    if (p.changeT > 0 && p.prevForm && Math.floor(p.changeT * 14) % 2) path = p.prevForm;
    const img = S.View.Assets.get(path);
    const cx = p.x + p.w / 2, by = p.y + p.h;
    let sx = 1 + p.squash * 0.3, sy = 1 - p.squash * 0.3;
    if (p.onGround && Math.abs(p.vx) > 20) { const w = Math.sin(p.anim * 22) * 0.06; sx += w; sy -= w; }
    if (!p.onGround && !p.swimming && p.pound <= 0) { sy += U.clamp(-p.vy / 2500, -0.08, 0.12); sx -= U.clamp(-p.vy / 2500, -0.08, 0.12); }
    if (p.pound > 0 && p.poundWait > 0) { sx = 0.85; sy = 1.15; }
    ctx.save();
    ctx.translate(cx, by);
    if (p.dead) { ctx.translate(0, -p.h / 2); ctx.scale(1, -1); ctx.translate(0, p.h / 2); }
    if (p.pound > 0 && p.poundWait > 0) ctx.rotate(p.face * (0.18 - p.poundWait) * 35);
    ctx.scale(sx * (p.face > 0 ? -1 : 1), sy);
    if (p.star > 0) {
      ctx.shadowColor = `hsl(${(t * 600) % 360},100%,60%)`; ctx.shadowBlur = 18;
    }
    if (img) ctx.drawImage(img, -D / 2, -D * 0.955, D, D);
    else { Sp.globPath(ctx, -p.w / 2, -p.h, p.w, p.h); Sp.fillStroke(ctx, p.ch.color, 3); Sp.globFace(ctx, -p.w / 2, -p.h, p.w, p.h); }
    ctx.restore();
    if (p.star > 0 && Math.random() < 0.5 && game) S.events.emit('render:sparkle', { x: cx + U.rand(-15, 15), y: by - U.rand(0, p.h) });
  }

  // Otro jugador (multijugador): se reconstruye un "jugador" mínimo para reutilizar drawPlayer
  const GSIZE = [{ w: 28, h: 22, draw: 44 }, { w: 40, h: 32, draw: 62 }];
  function drawGhost(ctx, gh, t) {
    const Chars = S.Model.Characters, ch = Chars.get(gh.glob), big = (gh.evo | 0) > 0 || !!gh.special, s = GSIZE[big ? 1 : 0];
    const fake = {
      x: gh.x, y: gh.y, w: s.w, h: s.h, face: gh.face || 1, vx: gh.vx || 0, vy: gh.vy || 0, onGround: gh.onGround, swimming: gh.swimming,
      dead: gh.dead, inv: 0, star: gh.star ? 1 : 0, squash: 0, anim: gh.anim || 0, pound: 0, poundWait: 0, changeT: 0, ch,
      drawSize: () => s.draw, formPath: () => Chars.formPath(ch, Math.min(gh.evo | 0, ch.evos.length - 1), gh.special || null)
    };
    ctx.save(); ctx.globalAlpha = gh.done ? 0.35 : 0.7;
    drawPlayer(ctx, fake, t, null);
    ctx.restore();
    // nombre
    ctx.save();
    ctx.font = '800 12px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    const label = (gh.done ? '🏁 ' : '') + gh.name, tx = fake.x + fake.w / 2, ty = fake.y - (big ? 34 : 24);
    ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.strokeText(label, tx, ty);
    ctx.fillStyle = ch.color; ctx.fillText(label, tx, ty);
    ctx.restore();
  }

  class WorldRenderer {
    constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.snow = []; for (let i = 0; i < 120; i++) this.snow.push({ x: Math.random() * W, y: Math.random() * H, s: U.rand(1, 3.5), v: U.rand(40, 120) }); }

    render(g, particles, t) {
      const ctx = this.ctx, cam = g.camera, fx = g.fx;
      ctx.save();
      ctx.clearRect(0, 0, W, H);
      // Transformaciones del modo Corrupto
      if (fx.mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
      if (fx.flip) { ctx.translate(0, H); ctx.scale(1, -1); }
      S.View.BackgroundView.draw(ctx, g.theme, g.mode, cam.x, t);
      const shake = particles ? particles.shake : 0;
      ctx.save();
      ctx.translate(-Math.round(cam.x) + U.rand(-shake, shake), -Math.round(cam.y) + U.rand(-shake, shake));
      // Decoraciones (sin colisión): se pintan DETRAS del terreno. Modulo aislado + protegido.
      if (S.View.Decorations) {
        try { g.level.objects.forEach((o) => { if (o.type === 'deco' && o.x + 3 > cam.x / T - 1 && o.x < (cam.x + cam.w) / T + 1) S.View.Decorations.drawObject(ctx, o, t, g.mode); }); } catch (e) { /* los adornos no deben romper el render */ }
      }
      const tileOpt = { bumps: g.bumps, convDir: g.convDir * g.obstacleMul, mush: !!g.fx.movingShrooms, waveH: g.fx.waves ? (wx) => g.waveH(wx) : null };
      // NPC: entre fondo y suelo (ver drawTiles). Protegido: un NPC roto no debe cortar la partida.
      if (S.View.Npcs) tileOpt.midPass = () => drawNpcs(ctx, g.level, cam, t);
      // Sound Discotech: el líquido cambia de color al ritmo del tempo del tema
      // (rojo → azul → amarillo → rosa). beatT, si existe, aporta un "latido" extra.
      if (g.theme.id === 'disco') {
        const DISCO = ['#ff2f4f', '#2f7bff', '#ffe02f', '#ff4fd8'];
        const bps = (g.theme.music.tempo || 140) / 60; // beats por segundo
        const phase = t * bps / 2;                     // un color cada 2 beats
        const i = Math.floor(phase) % DISCO.length;
        const f = phase - Math.floor(phase);
        const col = U.mix(DISCO[i], DISCO[(i + 1) % DISCO.length], f);
        tileOpt.liquidCol = col;
        tileOpt.liquidTopCol = U.mix(col, '#ffffff', 0.45);
      }
      // semisólidos del mapa (seta / árbol / cadena): detrás del terreno, así el tronco "entra" en el suelo
      if (S.View.MapPlats) g.level.objects.forEach((o) => { if (o.type === 'treeplat' && o.x * T < cam.x + cam.w + 64 && (o.x + S.Model.Plat.width(o)) * T > cam.x - 64) S.View.MapPlats.draw(ctx, o, g.level, g.theme, g.mode, g.pal, t); });
      drawTiles(ctx, g.level, g.pal, cam, t, tileOpt);
      // Medalla bloqueada por monedas púrpura: solo se ve su silueta punteada
      if (g.goal && g.goalLocked) {
        const gg = g.goal; ctx.save(); ctx.globalAlpha = 0.45 + Math.sin(t * 3) * 0.1; ctx.setLineDash([6, 6]); ctx.strokeStyle = '#c38bff'; ctx.lineWidth = 3;
        ctx.strokeRect(gg.x - 2, gg.y, gg.w + 4, gg.h); ctx.beginPath(); ctx.arc(gg.x + gg.w / 2, gg.y + 14, 14, 0, 7); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#e6d0ff'; ctx.font = 'bold 13px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.fillText(g.purpleCoins + '/' + g.purpleNeed, gg.x + gg.w / 2, gg.y + 19); ctx.textAlign = 'left'; ctx.restore();
      } else if (g.goal) { S.View.Sprites.goal(ctx, g.goal, t, g.player.ch.color); if (g.state === 'play' && !g.winMet(false)) lockMark(ctx, g.goal, g, t); }
      if (g.goalHidden) { ctx.save(); ctx.globalAlpha = 0.72; S.View.Sprites.goal(ctx, g.goalHidden, t, '#ff4fd8', true); ctx.restore(); if (g.state === 'play' && !g.winMet(true)) lockMark(ctx, g.goalHidden, g, t); }
      const opt = { pal: g.pal, color: g.player.ch.color };
      const onCam = (e) => e.x + e.w > cam.x - 64 && e.x < cam.x + cam.w + 64;
      g.entities.forEach((e) => {
        if (e.type === 'sprayfog' || !onCam(e)) return;
        if (e.ghost != null && e.enemy) { if (e.ghost <= 0.01) return; ctx.globalAlpha = e.ghost * (0.75 + Math.sin(t * 6 + e.spawnX) * 0.25); }
        S.View.Sprites.drawEntity(ctx, e, t, opt);
        ctx.globalAlpha = 1;
      });
      // Multijugador: los demás Globs (semitransparentes y con su nombre encima)
      if (g.ghosts && g.ghosts.length) g.ghosts.forEach((gh) => drawGhost(ctx, gh, t));
      drawPlayer(ctx, g.player, t, g);
      // Frase por defecto de los NPC: la primera de su lista, visible cuando te acercas
      drawNpcTalk(ctx, g, t);
      // Niebla (Rebel) y tinta (Squid) por ENCIMA de todo: su gracia es tapar la vista
      g.entities.forEach((e) => { if (e.type === 'sprayfog' && onCam(e)) S.View.Sprites.drawEntity(ctx, e, t, opt); });
      if (g.liquidY < g.baseLiquid) {
        ctx.fillStyle = U.rgba(g.pal.liquid, 0.9); ctx.fillRect(cam.x - 10, g.liquidY + 6, cam.w + 20, g.level.height * T);
        ctx.fillStyle = g.pal.liquidTop; ctx.beginPath(); ctx.moveTo(cam.x - 10, g.liquidY + 12);
        for (let x = cam.x - 10; x <= cam.x + cam.w + 20; x += 16) ctx.lineTo(x, g.liquidY + 6 + Math.sin(x * 0.05 + t * 3) * 4);
        ctx.lineTo(cam.x + cam.w + 20, g.liquidY + 14); ctx.closePath(); ctx.fill();
      }
      if (particles) particles.draw(ctx);
      ctx.restore();
      this.overlays(ctx, g, t);
      ctx.restore();
      if (particles && particles.flash > 0) { ctx.fillStyle = U.rgba(particles.flashColor, Math.min(0.7, particles.flash)); ctx.fillRect(0, 0, W, H); }
    }

    // Urbanistic Road Apagón: oscuridad casi total. Solo dan luz tu Glob y los proyectiles luminosos.
    darkness(ctx, g, t) {
      if (!this.dark) { this.dark = document.createElement('canvas'); this.dark.width = W; this.dark.height = H; this.darkCtx = this.dark.getContext('2d'); }
      const d = this.darkCtx, cam = g.camera, p = g.player;
      d.globalCompositeOperation = 'source-over';
      d.clearRect(0, 0, W, H);
      d.fillStyle = 'rgba(2,3,12,0.975)'; d.fillRect(0, 0, W, H);
      d.globalCompositeOperation = 'destination-out';
      const light = (x, y, r) => {
        x -= cam.x; y -= cam.y;
        if (x < -r || y < -r || x > W + r || y > H + r) return;
        const gr = d.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        d.fillStyle = gr; d.beginPath(); d.arc(x, y, r, 0, 7); d.fill();
      };
      const gl = g.globLight && g.globLight();
      if (!p.dead || g.state === 'dying') {
        // Familia gris: el aura ilumina un poco más que el resto de Globs
        light(p.x + p.w / 2, p.y + p.h / 2, (p.star > 0 ? 230 : gl ? gl.aura + 40 : 120) + Math.sin(t * 3) * 4);
        // Linterna: recorta un cono de la oscuridad hacia delante, con el mismo alcance que usa la lógica
        if (gl && gl.lamp) {
          const px = p.x + p.w / 2 - cam.x, py = p.y + p.h / 2 - cam.y;
          const tipX = px + gl.face * gl.reach;
          const grad = d.createLinearGradient(px, py, tipX, py);
          grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(0.7, 'rgba(0,0,0,0.8)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
          d.fillStyle = grad; d.beginPath();
          d.moveTo(px, py - gl.near); d.lineTo(tipX, py - gl.far); d.lineTo(tipX, py + gl.far); d.lineTo(px, py + gl.near); d.closePath(); d.fill();
        }
      }
      // Bloques de luz: iluminan su zona en el Apagón
      const L = g.level, x0 = Math.max(0, Math.floor(cam.x / T)), x1 = Math.min(L.width - 1, Math.ceil((cam.x + cam.w) / T));
      const y0 = Math.max(0, Math.floor(cam.y / T)), y1 = Math.min(L.height - 1, Math.ceil((cam.y + cam.h) / T));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (L.get(x, y) === TT.LIGHT) light(x * T + T / 2, y * T + T / 2, (Math.sin(t * 9 + x * 3) > 0.92 ? 60 : 125) + Math.sin(t * 3 + x) * 6); // en el Apagón alumbran más (y parpadean)
      g.entities.forEach((e) => {
        if (e.remove) return;
        if (e.type === 'shot') light(e.cx(), e.cy(), 85);
        else if (e.type === 'starwave') light(e.cx(), e.cy(), 110);
        else if (e.type === 'starbullet') light(e.cx(), e.cy(), 70);
        else if (e.type === 'brillo') light(e.cx(), e.cy(), 60);
      });
      ctx.drawImage(this.dark, 0, 0);
    }

    // Resplandor del aura y cono de la linterna de la familia gris (visible en cualquier nivel)
    globGlow(ctx, g, t) {
      const gl = g.globLight && g.globLight(), p = g.player, cam = g.camera;
      if (!gl || p.dead) return;
      const x = p.x + p.w / 2 - cam.x, y = p.y + p.h / 2 - cam.y;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // aura: círculo suave con un leve latido
      const r = gl.aura * (1 + Math.sin(t * 3) * 0.03);
      const ag = ctx.createRadialGradient(x, y, 4, x, y, r);
      ag.addColorStop(0, 'rgba(255,248,200,0.22)'); ag.addColorStop(0.6, 'rgba(255,240,170,0.10)'); ag.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      // linterna: cono amarillo pálido que se abre y se desvanece
      if (gl.lamp) {
        const tipX = x + gl.face * gl.reach;
        const lg = ctx.createLinearGradient(x, y, tipX, y);
        lg.addColorStop(0, 'rgba(255,248,200,0.45)'); lg.addColorStop(0.6, 'rgba(255,244,180,0.22)'); lg.addColorStop(1, 'rgba(255,244,180,0)');
        ctx.fillStyle = lg; ctx.beginPath();
        ctx.moveTo(x, y - gl.near); ctx.lineTo(tipX, y - gl.far); ctx.lineTo(tipX, y + gl.far); ctx.lineTo(x, y + gl.near); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    overlays(ctx, g, t) {
      const fx = g.fx, p = g.player, cam = g.camera;
      this.globGlow(ctx, g, t);
      if (g.theme.swim) { ctx.fillStyle = 'rgba(0,60,160,0.12)'; ctx.fillRect(0, 0, W, H); }
      if (fx.darkness) this.darkness(ctx, g, t);
      if (fx.ghosts) {
        // neblina nocturna y fuegos fatuos
        ctx.fillStyle = 'rgba(20,30,80,0.22)'; ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < 10; i++) {
          const x = ((U.hash(i + 70) * W * 3 - cam.x * 0.6 + Math.sin(t * 0.7 + i) * 40) % W + W) % W, y = 120 + U.hash(i + 71) * (H - 200) + Math.sin(t * 1.3 + i) * 18;
          const gr = ctx.createRadialGradient(x, y, 0, x, y, 14); gr.addColorStop(0, 'rgba(160,255,230,0.8)'); gr.addColorStop(1, 'rgba(160,255,230,0)');
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.fill();
        }
      }
      if (fx.slippery) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        this.snow.forEach((s) => { s.y += s.v * 0.016; s.x -= s.v * 0.02; if (s.y > H) s.y = -5; if (s.x < 0) s.x = W; ctx.beginPath(); ctx.arc(s.x, s.y, s.s, 0, 7); ctx.fill(); });
        ctx.fillStyle = 'rgba(200,230,255,0.15)'; ctx.fillRect(0, 0, W, H);
      }
      if (fx.wind && Math.abs(g.wind) > 30) {
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; const d = Math.sign(g.wind);
        for (let i = 0; i < 20; i++) { const x = ((U.hash(i) * W + t * 900 * d) % W + W) % W, y = U.hash(i + 3) * H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - d * 50, y); ctx.stroke(); }
      }
      if (fx.flyEnemies) { ctx.fillStyle = 'rgba(160,80,255,0.08)'; ctx.fillRect(0, 0, W, H); }
      // Personalidad del mapa en modo Corrupto (capa delantera)
      S.View.BackgroundView.front(ctx, g.theme, g.mode, cam.x, t);
      if (fx.glitch && g.glitchPulse > 0) {
        for (let i = 0; i < 8; i++) { const y = U.rand(0, H), h = U.rand(4, 24); ctx.drawImage(this.canvas, 0, y, W, h, U.rand(-20, 20), y, W, h); }
        ctx.fillStyle = `rgba(255,47,214,${g.glitchPulse * 0.15})`; ctx.fillRect(0, 0, W, H);
      }
    }
  }

  S.View.WorldRenderer = WorldRenderer;
  S.View.WorldRenderer.drawTiles = drawTiles;
  S.View.WorldRenderer.drawPlayer = drawPlayer;
})(window.SGM);

export {};
