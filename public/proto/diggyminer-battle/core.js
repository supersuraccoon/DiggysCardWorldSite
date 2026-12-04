/* 战斗核心（纯逻辑，无 DOM，node 里也能跑）。UI 在 ui.js。 */
(function (root) {
  const DM = (root.DM = root.DM || {});

  DM.makeRng = function (seed) {
    let a = seed | 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  DM.elemMult = function (cfg, att, def) {
    const E = cfg.elements;
    if (E.beats[att] === def) return E.strong;
    if (E.beats[def] === att) return E.weak;
    return 1;
  };

  DM.makeUnit = function (cfg, id, side, hpPct) {
    const sp = cfg.species[id];
    const t = cfg.template[side === 'enemy' ? 'enemy' : 'partner'];
    const maxHp = t.hp;
    return { id, name: sp.name, el: sp.el, img: sp.img, skill: sp.skill, atk: t.atk, maxHp, hp: Math.max(1, Math.round(maxHp * (hpPct == null ? 1 : hpPct))) };
  };

  DM.recruitChance = function (cfg, enemy) {
    const r = cfg.recruit;
    const ratio = enemy.hp / enemy.maxHp;
    return Math.min(r.maxRate, Math.max(0, r.baseRate + (1 - ratio) * r.slope));
  };

  /* team: 伙伴数组（会被直接修改血量）；返回战斗对象 */
  DM.createBattle = function (cfg, team, activeIdx, enemyId, rng, cards) {
    const B = cfg.battle;
    const b = {
      cfg, team, rng,
      active: activeIdx,
      enemy: DM.makeUnit(cfg, enemyId, 'enemy'),
      turn: 1,
      energy: B.energyStart,
      cards,
      enemyTurns: 0,
      over: false,
      result: null,        // 'win' | 'escaped' | 'recruited' | 'defeat'
      needSwap: false,     // 我方倒下后，等玩家选人（不占回合）
      intent: 'normal',
    };
    b.intent = intentFor(b);

    function intentFor(s) {
      return (s.enemyTurns + 1) % B.enemyHeavyEvery === 0 ? 'heavy' : 'normal';
    }
    function dmgCalc(atk, mult, em) {
      const v = 1 + (rng() * 2 - 1) * B.dmgVariance;
      return Math.max(1, Math.round(atk * mult * em * v));
    }
    function anyAlive() { return team.some((u) => u.hp > 0); }

    function enemyAct(ev) {
      const me = team[b.active];
      const heavy = b.intent === 'heavy';
      const em = DM.elemMult(cfg, b.enemy.el, me.el);
      const dmg = dmgCalc(b.enemy.atk, heavy ? B.enemyHeavyMult : 1, em);
      me.hp = Math.max(0, me.hp - dmg);
      ev.push({ t: 'hit', side: 'player', dmg, em, heavy, name: heavy ? b.enemy.skill : '攻击', actor: b.enemy.name, hp: me.hp, maxHp: me.maxHp });
      b.enemyTurns++;
      if (me.hp <= 0) {
        ev.push({ t: 'ko', side: 'player', name: me.name });
        if (anyAlive()) b.needSwap = true;
        else { b.over = true; b.result = 'defeat'; ev.push({ t: 'end', result: 'defeat' }); }
      }
    }

    function endTurn() {
      b.turn++;
      b.energy = Math.min(B.energyMax, b.energy + B.energyGain);
      b.intent = intentFor(b);
    }

    b.canSkill = () => b.energy >= B.skillCost;

    /* 玩家操作。返回事件数组给 UI 播放。 */
    b.act = function (kind, arg) {
      const ev = [];
      if (b.over || (b.needSwap && kind !== 'swap')) return ev;
      const me = team[b.active];

      if (kind === 'swap' && b.needSwap) {            // 倒下后补位：免费，不占回合
        if (!team[arg] || team[arg].hp <= 0) return ev;
        b.active = arg; b.needSwap = false;
        ev.push({ t: 'swap', name: team[arg].name, free: true });
        return ev;
      }

      if (kind === 'attack' || kind === 'skill') {
        if (kind === 'skill') {
          if (!b.canSkill()) return ev;
          b.energy -= B.skillCost;
        }
        const em = DM.elemMult(cfg, me.el, b.enemy.el);
        const dmg = dmgCalc(me.atk, kind === 'skill' ? B.skillMult : 1, em);
        b.enemy.hp = Math.max(0, b.enemy.hp - dmg);
        ev.push({ t: 'hit', side: 'enemy', dmg, em, skill: kind === 'skill', name: kind === 'skill' ? me.skill : '普攻', actor: me.name, hp: b.enemy.hp, maxHp: b.enemy.maxHp });
        if (b.enemy.hp <= 0) {
          ev.push({ t: 'ko', side: 'enemy', name: b.enemy.name });
          b.over = true; b.result = 'win'; ev.push({ t: 'end', result: 'win' });
          return ev;
        }
      } else if (kind === 'swap') {
        if (arg === b.active || !team[arg] || team[arg].hp <= 0) return ev;
        b.active = arg;
        ev.push({ t: 'swap', name: team[arg].name, free: false });
      } else if (kind === 'recruit') {
        if (b.cards <= 0) return ev;
        b.cards--;
        const chance = DM.recruitChance(cfg, b.enemy);
        const ok = rng() < chance;
        ev.push({ t: 'recruit', chance, ok });
        if (ok) { b.over = true; b.result = 'recruited'; ev.push({ t: 'end', result: 'recruited' }); return ev; }
      } else if (kind === 'escape') {
        const ok = rng() < cfg.escape.successRate;
        ev.push({ t: 'escape', ok });
        if (ok) { b.over = true; b.result = 'escaped'; ev.push({ t: 'end', result: 'escaped' }); return ev; }
      } else return ev;

      enemyAct(ev);
      if (!b.over) endTurn();
      return ev;
    };

    return b;
  };
})(typeof window !== 'undefined' ? window : globalThis);
