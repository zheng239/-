/* ============================================================
 * 企业端 · 公共顶部导航栏（全站唯一 topbar 来源）
 * ------------------------------------------------------------
 * 所有原型页面通过 <script src="topbar.js"></script> 引用，
 * 并调用 renderTopbar(activeKey) 渲染。修改顶栏（余额、账号、
 * 提醒）只改本文件，全站 12 个页面同步生效。
 *
 * 用法：<script>renderTopbar('cost')</script>
 * activeKey 与 sidebar.js 保持一致：
 *   workbench 工作台 / image AI图片 / video AI视频 / market 模型广场
 *   works 我的作品 / members 成员管理 / dept 部门管理 / scope 模型范围控制
 *   quota 额度管理 / api API管理 / cost 费用中心 / usage 用量分析 / my-api 我的API / info 企业信息 / profile 个人中心
 *
 * 头像交互（参考政府端 gov-topbar.js）：
 *   鼠标浮动头像 → 下拉框（个人中心 / 修改密码 / 退出登录）
 *   点击「个人中心」→ 跳转个人中心页（26个人中心-prototype.html），员工视角带 ?as=emp；
 *   该页保存的头像与昵称存 localStorage，顶栏跨页面读取
 *   点击「修改密码」→ 弹出修改密码弹框（原密码 / 新密码 / 确认新密码，
 *   带校验），样式与弹框结构自包含（ep- 前缀），不依赖页面自身 modal 样式。
 * ============================================================ */
(function () {
  /* 面包屑：分组 / 页面名（工作台无分组前缀，与原设计一致） */
  var CRUMB = {
    workbench: { title: '工作台' },
    text:      { group: 'AIGC 服务', title: 'AI 文本生成' },
    image:     { group: 'AIGC 服务', title: 'AI 图片生成' },
    'image-record': { group: '创作记录', title: '图片生成记录' },
    voice:     { group: 'AIGC 服务', title: 'AI 语音生成' },
    video:     { group: 'AIGC 服务', title: 'AI 视频生成' },
    'video-record': { group: '创作记录', title: '视频生成记录' },
    'voice-record': { group: '创作记录', title: '语音生成记录' },
    'drama-record': { group: '创作记录', title: '短剧创作记录' },
    'voice-clone':  { group: '企业管理', title: '克隆音色库' },
    drama:     { group: 'AIGC 服务', title: 'AI 短剧' },
    canvas:    { group: 'AIGC 服务', title: 'AI 无限画布' },
    education: { group: 'AIGC 服务', title: 'AI 教育' },
    esports:   { group: 'AIGC 服务', title: 'AI 电竞' },
    market:    { group: 'AIGC 服务', title: '模型广场' },
    works:     { group: 'AIGC 服务', title: '我的作品' },
    members:   { group: '企业管理', title: '成员管理' },
    dept:      { group: '企业管理', title: '部门管理' },
    scope:     { group: '资源管理', title: '模型范围控制' },
    quota:     { group: '资源管理', title: '额度管理' },
    api:        { group: '资源管理', title: 'API 管理' },
    cost:      { group: '资源管理', title: '费用中心' },
    usage:     { group: '资源管理', title: '用量分析' },
    'my-api':  { group: '设置',     title: '我的 API' },
    info:      { group: '设置',     title: '企业信息' },
    profile:   { group: '设置',     title: '个人中心' }
  };

  /* 铃铛行为：保留各页原有交互（页面内函数在点击时才求值） */
  var BELL = {
    workbench: {
      onclick: "showToast('「新品功能演示视频」已生成完成，可在视频生成记录查看','info')",
      title: '1 条未读消息',
      dot: true
    },
    quota: {
      onclick: "showToast('暂无新消息（额度预警本期不发通知，用量状态见列表进度条）','info')",
      title: '暂无未读消息',
      dot: false
    },
    api: {
      onclick: "showToast('本月有 3 条 API 异常调用，请关注','warning')",
      title: '3 条 API 异常调用',
      dot: true
    },
    'my-api': {
      onclick: "showToast('本月 API 已消耗 1,284.620 积分','info')",
      title: '本月 API 已消耗 1,284.620 积分',
      dot: false
    },
    cost: {
      onclick: "switchTabByName('recharge');showToast('1 笔充值待运营方确认到账','info')",
      dot: true
    },
    works: {
      onclick: "showToast('「企业介绍短视频初稿」已生成完成，可在我的作品查看','info')",
      dot: false
    },
    _default: {
      onclick: "showToast('暂无新消息','info')",
      dot: false
    }
  };

  /* 企业余额：统一口径，可点击跳转费用中心（费用中心本页不跳） */
  var CREDIT_HREF = '13企业费用中心-prototype.html';
  var PROFILE_HREF = '26个人中心-prototype.html';

  /* 积分明细（悬浮展示）：账户总积分 = 进行中任务占用 + 可用积分，精确到小数点后2位 */
  var CREDIT_FROZEN = 1326.80;
  var CREDIT_AVAILABLE = Infinity; /* 测试账号：额度不限 */
  var CREDIT_TOTAL = Infinity;

  function fmtCredit(n) {
    if (n === Infinity) return '不限';
    return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /* 积分图标：自包含渐变硬币形 SVG（不依赖各页面自身图标 sprite，随顶栏到处可用） */
  var CREDIT_ICON =
    '<svg class="credit-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="creditGemGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0" stop-color="#60a5fa"/>' +
        '<stop offset="0.55" stop-color="#2563eb"/>' +
        '<stop offset="1" stop-color="#7c3aed"/>' +
      '</linearGradient></defs>' +
      '<circle cx="12" cy="12" r="10" fill="url(#creditGemGrad)"/>' +
      '<path d="M13.2 4.8 7.6 13.1H10.8L10.1 19.2 16 11.1H12.6L13.2 4.8Z" fill="#fff" fill-opacity=".92"/>' +
    '</svg>';

  var CREDIT_HTML = CREDIT_ICON + ' 企业可用积分 <b>' + fmtCredit(CREDIT_AVAILABLE) + '</b>';

  /* ===== 注入公共样式（下拉框 + 修改密码弹框，ep- 前缀自包含） =====
   * 注意：颜色/字体全部硬编码（与工作台浅色主题一致），
   * 不依赖各页面自身 :root 变量，保证全站弹层样式统一。 */
  function injectStyle() {
    if (document.getElementById('epTopbarStyle')) return;
    var style = document.createElement('style');
    style.id = 'epTopbarStyle';
    style.textContent =
      /* 积分图标 */
      '.credit-icon{width:17px;height:17px;flex-shrink:0;vertical-align:-3px;}' +
      /* 积分明细悬浮框（鼠标浮动于企业余额上展示） */
      '.credit-box{position:relative;padding-bottom:10px;margin-bottom:-10px;}' +
      '.credit-dropdown{display:none;position:absolute;top:100%;right:0;background:#fff;border:1px solid #e3e8f0;border-radius:10px;box-shadow:0 8px 30px rgba(16,24,40,0.12);min-width:200px;padding:10px 12px;z-index:60;font-family:"PingFang SC","Microsoft YaHei","Segoe UI",sans-serif;}' +
      '.credit-box:hover .credit-dropdown{display:block;}' +
      '.credit-dropdown-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:5px 2px;font-size:12.5px;color:#6b7488;white-space:nowrap;}' +
      '.credit-dropdown-row b{font-variant-numeric:tabular-nums;font-weight:700;color:#1b2334;}' +
      '.credit-dropdown-row.total b{color:#2563eb;}' +
      '.credit-dropdown-row.available b{color:#16a34a;}' +
      '.credit-dropdown-divider{height:1px;background:#e3e8f0;margin:2px 2px 4px;}' +
      /* 头像下拉（与政府端 avatar-dropdown 一致） */
      '.avatar-box{position:relative;padding-bottom:10px;margin-bottom:-10px;}' +
      '.avatar-dropdown{display:none;position:absolute;top:100%;right:0;background:#fff;border:1px solid #e3e8f0;border-radius:10px;box-shadow:0 8px 30px rgba(16,24,40,0.12);min-width:150px;padding:6px;z-index:60;}' +
      '.avatar-box:hover .avatar-dropdown{display:block;}' +
      '.avatar-dropdown-item{padding:9px 12px;font-size:13px;border-radius:4px;cursor:pointer;white-space:nowrap;color:#1b2334;}' +
      '.avatar-dropdown-item:hover{background:#f6f8fc;color:#2563eb;}' +
      '.avatar-dropdown-item.danger:hover{color:#dc2626;}' +
      '.avatar-dropdown-divider{height:1px;background:#e3e8f0;margin:4px 2px;}' +
      /* 修改密码弹框 */
      '.ep-modal-mask{display:none;position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:250;align-items:center;justify-content:center;}' +
      '.ep-modal-mask.open{display:flex;}' +
      '.ep-modal{background:#fff;border-radius:10px;width:400px;max-width:92vw;box-shadow:0 12px 48px rgba(0,0,0,0.2);font-family:"PingFang SC","Microsoft YaHei","Segoe UI",sans-serif;}' +
      '.ep-modal-head{display:flex;align-items:center;justify-content:space-between;padding:18px 22px 0;}' +
      '.ep-modal-head h3{font-size:16px;margin:0;color:#1b2334;}' +
      '.ep-modal-close{cursor:pointer;font-size:17px;color:#6b7488;background:none;border:none;padding:4px;}' +
      '.ep-modal-body{padding:16px 22px 22px;}' +
      '.ep-field{margin-bottom:14px;}' +
      '.ep-field label{display:block;font-size:13px;margin-bottom:5px;color:#6b7488;}' +
      '.ep-field input{width:100%;height:34px;padding:0 11px;border:1px solid #e3e8f0;border-radius:6px;font-size:13px;font-family:inherit;outline:none;box-sizing:border-box;}' +
      '.ep-field input:focus{border-color:#2563eb;}' +
      '.ep-field .ep-err{display:none;font-size:12px;color:#dc2626;margin-top:4px;}' +
      '.ep-field.invalid input{border-color:#dc2626;}' +
      '.ep-field.invalid .ep-err{display:block;}' +
      '.ep-modal-footer{display:flex;gap:10px;margin-top:4px;}' +
      '.ep-btn{flex:1;display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 14px;border-radius:6px;font-size:13px;border:1px solid #e3e8f0;background:#fff;color:#1b2334;cursor:pointer;font-family:inherit;}' +
      '.ep-btn:hover{color:#2563eb;border-color:#2563eb;}' +
      '.ep-btn-primary{background:#2563eb;border-color:#2563eb;color:#fff;}' +
      '.ep-btn-primary:hover{background:#1d4ed8;}';
    document.head.appendChild(style);
  }

  /* 个人信息（原型演示数据；员工视角对应 my-api 页）。修改后存 localStorage，跨页面保持一致 */
  var PROFILE_DEFAULT = {
    admin: { nick: '李经理', role: '企业管理员', phone: '13812345678', email: 'li.manager@weilan.com', avatar: '' },
    emp:   { nick: '周雨桐', role: '员工',       phone: '13920462046', email: 'zhouyt@weilan.com',    avatar: '' }
  };
  function profileKey(isEmployee) { return isEmployee ? 'emp' : 'admin'; }
  window.epGetProfile = function (isEmployee) {
    var k = profileKey(isEmployee), p = {}, saved = null;
    try { saved = JSON.parse(localStorage.getItem('ep_profile_' + k) || 'null'); } catch (e) {}
    for (var f in PROFILE_DEFAULT[k]) p[f] = (saved && saved[f] != null) ? saved[f] : PROFILE_DEFAULT[k][f];
    return p;
  };
  window.epSaveProfile = function (isEmployee, p) {
    try { localStorage.setItem('ep_profile_' + profileKey(isEmployee), JSON.stringify(p)); } catch (e) {}
  };
  /* 头像渲染：有图用图，无图取昵称首字 */
  window.epPaintAvatar = function (el, p) {
    el.style.backgroundImage = p.avatar ? 'url(' + p.avatar + ')' : '';
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
    el.textContent = p.avatar ? '' : (p.nick || ' ').charAt(0);
  };
  window.epApplyTopbarProfile = function (isEmployee) {
    var p = window.epGetProfile(isEmployee);
    var a = document.getElementById('epTopAvatar'), n = document.getElementById('epTopName');
    if (a) window.epPaintAvatar(a, p);
    if (n) n.textContent = p.nick;
  };

  /* ===== 注入修改密码弹框结构（每个页面仅一次） ===== */
  function injectPwdModal() {
    if (document.getElementById('epPwdMask')) return;
    var div = document.createElement('div');
    div.innerHTML =
      '<div class="ep-modal-mask" id="epPwdMask" onclick="if(event.target===this)epClosePwdModal()">' +
        '<div class="ep-modal">' +
          '<div class="ep-modal-head"><h3>修改密码</h3><button class="ep-modal-close" onclick="epClosePwdModal()">✕</button></div>' +
          '<div class="ep-modal-body">' +
            '<div class="ep-field" id="epFOld">' +
              '<label>原密码</label>' +
              '<input type="password" id="epOldPwd" placeholder="请输入当前密码">' +
              '<div class="ep-err">请输入原密码</div>' +
            '</div>' +
            '<div class="ep-field" id="epFNew">' +
              '<label>新密码</label>' +
              '<input type="password" id="epNewPwd" placeholder="至少8位，含字母和数字">' +
              '<div class="ep-err">密码至少8位，需包含字母和数字</div>' +
            '</div>' +
            '<div class="ep-field" id="epFConfirm">' +
              '<label>确认新密码</label>' +
              '<input type="password" id="epConfirmPwd" placeholder="请再次输入新密码">' +
              '<div class="ep-err">两次输入的密码不一致</div>' +
            '</div>' +
            '<div class="ep-modal-footer">' +
              '<button class="ep-btn" onclick="epClosePwdModal()">取消</button>' +
              '<button class="ep-btn ep-btn-primary" onclick="epSubmitPwd()">确认修改</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(div.firstElementChild);
  }

  function renderTopbar(key) {
    var root = document.getElementById('topbar-root');
    if (!root) return;

    var c = CRUMB[key] || { title: '' };
    var crumb = c.group ? c.group + ' / <b>' + c.title + '</b>' : '<b>' + c.title + '</b>';
    var b = BELL[key] || BELL._default;

    var creditClick = key === 'cost'
      ? ''
      : " onclick=\"location.href='" + CREDIT_HREF + "'\"";
    var bellTitle = b.title ? ' title="' + b.title + '"' : '';

    var html = '';
    html += '<div class="crumb">' + crumb + '</div>';
    html += '<div class="top-actions">';
    html += '<div class="credit-box">';
    html += '<span class="credit-chip"' + creditClick + '>' + CREDIT_HTML + '</span>';
    html += '<div class="credit-dropdown">'
          +   '<div class="credit-dropdown-row total"><span>企业总积分</span><b>' + fmtCredit(CREDIT_TOTAL) + (CREDIT_TOTAL===Infinity?'':' 积分') + '</b></div>'
          +   '<div class="credit-dropdown-row"><span>进行中任务占用</span><b>' + fmtCredit(CREDIT_FROZEN) + ' 积分</b></div>'
          +   '<div class="credit-dropdown-divider"></div>'
          +   '<div class="credit-dropdown-row available"><span>企业可用积分</span><b>' + fmtCredit(CREDIT_AVAILABLE) + (CREDIT_AVAILABLE===Infinity?'':' 积分') + '</b></div>'
          + '</div>';
    html += '</div>';
    html += '<span class="bell"' + bellTitle + ' onclick="' + b.onclick + '">🔔'
          + (b.dot ? '<span class="dot"></span>' : '') + '</span>';
    /* 头像：浮动显示下拉（修改密码 / 退出登录），参考政府端 gov-topbar.js */
    var isEmployee = key === 'my-api';
    /* 个人中心：员工视角带上身份；已在本页不跳转 */
    var profileClick = key === 'profile'
      ? "window.scrollTo({top:0,behavior:'smooth'})"
      : "location.href='" + PROFILE_HREF + (isEmployee ? '?as=emp' : '') + "'";
    html += '<div class="avatar-box">'
          +   '<div class="avatar" id="epTopAvatar">' + (isEmployee ? '周' : '李') + '</div>'
          +   '<span style="font-size:13px" id="epTopName">' + (isEmployee ? '周雨桐' : '李经理') + '</span>'
          +   '<span class="role-badge">' + (isEmployee ? '员工' : '企业管理员') + '</span>'
          +   '<div class="avatar-dropdown">'
          +     '<div class="avatar-dropdown-item" onclick="' + profileClick + '">个人中心</div>'
          +     '<div class="avatar-dropdown-item" onclick="epOpenPwdModal()">修改密码</div>'
          +     '<div class="avatar-dropdown-divider"></div>'
          +     '<div class="avatar-dropdown-item danger" onclick="logout()">退出登录</div>'
          +   '</div>'
          + '</div>';
    html += '</div>';

    root.innerHTML = html;

    /* 一次性注入公共样式与弹框结构 */
    injectStyle();
    injectPwdModal();
    window.epApplyTopbarProfile(isEmployee);
  }

  window.renderTopbar = renderTopbar;
})();

/* ===== 退出登录（原型演示） ===== */
function logout() {
  showToast('原型演示：已退出登录', 'info');
}

/* ===== 修改密码弹框 ===== */
function epOpenPwdModal() {
  ['epOldPwd', 'epNewPwd', 'epConfirmPwd'].forEach(function (id) { document.getElementById(id).value = ''; });
  ['epFOld', 'epFNew', 'epFConfirm'].forEach(function (id) { document.getElementById(id).classList.remove('invalid'); });
  document.getElementById('epPwdMask').classList.add('open');
}
function epClosePwdModal() {
  document.getElementById('epPwdMask').classList.remove('open');
}
function epSubmitPwd() {
  var oldPwd = document.getElementById('epOldPwd').value;
  var newPwd = document.getElementById('epNewPwd').value;
  var confirmPwd = document.getElementById('epConfirmPwd').value;
  var pass = true;

  var fOld = document.getElementById('epFOld');
  fOld.classList.toggle('invalid', !oldPwd);
  pass = !!oldPwd && pass;

  var newOk = newPwd.length >= 8 && /[A-Za-z]/.test(newPwd) && /\d/.test(newPwd);
  var fNew = document.getElementById('epFNew');
  fNew.classList.toggle('invalid', !newOk);
  pass = newOk && pass;

  var confirmOk = newOk && confirmPwd === newPwd;
  var fConfirm = document.getElementById('epFConfirm');
  fConfirm.classList.toggle('invalid', !confirmOk);
  pass = confirmOk && pass;

  if (!pass) return;
  epClosePwdModal();
  showToast('登录密码已修改，下次登录请使用新密码');
}
