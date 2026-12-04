/* 界面与流程：挖矿外框（照美术定稿 screen_05 的 HUD）+ 战斗小窗（照 screen_06）。逻辑见 core.js，数值见 config.js。 */
(function () {
  const DM = window.DM, CFG = DM.CONFIG;
  const $ = (s, r) => (r || document).querySelector(s);
  const qs = new URLSearchParams(location.search);
  const SPEED = parseFloat(qs.get('speed')) || 1;
  const SEED = qs.has('seed') ? parseInt(qs.get('seed'), 10) : (Date.now() & 0x7fffffff);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms / SPEED));
  const T = CFG.battle.timing;
  const fmt1 = (n) => (n / 1000).toFixed(1);

  /* ---------- 等比缩放 ---------- */
  const stage = $('#stage');
  function fit() {
    const s = Math.min(window.innerWidth / CFG.stage.w, window.innerHeight / CFG.stage.h);
    stage.style.transform = `translate(${-CFG.stage.w * s / 2}px, ${-CFG.stage.h * s / 2}px) scale(${s})`;
  }
  window.addEventListener('resize', fit); fit();

  /* ---------- 小图标 ---------- */
  const IMG = { red: 'img2/icon_red.png', blue: 'img2/icon_blue.png', pick: 'img2/icon_pickaxe.png', bomb: 'img2/icon_bomb.png', drill: 'img2/icon_drill.png', energy: 'img2/icon_energy.png' };
  const ONIGIRI = `<svg class="ricon" viewBox="0 0 64 64"><path d="M32 7 C38 8 56 44 55 51 C54 57 46 58 32 58 C18 58 10 57 9 51 C8 44 26 8 32 7Z" fill="#faf7f0" stroke="#2b2622" stroke-width="3" stroke-linejoin="round"/><path d="M20 40 H44 L47 54 Q32 58 17 54Z" fill="#3b3733" stroke="#2b2622" stroke-width="2"/><g fill="#2b2622"><circle cx="30" cy="26" r="1.4"/><circle cx="36" cy="31" r="1.4"/><circle cx="27" cy="33" r="1.4"/></g></svg>`;
  const ICON_ATK = `<svg viewBox="0 0 40 40" fill="none" stroke="#fbf3e6" stroke-width="3.4" stroke-linecap="round"><path d="M10 6 L20 34"/><path d="M18 5 L27 34"/><path d="M26 6 L33 33"/></svg>`;
  const ICON_SKILL = `<svg viewBox="0 0 40 40" fill="none" stroke="#fbf3e6" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 4 L24 15 L35 16 L26 23 L29 34 L20 28 L11 34 L14 23 L5 16 L16 15Z"/></svg>`;
  const ICON_SWAP = `<svg viewBox="0 0 40 40" fill="none" stroke="#2b2622" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14 H31 M25 7 L32 14 L25 21"/><path d="M34 27 H9 M15 20 L8 27 L15 34"/></svg>`;
  const ICON_RUN = `<svg viewBox="0 0 40 40" fill="none" stroke="#2b2622" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="25" cy="8" r="3.4"/><path d="M22 14 L16 20 L22 25 L20 34 M16 20 L9 20 M22 14 L30 18 L34 14 M22 25 L30 30"/></svg>`;
  const TBD = '<span class="tbd">待定</span>';

  /* ---------- 游戏状态 ---------- */
  const G = {
    rng: null, team: [], reserve: [], lead: 0, cards: 0, red: 0, blue: 0, dur: 0, bombs: 3, drills: 1, maxDepth: 0,
    grid: [], busy: false, ended: false, history: [], battle: null, cur: null, kills: 0, recruited: 0,
    timerOn: CFG.timer.show,
  };

  function newGame() {
    G.rng = DM.makeRng(SEED + (G.runs = (G.runs || 0) + 1) * 7919);
    G.team = CFG.startTeam.map((id) => DM.makeUnit(CFG, id, 'partner'));
    G.reserve = []; G.lead = 0; G.cards = CFG.recruit.startCards;
    G.red = 0; G.blue = 0; G.dur = CFG.mine.durabilityMax; G.ended = false; G.busy = false; G.maxDepth = 0;
    G.kills = 0; G.recruited = 0;
    buildGrid(); renderMine();
    $('#over').classList.add('hidden'); $('#panel').classList.add('hidden');
  }

  function buildGrid() {
    const M = CFG.mine, rng = G.rng;
    G.grid = [];
    for (let r = 0; r < M.rows; r++) {
      const row = [];
      for (let c = 0; c < M.cols; c++) {
        const x = rng(); let content = 'empty', monster = null;
        if (x < M.monsterRate) { content = 'monster'; monster = CFG.enemyPool[Math.floor(rng() * CFG.enemyPool.length)]; }
        else if (x < M.monsterRate + M.redRate) content = 'red';
        else if (x < M.monsterRate + M.redRate + M.blueRate) content = 'blue';
        row.push({ r, c, content, monster, state: 'dirt', revealed: r === 0, v: rng() < 0.5 ? 'a' : 'b' });
      }
      G.grid.push(row);
    }
    let placed = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < M.cols; c++) if (G.grid[r][c].content === 'monster') placed++;
    while (placed < M.guaranteeEarlyMonsters) {
      const t = G.grid[1 + Math.floor(rng() * 2)][Math.floor(rng() * M.cols)];
      if (t.content !== 'monster') { t.content = 'monster'; t.monster = CFG.enemyPool[Math.floor(rng() * CFG.enemyPool.length)]; placed++; }
    }
  }
  const nbrs = (r, c) => [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < CFG.mine.rows && b < CFG.mine.cols);
  const reachable = (r, c) => r === 0 || nbrs(r, c).some(([a, b]) => G.grid[a][b].state === 'open');

  /* ---------- 挖矿界面 ---------- */
  function renderMine() {
    const M = CFG.mine;
    const el = $('#mine');
    const dpct = Math.max(0, G.dur / M.durabilityMax);
    el.innerHTML = `
      <div id="hud">
        <div id="avatar" title="伙伴与调试面板"><i></i></div>
        <img class="pick" src="${IMG.pick}">
        <div class="dbar"><i class="${dpct < .3 ? 'low' : ''}" style="width:${dpct * 100}%"></i></div>
        <div id="dnum">${Math.max(0, G.dur)}/${M.durabilityMax}</div>
        <button id="retreat" class="btn9 nine-cream" style="font-size:26px">撤退</button>
      </div>
      <div id="grid" style="top:${M.gridTop}px"></div>
      <div id="bottomhud">
        <div class="ore" style="top:20px"><img src="${IMG.red}"><span>×${G.red}</span></div>
        <div class="ore" style="top:76px"><img src="${IMG.blue}"><span>×${G.blue}</span></div>
        <div class="depth">深度<br>${G.maxDepth}/${M.rows}m<div class="dtrack"><i style="width:${G.maxDepth / M.rows * 100}%"></i></div></div>
        <button class="itembtn" id="i-bomb" style="left:448px"><small>未接入</small><img src="${IMG.bomb}"><b>×${G.bombs}</b></button>
        <button class="itembtn" id="i-drill" style="left:546px"><small>未接入</small><img src="${IMG.drill}"><b>×${G.drills}</b></button>
        <button class="itembtn" id="i-rice" style="left:350px;width:92px"><small>饭团卡</small><span style="position:absolute;left:12px;top:14px;width:52px;height:52px">${ONIGIRI.replace('class="ricon"', 'style="width:52px;height:52px"')}</span><b>×${G.cards}</b></button>
      </div>`;
    const grid = $('#grid', el);
    for (const row of G.grid) for (const t of row) grid.appendChild(tileEl(t));
    $('#avatar', el).onclick = openPanel;
    $('#retreat', el).onclick = () => retreat();
    $('#i-bomb', el).onclick = $('#i-drill', el).onclick = () => toast('炸弹、钻头：本原型只验证战斗，没接入');
    $('#i-rice', el).onclick = () => toast(`饭团卡 ×${G.cards}：战斗里用来收服`);
  }
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function tileEl(t) {
    const d = document.createElement('div');
    d.className = 'tile ' + t.state + (t.state === 'dirt' && !reachable(t.r, t.c) ? ' far' : '');
    d.id = `tile-${t.r}-${t.c}`;
    const bg = t.state === 'open' ? 'img2/tile_tunnel.jpg' : (t.v === 'a' ? 'img2/tile_soil_a.jpg' : 'img2/tile_soil_b.jpg');
    let inner = `<div class="face" style="background-image:url('${bg}')"></div>`;
    const showContent = t.state === 'open' ? (t.monster ? 'monster' : null) : (t.revealed ? t.content : null);
    if (showContent === 'red') inner += `<div class="ghost"><img src="${IMG.red}"></div>`;
    else if (showContent === 'blue') inner += `<div class="ghost"><img src="${IMG.blue}"></div>`;
    else if (showContent === 'monster' && t.monster) inner += `<div class="ghost mon"><img src="${CFG.species[t.monster].img}"></div>`;
    d.innerHTML = inner;
    d.onclick = () => dig(t.r, t.c);
    return d;
  }

  function toast(msg) {
    const e = $('#toast'); e.textContent = msg; e.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => e.classList.remove('show'), 1400);
  }

  function dig(r, c) {
    if (G.busy || G.ended) return;
    const t = G.grid[r][c];
    if (t.state === 'open') { if (t.monster) startBattle(t.monster, t); return; }
    if (!reachable(r, c)) { toast('够不着，先把旁边的土挖开'); return; }
    G.dur -= CFG.mine.digCost;
    t.state = 'open'; G.maxDepth = Math.max(G.maxDepth, r + 1);
    for (const [a, b] of nbrs(r, c)) G.grid[a][b].revealed = true;
    let msg = '空的，什么也没有';
    if (t.content === 'red') { G.red++; msg = '挖到红晶 +1'; }
    else if (t.content === 'blue') { G.blue++; msg = '挖到蓝晶 +1'; }
    else if (t.content === 'monster') msg = `挖出了「${CFG.species[t.monster].name}」！`;
    renderMine();
    const e = $(`#tile-${r}-${c}`); if (e) e.classList.add('pop');
    toast(msg);
    if (t.content === 'monster') { G.busy = true; setTimeout(() => { G.busy = false; startBattle(t.monster, t); }, 350 / SPEED); }
    else checkEnd();
  }

  function endScreen(title, lines) {
    G.ended = true;
    const o = $('#over');
    o.innerHTML = `<div class="card"><h2>${title}</h2>${lines}<p>击败 ${G.kills} 只 · 收服 ${G.recruited} 只</p><button class="tbtn" id="again" style="font-size:30px;margin-top:14px">再来一局</button></div>`;
    o.classList.remove('hidden');
    $('#again').onclick = () => newGame();
  }
  function retreat() {
    if (G.busy || G.ended) return;
    endScreen('安全返回', `<p>主动撤退，收获全部带走（建议，待定）</p><p>红晶 ${G.red} · 蓝晶 ${G.blue}</p>`);
  }
  function checkEnd() {
    if (G.ended) return;
    const left = G.grid.flat().some((t) => t.state === 'dirt');
    if (G.dur <= 0) {
      const half = (n) => Math.floor(n / 2);
      endScreen('镐子用坏了', `<p>只能带回一半收获 ${TBD}</p><p>红晶 ${half(G.red)}（共 ${G.red}）· 蓝晶 ${half(G.blue)}（共 ${G.blue}）</p>`);
    } else if (!left) endScreen('这块矿挖空了', `<p>红晶 ${G.red} · 蓝晶 ${G.blue}</p>`);
  }

  /* ---------- 伙伴 / 调试面板（点左上角头像） ---------- */
  function openPanel() {
    if (G.busy || G.battle) return;
    const P = $('#panel'); P.classList.remove('hidden');
    const avg = G.history.length ? (G.history.reduce((a, h) => a + h.secs, 0) / G.history.length).toFixed(1) : null;
    const hist = G.history.slice(-3).reverse().map((h) => `${h.enemy} ${h.resultText}，${h.turns} 回合，${h.secs.toFixed(1)} 秒，${h.inRange ? '达标' : '未达标'}`).join('<br>');
    P.innerHTML = `<div class="card"><h3><span>伙伴（点一下让它出战）</span><button class="tbtn" id="p-close">关闭</button></h3><div id="plist"></div>
      <div class="tools"><button class="tbtn" id="t-timer">计时器：${G.timerOn ? '开' : '关'}</button><button class="tbtn" id="t-spawn">立刻来一只怪</button><button class="tbtn" id="t-reset">重开</button></div>
      <div id="hist">${hist ? '最近战斗：<br>' + hist + (avg ? `<br>平均 ${avg} 秒（目标 ${CFG.timer.targetMin}–${CFG.timer.targetMax} 秒）` : '') : '战斗计时会记在这里（目标 ' + CFG.timer.targetMin + '–' + CFG.timer.targetMax + ' 秒）'}${G.reserve.length ? `<br>后备营 ${G.reserve.length} 只（队伍满员，规则待定）` : ''}</div></div>`;
    const list = $('#plist', P);
    for (let i = 0; i < CFG.recruit.maxTeam; i++) {
      const u = G.team[i]; const d = document.createElement('div');
      if (!u) { d.className = 'pcard card empty'; d.textContent = '空位 · 收服补上'; }
      else {
        d.className = 'pcard card' + (i === G.lead ? ' lead' : '');
        d.innerHTML = `<img src="${u.back}"><div style="flex:1"><div class="nm">${u.name} <em style="font-style:normal;font-size:18px;color:var(--ink2)">Lv${u.lv}</em></div><div class="hpbar"><i style="width:${u.hp / u.maxHp * 100}%"></i></div><div style="font-size:16px;color:var(--ink2)">${u.hp}/${u.maxHp}${i === G.lead ? ' · 出战' : ''}</div></div>`;
        d.onclick = () => { G.lead = i; openPanel(); };
      }
      list.appendChild(d);
    }
    $('#p-close', P).onclick = () => P.classList.add('hidden');
    $('#t-timer', P).onclick = () => { G.timerOn = !G.timerOn; openPanel(); };
    $('#t-spawn', P).onclick = () => { P.classList.add('hidden'); if (!G.busy && !G.ended) startBattle(CFG.enemyPool[Math.floor(G.rng() * CFG.enemyPool.length)], null); };
    $('#t-reset', P).onclick = () => newGame();
  }

  /* ---------- 战斗小窗 ---------- */
  let timerH = null;
  function startBattle(enemyId, tile) {
    G.busy = true; G.cur = tile; $('#panel').classList.add('hidden');
    const alive = G.team.findIndex((u, i) => u.hp > 0 && i === G.lead);
    if (alive < 0) G.lead = Math.max(0, G.team.findIndex((u) => u.hp > 0));
    const b = G.battle = DM.createBattle(CFG, G.team, G.lead, enemyId, G.rng, G.cards);
    b.t0 = performance.now(); b.t1 = null; b.locked = true;
    const B = $('#battle'); B.classList.remove('hidden');
    const e = b.enemy, me = b.team[b.active], tr = CFG.trainer;
    B.innerHTML = `
      <div id="bcard" class="card">
        <div id="btimer"></div>
        <div id="stagebg"></div>
        <img class="plat" src="img2/platform.png" style="left:272px;top:206px">
        <img class="plat" src="img2/platform.png" style="left:6px;top:456px;width:324px">
        <div id="espr" class="spr enter" style="left:300px;top:30px;width:270px;height:252px"><img src="${e.img}"></div>
        <div id="mole" class="spr" style="left:6px;top:222px;width:150px;height:180px;z-index:2"><img src="${tr.img}"></div>
        <div id="pspr" class="spr" style="left:56px;top:312px;width:226px;height:226px;z-index:3"></div>
        <div id="eplate" class="plate nine-plate" style="left:22px;top:22px;width:300px;height:122px"></div>
        <div id="pplate" class="plate nine-plate" style="left:330px;top:398px;width:274px;height:154px"></div>
        <div id="bstrip" class="nine-strip"></div>
        <button id="a-recruit" class="btn9 nine-cream"></button>
        <button id="a-attack" class="btn9 abtn red nine-red" style="left:37px;top:696px;width:264px;height:84px"><span class="ic">${ICON_ATK}</span><span class="t"><span>普攻</span><small></small></span></button>
        <button id="a-skill" class="btn9 abtn orange nine-orange" style="left:317px;top:696px;width:264px;height:84px"><span class="ic">${ICON_SKILL}</span><span class="t"><span>技能</span><small></small></span></button>
        <button id="a-swap" class="btn9 abtn nine-cream" style="left:37px;top:788px;width:264px;height:80px"><span class="ic">${ICON_SWAP}</span><span class="t"><span>换伙伴</span><small></small></span></button>
        <button id="a-escape" class="btn9 abtn nine-cream" style="left:317px;top:788px;width:264px;height:80px"><span class="ic">${ICON_RUN}</span><span class="t"><span>逃跑${CFG.escape.pending ? TBD : ''}</span><small></small></span></button>
      </div>`;
    $('#a-attack').onclick = () => doAct('attack');
    $('#a-skill').onclick = () => doAct('skill');
    $('#a-swap').onclick = () => openSwap(false);
    $('#a-recruit').onclick = () => doAct('recruit');
    $('#a-escape').onclick = () => doAct('escape');
    renderBattle();
    setLog(`${e.name}出现了！`);
    clearInterval(timerH); timerH = setInterval(tickTimer, 100); tickTimer();
    $('#btimer').onclick = () => { G.timerOn = !G.timerOn; tickTimer(); };
    sleep(T.intro).then(() => { b.locked = false; renderBattle(); setLog('要怎么办？'); });
  }

  function tickTimer() {
    const b = G.battle; const el = $('#btimer'); if (!b || !el) return;
    const ms = (b.t1 || performance.now()) - b.t0;
    el.classList.toggle('off', !G.timerOn);
    el.textContent = G.timerOn ? `计时 ${fmt1(ms)} 秒 · 第 ${b.turn} 回合` : '计时器：关（点此打开）';
  }

  const hpBar = (u) => `<div class="hpbar"><i style="width:${Math.max(0, u.hp / u.maxHp) * 100}%"></i></div>`;
  const energyHtml = (b) => `<div class="energy">${Array.from({ length: CFG.battle.energyMax }, (_, i) => `<img src="${IMG.energy}" class="${i < b.energy ? '' : 'off'}">`).join('')}</div>`;

  function renderBattle() {
    const b = G.battle; if (!b) return;
    const e = b.enemy, me = b.team[b.active];
    $('#eplate').innerHTML = `<div class="row1"><span>${e.name}</span><em>Lv${e.lv}</em></div>${hpBar(e)}
      <div class="sub"><span>${e.hp}/${e.maxHp}</span><span class="chip ${b.intent === 'heavy' ? 'bad' : ''}" style="height:22px;font-size:15px;padding:0 6px">下一击：${b.intent === 'heavy' ? `强击「${e.skill}」` : '普通'}</span></div>`;
    $('#pplate').innerHTML = `<div class="row1"><span>${me.name}</span><em>Lv${me.lv}</em></div>${hpBar(me)}
      <div class="sub"><span>${me.hp}/${me.maxHp}</span><span>能量 ${b.energy}/${CFG.battle.energyMax}</span></div>${energyHtml(b)}`;
    const ps = $('#pspr');
    if (ps.dataset.id !== me.id) { ps.dataset.id = me.id; ps.innerHTML = `<img src="${me.back}">`; if (ps.dataset.init) { ps.classList.remove('enter'); void ps.offsetWidth; ps.classList.add('enter'); } ps.dataset.init = 1; }
    const off = b.over || b.locked || b.needSwap;
    const A = (id) => $('#' + id);
    A('a-attack').disabled = off;
    A('a-attack').querySelector('small').textContent = `伤害约 ${me.atk}`;
    A('a-skill').disabled = off || !b.canSkill();
    A('a-skill').querySelector('small').textContent = b.canSkill() ? `「${me.skill}」约 ${Math.round(me.atk * CFG.battle.skillMult)}` : `能量 ${b.energy}/${CFG.battle.skillCost}`;
    A('a-swap').disabled = off || b.team.filter((u, i) => i !== b.active && u.hp > 0).length === 0;
    A('a-swap').querySelector('small').textContent = '占一回合';
    A('a-escape').disabled = off;
    A('a-escape').querySelector('small').textContent = `必定成功 · 耐久 -${CFG.escape.durabilityLoss}`;
    const rc = A('a-recruit'); rc.disabled = off || b.cards <= 0;
    rc.innerHTML = `<span>${ONIGIRI}饭团${CFG.recruit.pending ? TBD : ''}</span><small>×${b.cards} · 成功率 ${Math.round(DM.recruitChance(CFG, e) * 100)}%</small>`;
    tickTimer();
  }

  function setLog(t) { const l = $('#bstrip'); if (l) l.innerHTML = t; }

  async function doAct(kind, arg) {
    const b = G.battle; if (!b || b.locked || b.over) return;
    b.locked = true; renderBattle();
    const ev = b.act(kind, arg);
    if (!ev.length) { b.locked = false; renderBattle(); return; }
    await play(ev);
    afterPlay();
  }

  function afterPlay() {
    const b = G.battle;
    if (b.over) return finish();
    if (b.needSwap) { openSwap(true); return; }
    b.locked = false; renderBattle();
  }

  function floatAt(x, y, html, cls) {
    const f = document.createElement('div'); f.className = 'fl ' + (cls || ''); f.innerHTML = html;
    f.style.left = x - 80 + 'px'; f.style.top = y + 'px'; f.style.width = '160px';
    $('#bcard').appendChild(f); setTimeout(() => f.remove(), 1200);
  }
  const anim = (el, cls, ms) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); return sleep(ms); };

  async function play(events) {
    const b = G.battle, es = $('#espr'), ps = $('#pspr');
    for (const e of events) {
      if (e.t === 'hit') {
        const toEnemy = e.side === 'enemy';
        setLog(`${e.actor}使出「${e.name}」！`);
        const atk = toEnemy ? ps : es, tgt = toEnemy ? es : ps;
        anim(atk, toEnemy ? 'lunge-p' : 'lunge-e', 0);
        await sleep(T.playerAct * 0.45);
        anim(tgt, 'shake', 0);
        floatAt(toEnemy ? 435 : 165, toEnemy ? 110 : 360, `-${e.dmg}`, toEnemy ? '' : 'bad');
        const plate = toEnemy ? $('#eplate') : $('#pplate');
        const fill = plate.querySelector('.hpbar > i'); fill.style.width = Math.max(0, e.hp / e.maxHp) * 100 + '%';
        const sub = plate.querySelector('.sub span'); if (sub) sub.textContent = `${e.hp}/${e.maxHp}`;
        await sleep((toEnemy ? T.playerAct : T.enemyAct) * 0.55 + T.gap);
      } else if (e.t === 'ko') {
        const s = e.side === 'enemy' ? es : ps;
        s.classList.add('ko'); setLog(`${e.name}倒下了！`);
        await sleep(T.ko);
        if (e.side === 'player') s.classList.remove('ko');
      } else if (e.t === 'swap') {
        setLog(e.free ? `换上了「${e.name}」！` : `换上了「${e.name}」！（占了一回合）`);
        renderBattle();
        await sleep(T.playerAct + T.gap);
      } else if (e.t === 'recruit') {
        setLog(`扔出饭团卡！成功率 ${Math.round(e.chance * 100)}%`);
        await throwRice(e.ok);
      } else if (e.t === 'escape') {
        setLog(e.ok ? '逃跑成功！' : '没跑掉！');
        await sleep(T.playerAct);
      } else if (e.t === 'end') {
        b.t1 = performance.now(); tickTimer();
      }
      const en = $('#pplate .energy'); if (en) en.outerHTML = energyHtml(b);
    }
  }

  async function throwRice(ok) {
    const card = $('#bcard'), es = $('#espr');
    const d = document.createElement('div'); d.id = 'throw'; d.innerHTML = ONIGIRI;
    d.style.left = '150px'; d.style.top = '400px'; d.style.transition = `transform ${0.45 / SPEED}s ease-in`;
    card.appendChild(d); void d.offsetWidth;
    d.style.transform = 'translate(290px,-290px) rotate(540deg) scale(1.2)';
    await sleep(500); d.remove();
    for (let i = 0; i < 3; i++) { anim(es, 'shake', 0); await sleep(T.recruitShake); }
    if (ok) { es.firstElementChild.style.cssText = `transition:all ${0.5 / SPEED}s;transform:scale(.2);opacity:0`; setLog('收服成功！'); await sleep(550); }
    else { setLog('挣脱了！饭团卡用掉了…'); await sleep(350); }
  }

  /* 换伙伴 */
  function openSwap(forced) {
    const b = G.battle; if (b.locked && !forced) return;
    const card = $('#bcard');
    const sw = document.createElement('div'); sw.id = 'swap';
    sw.innerHTML = `<h3>${forced ? `${b.team[b.active].name}倒下了，换谁上场？（不占回合）` : '换谁上场？（占一回合，对面会出手）'}</h3><div class="list"></div>`;
    const list = $('.list', sw);
    b.team.forEach((u, i) => {
      const d = document.createElement('div');
      d.className = 'sp card' + (u.hp <= 0 ? ' dead' : '') + (i === b.active && !forced ? ' cur' : '');
      d.innerHTML = `<img src="${u.back}"><div>${u.name}</div>${hpBar(u)}<div style="font-size:16px;color:var(--ink2)">${u.hp <= 0 ? '倒下了' : `${u.hp}/${u.maxHp}`}</div>`;
      if (u.hp > 0 && !(i === b.active && !forced)) d.onclick = () => { sw.remove(); b.locked = false; doAct('swap', i); };
      list.appendChild(d);
    });
    if (!forced) {
      const c = document.createElement('button'); c.className = 'btn9 cancel nine-cream'; c.textContent = '取消'; c.onclick = () => sw.remove(); sw.appendChild(c);
    }
    card.appendChild(sw);
    if (forced) b.locked = true;
  }

  /* 战斗结束 */
  async function finish() {
    const b = G.battle, R = b.result, cfg = CFG;
    const secs = ((b.t1 || performance.now()) - b.t0) / 1000;
    clearInterval(timerH); tickTimer();
    await sleep(T.end);
    const inRange = secs >= cfg.timer.targetMin && secs <= cfg.timer.targetMax;
    const rec = { enemy: b.enemy.name, result: R, resultText: { win: '胜利', recruited: '收服', escaped: '逃跑', defeat: '战败' }[R], turns: b.turn, secs, inRange };
    G.history.push(rec); DM.history = G.history;
    const tile = G.cur;
    G.cards = b.cards;
    G.team.forEach((u) => {
      if (u.hp <= 0) u.hp = Math.max(1, Math.round(u.maxHp * (R === 'defeat' ? cfg.defeat.reviveHpPct : cfg.battle.reviveHpPct)));
      else if (R === 'win') u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * cfg.battle.healAfterWinPct));
    });
    G.lead = b.active;
    const statHtml = G.timerOn ? `<div class="stat ${inRange ? 'ok' : 'bad'}">本场 ${b.turn} 回合 · ${secs.toFixed(1)} 秒　${inRange ? '达标：在' : '未达标：不在'} ${cfg.timer.targetMin}–${cfg.timer.targetMax} 秒目标内</div>` : '';
    const over = document.createElement('div'); over.id = 'bover';
    let html = '';
    if (R === 'win') {
      const rd = (a) => a[0] + Math.floor(G.rng() * (a[1] - a[0] + 1));
      const red = rd(cfg.rewards.red), blue = rd(cfg.rewards.blue), card = G.rng() < cfg.rewards.cardChance ? 1 : 0;
      G.red += red; G.blue += blue; G.cards += card; G.kills++;
      if (tile) tile.monster = null;
      html = `<h2>胜利！</h2><img class="big" src="${b.enemy.img}" style="filter:grayscale(1) opacity(.4)"><ul>
        <li><span>红晶</span><span><img src="${IMG.red}"> ×${red}</span></li>
        <li><span>蓝晶</span><span><img src="${IMG.blue}"> ×${blue}</span></li>
        <li><span>饭团卡</span><span>${card ? '+1' : '没掉落'}</span></li>
        <li><span>伙伴回血</span><span>每只 +${Math.round(cfg.battle.healAfterWinPct * 100)}%</span></li></ul>${statHtml}`;
    } else if (R === 'recruited') {
      const u = DM.makeUnit(cfg, b.enemy.id, 'partner', cfg.recruit.joinHpPct);
      const toTeam = G.team.length < cfg.recruit.maxTeam;
      (toTeam ? G.team : G.reserve).push(u); G.recruited++;
      if (tile) tile.monster = null;
      html = `<h2>收服成功！</h2><img class="big" src="${u.img}"><p style="font-size:30px;margin:6px">「${u.name}」加入了${toTeam ? '队伍' : '后备营'}</p>
        <p style="font-size:22px;color:var(--ink2)">${toTeam ? '以 50% 血量加入，点左上角头像可让它出战' : '队伍已满，进了后备营（满员规则待定）'}</p>${statHtml}`;
    } else if (R === 'defeat') {
      G.dur -= cfg.defeat.durabilityLoss;
      html = `<h2>全员倒下…</h2><p style="font-size:28px">伙伴们半血爬了起来，镐耐久 -${cfg.defeat.durabilityLoss}${TBD}</p><p style="font-size:24px;color:var(--ink2)">怪物还在原地，可以再挖一次。</p>${statHtml}`;
    } else {
      G.dur -= cfg.escape.durabilityLoss;
      html = `<h2>逃跑成功</h2><p style="font-size:28px">镐耐久 -${cfg.escape.durabilityLoss}${TBD}</p><p style="font-size:24px;color:var(--ink2)">怪物还留在格子里，想打随时点它。</p>${statHtml}`;
    }
    html += `<button class="btn9 go nine-red" id="b-continue" style="color:#fbf3e6;text-shadow:0 2px 0 rgba(43,38,34,.5)">继续挖矿</button>`;
    over.innerHTML = html;
    const sw = $('#swap'); if (sw) sw.remove();
    $('#bcard').appendChild(over);
    $('#b-continue').onclick = closeBattle;
  }

  function closeBattle() {
    const R = G.battle.result;
    $('#battle').classList.add('hidden'); $('#battle').innerHTML = '';
    G.battle = null; G.busy = false; G.cur = null;
    renderMine();
    if (R === 'escaped') toast(`逃跑成功，镐耐久 -${CFG.escape.durabilityLoss}`);
    checkEnd();
  }

  DM.game = G;
  DM.startBattle = (id) => startBattle(id, null);
  newGame();
})();
