/* ============================================================
 * 企业端 · 统一多级部门数据层（全站唯一部门来源）
 * ------------------------------------------------------------
 * 供 5 个页面共用：
 *   10企业部门管理 / 11企业模型范围控制 / 12企业额度管理
 *   9成员管理 / 14企业用量分析
 *
 * 用法：<script src="departments.js"></script>
 *   const tree = Dept.getTree();        // 深拷贝树节点数组（含 children）
 *   const flat = Dept.getFlat();        // 深拷贝扁平数组【DFS 树形顺序：父子相邻、逐层展开】
 *                                      // 含 lvl / path / rootIdx / color
 *   Dept.save(depts);                   // 部门管理页增删改后写回 localStorage
 *   Dept.onChange(fn);                  // 数据变化回调（同页即时刷新）
 *   Dept.reset();                       // 恢复演示初始数据
 *
 * 数据结构（扁平节点，parentId 指向父级；parentId=null 为一级部门）：
 *   { id, name, parentId, lead, limit, models:['模型名',...],
 *     emps:[{ name, phone, role, limit, used }] }
 *
 * 说明：部门树结构、成员归属、部门额度、部门可用模型全部收敛到本文件，
 * 任一页面（尤其部门管理）对部门的增删改会通过 localStorage 同步到其余页面。
 * 【层级不限】可创建任意深度的子部门；仅保留「不能挂到自身子树下」的循环引用防护。
 * getFlat() 按深度优先遍历返回，各页面直接按此顺序渲染即可父子挨着、一层层展开。
 *
 * ===== 层级权限收敛规则（全站唯一口径，各页面一律按「生效值」展示 / 拦截） =====
 * 核心原则：子级永远不能获得父级没有的能力；上级收紧，下级自动跟着收紧。
 *   · 部门模型：effective(d) = configured(d) ∩ effective(parent) ∩ 企业启用模型
 *   · 部门额度：effective(d) = min(configured(d), effective(parent))    （null = 不限 = ∞）
 *   · 员工额度：effective(e) = min(configured(e), effective(所属部门))
 *   · 企业级停用某模型 → 所有层级一律不可用（最高层约束）
 * 「null = 不限」是配置语义（不单独限制），其生效值会被上级/部门额度封顶，
 * 由 getEffectiveLimit / getEffectiveEmpLimit 解析为真实上限。
 * 三道闸保证写入恒合法：① UI 置灰/输入上限 → ② setXxx API 裁剪 → ③ save() 兜底 normalize。
 * normalize 只裁剪「显式有限值」越界项，保留 null，故上级恢复后下级可重新配置。
 * ============================================================ */
(function () {
  var STORAGE_KEY = 'ep_departments_v1';
  var MODEL_STATE_KEY = 'ep_model_state_v1';   // 企业级模型启用状态覆盖
  var MAX_LEVEL = Infinity;   // 层级不限；保留常量仅为兼容既有引用

  /* 一级部门色板（子部门继承所属根部门颜色） */
  var COLORS = ['#1677ff', '#13c2c2', '#fa8c16', '#722ed1', '#52c41a', '#eb2f96', '#2f54eb'];

  /* 企业已上架模型清单（模型范围控制页共用，避免各页各写一份） */
  var MODEL_CATALOG = [
    { name: '通义千问-Max', type: 'text',  price: 12, unit: '积分/千Token', enabled: true },
    { name: '混元-Turbo',   type: 'text',  price: 10, unit: '积分/千Token', enabled: true },
    { name: '豆包-Pro-32k', type: 'text',  price: 8,  unit: '积分/千Token', enabled: true },
    { name: '通义万相-图像', type: 'img',   price: 30, unit: '积分/张',      enabled: true },
    { name: '混元-图像生成', type: 'img',   price: 25, unit: '积分/张',      enabled: true },
    { name: '豆包-语音合成', type: 'audio', price: 5,  unit: '积分/千字',    enabled: true },
    { name: '豆包-视频生成', type: 'video', price: 15, unit: '积分/秒',      enabled: true },
    { name: '通义万相-视频', type: 'video', price: 18, unit: '积分/秒',      enabled: false }
  ];

  /* ===== 初始演示数据：多级部门树（含较深层级示例，层级不限） ===== */
  var SEED = [
    // ---- 一级部门 ----
    { id:'d1', name:'产品研发中心', parentId:null, lead:'郑凯文', limit:60000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','混元-图像生成','豆包-语音合成'],
      emps:[ { name:'郑凯文', phone:'137****8834', role:'部门主管', limit:null, used:4900 } ] },
    { id:'d2', name:'市场营销部', parentId:null, lead:'周雨桐', limit:60000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','通义万相-图像','豆包-语音合成','豆包-视频生成'],
      emps:[ { name:'周雨桐', phone:'139****5620', role:'部门主管', limit:null, used:8200 },
             { name:'赵一帆', phone:'136****4426', role:'员工', limit:8000, used:3500 } ] },
    { id:'d3', name:'创意设计部', parentId:null, lead:'苏曼妮', limit:9800,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','通义万相-图像','混元-图像生成','豆包-语音合成'],
      emps:[ { name:'苏曼妮', phone:'135****1197', role:'部门主管', limit:null, used:7800 },
             { name:'王小雨', phone:'159****2245', role:'员工', limit:2000, used:2000 } ] },
    { id:'d4', name:'销售业务部', parentId:null, lead:'杜俊熙', limit:20000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','豆包-语音合成'],
      emps:[ { name:'杜俊熙', phone:'186****9931', role:'部门主管', limit:14000, used:6400 },
             { name:'冯雅婷', phone:'133****5578', role:'员工', limit:10000, used:4160 },
             { name:'蒋博文', phone:'131****6075', role:'员工', limit:null, used:2300 } ] },
    { id:'d5', name:'综合行政部', parentId:null, lead:'秦岚', limit:null,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','豆包-语音合成'],
      emps:[ { name:'秦岚',   phone:'177****4402', role:'部门主管', limit:null, used:1900 },
             { name:'许志强', phone:'173****8850', role:'员工', limit:null, used:1200 } ] },

    // ---- 二级部门（产品研发中心） ----
    { id:'d1_1', name:'AI 平台研发部', parentId:'d1', lead:'刘婧雯', limit:35000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','混元-图像生成','豆包-语音合成'],
      emps:[ { name:'刘婧雯', phone:'182****3390', role:'部门主管', limit:10000, used:4200 },
             { name:'黄子睿', phone:'150****6618', role:'员工', limit:null, used:2200 } ] },
    { id:'d1_2', name:'前端与体验工程部', parentId:'d1', lead:'方泽宇', limit:15000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','豆包-语音合成'],
      emps:[ { name:'方泽宇', phone:'185****1029', role:'部门主管', limit:8000, used:6100 },
             { name:'高静怡', phone:'138****7412', role:'员工', limit:4000, used:3780 } ] },
    { id:'d1_3', name:'质量保障组', parentId:'d1', lead:'', limit:null,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k'], emps:[] },

    // ---- 二级部门（市场营销部） ----
    { id:'d2_1', name:'品牌策划组', parentId:'d2', lead:'林浩然', limit:16000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','通义万相-图像','豆包-语音合成','豆包-视频生成'],
      emps:[ { name:'林浩然', phone:'188****7702', role:'部门主管', limit:12000, used:7600 },
             { name:'陈思琪', phone:'136****9103', role:'员工', limit:12000, used:5300 } ] },
    { id:'d2_2', name:'渠道增长组', parentId:'d2', lead:'', limit:null,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','豆包-语音合成'],
      emps:[ { name:'孙艺涵', phone:'151****3381', role:'员工', limit:6000, used:1850 } ] },

    // ---- 三级部门（AI 平台研发部） ----
    { id:'d1_1_1', name:'大模型推理架构组', parentId:'d1_1', lead:'周明远', limit:25000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','混元-图像生成','豆包-语音合成'],
      emps:[ { name:'周明远', phone:'139****4012', role:'部门主管', limit:15000, used:6800 },
             { name:'田浩宇', phone:'187****5590', role:'员工', limit:8000, used:3400 } ] },
    { id:'d1_1_2', name:'数据工程组', parentId:'d1_1', lead:'', limit:null,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','豆包-语音合成'],
      emps:[ { name:'罗嘉诚', phone:'158****2198', role:'员工', limit:8000, used:2900 } ] },

    // ---- 四级部门 ----
    { id:'d1_1_1_1', name:'多云网关专项组', parentId:'d1_1_1', lead:'唐梓轩', limit:15000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k','豆包-语音合成'],
      emps:[ { name:'唐梓轩', phone:'137****6671', role:'部门主管', limit:12000, used:5100 } ] },

    // ---- 五级部门 ----
    { id:'d1_1_1_1_1', name:'算力调度攻关小组', parentId:'d1_1_1_1', lead:'何语桐', limit:8000,
      models:['通义千问-Max','混元-Turbo','豆包-Pro-32k'],
      emps:[ { name:'何语桐', phone:'135****8820', role:'部门主管', limit:10000, used:3200 },
             { name:'宋文杰', phone:'186****1145', role:'员工', limit:6000, used:1900 } ] },

    // ---- 六级部门（演示：层级不限，仍可继续向下创建） ----
    { id:'d1_1_1_1_1_1', name:'GPU 池化小组', parentId:'d1_1_1_1_1', lead:'', limit:null,
      models:['通义千问-Max','混元-Turbo'],
      emps:[ { name:'邓可欣', phone:'139****7781', role:'员工', limit:null, used:980 } ] },

    // ---- 七级部门 ----
    { id:'d1_1_1_1_1_1_1', name:'推理加速小队', parentId:'d1_1_1_1_1_1', lead:'', limit:null,
      models:['通义千问-Max'],
      emps:[ { name:'蒋昀', phone:'137****3312', role:'员工', limit:null, used:460 } ] }
  ];

  /* ===== 读写与订阅 ===== */
  var listeners = [];
  function notify(payload) { listeners.forEach(function (fn) { try { fn(payload); } catch (e) {} }); }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function read() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) return arr;
      }
    } catch (e) {}
    return clone(SEED);
  }

  function save(list) {
    /* 兜底归一化：任何写入路径（部门管理 / 模型范围 / 额度 / 成员）都先收敛，
     * 确保存储中永远不存在「子级越权」的脏数据。 */
    normalize(list);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch (e) {}
    notify(list);
  }

  /* ===== 树形/扁平计算 =====
   * 层级不设上限：guard 仅用于防止脏数据（循环 parentId）导致死循环，
   * 取「节点总数 + 1」作为安全边界，不限制业务层级深度。 */
  function getChildren(list, parentId) {
    return list.filter(function (d) { return d.parentId === parentId; });
  }
  function getLevel(list, id) {
    var lvl = 1, cur = list.find(function (d) { return d.id === id; });
    var guard = list.length + 1;
    while (cur && cur.parentId && guard-- > 0) {
      lvl++;
      cur = list.find(function (d) { return d.id === cur.parentId; });
    }
    return lvl;
  }
  function getPath(list, id) {
    var res = [], cur = list.find(function (d) { return d.id === id; }), guard = list.length + 1;
    while (cur && guard-- > 0) {
      res.unshift(cur);
      cur = cur.parentId ? list.find(function (d) { return d.id === cur.parentId; }) : null;
    }
    return res;
  }
  function getSubtree(list, id) {
    var cur = list.find(function (d) { return d.id === id; });
    if (!cur) return [];
    var res = [cur], guard = list.length + 1;
    (function walk(pid) {
      if (guard-- <= 0) return;
      getChildren(list, pid).forEach(function (ch) { res.push(ch); walk(ch.id); });
    })(id);
    return res;
  }
  function rootIndex(list, id) {
    var path = getPath(list, id);
    if (!path.length) return 0;
    var roots = getChildren(list, null);
    var idx = roots.findIndex(function (r) { return r.id === path[0].id; });
    return idx < 0 ? 0 : idx;
  }

  /* ============================================================
   * ===== 层级权限收敛：企业级状态 / 生效值 / 校验 / 归一化 =====
   * ============================================================ */

  /* 企业级模型启用状态：默认取 MODEL_CATALOG.enabled，支持按名称覆盖（持久化） */
  function getModelEnabled() {
    var out = {};
    MODEL_CATALOG.forEach(function (m) { out[m.name] = m.enabled !== false; });
    try {
      var raw = localStorage.getItem(MODEL_STATE_KEY);
      if (raw) {
        var ov = JSON.parse(raw);
        Object.keys(ov || {}).forEach(function (n) { out[n] = !!ov[n]; });
      }
    } catch (e) {}
    return out;
  }
  function setModelEnabled(name, on) {
    var cur = getModelEnabled();
    cur[name] = !!on;
    try { localStorage.setItem(MODEL_STATE_KEY, JSON.stringify(cur)); } catch (e) {}
  }
  function getEnabledModelNames() {
    var st = getModelEnabled();
    return MODEL_CATALOG.filter(function (m) { return st[m.name]; }).map(function (m) { return m.name; });
  }

  /* min 语义：null/undefined = 不限 = +∞；返回数值或 null（全不限） */
  function minLimit(a, b) {
    if (a === null || a === undefined) return b === null || b === undefined ? null : b;
    if (b === null || b === undefined) return a;
    return Math.min(a, b);
  }

  /* 部门「生效模型」= 本级配置 ∩ 父级生效 ∩ 企业启用。
   * 父子相交天然可传递：父级取消某模型，所有后代立即自动失去该模型，无需批量改写。 */
  function getEffectiveModels(list, id, enabledNames) {
    var d = list.find(function (x) { return x.id === id; });
    if (!d) return [];
    var enabled = enabledNames || getEnabledModelNames();
    var own = d.models || [];
    var parentEffective = d.parentId ? getEffectiveModels(list, d.parentId, enabled) : enabled;
    return own.filter(function (n) { return parentEffective.indexOf(n) >= 0 && enabled.indexOf(n) >= 0; });
  }

  /* 部门「生效额度」= min(本级配置, 父级生效额度)。null = 不限 = ∞ */
  function getEffectiveLimit(list, id) {
    var d = list.find(function (x) { return x.id === id; });
    if (!d) return null;
    var own = (d.limit === null || d.limit === undefined) ? null : d.limit;
    if (!d.parentId) return own;
    return minLimit(own, getEffectiveLimit(list, d.parentId));
  }

  /* 员工「生效额度」= min(个人配置, 所属部门生效额度) */
  function getEffectiveEmpLimit(list, deptId, empLimit) {
    var own = (empLimit === null || empLimit === undefined) ? null : empLimit;
    return minLimit(own, getEffectiveLimit(list, deptId));
  }

  /* 某部门可配置的模型上界 = 父级生效模型 ∩ 企业启用（一级部门即企业启用全集） */
  function getModelCeiling(list, id, enabledNames) {
    var d = list.find(function (x) { return x.id === id; });
    if (!d || !d.parentId) return (enabledNames || getEnabledModelNames()).slice();
    return getEffectiveModels(list, d.parentId, enabledNames);
  }

  /* 某部门可配置的额度上界 = 父级生效额度（一级部门无上界 → null） */
  function getLimitCeiling(list, id) {
    var d = list.find(function (x) { return x.id === id; });
    if (!d || !d.parentId) return null;
    return getEffectiveLimit(list, d.parentId);
  }

  /* 员工可配置的额度上界 = 所属部门生效额度 */
  function getEmpLimitCeiling(list, deptId) {
    return getEffectiveLimit(list, deptId);
  }

  /* 校验一个「部门模型集合」是否合法（⊆ 上界 且 全为企业启用） */
  function validateModels(list, id, names, enabledNames) {
    var ceil = getModelCeiling(list, id, enabledNames);
    var enabled = enabledNames || getEnabledModelNames();
    var invalid = (names || []).filter(function (n) { return ceil.indexOf(n) < 0 || enabled.indexOf(n) < 0; });
    return { ok: invalid.length === 0, invalid: invalid, ceiling: ceil };
  }
  /* 校验一个「部门额度」是否合法 */
  function validateLimit(list, id, val) {
    var ceil = getLimitCeiling(list, id);
    if (val === null || val === undefined) return { ok: true, ceiling: ceil };
    if (ceil === null || ceil === undefined) return { ok: true, ceiling: null };
    return { ok: val <= ceil, ceiling: ceil };
  }
  /* 校验一个「员工额度」是否合法 */
  function validateEmpLimit(list, deptId, val) {
    var ceil = getEmpLimitCeiling(list, deptId);
    if (val === null || val === undefined) return { ok: true, ceiling: ceil };
    if (ceil === null || ceil === undefined) return { ok: true, ceiling: null };
    return { ok: val <= ceil, ceiling: ceil };
  }

  /* 归一化：把历史/越界数据收敛为合法状态（幂等）。
   * 只裁剪「显式有限值」与「显式模型名」，保留 null = 不限，
   * 这样上级放宽后下级不必重配即可重新获得能力。 */
  function normalize(list) {
    var enabled = getEnabledModelNames();
    var changes = [];
    list.forEach(function (d) {
      var ceilM = getModelCeiling(list, d.id, enabled);
      var ownM = d.models || [];
      var legalM = ownM.filter(function (n) { return ceilM.indexOf(n) >= 0; });
      if (legalM.length !== ownM.length) {
        changes.push({ type: 'models', id: d.id, name: d.name,
          removed: ownM.filter(function (n) { return legalM.indexOf(n) < 0; }) });
        d.models = legalM;
      }
      var ceilL = getLimitCeiling(list, d.id);
      if (ceilL !== null && ceilL !== undefined &&
          d.limit !== null && d.limit !== undefined && d.limit > ceilL) {
        changes.push({ type: 'limit', id: d.id, name: d.name, from: d.limit, to: ceilL });
        d.limit = ceilL;
      }
      (d.emps || []).forEach(function (e) {
        var ceilE = getEmpLimitCeiling(list, d.id);
        if (ceilE !== null && ceilE !== undefined &&
            e.limit !== null && e.limit !== undefined && e.limit > ceilE) {
          changes.push({ type: 'empLimit', id: d.id, name: d.name, emp: e.name, from: e.limit, to: ceilE });
          e.limit = ceilE;
        }
      });
    });
    return changes;
  }

  /* 影响面预览：若把某部门的模型集合改为 names / 额度改为 limit，
   * 后代中有哪些会因此「自动失去模型」或「额度被封顶」（用于二次确认提示） */
  function previewImpact(list, id, newModels, newLimit) {
    var enabled = getEnabledModelNames();
    var affected = [];
    getSubtree(list, id).slice(1).forEach(function (ch) {
      var ownM = (ch.models || []).filter(function (n) { return enabled.indexOf(n) >= 0; });
      var lostM = newModels ? ownM.filter(function (n) { return newModels.indexOf(n) < 0; }) : [];
      var ceilBefore = getEffectiveLimit(list, ch.id);
      var capNote = null;
      if (newLimit !== undefined && newLimit !== null) {
        // 祖先链上新额度为最紧一环时，该后代生效额度可能被压低
        var path = getPath(list, ch.id);
        var anc = path.slice(0, -1);
        var minAnc = newLimit;
        anc.forEach(function (a) {
          if (a.id === id) return;
          var l = (a.limit === null || a.limit === undefined) ? null : a.limit;
          minAnc = minLimit(minAnc, l);
        });
        var own = (ch.limit === null || ch.limit === undefined) ? null : ch.limit;
        var after = minLimit(own, minAnc);
        if (after !== null && (ceilBefore === null || after < ceilBefore)) capNote = { from: ceilBefore, to: after };
      }
      if (lostM.length || capNote) {
        affected.push({ id: ch.id, name: ch.name, lostModels: lostM, capped: capNote });
      }
    });
    return affected;
  }

  /* 扁平数组：按「树形深度优先（DFS）」顺序返回，保证父部门紧跟其所有子部门，
   * 一层一层展开。各页面直接按此顺序渲染即可父子相邻、层级直观。
   * 每个节点附加 lvl / path（完整层级路径字符串）/ pathNames / rootIdx / color。 */
  function getFlat() {
    var list = clone(read());
    normalize(list);                       // 读取时也收敛一次，兼容旧 localStorage 数据
    var roots = getChildren(list, null);
    var enabled = getEnabledModelNames();
    var out = [], guard = list.length + 1;

    function decorate(d, parentLvl, parentNames, ri) {
      var names = parentNames.concat([d.name]);
      d.lvl = parentLvl + 1;
      d.pathNames = names;
      d.path = names.join(' / ');
      d.rootIdx = ri;
      d.color = COLORS[ri % COLORS.length];
      /* 生效值（全站唯一口径）：子级永远 ⊆ 父级 */
      d.effectiveModels = getEffectiveModels(list, d.id, enabled);
      d.effectiveLimit = getEffectiveLimit(list, d.id);
      d.modelCeiling = getModelCeiling(list, d.id, enabled);
      d.limitCeiling = getLimitCeiling(list, d.id);
      d.isModelCapped = d.parentId && (d.models || []).length > d.effectiveModels.length;
      d.isLimitCapped = d.parentId && d.limit !== null && d.limit !== undefined &&
                        d.effectiveLimit !== null && d.effectiveLimit < d.limit;
      (d.emps || []).forEach(function (e) {
        e.effectiveLimit = getEffectiveEmpLimit(list, d.id, e.limit);
        e.isLimitCapped = e.limit !== null && e.limit !== undefined &&
                          e.effectiveLimit !== null && e.effectiveLimit < e.limit;
      });
      out.push(d);
    }
    function walk(pid, lvl, names, ri) {
      getChildren(list, pid).forEach(function (d) {
        if (guard-- <= 0) return;
        decorate(d, lvl, names, ri);
        walk(d.id, lvl + 1, names.concat([d.name]), ri);
      });
    }
    roots.forEach(function (r, ri) {
      // 根节点：lvl 从 1 起算（父层级传 0）
      decorate(r, 0, [], ri);
      walk(r.id, 1, [r.name], ri);
    });
    /* 兜底：若存在 parentId 指向不存在节点的孤儿部门，按根节点补入，避免渲染丢失 */
    list.forEach(function (d) {
      if (!out.some(function (x) { return x.id === d.id; })) {
        decorate(d, 0, [], roots.length % COLORS.length);
      }
    });
    return out;
  }

  /* 树形数组（每个节点带 children，保留 lvl/path/rootIdx/color） */
  function getTree() {
    var flat = getFlat();
    var map = {};
    flat.forEach(function (d) { d.children = []; map[d.id] = d; });
    var roots = [];
    flat.forEach(function (d) {
      if (d.parentId && map[d.parentId]) map[d.parentId].children.push(d);
      else roots.push(d);
    });
    return roots;
  }

  /* 成员汇总：某部门子树内所有员工（带部门路径） */
  function getEmployees(includePath) {
    var flat = getFlat();
    var out = [];
    flat.forEach(function (d) {
      (d.emps || []).forEach(function (e) {
        var item = clone(e);
        item.deptId = d.id;
        item.deptName = d.name;
        item.deptPath = includePath ? d.path : d.name;
        item.deptLvl = d.lvl;
        item.deptRootIdx = d.rootIdx;
        item.deptColor = d.color;
        out.push(item);
      });
    });
    return out;
  }

  /* 部门用量汇总（含所有下级子部门），返回 { id->used } */
  function getUsedMap() {
    var list = read(), out = {};
    list.forEach(function (d) {
      var ids = getSubtree(list, d.id).map(function (x) { return x.id; });
      var used = list.reduce(function (s, x) {
        return ids.indexOf(x.id) >= 0 ? s + (x.emps || []).reduce(function (a, e) { return a + (e.used || 0); }, 0) : s;
      }, 0);
      out[d.id] = used;
    });
    return out;
  }

  /* 一级部门聚合用量（含其所有子部门），用于用量分析占比 */
  function getRootUsage() {
    var list = read(), usedMap = getUsedMap();
    return getChildren(list, null).map(function (r, i) {
      return {
        id: r.id, name: r.name, used: usedMap[r.id] || 0,
        color: COLORS[i % COLORS.length], rootIdx: i,
        childCount: getSubtree(list, r.id).length - 1
      };
    });
  }

  /* 层级化下拉选项 HTML（缩进 + 层级标注），excludeId 用于排除自身子树 */
  function buildOptions(placeholder, selectedId, excludeId) {
    var list = read();
    var excluded = excludeId ? new Set(getSubtree(list, excludeId).map(function (d) { return d.id; })) : new Set();
    var html = '<option value="">' + placeholder + '</option>';
    function walk(pid) {
      getChildren(list, pid).forEach(function (d) {
        if (excluded.has(d.id)) return;
        var lvl = getLevel(list, d.id);
        var prefix = '\u3000'.repeat(lvl - 1) + (lvl > 1 ? '├─ ' : '');
        var sel = d.id === selectedId ? ' selected' : '';
        html += '<option value="' + d.id + '"' + sel + '>' + prefix + d.name + '（' + lvl + '级）</option>';
        walk(d.id);
      });
    }
    walk(null);
    return html;
  }

  /* ============================================================
   * ===== 全站通用「部门筛选」API =====
   * 供所有带部门筛选的页面统一调用（费用中心 / API 管理 / 调用记录 / 成员管理等），
   * 避免各页各写一套单层下拉与匹配逻辑。
   *
   * 约定：筛选下拉的 value 统一是「部门完整层级路径字符串」（与 getFlat().path 一致），
   * 这样选父级时可用前缀匹配自动包含所有下级子部门。
   * ============================================================ */

  /* 生成筛选下拉选项 HTML：
   *   - 首项「全部部门」value=""
   *   - 其余按 DFS 树形顺序，父部门紧跟其子部门、逐层缩进
   *   - 标注层级与下属子部门数，便于区分同名部门
   *   - selectedPath 为当前选中值 */
  function buildFilterOptions(selectedPath, placeholder) {
    var flat = getFlat();
    var html = '<option value="">' + (placeholder || '全部部门') + '</option>';
    flat.forEach(function (d) {
      var prefix = '\u3000'.repeat(Math.min(6, d.lvl - 1)) + (d.lvl > 1 ? '├─ ' : '');
      // 用完整路径前缀统计后代数量，简单可靠
      var descendants = flat.filter(function (x) {
        return x !== d && x.path.indexOf(d.path + ' / ') === 0;
      }).length;
      var note = '（' + d.lvl + '级' + (descendants ? ' · 含' + descendants + '个下级' : '') + '）';
      var sel = d.path === selectedPath ? ' selected' : '';
      html += '<option value="' + d.path + '"' + sel + '>' + prefix + d.name + note + '</option>';
    });
    return html;
  }

  /* 筛选匹配：选中父级时自动包含其所有下级子部门；选中子级时精确匹配。
   * deptValue 为数据记录里的部门值（完整路径字符串）。 */
  function matchDept(deptValue, selectedPath) {
    if (!selectedPath) return true;                       // 全部部门
    if (!deptValue) return false;
    return deptValue === selectedPath ||
           deptValue.indexOf(selectedPath + ' / ') === 0;
  }

  /* 兼容旧数据：把单层部门名（如「市场部」「产品研发部」）映射到多级部门路径。
   * 优先精确匹配一级部门名；匹配不到时返回原值（避免丢数据）。 */
  var LEGACY_ALIAS = {
    '市场部': '市场营销部',
    '产品研发部': '产品研发中心',
    '设计部': '创意设计部',
    '销售部': '销售业务部',
    '行政部': '综合行政部'
  };
  function migrateDeptValue(oldName) {
    if (!oldName) return oldName;
    if (oldName.indexOf(' / ') >= 0) return oldName;      // 已是完整路径
    var mapped = LEGACY_ALIAS[oldName] || oldName;
    var hit = getFlat().find(function (d) { return d.name === mapped && d.lvl === 1; });
    return hit ? hit.path : oldName;
  }
  /* 批量规范化一组记录的 dept 字段（原地修改），返回迁移条数 */
  function normalizeDeptField(rows) {
    var n = 0;
    (rows || []).forEach(function (r) {
      if (!r.dept) return;
      var v = migrateDeptValue(r.dept);
      if (v !== r.dept) { r.dept = v; n++; }
    });
    return n;
  }

  /* ===== 带校验的写入 API（各页面统一调用，避免各写一套规则） =====
   * 返回 { ok, error, changes, ceiling }；ok=false 时数据不写入。
   * 若父级收紧导致后代被自动收敛，changes 供 UI 提示影响面。 */
  function applyChange(fn) {
    var list = read();
    var res = fn(list) || { ok: true };
    if (!res.ok) return res;
    save(list);
    return res;
  }

  /* 部门模型：names 必须 ⊆ 父级生效模型 ∩ 企业启用 */
  function setDeptModels(id, names) {
    return applyChange(function (list) {
      var d = list.find(function (x) { return x.id === id; });
      if (!d) return { ok: false, error: '部门不存在' };
      var v = validateModels(list, id, names);
      if (!v.ok) return { ok: false, error: '所选模型超出上级部门范围', invalid: v.invalid, ceiling: v.ceiling };
      var impact = previewImpact(list, id, names, undefined);
      d.models = names.slice();
      return { ok: true, changes: impact, ceiling: v.ceiling };
    });
  }
  /* 部门额度：val(null=不限) 必须 ≤ 父级生效额度 */
  function setDeptLimit(id, val) {
    return applyChange(function (list) {
      var d = list.find(function (x) { return x.id === id; });
      if (!d) return { ok: false, error: '部门不存在' };
      var v = validateLimit(list, id, val);
      if (!v.ok) return { ok: false, error: '部门额度不能高于上级部门额度', ceiling: v.ceiling };
      var impact = previewImpact(list, id, undefined, val);
      d.limit = (val === null || val === undefined) ? null : val;
      return { ok: true, changes: impact, ceiling: v.ceiling };
    });
  }
  /* 员工额度：val(null=不限) 必须 ≤ 所属部门生效额度 */
  function setEmpLimit(deptId, empName, val) {
    return applyChange(function (list) {
      var d = list.find(function (x) { return x.id === deptId; });
      if (!d) return { ok: false, error: '部门不存在' };
      var e = (d.emps || []).find(function (x) { return x.name === empName; });
      if (!e) return { ok: false, error: '成员不存在' };
      var v = validateEmpLimit(list, deptId, val);
      if (!v.ok) return { ok: false, error: '个人额度不能高于所属部门额度', ceiling: v.ceiling };
      e.limit = (val === null || val === undefined) ? null : val;
      return { ok: true, ceiling: v.ceiling };
    });
  }
  /* 企业级模型启停：停用 → 全站该模型失效（normalize 会清空各部门下的授权） */
  function setModelEnabledState(name, on) {
    setModelEnabled(name, on);
    return applyChange(function (list) {
      var enabled = getEnabledModelNames();
      var affected = [];
      list.forEach(function (d) {
        var before = (d.models || []).length;
        d.models = (d.models || []).filter(function (n) { return enabled.indexOf(n) >= 0; });
        if (d.models.length !== before) affected.push(d.name);
      });
      return { ok: true, changes: affected };
    });
  }
  /* 移动部门（调整上级）：自动收敛该子树，返回被收敛项 */
  function moveDept(id, newParentId) {
    return applyChange(function (list) {
      var d = list.find(function (x) { return x.id === id; });
      if (!d) return { ok: false, error: '部门不存在' };
      if (newParentId && getSubtree(list, id).some(function (x) { return x.id === newParentId; })) {
        return { ok: false, error: '不能挂到自身或其子部门下' };
      }
      d.parentId = newParentId || null;
      var before = clone(list);
      var changes = normalize(list);
      return { ok: true, changes: changes, before: before };
    });
  }

  /* ===== 对外 API ===== */
  window.Dept = {
    STORAGE_KEY: STORAGE_KEY,
    MODEL_STATE_KEY: MODEL_STATE_KEY,
    MAX_LEVEL: MAX_LEVEL,
    COLORS: COLORS,
    MODEL_CATALOG: MODEL_CATALOG,
    read: read,
    save: save,
    reset: function () {
      try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(MODEL_STATE_KEY); } catch (e) {}
      notify(clone(SEED));
    },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    getFlat: getFlat,
    getTree: getTree,
    getEmployees: getEmployees,
    getUsedMap: getUsedMap,
    getRootUsage: getRootUsage,
    buildOptions: buildOptions,
    /* —— 全站通用部门筛选 API —— */
    buildFilterOptions: buildFilterOptions,
    matchDept: matchDept,
    migrateDeptValue: migrateDeptValue,
    normalizeDeptField: normalizeDeptField,
    LEGACY_ALIAS: LEGACY_ALIAS,
    getChildren: function (list, pid) { return getChildren(list || read(), pid); },
    getLevel: function (list, id) { return getLevel(list || read(), id); },
    getPath: function (list, id) { return getPath(list || read(), id); },
    getSubtree: function (list, id) { return getSubtree(list || read(), id); },
    /* —— 层级权限收敛 API —— */
    getModelEnabled: getModelEnabled,
    getEnabledModelNames: getEnabledModelNames,
    getEffectiveModels: function (list, id) { return getEffectiveModels(list || read(), id); },
    getEffectiveLimit: function (list, id) { return getEffectiveLimit(list || read(), id); },
    getEffectiveEmpLimit: function (list, deptId, empLimit) { return getEffectiveEmpLimit(list || read(), deptId, empLimit); },
    getModelCeiling: function (list, id) { return getModelCeiling(list || read(), id); },
    getLimitCeiling: function (list, id) { return getLimitCeiling(list || read(), id); },
    getEmpLimitCeiling: function (list, deptId) { return getEmpLimitCeiling(list || read(), deptId); },
    validateModels: function (list, id, names) { return validateModels(list || read(), id, names); },
    validateLimit: function (list, id, val) { return validateLimit(list || read(), id, val); },
    validateEmpLimit: function (list, deptId, val) { return validateEmpLimit(list || read(), deptId, val); },
    normalize: function (list) { return normalize(list || read()); },
    previewImpact: function (list, id, m, l) { return previewImpact(list || read(), id, m, l); },
    setDeptModels: setDeptModels,
    setDeptLimit: setDeptLimit,
    setEmpLimit: setEmpLimit,
    setModelEnabledState: setModelEnabledState,
    moveDept: moveDept,
    minLimit: minLimit,
    /* 兼容：成员管理页沿用「完整路径字符串」作为部门值 */
    getDeptPaths: function () { return getFlat().map(function (d) { return d.path; }); },
    getPathById: function (id) {
      var p = getPath(read(), id);
      return p.map(function (x) { return x.name; }).join(' / ');
    },
    colorOf: function (rootIdx) { return COLORS[(rootIdx || 0) % COLORS.length]; },
    mountDeptPicker: mountDeptPicker,
    refreshDeptPickers: refreshDeptPickers,
    getPicker: function (el) {
      return pickerInstances.find(function (x) { return x.sel === el; }) || null;
    }
  };

  /* ==========================================================================
   * ===== 全站共用「部门树选择器」组件（Dept.mountDeptPicker） =====
   * --------------------------------------------------------------------------
   * 形态：一个触发器按钮（显示当前选中部门 + 层级标签）→ 点击弹出浮层树面板。
   * 为什么选这个形式：原生 <select> 无法做缩进对齐/连线/展开收起，
   * 浮层树是「最直观、最省空间、天然支持收缩展开」的方案。
   *
   * 特性：
   *   - 逐级展开/收起（每个父节点 ▸/▾）、顶部「全部展开 / 全部收起」
   *   - 搜索（按部门名或完整路径，命中时自动展开其祖先链）
   *   - 层级连线（CSS 竖线 + 横连接线）、根部门色点、N级标签、含下级数
   *   - 单选；选中后写回原 <select> 的 value 并派发 change 事件，
   *     因此各页面既有的 onchange / 取值逻辑完全不用改。
   *   - 点击外部 / Esc 关闭；storage 变化时自动刷新（跨标签页同步）
   *
   * 用法：
   *   Dept.mountDeptPicker(selectEl, {
   *     placeholder: '全部部门',        // 空值显示文字（默认取原 select 首项文字）
   *     valueMode: 'path',               // path(默认) | id | name —— 与原 select 的 value 格式一致
   *     excludeId: 'd1_1',              // 排除自身子树（编辑部门时用）
   *     nodeFilter: fn,                  // 只显示满足条件的部门（如「只显示有主管的部门」）
   *     rootLabel: '无（作为 1 级顶级部门）', // 空值项文字
   *     showRoot: true,                  // 是否显示空值项（默认 true）
   *     width: 300                      // 浮层宽度
   *   })
   * ========================================================================== */
  var PICKER_CSS_ID = 'dept-picker-style';
  var PICKER_CSS = [
    '.dp-wrap{position:relative;display:inline-block;font-family:inherit;vertical-align:middle;max-width:100%}',
    '.form-item .dp-wrap,.modal-body .dp-wrap,.dp-wrap.dp-block{display:block;width:100%}',
    '.form-item .dp-trigger,.modal-body .dp-trigger,.dp-wrap.dp-block .dp-trigger{width:100%;max-width:none;min-width:0}',
    '.dp-trigger{display:inline-flex;align-items:center;gap:8px;min-width:170px;max-width:300px;height:32px;padding:0 10px;border:1px solid var(--border,#d9d9d9);border-radius:6px;background:#fff;font:13px inherit;color:var(--text-primary,#262626);cursor:pointer;outline:0;transition:border-color .15s,box-shadow .15s;white-space:nowrap}',
    '.dp-trigger:hover{border-color:var(--primary,#1677ff)}',
    '.dp-wrap.open .dp-trigger{border-color:var(--primary,#1677ff);box-shadow:0 0 0 2px rgba(22,119,255,.12)}',
    '.dp-trigger .dp-dot{width:7px;height:7px;border-radius:2px;flex:none;background:var(--primary,#1677ff)}',
    '.dp-trigger .dp-txt{flex:1;overflow:hidden;text-overflow:ellipsis;text-align:left}',
    '.dp-trigger .dp-txt.ph{color:var(--text-secondary,#8c8c8c)}',
    '.dp-trigger .dp-lvl{font-size:10.5px;padding:1px 5px;border-radius:3px;background:#f0f5ff;color:#2f54eb;flex:none}',
    '.dp-trigger .dp-car{color:var(--text-secondary,#8c8c8c);font-size:10px;flex:none;transition:transform .18s}',
    '.dp-wrap.open .dp-car{transform:rotate(180deg)}',
    '.dp-pop{position:absolute;top:calc(100% + 5px);left:0;z-index:9500;min-width:300px;max-width:420px;background:#fff;border:1px solid var(--border,#e5e7eb);border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.13);display:none;overflow:hidden}',
    '.dp-wrap.open .dp-pop{display:block}',
    '.dp-pop.dp-right{left:auto;right:0}',
    '.dp-tools{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid #f0f0f0;background:#fafbfc}',
    '.dp-search{flex:1;height:28px;padding:0 9px;border:1px solid var(--border,#d9d9d9);border-radius:5px;font:12.5px inherit;outline:0;background:#fff}',
    '.dp-search:focus{border-color:var(--primary,#1677ff)}',
    '.dp-tool{padding:3px 8px;font-size:11.5px;color:var(--primary,#1677ff);background:#fff;border:1px solid var(--border,#d9d9d9);border-radius:5px;cursor:pointer;white-space:nowrap;font-family:inherit}',
    '.dp-tool:hover{border-color:var(--primary,#1677ff);background:var(--primary-light,#e6f4ff)}',
    '.dp-tree{max-height:380px;overflow:auto;padding:6px 0}',
    '.dp-node{position:relative;display:flex;align-items:center;gap:8px;height:40px;padding:0 10px;cursor:pointer;user-select:none;font-size:13px;color:var(--text-primary,#262626)}',
    '.dp-node:hover{background:#f5f8ff}',
    '.dp-node.sel{background:var(--primary-light,#e6f4ff);color:var(--primary,#1677ff);font-weight:600}',
    '.dp-node.hide{display:none}',
    /* 折叠按钮：加大到 22×22 并给足点击热区，避免三角形太小难点 */
    '.dp-fold{width:22px;height:22px;flex:none;display:grid;place-items:center;font-size:12px;font-weight:600;color:var(--text-secondary,#8c8c8c);border:1px solid var(--border,#d9d9d9);border-radius:5px;background:#fff;cursor:pointer;line-height:1;box-shadow:0 1px 2px rgba(0,0,0,.04);transition:all .15s;position:relative;z-index:1}',
    '.dp-fold::after{content:"";position:absolute;inset:-5px}',  /* 扩大点击热区 */
    '.dp-fold:hover{border-color:var(--primary,#1677ff);background:#e6f0ff;color:var(--primary,#1677ff);transform:scale(1.08)}',
    '.dp-fold:active{transform:scale(.96)}',
    '.dp-fold.leaf{visibility:hidden;cursor:default}',
    '.dp-dot{width:7px;height:7px;border-radius:2px;flex:none}',
    '.dp-nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dp-lvl{font-size:10.5px;padding:1px 5px;border-radius:3px;background:#f0f5ff;color:#2f54eb;flex:none;font-weight:400}',
    '.dp-sub{font-size:10.5px;color:var(--text-secondary,#8c8c8c);flex:none;font-weight:400}',
    '.dp-empty{padding:24px;text-align:center;font-size:12.5px;color:var(--text-secondary,#8c8c8c)}',
    /* 层级连线：用 padding-left 缩进 + ::before 竖线、::after 横连接线 */
    '.dp-node .dp-line{position:absolute;top:0;bottom:0;border-left:1px solid #e3e8f0;pointer-events:none}',
    '.dp-node .dp-elbow{position:absolute;top:50%;width:9px;height:0;border-top:1px solid #e3e8f0;pointer-events:none}',
    '.dp-root-item{display:flex;align-items:center;gap:7px;height:40px;padding:0 12px;cursor:pointer;font-size:13px;color:var(--text-primary,#262626);border-bottom:1px solid #f5f5f5}',
    '.dp-root-item:hover{background:#f5f8ff}',
    '.dp-root-item.sel{background:var(--primary-light,#e6f4ff);color:var(--primary,#1677ff);font-weight:600}',
    '.dp-root-item .dp-radio{width:12px;height:12px;border:1px solid #bfbfbf;border-radius:50%;flex:none}',
    '.dp-root-item.sel .dp-radio{border:4px solid var(--primary,#1677ff)}'
  ].join('\n');

  function injectPickerCss() {
    if (document.getElementById(PICKER_CSS_ID)) return;
    try {
      var st = document.createElement('style');
      st.id = PICKER_CSS_ID;
      st.textContent = PICKER_CSS;
      document.head.appendChild(st);
    } catch (e) {}
  }

  var pickerInstances = [];

  function nodeValue(d, mode) {
    if (mode === 'id') return d.id;
    if (mode === 'name') return d.name;
    return d.path;
  }

  function mountDeptPicker(sel, opts) {
    if (!sel) return null;
    opts = opts || {};
    injectPickerCss();
    var mode = opts.valueMode || 'path';
    var placeholder = opts.placeholder || '全部部门';
    var rootLabel = opts.rootLabel || placeholder;
    var showRoot = opts.showRoot !== false;
    var width = opts.width || 320;

    // 用 wrapper 包住原 select，隐藏但保留（作为 value 载体 + change 事件源）
    var wrap = document.createElement('span');
    wrap.className = 'dp-wrap';
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    sel.style.display = 'none';

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'dp-trigger';
    trigger.innerHTML = '<span class="dp-dot"></span><span class="dp-txt ph"></span><span class="dp-lvl" style="display:none"></span><span class="dp-car">▾</span>';
    wrap.appendChild(trigger);

    var pop = document.createElement('div');
    pop.className = 'dp-pop';
    pop.style.minWidth = width + 'px';
    pop.innerHTML =
      '<div class="dp-tools">' +
        '<input class="dp-search" placeholder="搜索部门名称 / 路径">' +
        '<button type="button" class="dp-tool" data-act="expand">全部展开</button>' +
        '<button type="button" class="dp-tool" data-act="collapse">全部收起</button>' +
      '</div>' +
      (showRoot ? '<div class="dp-root-item" data-val=""><span class="dp-radio"></span>' + escHtml(rootLabel) + '</div>' : '') +
      '<div class="dp-tree"></div>';
    wrap.appendChild(pop);

    var inst = { sel: sel, wrap: wrap, trigger: trigger, pop: pop, mode: mode,
      placeholder: placeholder, rootLabel: rootLabel, showRoot: showRoot,
      opts: opts, collapsed: {}, flat: [], nodes: {}, kw: '' };
    pickerInstances.push(inst);

    function escHtml(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    function currentFlat() {
      var list = getFlat();
      if (opts.excludeId) {
        var ex = {};
        getSubtree(read(), opts.excludeId).forEach(function (x) { ex[x.id] = 1; });
        list = list.filter(function (d) { return !ex[d.id]; });
      }
      if (typeof opts.nodeFilter === 'function') {
        var keep = {};
        list.filter(opts.nodeFilter).forEach(function (d) {
          keep[d.id] = 1;
          // 自动保留所有祖先，保证树结构完整、父子相邻
          var p = d.parentId, guard = list.length + 1;
          while (p && guard-- > 0) {
            keep[p] = 1;
            var par = list.find(function (x) { return x.id === p; });
            p = par ? par.parentId : null;
          }
        });
        list = list.filter(function (d) { return !!keep[d.id]; });
      }
      return list;
    }

    function syncTrigger() {
      var v = sel.value || '';
      var txt = trigger.querySelector('.dp-txt');
      var dot = trigger.querySelector('.dp-dot');
      var lvl = trigger.querySelector('.dp-lvl');
      if (!v) {
        txt.textContent = placeholder;
        txt.classList.add('ph');
        dot.style.background = 'var(--primary,#1677ff)';
        lvl.style.display = 'none';
        return;
      }
      var hit = inst.flat.find(function (d) { return nodeValue(d, mode) === v; });
      // 兼容：value 是旧单层部门名时，尝试按路径迁移后再找
      if (!hit && v.indexOf(' / ') < 0) {
        var mp = migrateDeptValue(v);
        hit = inst.flat.find(function (d) { return d.path === mp; });
      }
      txt.textContent = hit ? hit.name : v;
      txt.classList.remove('ph');
      dot.style.background = hit ? hit.color : 'var(--primary,#1677ff)';
      if (hit) { lvl.style.display = ''; lvl.textContent = hit.lvl + '级'; }
      else lvl.style.display = 'none';
      if (hit) trigger.title = hit.path; else trigger.title = '';
    }

    function descendantsCount(d) {
      return inst.flat.filter(function (x) { return x.path.indexOf(d.path + ' / ') === 0; }).length;
    }
    function isVisible(d) {
      // 祖先被折叠 → 隐藏
      var p = d.parentId, guard = inst.flat.length + 1;
      while (p && guard-- > 0) {
        if (inst.collapsed[p]) return false;
        var par = inst.flat.find(function (x) { return x.id === p; });
        p = par ? par.parentId : null;
      }
      // 搜索过滤：自身或任一祖先命中则显示
      if (inst.kw) {
        var okSelf = (d.name + ' ' + d.path).toLowerCase().indexOf(inst.kw) >= 0;
        if (!okSelf) {
          var chain = getPath(read(), d.id);
          okSelf = chain.some(function (x) { return (x.name + ' ' + d.path).toLowerCase().indexOf(inst.kw) >= 0; });
        }
        // 有匹配后代时也显示（便于下钻）
        if (!okSelf) okSelf = inst.flat.some(function (x) {
          return x.path.indexOf(d.path + ' / ') === 0 &&
                 (x.name + ' ' + x.path).toLowerCase().indexOf(inst.kw) >= 0;
        });
        if (!okSelf) return false;
      }
      return true;
    }

    function render() {
      inst.flat = currentFlat();
      var tree = pop.querySelector('.dp-tree');
      if (!inst.flat.length) { tree.innerHTML = '<div class="dp-empty">暂无可选部门</div>'; return; }
      var html = '';
      inst.flat.forEach(function (d) {
        var kids = inst.flat.filter(function (x) { return x.parentId === d.id; });
        var hasKids = kids.length > 0;
        var vis = isVisible(d);
        var folded = !!inst.collapsed[d.id];
        // 缩进：每级 18px，最深 7 级封顶 126px
        var ind = Math.min(7, d.lvl - 1) * 18;
        // 竖线：每一层祖先一条
        var lines = '';
        for (var lv = 1; lv < Math.min(7, d.lvl); lv++) {
          lines += '<span class="dp-line" style="left:' + (10 + (lv - 1) * 18 + 7) + 'px"></span>';
        }
        if (d.lvl > 1) lines += '<span class="dp-elbow" style="left:' + (10 + (Math.min(7, d.lvl) - 2) * 18 + 7) + 'px"></span>';
        var subCnt = descendantsCount(d);
        html += '<div class="dp-node' + (vis ? '' : ' hide') + (nodeValue(d, mode) === (sel.value || '') ? ' sel' : '') + '" ' +
          'data-id="' + d.id + '" data-val="' + escHtml(nodeValue(d, mode)) + '" style="padding-left:' + (10 + ind) + 'px" ' +
          'title="' + escHtml(d.path) + '">' +
          lines +
          '<span class="dp-fold' + (hasKids ? '' : ' leaf') + '" data-fold="' + d.id + '">' + (folded ? '▸' : '▾') + '</span>' +
          '<span class="dp-dot" style="background:' + d.color + '"></span>' +
          '<span class="dp-nm">' + escHtml(d.name) + '</span>' +
          '<span class="dp-lvl">' + d.lvl + '级</span>' +
          (subCnt ? '<span class="dp-sub">含' + subCnt + '个下级</span>' : '') +
        '</div>';
      });
      tree.innerHTML = html;
      // 空值项选中态
      var rootItem = pop.querySelector('.dp-root-item');
      if (rootItem) rootItem.classList.toggle('sel', !sel.value);
      var empty = tree.querySelector('.dp-empty');
      if (empty && inst.kw) empty.textContent = '没有匹配的部门';
    }

    function selectValue(v, label) {
      sel.value = v;
      try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      close();
      syncTrigger(); render();
      if (typeof opts.onSelect === 'function') opts.onSelect(v, label);
    }

    function open() {
      closeAll(inst);
      inst.kw = '';
      inst.flat = currentFlat();
      pop.querySelector('.dp-search').value = '';
      // 默认展开：有选中项时展开其祖先链；否则根级展开
      var cur = sel.value ? inst.flat.find(function (d) { return nodeValue(d, mode) === sel.value; }) : null;
      inst.collapsed = {};
      /* 默认：折叠所有含子部门的节点 → 只显示一级部门，用户逐级展开 */
      if (!cur) {
        inst.flat.forEach(function (d) {
          if (inst.flat.some(function (x) { return x.parentId === d.id; })) inst.collapsed[d.id] = true;
        });
      }
      render();
      wrap.classList.add('open');
      // 浮层靠右对齐（避免超出视口右缘）
      try {
        var r = trigger.getBoundingClientRect();
        pop.classList.toggle('dp-right', (r.left + 320 > window.innerWidth));
        // 若祖先链存在 overflow:hidden，浮层会被裁剪 → 改用 fixed 定位到 body
        var clipped = false, p = wrap.parentNode, guard = 12;
        while (p && guard-- > 0) {
          var ov = (p.style && p.style.overflow) || '';
          try { ov = ov || (window.getComputedStyle && window.getComputedStyle(p).overflow) || ''; } catch (e) {}
          if (ov && ov.indexOf('hidden') >= 0) { clipped = true; break; }
          p = p.parentNode;
        }
        if (clipped) {
          pop.style.position = 'fixed';
          pop.style.left = r.left + 'px';
          pop.style.top = (r.bottom + 5) + 'px';
          pop.classList.remove('dp-right');
        } else {
          pop.style.position = '';
          pop.style.left = '';
          pop.style.top = '';
        }
      } catch (e) {}
    }
    function close() { wrap.classList.remove('open'); }
    function closeAll(except) {
      pickerInstances.forEach(function (x) { if (x !== except) x.wrap.classList.remove('open'); });
    }

    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      if (wrap.classList.contains('open')) close(); else open();
    });
    pop.addEventListener('click', function (e) {
      e.stopPropagation();
      var fold = e.target.closest('[data-fold]');
      if (fold) {
        var id = fold.getAttribute('data-fold');
        if (inst.collapsed[id]) delete inst.collapsed[id]; else inst.collapsed[id] = 1;
        render();
        return;
      }
      var root = e.target.closest('.dp-root-item');
      if (root) { selectValue('', rootLabel); return; }
      var node = e.target.closest('.dp-node');
      if (node) { selectValue(node.getAttribute('data-val'), node.querySelector('.dp-nm').textContent); return; }
      var tool = e.target.closest('[data-act]');
      if (tool) {
        var act = tool.getAttribute('data-act');
        inst.collapsed = {};
        if (act === 'collapse') {
          // 折叠所有含子部门的节点（含一级）→ 只剩一级部门可见
          inst.flat.forEach(function (d) {
            if (inst.flat.some(function (x) { return x.parentId === d.id; })) inst.collapsed[d.id] = 1;
          });
        }
        render();
      }
    });
    var searchEl = pop.querySelector('.dp-search');
    searchEl.addEventListener('input', function () {
      inst.kw = (this.value || '').trim().toLowerCase();
      // 搜索时自动全部展开，避免命中项被折叠隐藏
      inst.collapsed = {};
      render();
    });
    // 原 select 被外部程序改值（如场景切换）时同步触发器
    sel.addEventListener('change', function () { syncTrigger(); if (wrap.classList.contains('open')) render(); });

    inst.refresh = function () { inst.flat = currentFlat(); syncTrigger(); render(); };
    /* 动态设置排除子树（部门管理「编辑 / 调整上级」时排除自身及子孙，防循环引用） */
    inst.setExclude = function (id) { opts.excludeId = id || null; inst.refresh(); };
    inst.refresh();
    return inst;
  }

  /* 数据层变化时刷新所有已挂载的树选择器（跨标签页 / 部门管理改动后同步） */
  function refreshDeptPickers() {
    pickerInstances.forEach(function (x) { try { x.refresh(); } catch (e) {} });
  }

  /* ===== 自动挂载：给 <select> 加 data-dept-picker 即可，无需手写 JS =====
   * 支持属性：data-dp-mode(path|id|name)、data-dp-placeholder、data-dp-root、
   *           data-dp-width、data-dp-exclude、data-dp-nofilter（不过滤）。
   * DOMContentLoaded 时自动挂载；若脚本在 DOMContentLoaded 之后才加载（body 末尾），立即执行。 */
  function autoMount() {
    var sels = document.querySelectorAll('select[data-dept-picker]');
    Array.prototype.forEach.call(sels, function (sel) {
      if (sel._dpMounted) return;
      sel._dpMounted = true;
      var o = {
        valueMode: sel.getAttribute('data-dp-mode') || 'path',
        placeholder: sel.getAttribute('data-dp-placeholder') || undefined,
        rootLabel: sel.getAttribute('data-dp-root') || undefined,
        width: parseInt(sel.getAttribute('data-dp-width'), 10) || undefined,
        excludeId: sel.getAttribute('data-dp-exclude') || undefined,
        showRoot: sel.getAttribute('data-dp-show-root') !== 'false'
      };
      /* data-dp-filter="head"：只显示设有部门主管的部门（额度管理视角切换用） */
      if (sel.getAttribute('data-dp-filter') === 'head') {
        var raw = read();
        var headIds = {};
        raw.forEach(function (d) {
          if ((d.emps || []).some(function (e) { return e.role === '部门主管'; })) headIds[d.id] = 1;
        });
        o.nodeFilter = function (d) { return !!headIds[d.id]; };
      }
      // 首项文字作为 placeholder（若未显式指定）
      if (!o.placeholder && sel.options && sel.options.length) {
        o.placeholder = sel.options[0].textContent;
      }
      mountDeptPicker(sel, o);
    });
  }

  // 内部点击/Esc 关闭
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function () {
      pickerInstances.forEach(function (x) { x.wrap.classList.remove('open'); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') pickerInstances.forEach(function (x) { x.wrap.classList.remove('open'); });
    });
    window.addEventListener('storage', function (e) {
      if (e.key === STORAGE_KEY || e.key === MODEL_STATE_KEY) refreshDeptPickers();
    });
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', autoMount);
    } else {
      // 脚本在 body 末尾加载：DOM 已就绪，但可能还有后续动态生成的 select，
      // 立即挂一次 + 再挂一次（微任务）覆盖两种情况
      autoMount();
      try { Promise.resolve().then(autoMount); } catch (e) { setTimeout(autoMount, 0); }
    }
  }
})();
