/* ============================================================
 * 企业端 · 公共左侧导航栏（全站唯一导航来源）
 * ------------------------------------------------------------
 * 所有原型页面通过 <script src="sidebar.js"></script> 引用，
 * 并调用 renderSidebar(activeKey) 渲染。修改菜单只改本文件，
 * 全站 12 个页面同步生效。
 *
 * 用法：<script>renderSidebar('workbench')</script>
 * activeKey:
 *   workbench 工作台 / image AI图片 / video AI视频 / drama AI短剧
 *   image-record 图片生成记录 / video-record 视频生成记录 / drama-record 短剧创作记录
 *   market 模型广场 / works 我的作品 / members 成员管理 / dept 部门管理
 *   scope 模型范围控制 / quota 额度管理 / api API管理 / cost 费用中心 / usage 用量分析 / my-api 我的API
 *   （企业信息入口已迁移到底部「所属企业」卡片）
 *
 * 状态标识：
 *   done: true  → 显示「已完成」
 *   todo: true  → 显示「未开发」（无需测试）
 * ============================================================ */
(function () {
  /* 「已完成 / 未开发」标识样式（内联注入，避免依赖各页 nav.css 同步） */
  (function ensureDoneStyle(){
    if (document.getElementById('sb-done-style')) return;
    var st = document.createElement('style');
    st.id = 'sb-done-style';
    st.textContent = '.nav-item .done{font-size:9px;padding:1px 5px;border-radius:4px;line-height:1.5;font-family:var(--nav-font-mono,monospace);background:rgba(22,163,74,0.10);color:#16a34a;border:1px solid rgba(22,163,74,0.35);white-space:nowrap;flex-shrink:0;}'
                   + '.nav-item .todo{font-size:9px;padding:1px 5px;border-radius:4px;line-height:1.5;font-family:var(--nav-font-mono,monospace);background:rgba(100,116,139,0.10);color:#64748b;border:1px solid rgba(100,116,139,0.35);white-space:nowrap;flex-shrink:0;}';
    document.head.appendChild(st);
  })();

  /* Lucide 风格线性图标（16px，stroke=currentColor），替代 emoji */
  function icon(paths) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
         + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  }
  var ICONS = {
    workbench:     icon('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
    text:          icon('<path d="M4 7V5h16v2"/><path d="M12 5v14"/><path d="M9 19h6"/>'),
    image:         icon('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-4.35-4.35a1.5 1.5 0 0 0-2.12 0L6 20"/>'),
    voice:         icon('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1"/><path d="M12 18v4"/><path d="M8 22h8"/>'),
    video:         icon('<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-3v10l-6-3"/>'),
    drama:         icon('<path d="M4 5h16v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="m10 9 5 3-5 3z"/>'),
    'image-record':icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>'),
    'video-record':icon('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/>'),
    market:        icon('<path d="M14 3h-4a2 2 0 0 0-2 2v1H6a2 2 0 0 0-2 2v4a2 2 0 0 1 0 4v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4a2 2 0 0 1 0-4V8a2 2 0 0 0-2-2h-2V5a2 2 0 0 0-2-2z"/>'),
    works:         icon('<path d="M3 8a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    members:       icon('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M17.5 14.3a6.5 6.5 0 0 1 4 5.7"/>'),
    dept:          icon('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 21v-4h6v4"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2"/>'),
    scope:         icon('<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.5"/>'),
    quota:         icon('<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/>'),
    api:           icon('<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    cost:          icon('<circle cx="12" cy="12" r="9"/><path d="M9 9.5a2.5 2.5 0 0 1 5 .3c0 1.7-2.5 2.2-2.5 2.2s-2.5.5-2.5 2.2a2.5 2.5 0 0 0 5 .3"/><path d="M12 7v1.5M12 15.5V17"/>'),
    usage:         icon('<path d="M3 3v15a2 2 0 0 0 2 2h16"/><path d="M7 14l4-4 3 3 5-6"/>'),
    info:          icon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>')
  };
  ICONS.canvas = icon('<rect x="3" y="3" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/><path d="M10 6h2a3 3 0 0 1 3 3v6"/><circle cx="19" cy="6" r="2"/>');
  ICONS.education = icon('<path d="M2 8l10-4 10 4-10 4z"/><path d="M6 10v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/><path d="M22 8v6"/><circle cx="12" cy="12" r="0.01"/>');
  ICONS.esports = icon('<path d="M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5.4 1.8L14.4 14H9.6l-1.2 1.8A3 3 0 0 1 3 14v-2a4 4 0 0 1 4-4z"/><path d="M7 11v4M5 13h4"/><circle cx="16.5" cy="12" r=".9"/><circle cx="18.5" cy="14" r=".9"/>');
  ICONS['my-api'] = ICONS.api;
  ICONS['voice-record'] = ICONS['image-record'];
  ICONS['drama-record'] = ICONS.drama;
  ICONS['voice-clone'] = ICONS.voice;
  ICONS['usage-detail'] = icon('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>');

  /* 统一菜单数据：href 存在则真实跳转；否则调用 navTip 提示（缺页演示） */
  var NAV = [
    {
      label: '导航',
      items: [
        { key: 'workbench', title: '工作台', href: '1企业端-工作台-prototype.html', done: true }
      ]
    },
    {
      label: 'AIGC 服务',
      items: [
        { key: 'text', title: 'AI 文本生成', href: '2AI文本生成-prototype.html', done: true },
        { key: 'image', title: 'AI 图片生成', href: '3AI图片生成-prototype.html', done: true },
        { key: 'voice', title: 'AI 语音生成', href: '18AI语音生成-prototype.html', todo: true },
        { key: 'video', title: 'AI 视频生成', href: '5AI视频生成-prototype.html', done: true },
        { key: 'drama', title: 'AI 短剧', href: '21AI短剧-prototype.html', todo: true },
        { key: 'canvas', title: 'AI 无限画布', href: '24无限画布.html', todo: true },
        { key: 'education', title: 'AI 教育', href: '27AI教育-prototype.html', done: true },
        { key: 'esports', title: 'AI 电竞', href: '28AI电竞-prototype.html', done: true }
      ]
    },
    {
      label: '创作记录',
      items: [
        { key: 'image-record', title: '图片生成记录', href: '4图片生成记录-prototype.html', done: true },
        { key: 'voice-record', title: '语音生成记录', href: '19语音生成记录-prototype.html', todo: true },
        { key: 'video-record', title: '视频生成记录', href: '6视频生成记录-prototype.html', done: true },
        { key: 'drama-record', title: '短剧创作记录', href: '22短剧创作记录-prototype.html', todo: true }
      ]
    },
    {
      label: '模型与作品',
      items: [
        { key: 'market', title: '模型广场', href: '7企业模型广场-prototype.html', done: true },
        { key: 'works', title: '我的作品', href: '8我的作品-prototype.html', todo: true }
      ]
    },
    {
      label: '企业管理',
      items: [
        { key: 'members', title: '成员管理', href: '9成员管理-prototype.html', adm: true, done: true },
        { key: 'dept', title: '部门管理', href: '10企业部门管理-prototype.html', adm: true, done: true },
        { key: 'voice-clone', title: '克隆音色库', href: '20克隆音色库-prototype.html', adm: true, todo: true }
      ]
    },
    {
      label: '资源管理',
      items: [
        { key: 'scope', title: '模型范围控制', href: '11企业模型范围控制-prototype.html', adm: true, done: true },
        { key: 'quota', title: '额度管理', href: '12企业额度管理-prototype.html', adm: true, done: true },
        { key: 'api', title: 'API 管理', href: '16企业API管理-prototype.html', adm: true, done: true },
        { key: 'cost', title: '费用中心', href: '13企业费用中心-prototype.html', adm: true, done: true },
        { key: 'usage', title: '用量分析', href: '14企业用量分析-prototype.html', adm: true, done: true },
        { key: 'usage-detail', title: '调用记录', href: '企业调用记录.html', adm: true, done: true }
      ]
    },
    {
      label: '设置',
      items: [
        { key: 'my-api', title: '我的 API', href: '17我的API-prototype.html', done: true }
      ]
    }
  ];

  function renderSidebar(activeKey) {
    var root = document.getElementById('sidebar-root');
    if (!root) return;
    var html = '';
    html += '<div class="side-logo">'
          +   '<div class="mark">'
          +     '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">'
          +       '<path d="M12 2.5 19.5 7v10L12 21.5 4.5 17V7z" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>'
          +       '<path d="M12 7.2 15.6 9.4v5.2L12 16.8l-3.6-2.2V9.4z" fill="#fff" opacity="0.92"/>'
          +     '</svg>'
          +   '</div>'
          +   '<div>'
          +     '<div class="t1">海纳智算Token平台</div>'
          +     '<div class="t2">企业工作台</div>'
          +   '</div>'
          + '</div>';
    html += '<nav class="side-nav">';
    NAV.forEach(function (group) {
      html += '<div class="nav-label">' + group.label + '</div>';
      group.items.forEach(function (it) {
        var isActive = it.key === activeKey;
        var cls = isActive ? 'nav-item active' : 'nav-item';
        var click = '';
        if (!isActive) {
          click = it.href
            ? " onclick=\"location.href='" + it.href + "'\""
            : " onclick=\"navTip('" + it.tip + "')\"";
        }
        var iconSvg = ICONS[it.key] || ICONS.workbench;
        var tip = it.todo ? ' title="未开发，无需测试"' : '';
        html += '<div class="' + cls + '"' + click + tip + '>'
              +   '<span class="ico">' + iconSvg + '</span>'
              +   '<span class="txt">' + it.title + '</span>'
              +   (it.done ? '<span class="done">已完成</span>' : '')
              +   (it.todo ? '<span class="todo">未开发</span>' : '')
              +   (it.phase ? '<span class="done">' + it.phase + '</span>' : '')
              +   (it.adm ? '<span class="adm">管理</span>' : '')
              + '</div>';
      });
    });
    html += '</nav>';
    html += '<div class="side-foot foot-link' + (activeKey==='info' ? ' foot-active' : '') + '" onclick="location.href=\'15企业信息-prototype.html\'" title="查看企业信息" role="button" tabindex="0">'
          +   '<div class="foot-brand"><span class="foot-badge">晨</span>'
          +     '<div class="foot-co"><div class="co-label">所属企业</div>'
          +     '<div class="co">晨光文创科技有限公司</div></div>'
          +     '<span class="foot-arrow">›</span>'
          +   '</div>'
          + '</div>';
    root.innerHTML = html;
  }

  window.renderSidebar = renderSidebar;
})();
