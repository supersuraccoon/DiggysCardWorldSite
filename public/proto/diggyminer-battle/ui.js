/* 界面与流程：挖矿外框 + 战斗小窗。逻辑见 core.js，数值见 config.js。 */
(function () {
  const DM = window.DM, CFG = DM.CONFIG;
  const $ = (s, r) => (r || document).querySelector(s);
  const qs = new URLSearchParams(location.search);
  const SPEED = parseFloat(qs.get('speed')) || 1;
  const SEED = qs.has('seed') ? parseInt(qs.get('seed'), 10) : (Date.now() & 0x7fffffff);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms / SPEED));
  const T = CFG.battle.timing;
  const EN = CFG.elements.names;
  const fmt1 = (n) => (n / 1000).toFixed(1);

  /* ---------- 等比缩放 ---------- */
  const stage = $('#stage');
  function fit() {
    const s = Math.min(window.innerWidth / CFG.stage.w, window.innerHeight / CFG.stage.h);
    stage.style.transform = `scale(${s}) translate(-50%,-50%)`;
    stage.style.transformOrigin = '0 0';
    stage.style.left = '50%'; stage.style.top = '50%';
    // translate 以缩放前像素计，需要用中心定位
    stage.style.transform = `translate(${-CFG.stage.w * s / 2}px, ${-CFG.stage.h * s / 2}px) scale(${s})`;
  }
  window.addEventListener('resize', fit); fit();

  /* ---------- 小图标（手绘感 SVG） ---------- */
  const gem = (c) => `<svg viewBox="0 0 90 90"><g fill="${c}" stroke="#222" stroke-width="2.4" stroke-linejoin="round"><polygon points="30,20 41,33 37,54 23,54 19,33"/><polygon points="60,32 71,45 67,66 53,66 49,45"/><polygon points="42,54 50,62 46,76 35,76 33,62"/></g><g stroke="#222" stroke-width="1.2" fill="none" stroke-linecap="round"><path d="M30,20 L30,54 M60,32 L60,66 M42,54 L42,76"/></g></svg>`;
  const RED = '#c9857b', BLUE = '#8ba6bd';
  const ONIGIRI = `<svg viewBox="0 0 64 64"><path d="M32 7 C38 8 56 44 55 51 C54 57 46 58 32 58 C18 58 10 57 9 51 C8 44 26 8 32 7Z" fill="#fbfaf6" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/><path d="M20 40 H44 L47 54 Q32 58 17 54Z" fill="#3b3b3b" stroke="#222" stroke-width="2"/><g fill="#222"><circle cx="30" cy="26" r="1.3"/><circle cx="36" cy="31" r="1.3"/><circle cx="27" cy="33" r="1.3"/></g></svg>`;
  const chip = (el, extra) => `<span class="chip ${el} ${extra || ''}">${EN[el]}</span>`;
  const TBD = '<span class="tbd">待定</span>';

  /* ---------- 游戏状态 ---------- */
  const G = {
    rng: null, team: [], reserve: [], lead: 0, cards: 0, red: 0, blue: 0, dur: 0,
    grid: [], busy: false, ended: false, history: [], battle: null, cur: null, kills: 0, recruited: 0,
    timerOn: CFG.timer.show,
  };

  function newGame() {
    G.rng = DM.makeRng(SEED + (G.runs = (G.runs || 0) + 1) * 7919);
    G.team = CFG.startTeam.map((id) => DM.makeUnit(CFG, id, 'partner'));
    G.reserve = []; G.lead = 0; G.cards = CFG.recruit.startCards;
    G.red = 0; G.blue = 0; G.dur = CFG.mine.durabilityMax; G.ended = false; G.busy = false;
    G.kills = 0; G.recruited = 0;
    buildGrid(); renderMine();
    $('#over').classList.add('hidden');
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
        row.push({ r, c, content, monster, state: 'dirt', revealed: r === 0, rot: Math.floor(rng() * 90) + 20 });
      }
      G.grid.push(row);
    }
    // 前 3 行保证有怪，开局很快能验到战斗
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
    const M = CFG.mine, sp = CFG.species;
    const el = $('#mine');
    const dpct = Math.max(0, G.dur / M.durabilityMax);
    const hist = G.history.slice(-3).reverse().map((h) => `${h.enemy} ${h.resultText}，${h.turns} 回合，${h.secs.toFixed(1)} 秒，${h.inRange ? '达标' : '未达标'}`).join('<br>');
    const avg = G.history.length ? (G.history.reduce((a, h) => a + h.secs, 0) / G.history.length).toFixed(1) : null;
    el.innerHTML = `
      <div id="hud" class="card paper" style="border-radius:0;border-width:0 0 2px 0">
        <div class="title"><span>DiggyMiner · 战斗原型</span><small>占位数值 · 土>水>火>土</small></div>
        <div class="hudrow"><span style="font-size:22px">镐耐久</span>
          <div class="bar"><i class="${dpct < .3 ? 'low' : ''}" style="width:${dpct * 100}%"></i><b>${Math.max(0, G.dur)} / ${M.durabilityMax}</b></div></div>
        <div class="hudrow" style="margin-top:6px">
          <span class="res">${gem(RED)}${G.red}</span><span class="res">${gem(BLUE)}${G.blue}</span>
          <span class="res"><span style="width:32px;height:32px;display:inline-block">${ONIGIRI}</span>饭团卡 ×${G.cards}</span>
          <span style="flex:1"></span><span style="font-size:20px;color:var(--ink2)">击败 ${G.kills} · 收服 ${G.recruited}</span></div>
      </div>
      <div id="grid" style="top:${M.gridTop}px"></div>
      <div id="bottom" style="top:${M.gridTop + M.rows * M.tile + 10}px">
        <div id="team"></div>
        <div id="hint">点土块挖开（相邻已挖开的格子才够得着）。挖出怪物会开战。</div>
        <div id="tools">
          <button class="btn sm" id="t-timer">计时器：${G.timerOn ? '开' : '关'}</button>
          <button class="btn sm" id="t-spawn">立刻来一只怪</button>
          <button class="btn sm" id="t-reset">重开</button>
        </div>
        <div id="hist">${hist ? '最近战斗：<br>' + hist + (avg ? `<br>平均 ${avg} 秒（目标 ${CFG.timer.targetMin}–${CFG.timer.targetMax} 秒）` : '') : '战斗计时会记在这里（目标 ' + CFG.timer.targetMin + '–' + CFG.timer.targetMax + ' 秒）'}</div>
      </div>`;
    // 格子
    const grid = $('#grid', el);
    for (const row of G.grid) for (const t of row) grid.appendChild(tileEl(t));
    // 队伍
    const team = $('#team', el);
    for (let i = 0; i < CFG.recruit.maxTeam; i++) {
      const u = G.team[i];
      const d = document.createElement('div');
      if (!u) { d.className = 'pcard card empty'; d.textContent = '空位 · 收服补上'; }
      else {
        d.className = 'pcard card' + (i === G.lead ? ' lead' : '');
        d.innerHTML = `<img src="${u.img}"><div style="flex:1;min-width:0"><div class="nm">${u.name} ${chip(u.el)}</div><div class="bar"><i style="width:${u.hp / u.maxHp * 100}%"></i></div><div style="font-size:16px;color:var(--ink2)">${u.hp}/${u.maxHp}${i === G.lead ? ' · 出战' : ''}</div></div>`;
        d.onclick = () => { G.lead = i; renderMine(); toast(`${u.name} 出战`); };
      }
      team.appendChild(d);
    }
    if (G.reserve.length) $('#hint', el).textContent = `后备营 ${G.reserve.length} 只（队伍满员，满员规则待定）`;
    $('#t-timer', el).onclick = () => { G.timerOn = !G.timerOn; renderMine(); };
    $('#t-spawn', el).onclick = () => { if (!G.busy && !G.ended) startBattle(CFG.enemyPool[Math.floor(G.rng() * CFG.enemyPool.length)], null); };
    $('#t-reset', el).onclick = () => newGame();
  }

  function tileEl(t) {
    const d = document.createElement('div');
    d.className = 'tile ' + t.state + (t.state === 'dirt' && !reachable(t.r, t.c) ? ' far' : '');
    d.id = `tile-${t.r}-${t.c}`;
    let inner = `<div class="face" style="--rot:${t.rot}deg"></div>`;
    const showContent = t.state === 'open' ? (t.monster ? 'monster' : null) : (t.revealed ? t.content : null);
    if (showContent === 'red') inner += `<div class="ghost">${gem(RED)}</div>`;
    else if (showContent === 'blue') inner += `<div class="ghost">${gem(BLUE)}</div>`;
    else if (showContent === 'monster' && t.monster) {
      const s = CFG.species[t.monster];
      inner += `<div class="ghost mon"><img src="${s.img}"></div>${chip(s.el, 'elchip').replace('class="chip', 'style="z-index:3" class="chip')}`;
    }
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
    t.state = 'open';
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

  function checkEnd() {
    if (G.ended) return;
    const left = G.grid.flat().some((t) => t.state === 'dirt');
    if (G.dur <= 0 || !left) {
      G.ended = true;
      const half = (n) => Math.floor(n / 2);
      const o = $('#over');
      o.innerHTML = `<div class="card"><h2>${G.dur <= 0 ? '镐子用坏了' : '这块矿挖空了'}</h2>
        ${G.dur <= 0 ? `<p>只能带回一半收获 ${TBD}</p><p>红晶 ${half(G.red)}（共 ${G.red}）· 蓝晶 ${half(G.blue)}（共 ${G.blue}）</p>` : `<p>红晶 ${G.red} · 蓝晶 ${G.blue}</p>`}
        <p>击败 ${G.kills} 只 · 收服 ${G.recruited} 只</p><button class="btn" id="again" style="font-size:30px;margin-top:14px">再来一局</button></div>`;
      o.classList.remove('hidden');
      $('#again').onclick = () => newGame();
    }
  }

  /* ---------- 战斗小窗 ---------- */
  let timerH = null;
  function startBattle(enemyId, tile) {
    G.busy = true; G.cur = tile;
    const alive = G.team.findIndex((u, i) => u.hp > 0 && i === G.lead);
    if (alive < 0) G.lead = Math.max(0, G.team.findIndex((u) => u.hp > 0));
    const b = G.battle = DM.createBattle(CFG, G.team, G.lead, enemyId, G.rng, G.cards);
    b.t0 = performance.now(); b.t1 = null; b.locked = true;
    const B = $('#battle'); B.classList.remove('hidden');
    const e = b.enemy;
    B.innerHTML = `
      <div id="bcard" class="card">
        <div id="bhead"><span>挖出怪物了！</span><div id="btimer"></div></div>
        <div id="espr" class="spr enter" style="left:380px;top:74px;width:250px;height:250px"><img src="${e.img}"></div>
        <div id="eplate" class="plate card" style="left:20px;top:92px"></div>
        <div id="bhint" class="card paper" style="left:20px;right:20px;top:394px;height:44px"></div>
        <div id="pspr" class="spr" style="left:24px;top:446px;width:270px;height:300px"></div>
        <div id="pplate" class="plate card" style="left:330px;top:540px"></div>
        <div id="blog" class="card"></div>
        <div id="bact"></div>
      </div>`;
    buildActions();
    renderBattle();
    setLog(`挖出了「${e.name}」！（${EN[e.el]}属性）`);
    clearInterval(timerH); timerH = setInterval(tickTimer, 100); tickTimer();
    $('#btimer').onclick = () => { G.timerOn = !G.timerOn; tickTimer(); };
    sleep(T.intro).then(() => { b.locked = false; renderBattle(); setLog('选一个操作：普攻、技能、换伙伴、饭团卡、逃跑'); });
  }

  function tickTimer() {
    const b = G.battle; const el = $('#btimer'); if (!b || !el) return;
    const ms = (b.t1 || performance.now()) - b.t0;
    el.classList.toggle('off', !G.timerOn);
    el.textContent = G.timerOn ? `计时 ${fmt1(ms)} 秒 · 第 ${b.turn} 回合` : '计时器：关（点此打开）';
  }

  function hpBar(u) {
    const p = Math.max(0, u.hp / u.maxHp);
    return `<div class="bar"><i class="${p < .3 ? 'low' : ''}" style="width:${p * 100}%"></i><b>${u.hp} / ${u.maxHp}</b></div>`;
  }

  function renderBattle() {
    const b = G.battle; if (!b) return;
    const e = b.enemy, me = b.team[b.active];
    const ep = $('#eplate'), pp = $('#pplate');
    ep.innerHTML = `<div class="row1"><span>${e.name}</span>${chip(e.el)}</div>${hpBar(e)}
      <div class="sub">下一击：<span class="chip ${b.intent === 'heavy' ? 'bad' : ''}" style="height:26px;font-size:18px">${b.intent === 'heavy' ? `强击「${e.skill}」` : '普通攻击'}</span></div>`;
    pp.innerHTML = `<div class="row1"><span>${me.name}</span>${chip(me.el)}</div>${hpBar(me)}
      <div class="sub">能量 <div class="pips">${Array.from({ length: CFG.battle.energyMax }, (_, i) => `<i class="pip ${i < b.energy ? 'on' : ''}"></i>`).join('')}</div></div>`;
    const ps = $('#pspr');
    if (ps.dataset.id !== me.id) { ps.dataset.id = me.id; ps.innerHTML = `<img src="${me.img}">`; if (ps.dataset.init) { ps.classList.remove('enter'); void ps.offsetWidth; ps.classList.add('enter'); } ps.dataset.init = 1; }
    // 克制提示
    const em = DM.elemMult(CFG, me.el, e.el), em2 = DM.elemMult(CFG, e.el, me.el);
    let txt;
    if (em > 1) txt = `${chip(me.el)} 克制 ${chip(e.el)}：我方伤害 <span class="chip good">×${em}</span>`;
    else if (em2 > 1) txt = `${chip(e.el)} 克制 ${chip(me.el)}：我方伤害 <span class="chip bad">×${em}</span>，对方 <span class="chip bad">×${em2}</span>`;
    else txt = `${chip(me.el)} 对 ${chip(e.el)}：没有克制 <span class="chip">×1.0</span>`;
    $('#bhint').innerHTML = txt;
    // 按钮状态
    const off = b.over || b.locked || b.needSwap;
    const A = (id) => $('#' + id);
    if (A('a-attack')) {
      const mult = em;
      A('a-attack').disabled = off;
      A('a-attack').querySelector('small').textContent = `基础 ${me.atk} · 属性 ×${mult}`;
      A('a-skill').disabled = off || !b.canSkill();
      A('a-skill').querySelector('small').textContent = b.canSkill() ? `「${me.skill}」×${CFG.battle.skillMult} · 属性 ×${mult}` : `能量不足 ${b.energy}/${CFG.battle.skillCost}（每 3 回合一次）`;
      A('a-swap').disabled = off || b.team.filter((u, i) => i !== b.active && u.hp > 0).length === 0;
      A('a-recruit').disabled = off || b.cards <= 0;
      A('a-recruit').querySelector('small').innerHTML = `×${b.cards} · 成功率 ${Math.round(DM.recruitChance(CFG, e) * 100)}%`;
      A('a-escape').disabled = off;
    }
    tickTimer();
  }

  function buildActions() {
    const W = 620;
    const act = $('#bact');
    const mk = (id, left, top, w, h, label, sub, cls, tbd) => {
      const bt = document.createElement('button');
      bt.id = id; bt.className = 'btn abtn ' + (cls || '');
      bt.style.cssText = `left:${left}px;top:${top}px;width:${w}px;height:${h}px`;
      bt.innerHTML = `<span>${label}${tbd ? TBD : ''}</span><small>${sub}</small>`;
      act.appendChild(bt); return bt;
    };
    const w2 = (W - 10) / 2, w3 = (W - 20) / 3;
    mk('a-attack', 0, 0, w2, 96, '普攻', '', 'primary').onclick = () => doAct('attack');
    mk('a-skill', w2 + 10, 0, w2, 96, '技能', '').onclick = () => doAct('skill');
    mk('a-swap', 0, 106, w3, 82, '换伙伴', '占一回合').onclick = () => openSwap(false);
    mk('a-recruit', w3 + 10, 106, w3, 82, '饭团卡', '', '', CFG.recruit.pending).onclick = () => doAct('recruit');
    mk('a-escape', (w3 + 10) * 2, 106, w3, 82, '逃跑', `必定成功 · 耐久 -${CFG.escape.durabilityLoss}`, '', CFG.escape.pending).onclick = () => doAct('escape');
    $('#a-swap small').style.fontSize = '17px';
    ['a-recruit', 'a-escape'].forEach((id) => { $('#' + id).style.fontSize = '27px'; $('#' + id + ' small').style.fontSize = '16px'; });
  }

  function setLog(t) { const l = $('#blog'); if (l) l.innerHTML = t; }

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
    if (b.over) { return finish(); }
    if (b.needSwap) { openSwap(true); return; }
    b.locked = false; renderBattle();
  }

  function floatAt(x, y, html, cls) {
    const f = document.createElement('div'); f.className = 'fl ' + (cls || ''); f.innerHTML = html;
    f.style.left = x - 80 + 'px'; f.style.top = y + 'px'; f.style.width = '160px';
    $('#bcard').appendChild(f); setTimeout(() => f.remove(), 1200);
  }
  const emText = (em) => (em > 1 ? `<small>克制 ×${em}</small>` : em < 1 ? `<small>被克制 ×${em}</small>` : '');
  const anim = (el, cls, ms) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); return sleep(ms); };

  async function play(events) {
    const b = G.battle, es = $('#espr'), ps = $('#pspr');
    for (const e of events) {
      if (e.t === 'hit') {
        const toEnemy = e.side === 'enemy';
        setLog(`${e.actor}使出「${e.name}」！${e.em > 1 ? ' 效果拔群！' : e.em < 1 ? ' 效果不佳…' : ''}`);
        const atk = toEnemy ? ps : es, tgt = toEnemy ? es : ps;
        anim(atk, toEnemy ? 'lunge-p' : 'lunge-e', 0);
        await sleep(T.playerAct * 0.45);
        anim(tgt, 'shake', 0);
        const x = toEnemy ? 505 : 160, y = toEnemy ? 140 : 520;
        floatAt(x, y, `-${e.dmg}${emText(e.em)}`, toEnemy ? (e.em > 1 ? 'good' : '') : 'bad');
        // 先把血条往下掉
        const bar = (toEnemy ? $('#eplate') : $('#pplate')).querySelector('.bar');
        const fill = bar.querySelector('i'), txt = bar.querySelector('b');
        const p = Math.max(0, e.hp / e.maxHp);
        fill.style.width = p * 100 + '%'; fill.classList.toggle('low', p < .3); txt.textContent = `${e.hp} / ${e.maxHp}`;
        await sleep((toEnemy ? T.playerAct : T.enemyAct) * 0.55 + T.gap);
      } else if (e.t === 'ko') {
        const s = e.side === 'enemy' ? es : ps;
        s.classList.add('ko'); setLog(`${e.name}倒下了！`);
        await sleep(T.ko);
        if (e.side === 'player') { s.classList.remove('ko'); }
      } else if (e.t === 'swap') {
        setLog(e.free ? `换上了「${e.name}」！` : `换上了「${e.name}」！（占了一回合，对面趁机出手）`);
        renderBattle(); // 更新立绘
        await sleep(T.playerAct + T.gap);
      } else if (e.t === 'recruit') {
        setLog(`扔出饭团卡！成功率 ${Math.round(e.chance * 100)}%（剩余血量越低越容易）`);
        await throwRice(e.ok);
      } else if (e.t === 'escape') {
        setLog(e.ok ? '逃跑成功！' : '没跑掉！');
        await sleep(T.playerAct);
      } else if (e.t === 'end') {
        b.t1 = performance.now(); tickTimer();
      }
      renderBattleSoft();
    }
  }
  function renderBattleSoft() { const b = G.battle; if (!b) return; const pp = $('#pplate'), ep = $('#eplate'); /* 血条已在动画里更新，这里只刷新能量与意图，避免打断过渡 */
    const me = b.team[b.active];
    const pips = pp.querySelector('.pips'); if (pips) pips.innerHTML = Array.from({ length: CFG.battle.energyMax }, (_, i) => `<i class="pip ${i < b.energy ? 'on' : ''}"></i>`).join('');
  }

  async function throwRice(ok) {
    const card = $('#bcard'), es = $('#espr');
    const d = document.createElement('div'); d.id = 'throw'; d.innerHTML = ONIGIRI;
    d.style.left = '150px'; d.style.top = '560px'; d.style.transition = `transform ${0.45 / SPEED}s ease-in`;
    card.appendChild(d); void d.offsetWidth;
    d.style.transform = 'translate(360px,-390px) rotate(540deg) scale(1.2)';
    await sleep(500); d.remove();
    es.firstElementChild.style.transition = `transform ${0.1 / SPEED}s`;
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
      const em = DM.elemMult(CFG, u.el, b.enemy.el), em2 = DM.elemMult(CFG, b.enemy.el, u.el);
      d.innerHTML = `<img src="${u.img}"><div>${u.name} ${chip(u.el)}</div>${hpBar(u)}<div style="font-size:16px;color:var(--ink2)">${u.hp <= 0 ? '倒下了' : em > 1 ? '克制对方 ×' + em : em2 > 1 ? '被对方克制' : '无克制'}</div>`;
      if (u.hp > 0 && !(i === b.active && !forced)) d.onclick = () => { sw.remove(); b.locked = false; doAct('swap', i); };
      list.appendChild(d);
    });
    if (!forced) {
      const c = document.createElement('button'); c.className = 'btn cancel'; c.textContent = '取消'; c.onclick = () => sw.remove(); sw.appendChild(c);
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
    G.history.push(rec); window.DM.history = G.history;
    const tile = G.cur;
    G.cards = b.cards;
    const rewards = [];
    // 战后整理：倒下的站起来；胜利时活着的回血
    const heal = [];
    G.team.forEach((u) => {
      if (u.hp <= 0) u.hp = Math.max(1, Math.round(u.maxHp * (R === 'defeat' ? cfg.defeat.reviveHpPct : cfg.battle.reviveHpPct)));
      else if (R === 'win') { const before = u.hp; u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * cfg.battle.healAfterWinPct)); heal.push(u.hp - before); }
    });
    G.lead = b.active;
    const statHtml = `<div class="stat ${inRange ? 'ok' : 'bad'}">本场 ${b.turn} 回合 · ${secs.toFixed(1)} 秒　${inRange ? '达标：在' : '未达标：不在'} ${cfg.timer.targetMin}–${cfg.timer.targetMax} 秒目标内</div>`;
    const showStat = G.timerOn ? statHtml : '';
    const over = document.createElement('div'); over.id = 'bover';
    let html = '';
    if (R === 'win') {
      const rd = (a) => a[0] + Math.floor(G.rng() * (a[1] - a[0] + 1));
      const red = rd(cfg.rewards.red), blue = rd(cfg.rewards.blue), card = G.rng() < cfg.rewards.cardChance ? 1 : 0;
      G.red += red; G.blue += blue; G.cards += card; G.kills++;
      if (tile) tile.monster = null;
      html = `<h2>胜利！</h2><img class="big" src="${b.enemy.img}" style="filter:grayscale(1) opacity(.45)"><ul>
        <li><span>红晶</span><span>${gem(RED).replace('<svg', '<svg style="width:36px;height:36px;vertical-align:middle"')} ×${red}</span></li>
        <li><span>蓝晶</span><span>${gem(BLUE).replace('<svg', '<svg style="width:36px;height:36px;vertical-align:middle"')} ×${blue}</span></li>
        <li><span>饭团卡</span><span>${card ? '+1' : '没掉落'}</span></li>
        <li><span>伙伴回血</span><span>每只 +${Math.round(cfg.battle.healAfterWinPct * 100)}%</span></li></ul>${showStat}`;
    } else if (R === 'recruited') {
      const u = DM.makeUnit(cfg, b.enemy.id, 'partner', cfg.recruit.joinHpPct);
      const toTeam = G.team.length < cfg.recruit.maxTeam;
      (toTeam ? G.team : G.reserve).push(u); G.recruited++;
      if (tile) tile.monster = null;
      html = `<h2>收服成功！</h2><img class="big" src="${u.img}"><p style="font-size:30px;margin:6px">「${u.name}」${chip(u.el)} 加入了${toTeam ? '队伍' : '后备营'}</p>
        <p style="font-size:22px;color:var(--ink2)">${toTeam ? '以 50% 血量加入，可在挖矿界面点它让它出战' : '队伍已满，进了后备营（满员规则待定）'}</p>${showStat}`;
    } else if (R === 'defeat') {
      G.dur -= cfg.defeat.durabilityLoss;
      html = `<h2>全员倒下…</h2><p style="font-size:28px">伙伴们半血爬了起来，镐耐久 -${cfg.defeat.durabilityLoss}${TBD}</p><p style="font-size:24px;color:var(--ink2)">怪物还在原地，可以再挖一次。</p>${showStat}`;
    } else {
      G.dur -= cfg.escape.durabilityLoss;
      html = `<h2>逃跑成功</h2><p style="font-size:28px">镐耐久 -${cfg.escape.durabilityLoss}${TBD}</p><p style="font-size:24px;color:var(--ink2)">怪物还留在格子里，想打随时点它。</p>${showStat}`;
    }
    html += `<button class="btn" id="b-continue">继续挖矿</button>`;
    over.innerHTML = html;
    const card = $('#bcard'); const sw = $('#swap'); if (sw) sw.remove();
    card.appendChild(over);
    $('#bhead span').textContent = { win: '战斗结束', recruited: '战斗结束', escaped: '战斗结束', defeat: '战斗结束' }[R];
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

  /* 给自动测试脚本用 */
  DM.game = G;
  DM.startBattle = (id) => startBattle(id, null);
  newGame();
})();
