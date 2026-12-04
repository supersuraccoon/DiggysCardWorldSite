/* DiggyMiner 战斗网页原型 —— 所有可调数值集中在这里（占位数值，不是正式数值）。
 * 改完刷新页面即可；URL 参数：?seed=整数（固定随机）、?speed=数字（动画倍速，默认 1，自动测试用）。
 * 标 pending:true 的项，界面上会显示「待定」。 */
(function (root) {
  const DM = (root.DM = root.DM || {});
  DM.CONFIG = {
    stage: { w: 720, h: 1280 },

    /* ---------- 挖矿外框 ---------- */
    mine: {
      cols: 8,
      rows: 9,
      tile: 90,
      gridTop: 150,
      durabilityMax: 100,      // 镐耐久上限（系统表占位 100）
      digCost: 1,              // 挖一格扣的耐久（普通土）
      monsterRate: 0.13,       // 每格藏怪物的概率
      redRate: 0.14,           // 红晶概率
      blueRate: 0.07,          // 蓝晶概率
      guaranteeEarlyMonsters: 2, // 前 3 行里保证放几只怪，开局很快能验到战斗
    },

    /* ---------- 三角克制：土 > 水 > 火 > 土 ---------- */
    elements: {
      names: { earth: '土', water: '水', fire: '火' },
      beats: { earth: 'water', water: 'fire', fire: 'earth' }, // key 克制 value
      strong: 1.3,   // 克制倍率
      weak: 0.8,     // 被克制倍率
    },

    /* ---------- 战斗 ---------- */
    battle: {
      energyStart: 1,   // 开战能量
      energyMax: 3,
      energyGain: 1,    // 每回合结束 +1（任何操作都 +1，换人也算）
      skillCost: 3,     // 技能耗能 -> 约每 3 回合放一次（第 3、6、9 回合……）
      skillMult: 2.0,   // 技能倍率（相对普攻）
      dmgVariance: 0.1, // 伤害 ±10% 浮动
      enemyHeavyEvery: 3, // 敌方每 3 回合出一次强击（提前显示意图）
      enemyHeavyMult: 1.6,
      healAfterWinPct: 0.4,   // 胜利后每只活着的伙伴回复最大血量的 40%
      reviveHpPct: 0.3,       // 倒下的伙伴战后以 30% 血量站起来（原型里不做永久阵亡）
      // 动画节奏（毫秒），影响一回合要多久：玩家出手 + 敌方出手 ≈ 1.6 秒
      timing: { intro: 700, playerAct: 650, enemyAct: 700, gap: 250, ko: 500, recruitShake: 450, end: 500 },
    },

    /* 同一模板：所有怪物/伙伴共用下面的数值，只在 species 里换名字、属性、贴图 */
    template: {
      enemy: { hp: 90, atk: 5 },
      partner: { hp: 56, atk: 8 },
    },

    /* ---------- 逃跑（建议，待定） ---------- */
    escape: { successRate: 1.0, durabilityLoss: 3, pending: true },

    /* ---------- 饭团卡收服（建议，待定）：成功率 = clamp(base + (1-血量比)*slope, 0, max) ---------- */
    recruit: {
      startCards: 3,
      baseRate: 0.10,   // 满血时 10%
      slope: 0.85,      // 血量每少 10%，成功率 +8.5%
      maxRate: 0.95,
      joinHpPct: 0.5,   // 收服后新伙伴以 50% 血量加入
      maxTeam: 3,       // 出战队伍上限（满员时新伙伴进后备营，待定）
      pending: true,
    },

    /* ---------- 奖励 / 战败 ---------- */
    rewards: { red: [1, 3], blue: [0, 2], cardChance: 0.3 },
    defeat: { durabilityLoss: 8, reviveHpPct: 0.5 }, // 全员倒下：扣耐久、伙伴半血站起（待定）

    /* ---------- 验证用计时器 ---------- */
    timer: { show: true, targetMin: 20, targetMax: 40 },

    /* ---------- 物种（套同一模板，换名字/属性/贴图） ---------- */
    species: {
      mole:        { name: '黄鼹鼠',   el: 'earth', img: 'img/mole.png',        skill: '挖地冲拳' },
      duck:        { name: '黄头鸭',   el: 'water', img: 'img/duck.png',        skill: '水花拍击' },
      dust_bunny:  { name: '土豆玩偶', el: 'earth', img: 'img/dust_bunny.png',  skill: '滚土团' },
      toilet:      { name: '点赞厕所', el: 'water', img: 'img/toilet.png',      skill: '大冲水' },
      alarm_clock: { name: '生气闹钟', el: 'fire',  img: 'img/alarm_clock.png', skill: '狂响' },
      crab:        { name: '弹簧螃蟹', el: 'earth', img: 'img/crab.png',        skill: '夹夹弹' },
      yarn_cat:    { name: '毛球猫',   el: 'fire',  img: 'img/yarn_cat.png',    skill: '乱线缠' },
    },
    enemyPool: ['dust_bunny', 'toilet', 'alarm_clock', 'crab'],
    startTeam: ['mole', 'duck'], // 出发带 2 只，队伍上限 3，第 3 格留给收服
  };
})(typeof window !== 'undefined' ? window : globalThis);
