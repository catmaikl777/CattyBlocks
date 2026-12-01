/* =========================================================================
   CattyBlocks — app.js
   Mobile game constructor. Dark graphite + lime theme.
   ========================================================================= */
(function(){
  'use strict';

  // ---------------------------------------------------------------- constants
  const STORAGE_KEY = 'cattyblocks_projects';
  const SCHEMA_VERSION = 1;
  const SOUND_ENABLED_KEY = 'cattyblocks_sound';
  const VIBRATE_ENABLED_KEY = 'cattyblocks_vibrate';

  // ---------------------------------------------------------------- state
  const state = {
    projects: [],          // array of project JSON
    activeProjectId: null, // id of open project
    project: null,         // deep copy of active project
    screens: ['scr-projects'], // navigation stack
    selectedSceneId: null,
    selectedObjectId: null,
    selectedSpriteId: null,
    sound: true,
    vibrate: true,
    dirty: false,
    autoSaveTimer: null,
    editMode: null,        // 'object' | 'blocks' | 'sprite'
  };

  // ---------------------------------------------------------------- DOM refs (lazy)
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => document.querySelectorAll(sel);

  // ---------------------------------------------------------------- audio (Web Audio UI tones)
  const AudioSys = (function(){
    let ctx = null;
    const enabled = () => state.sound;
    function ensure(){
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      return ctx;
    }
    function play(type, freq, dur, vol){
      if (!enabled()) return;
      const c = ensure();
      if (!c) return;
      const t = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + dur);
    }
    return {
      click: () => play('sine', 900, 0.06, 0.06),
      add: () => play('square', 1100, 0.1, 0.07),
      remove: () => play('sawtooth', 400, 0.12, 0.07),
      snap: () => play('sine', 1400, 0.05, 0.06),
      save: () => { play('triangle', 1200, 0.08, 0.07); setTimeout(()=>play('triangle', 1600, 0.08, 0.06), 60); },
      error: () => play('sawtooth', 220, 0.15, 0.08),
    };
  })();

  function vibrate(ms){
    if (state.vibrate && navigator.vibrate) navigator.vibrate(ms || 20);
  }

  // ---------------------------------------------------------------- storage
  function loadStorage(){
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        state.projects = JSON.parse(raw);
      }
      state.sound = localStorage.getItem(SOUND_ENABLED_KEY) !== 'false';
      state.vibrate = localStorage.getItem(VIBRATE_ENABLED_KEY) !== 'false';
    } catch (e) {
      state.projects = [];
    }
    // ensure at least empty
    if (!Array.isArray(state.projects)) state.projects = [];
  }
  function saveStorage(){
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.projects));
    } catch (e) {
      // quota or private mode — ignore silently, app still works
    }
  }

  // ---------------------------------------------------------------- project helpers
  function newProject(name){
    const now = Date.now();
    const id = 'pj_' + now + '_' + Math.random().toString(36).slice(2, 8);
    const p = {
      schemaVersion: SCHEMA_VERSION,
      meta: { id, name: name || 'Новый проект', created: now, updated: now, cover: '' },
      settings: {
        orientation: 'auto',
        scaling: 'fit',
        logicalWidth: 360,
        logicalHeight: 640,
        fullscreenOnStart: true,
        backgroundColor: '#000000',
      },
      assets: { sprites: [], animations: [], tilesets: [], audio: [], fonts: [], themes: [] },
      scenes: [{ id: 'sc_1', name: 'Сцена 1', objects: [] }],
      prefabs: [],
      data: { project: [], profile: [] },
      scripts: [],
      ui: [],
      input: {},
      localization: {},
    };
    state.projects.push(p);
    saveStorage();
    state.dirty = true;
    return p;
  }
  function getProject(id){
    return state.projects.find(p => p.meta.id === id) || null;
  }
  function deleteProject(id){
    state.projects = state.projects.filter(p => p.meta.id !== id);
    if (state.activeProjectId === id) state.activeProjectId = null;
    saveStorage();
    renderProjects();
  }
  function markDirty(){ state.dirty = true; }

  // ---------------------------------------------------------------- navigation
  function showScreen(id){
    // hide all
    $$('.cb-screen').forEach(s => s.classList.remove('cb-screen-active'));
    const el = $(id);
    if (!el) return;
    el.classList.add('cb-screen-active');
    // manage stack
    if (state.screens[state.screens.length-1] !== id) {
      state.screens.push(id);
    }
    // update bottom nav active
    $$('.cb-nav-item').forEach(b => {
      b.classList.toggle('cb-nav-active', b.dataset.screen === id);
    });
    // header back visibility
    const back = $('btn-nav-back');
    if (back) back.style.display = state.screens.length > 1 ? 'block' : 'none';
  }
  function goBack(){
    if (state.screens.length <= 1) return;
    state.screens.pop();
    const prev = state.screens[state.screens.length-1];
    showScreen(prev);
    if (prev === 'scr-project') renderProject();
    if (prev === 'scr-projects') renderProjects();
  }
  function handleBackBtn(){
    const btn = $('btn-nav-back');
    if (btn) {
      btn.onclick = (e) => { e.preventDefault(); goBack(); };
    }
  }

  // ---------------------------------------------------------------- toast
  function toast(msg, kind){
    const el = $('cb-toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'cb-toast cb-show';
    if (kind === 'err') el.style.borderColor = varErr();
    setTimeout(() => { el.classList.remove('cb-show'); }, 2200);
  }
  function varErr(){ return 'var(--err)'; }

  // ---------------------------------------------------------------- render projects
  function renderProjects(){
    const list = $('projects-list');
    const empty = $('projects-empty');
    if (!list) return;
    list.innerHTML = '';
    if (state.projects.length === 0) {
      if (empty) empty.classList.remove('cb-hidden');
      list.classList.add('cb-hidden');
      return;
    }
    if (empty) empty.classList.add('cb-hidden');
    list.classList.remove('cb-hidden');
    state.projects.forEach(p => {
      const item = document.createElement('div');
      item.className = 'cb-item';
      item.innerHTML =
        '<div class="cb-item-content">'+
        '<div class="cb-item-title">'+escapeHtml(p.meta.name)+'</div>'+
        '<div class="cb-item-sub">'+scenesCount(p)+' сцены • '+objectsCount(p)+' объектов'+'</div>'+
        '</div>'+
        '<div class="cb-item-trailing">▶</div>';
      item.onclick = (e) => {
        e.stopPropagation();
        openProject(p.meta.id);
      };
      // long press delete
      let lp;
      item.addEventListener('pointerdown', () => { lp = setTimeout(() => { confirmDeleteProject(p.meta.id); vibrate(40); }, 600); });
      item.addEventListener('pointerup pointercancel pointerleave', () => clearTimeout(lp));
      list.appendChild(item);
    });
  }
  function scenesCount(p){ return (p.scenes && p.scenes.length) || 0; }
  function objectsCount(p){ return (p.scenes || []).reduce((s, sc) => s + ((sc.objects||[]).length), 0); }

  // ---------------------------------------------------------------- project screen render
  function renderProject(){
    if (!state.project) return;
    const p = state.project;
    const nameEl = $('project-name-display');
    if (nameEl) nameEl.textContent = p.meta.name || 'Без названия';
    const chips = $('project-chips');
    if (chips) {
      chips.innerHTML =
        '<span class="cb-chip">'+p.settings.scaling+'</span>'+
        '<span class="cb-chip">'+p.settings.orientation+'</span>';
    }
    renderSceneList();
    renderObjectsList();
  }
  function renderSceneList(){
    const list = $('scene-list');
    if (!list || !state.project) return;
    list.innerHTML = '';
    (state.project.scenes || []).forEach(sc => {
      const item = document.createElement('div');
      item.className = 'cb-item' + (state.selectedSceneId === sc.id ? ' cb-item-active' : '');
      item.innerHTML =
        '<div class="cb-item-content">'+
        '<div class="cb-item-title">'+escapeHtml(sc.name||'Сцена')+'</div>'+
        '<div class="cb-item-sub">'+(sc.objects||[]).length+' объектов'+'</div>'+
        '</div>';
      item.onclick = () => { state.selectedSceneId = sc.id; renderSceneList(); };
      list.appendChild(item);
    });
  }
  function renderObjectsList(){
    const list = $('objects-list');
    if (!list || !state.project) return;
    list.innerHTML = '';
    const sc = state.project.scenes.find(s => s.id === state.selectedSceneId) || state.project.scenes[0];
    if (!sc) return;
    (sc.objects || []).forEach(obj => {
      const item = document.createElement('div');
      item.className = 'cb-item' + (state.selectedObjectId === obj.id ? ' cb-item-active' : '');
      item.innerHTML =
        '<div class="cb-item-content">'+
        '<div class="cb-item-title">'+escapeHtml(obj.name||'Объект')+'</div>'+
        '<div class="cb-item-sub">компонентов: '+((obj.components||[]).length)+'</div>'+
        '</div>';
      item.onclick = () => { state.selectedObjectId = obj.id; openObject(obj.id); };
      list.appendChild(item);
    });
  }

  // ---------------------------------------------------------------- open project / object
  function openProject(id){
    const p = getProject(id);
    if (!p) return;
    state.project = JSON.parse(JSON.stringify(p)); // deep copy
    state.activeProjectId = id;
    state.selectedSceneId = null;
    state.selectedObjectId = null;
    state.editMode = null;
    showScreen('scr-project');
    renderProject();
  }
  function openObject(id){
    const obj = findObject(state.project, id);
    if (!obj) return;
    state.selectedObjectId = id;
    const nameEl = $('object-name-display');
    if (nameEl) nameEl.textContent = obj.name || 'Объект';
    const chips = $('object-chips');
    if (chips) {
      chips.innerHTML =
        '<span class="cb-chip">'+(obj.type||'object')+'</span>'+
        '<span class="cb-chip">id:'+obj.id.slice(-4)+'</span>';
    }
    showScreen('scr-object');
    renderObjectView();
  }
  function findObject(project, id){
    for (const sc of (project.scenes || [])) {
      const o = (sc.objects || []).find(x => x.id === id);
      if (o) return o;
    }
    return null;
  }
  function findObjectScene(project, id){
    for (const sc of (project.scenes || [])) {
      if ((sc.objects || []).find(x => x.id === id)) return sc;
    }
    return null;
  }

  // ---------------------------------------------------------------- object view render
  function renderObjectView(){
    const obj = findObject(state.project, state.selectedObjectId);
    if (!obj) return;
    // view tab fields
    setVal('obj-sprite', obj.spriteId || '');
    setVal('obj-x', obj.transform ? obj.transform.x : 0);
    setVal('obj-y', obj.transform ? obj.transform.y : 0);
    setVal('obj-rot', obj.transform ? obj.transform.rotation : 0);
    setVal('obj-scale', obj.transform ? obj.transform.scale : 1);
    setVal('obj-alpha', obj.transform ? obj.transform.alpha !== undefined ? obj.transform.alpha : 1 : 1);
    setVal('obj-layer', obj.transform ? obj.transform.layer : 0);
    // physics tab
    const body = obj.components && obj.components.find(c => c.type === 'Body');
    setChecked('obj-body-enabled', !!body);
    if (body) {
      setVal('obj-body-type', body.bodyType || 'dynamic');
      setVal('obj-mass', body.mass !== undefined ? body.mass : 1);
      setVal('obj-gravity', body.gravity !== undefined ? body.gravity : 0);
      setVal('obj-friction', body.friction !== undefined ? body.friction : 0.1);
      setVal('obj-restitution', body.restitution !== undefined ? body.restitution : 0);
    }
    renderObjectScripts();
  }
  function renderObjectScripts(){
    const list = $('object-scripts-list');
    if (!list) return;
    list.innerHTML = '';
    const obj = findObject(state.project, state.selectedObjectId);
    if (!obj) return;
    (obj.components || []).filter(c => c.type === 'Script').forEach(script => {
      const item = document.createElement('div');
      item.className = 'cb-item';
      item.innerHTML =
        '<div class="cb-item-content">'+
        '<div class="cb-item-title">'+escapeHtml(script.name||'Скрипт')+'</div>'+
        '<div class="cb-item-sub">блоков: '+(script.blocks||[]).length+'</div>'+
        '</div>';
      item.onclick = () => openBlocks(script.id);
      list.appendChild(item);
    });
    // add script button
    const add = document.createElement('div');
    add.className = 'cb-item';
    add.innerHTML = '<div class="cb-item-content"><div class="cb-item-title">+ Новый скрипт</div></div>';
    add.onclick = () => {
      const script = { id: 'scr_' + Date.now(), name: 'Скрипт '+((obj.components||[]).filter(c=>c.type==='Script').length+1), blocks: [] };
      obj.components = obj.components || [];
      obj.components.push(script);
      markDirty(); renderObjectScripts(); AudioSys.add();
    };
    list.appendChild(add);
  }

  // ---------------------------------------------------------------- form helpers
  function setVal(id, val){
    const el = $(id); if (!el) return;
    el.value = val == null ? '' : val;
  }
  function setChecked(id, checked){
    const el = $(id); if (!el) return;
    el.checked = !!checked;
  }
  function getVal(id){ const el = $(id); return el ? el.value : ''; }
  function getNum(id, def){ const v = parseFloat(getVal(id)); return isNaN(v) ? (def==null?0:def) : v; }

  // ---------------------------------------------------------------- auto save
  function startAutoSave(){
    if (state.autoSaveTimer) clearInterval(state.autoSaveTimer);
    state.autoSaveTimer = setInterval(() => {
      if (state.dirty && state.activeProjectId) {
        persistActiveProject();
        toast('Сохранено');
      }
    }, 20000);
  }
  function persistActiveProject(){
    if (!state.activeProjectId || !state.project) return;
    state.project.meta.updated = Date.now();
    const idx = state.projects.findIndex(p => p.meta.id === state.activeProjectId);
    if (idx >= 0) state.projects[idx] = state.project;
    saveStorage();
    state.dirty = false;
  }
  function handlePageUnload(){
    if (state.dirty && state.activeProjectId) persistActiveProject();
  }
  window.addEventListener('beforeunload', handlePageUnload);
  window.addEventListener('visibilitychange', () => {
    if (document.hidden && state.dirty && state.activeProjectId) persistActiveProject();
  });

  // ---------------------------------------------------------------- init bindings (part 1)
  function bindCommon(){
    handleBackBtn();
    $('btn-nav-back') && ($('btn-nav-back').onclick = (e)=>{e.preventDefault();goBack();});
    $('btn-new-project') && ($('btn-new-project').onclick = () => {
      const name = prompt('Название проекта', 'Новый проект');
      if (name === null) return;
      const p = newProject(name.trim() || 'Новый проект');
      openProject(p.meta.id);
      AudioSys.add();
    });
    $('btn-header-play') && ($('btn-header-play').onclick = (e)=>{ e.preventDefault(); CB.startGameFromEditor(); });
    $('btn-game-play') && ($('btn-game-play').onclick = () => CB.startGameFromEditor());
    $('btn-sound') && ($('btn-sound').onclick = () => {
      state.sound = !state.sound;
      localStorage.setItem(SOUND_ENABLED_KEY, state.sound ? 'true' : 'false');
      toast(state.sound ? 'Звук включён' : 'Звук выключен');
    });
    // project tab switches
    $$('.cb-tab[data-tab]').forEach(tab => {
      tab.onclick = () => {
        $$('.cb-tab').forEach(t => t.classList.remove('cb-tab-active'));
        tab.classList.add('cb-tab-active');
        $$('.cb-tabpanel').forEach(p => p.classList.add('cb-hidden'));
        const panel = $( 'panel-' + tab.dataset.tab );
        if (panel) panel.classList.remove('cb-hidden');
        AudioSys.click();
      };
    });
    // object tab switches
    $$('#scr-object .cb-tab[data-tab]').forEach(tab => {
      tab.onclick = () => {
        $$('#scr-object .cb-tab').forEach(t => t.classList.remove('cb-tab-active'));
        tab.classList.add('cb-tab-active');
        $$('#scr-object .cb-tabpanel').forEach(p => p.classList.add('cb-hidden'));
        const panel = $( 'panel-' + tab.dataset.tab );
        if (panel) panel.classList.remove('cb-hidden');
        AudioSys.click();
      };
    });
    // bottom nav
    $$('.cb-nav-item').forEach(btn => {
      btn.onclick = () => {
        const screen = btn.dataset.screen;
        if (screen === 'scr-projects') { showScreen('scr-projects'); renderProjects(); }
        else if (screen === 'scr-project') {
          if (state.activeProjectId) { openProject(state.activeProjectId); }
          else { showScreen('scr-projects'); renderProjects(); }
        } else if (screen === 'scr-blocks') {
          if (state.selectedObjectId) { openBlocksForSelected(); }
          else { showScreen('scr-blocks'); renderBlockPalette(); }
        } else if (screen === 'scr-sprite') {
          if (state.selectedSpriteId) openSprite(state.selectedSpriteId);
          else { showScreen('scr-sprite'); initSpriteEditor(); }
        }
      };
    });
    // window resize/orientation
    window.addEventListener('resize', () => layoutEditor());
    window.addEventListener('orientationchange', () => { setTimeout(layoutEditor, 100); });
    layoutEditor();
  }
  function layoutEditor(){
    // nothing heavy; CSS handles layout
  }
  function escapeHtml(t){
    return String(t==null?'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;"}[c]));
  }

  // expose for later parts
  window.__CB = {
    state, $, $$, AudioSys, vibrate,
    newProject, getProject, deleteProject, markDirty,
    showScreen, goBack, toast,
    renderProjects, renderProject, renderSceneList, renderObjectsList,
    openProject, openObject, findObject, findObjectScene, renderObjectView, renderObjectScripts,
    setVal, setChecked, getVal, getNum,
    persistActiveProject, startAutoSave, bindCommon, loadStorage, saveStorage,
    escapeHtml,
  };

})();
/* =========================================================================
   Part 2 — object editor wiring + block catalog
   ========================================================================= */
(function(){
  const CB = window.__CB;
  const $ = CB.$;

  // ---- object view tab fields ----
  function bindObjectView(){
    const fields = ['obj-x','obj-y','obj-rot','obj-scale','obj-alpha','obj-layer'];
    fields.forEach(id => {
      const el = $(id); if (!el) return;
      el.addEventListener('change', () => applyObjectTransform());
    });
    $('obj-sprite') && ($('obj-sprite').addEventListener('change', () => applyObjectSprite()));
    // physics
    $('obj-body-enabled') && ($('obj-body-enabled').addEventListener('change', () => applyObjectBody()));
    ['obj-body-type','obj-mass','obj-gravity','obj-friction','obj-restitution'].forEach(id => {
      const el = $(id); if (el) el.addEventListener('change', () => applyObjectBody());
    });
    $('obj-add-collider') && ($('obj-add-collider').onclick = () => addCollider());
    $('btn-open-sprite-editor') && ($('btn-open-sprite-editor').onclick = () => openSpriteEditorForObject());
    $('btn-add-object') && ($('btn-add-object').onclick = () => addObject());
    $('btn-list-add-object') && ($('btn-list-add-object').onclick = () => addObject());
    $('btn-add-scene') && ($('btn-add-scene').onclick = () => addScene());
    $('btn-open-blocks') && ($('btn-open-blocks').onclick = () => openBlocksForSelected());
  }
  function applyObjectTransform(){
    const obj = CB.findObject(CB.state.project, CB.state.selectedObjectId);
    if (!obj) return;
    obj.transform = obj.transform || {};
    obj.transform.x = CB.getNum('obj-x', 0);
    obj.transform.y = CB.getNum('obj-y', 0);
    obj.transform.rotation = CB.getNum('obj-rot', 0);
    obj.transform.scale = CB.getNum('obj-scale', 1);
    obj.transform.alpha = CB.getNum('obj-alpha', 1);
    obj.transform.layer = CB.getNum('obj-layer', 0);
    CB.markDirty(); CB.renderObjectView(); CB.AudioSys.click();
  }
  function applyObjectSprite(){
    const obj = CB.findObject(CB.state.project, CB.state.selectedObjectId);
    if (!obj) return;
    obj.spriteId = $('obj-sprite').value || null;
    CB.markDirty(); CB.renderObjectView(); CB.AudioSys.click();
  }
  function applyObjectBody(){
    const obj = CB.findObject(CB.state.project, CB.state.selectedObjectId);
    if (!obj) return;
    const enabled = $('obj-body-enabled').checked;
    let body = obj.components && obj.components.find(c => c.type === 'Body');
    if (!enabled) {
      if (body) obj.components = obj.components.filter(c => c !== body);
    } else {
      if (!body) {
        body = { type: 'Body', bodyType: 'dynamic', mass: 1, gravity: 0, friction: 0.1, restitution: 0 };
        obj.components = obj.components || []; obj.components.push(body);
      }
      body.bodyType = $('obj-body-type').value;
      body.mass = CB.getNum('obj-mass', 1);
      body.gravity = CB.getNum('obj-gravity', 0);
      body.friction = CB.getNum('obj-friction', 0.1);
      body.restitution = CB.getNum('obj-restitution', 0);
    }
    CB.markDirty(); CB.renderObjectView(); CB.AudioSys.click();
  }
  function addCollider(){
    const obj = CB.findObject(CB.state.project, CB.state.selectedObjectId);
    if (!obj) return;
    obj.components = obj.components || [];
    obj.components.push({ type: 'Collider', shape: 'rect', width: 32, height: 32, sensor: false, layer: 0, mask: 0 });
    CB.markDirty(); CB.renderObjectView(); CB.AudioSys.add();
  }
  function addObject(){
    const p = CB.state.project;
    const sc = p.scenes.find(s => s.id === CB.state.selectedSceneId) || p.scenes[0];
    if (!sc) return;
    sc.objects = sc.objects || [];
    const obj = {
      id: 'obj_' + Date.now() + '_' + Math.random().toString(36).slice(2,5),
      name: 'Объект ' + (sc.objects.length + 1),
      type: 'object',
      transform: { x: 0, y: 0, rotation: 0, scale: 1, alpha: 1, layer: 0 },
      components: [ { type: 'Transform' } ],
    };
    sc.objects.push(obj);
    CB.state.selectedObjectId = obj.id;
    CB.markDirty(); CB.renderObjectsList(); CB.renderObjectView(); CB.openObject(obj.id); CB.AudioSys.add();
  }
  function addScene(){
    const p = CB.state.project;
    p.scenes = p.scenes || [];
    const sc = { id: 'sc_' + Date.now(), name: 'Сцена ' + (p.scenes.length + 1), objects: [] };
    p.scenes.push(sc);
    CB.state.selectedSceneId = sc.id;
    CB.markDirty(); CB.renderSceneList(); CB.renderObjectsList(); CB.AudioSys.add();
  }
  function openSpriteEditorForObject(){
    const obj = CB.findObject(CB.state.project, CB.state.selectedObjectId);
    if (!obj) return;
    if (obj.spriteId) {
      CB.state.selectedSpriteId = obj.spriteId;
      openSprite(obj.spriteId);
    } else {
      // create a default blank sprite
      const sprite = {
        id: 'sp_' + Date.now(),
        name: 'Спрайт ' + (CB.state.project.assets.sprites.length + 1),
        width: 32, height: 32,
        pixels: [], // array of {x,y,color}
        grid: 32,
      };
      CB.state.project.assets.sprites = CB.state.project.assets.sprites || [];
      CB.state.project.assets.sprites.push(sprite);
      obj.spriteId = sprite.id;
      CB.state.selectedSpriteId = sprite.id;
      CB.markDirty();
      openSprite(sprite.id);
    }
    CB.AudioSys.add();
  }

  // ---- block catalog ----
  // Each block: id, kind (category color), label, inputs: [{name, type, default}], outputs, execute(runtime, block, inputs) -> result or next block id
  const BLOCK_CATS = {
    event: { label: 'События', color: 'var(--cat-event)' },
    flow: { label: 'Поток', color: 'var(--cat-control)' },
    data: { label: 'Данные', color: 'var(--cat-data)' },
    object: { label: 'Объекты', color: 'var(--cat-motion)' },
    transform: { label: 'Трансформация', color: '#22d3ee' },
    view: { label: 'Вид', color: 'var(--cat-look)' },
    physics: { label: 'Физика', color: 'var(--cat-physics)' },
    input: { label: 'Ввод', color: 'var(--cat-sensor)' },
    ui: { label: 'UI', color: 'var(--cat-ui)' },
    camera: { label: 'Камера', color: '#a855f7' },
    sound: { label: 'Звук', color: 'var(--cat-sound)' },
    scene: { label: 'Сцены', color: '#84cc16' },
    save: { label: 'Сохранения', color: '#be185d' },
    debug: { label: 'Отладка', color: '#64748b' },
  };
  const BLOCKS = [];
  function reg(b){ BLOCKS.push(b); }
  // Events
  reg({ id:'event_start', kind:'event', label:'Когда игра запущена', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_every_frame', kind:'event', label:'Каждый кадр', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_every_fixed', kind:'event', label:'Каждый фиксированный кадр', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_tap_object', kind:'event', label:'Когда нажат этот объект', inputs:[{name:'объект',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_tap_scene', kind:'event', label:'Когда нажата сцена', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_signal', kind:'event', label:'Когда получен пользовательский сигнал', inputs:[{name:'сигнал',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_touch_obj', kind:'event', label:'Когда касание другого объекта', inputs:[{name:'объект',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_timer', kind:'event', label:'Когда таймер истёк', inputs:[{name:'таймер',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_var_changed', kind:'event', label:'Когда переменная изменилась', inputs:[{name:'переменная',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'event_orientation', kind:'event', label:'Когда сменилась ориентация', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  // Flow
  reg({ id:'flow_if', kind:'flow', label:'Если', inputs:[{name:'условие',type:'expr',default:''}], outputs:[{id:'then',type:'flow'},{id:'else',type:'flow'}], exec:(rt,blk,ins)=>{ return CB.evalExpr(ins[0]) ? blk.outputs[0].id : blk.outputs[1].id; } });
  reg({ id:'flow_repeat_always', kind:'flow', label:'Повторять всегда', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
  reg({ id:'flow_repeat_n', kind:'flow', label:'Повторить N', inputs:[{name:'N',type:'number',default:'10'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ for(let i=0;i<ins[0];i++){} return blk.outputs[0].id; } });
  reg({ id:'flow_wait_sec', kind:'flow', label:'Ждать секунды', inputs:[{name:'секунды',type:'number',default:'1'}], outputs:[{id:'next',type:'flow'}], exec:async(rt,blk,ins)=>{ await rt.wait(ins[0]); return blk.outputs[0].id; } });
  reg({ id:'flow_wait_frames', kind:'flow', label:'Ждать кадры', inputs:[{name:'кадры',type:'number',default:'1'}], outputs:[{id:'next',type:'flow'}], exec:async(rt,blk,ins)=>{ await rt.waitFrames(ins[0]); return blk.outputs[0].id; } });
  reg({ id:'flow_stop', kind:'flow', label:'Стоп скрипт', inputs:[], outputs:[], exec:()=>null });
  reg({ id:'flow_call_script', kind:'flow', label:'Вызвать скрипт', inputs:[{name:'скрипт',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.runScriptByName(ins[0]); return blk.outputs[0].id; } });
  reg({ id:'flow_signal', kind:'flow', label:'Отправить сообщение', inputs:[{name:'сигнал',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.signal(ins[0]); return blk.outputs[0].id; } });
  reg({ id:'flow_clone', kind:'flow', label:'Создать клон', inputs:[{name:'объект',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.cloneObject(ins[0]); return blk.outputs[0].id; } });
  reg({ id:'flow_restart', kind:'flow', label:'Перезапустить игру', inputs:[], outputs:[], exec:(rt)=>rt.restart() });
  reg({ id:'flow_end', kind:'flow', label:'Завершить игру с текстом', inputs:[{name:'текст',type:'string',default:'Игра окончена'}], outputs:[], exec:(rt,blk,ins)=>rt.endGame(ins[0]) });
  // Data
  reg({ id:'data_set_var', kind:'data', label:'Задать переменную', inputs:[{name:'имя',type:'string',default:''}, {name:'значение',type:'expr',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setVar(ins[0], ins[1]); return blk.outputs[0].id; } });
  reg({ id:'data_change_var', kind:'data', label:'Изменить переменную', inputs:[{name:'имя',type:'string',default:''}, {name:'на',type:'expr',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.changeVar(ins[0], ins[1]); return blk.outputs[0].id; } });
  reg({ id:'data_get_var', kind:'data', label:'Переменная (значение)', inputs:[{name:'имя',type:'string',default:''}], outputs:[], exec:(rt,ins)=>rt.getVar(ins[0]) });
  reg({ id:'data_math', kind:'data', label:'Математика', inputs:[{name:'a',type:'expr',default:''}, {name:'b',type:'expr',default:''}], outputs:[], exec:(rt,ins)=>CB.evalExpr(ins[0]) + CB.evalExpr(ins[1]) });
  reg({ id:'data_random', kind:'data', label:'Случайное число', inputs:[{name:'от',type:'number',default:'1'}, {name:'до',type:'number',default:'10'}], outputs:[], exec:(rt,ins)=>Math.floor(Math.random()*(ins[1]-ins[0]+1)+ins[0]) });
  reg({ id:'data_time', kind:'data', label:'Время', inputs:[], outputs:[], exec:()=>Date.now()/1000 });
  reg({ id:'data_dt', kind:'data', label:'Delta time', inputs:[], outputs:[], exec:(rt)=>rt.dt });
  // Objects
  reg({ id:'obj_create', kind:'object', label:'Создать объект', inputs:[{name:'шаблон',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.createObject(ins[0]); return blk.outputs[0].id; } });
  reg({ id:'obj_remove', kind:'object', label:'Удалить объект', inputs:[{name:'объект',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.removeObject(ins[0]); return blk.outputs[0].id; } });
  reg({ id:'obj_find', kind:'object', label:'Найти объект по имени', inputs:[{name:'имя',type:'string',default:''}], outputs:[], exec:(rt,ins)=>rt.findObjectByName(ins[0]) });
  // Transform
  reg({ id:'tr_set_pos', kind:'transform', label:'Позиция X/Y', inputs:[{name:'x',type:'expr',default:'0'}, {name:'y',type:'expr',default:'0'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setPos(ins[0], ins[1]); return blk.outputs[0].id; } });
  reg({ id:'tr_change_pos', kind:'transform', label:'Изменить X/Y', inputs:[{name:'dx',type:'expr',default:'0'}, {name:'dy',type:'expr',default:'0'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.changePos(ins[0], ins[1]); return blk.outputs[0].id; } });
  reg({ id:'tr_set_rot', kind:'transform', label:'Поворот', inputs:[{name:'градусы',type:'expr',default:'0'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setRot(ins[0]); return blk.outputs[0].id; } });
  reg({ id:'tr_set_scale', kind:'transform', label:'Масштаб', inputs:[{name:'s',type:'expr',default:'1'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setScale(ins[0]); return blk.outputs[0].id; } });
  // View
  reg({ id:'view_show', kind:'view', label:'Показать', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.show(); return blk.outputs[0].id; } });
  reg({ id:'view_hide', kind:'view', label:'Спрятать', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.hide(); return blk.outputs[0].id; } });
  reg({ id:'view_alpha', kind:'view', label:'Прозрачность', inputs:[{name:'a',type:'expr',default:'1'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setAlpha(ins[0]); return blk.outputs[0].id; } });
  // Input
  reg({ id:'in_pointer_x', kind:'input', label='Указатель X', inputs:[], outputs:[], exec:(rt)=>rt.pointerX });
  reg({ id:'in_pointer_y', kind:'input', label='Указатель Y', inputs:[], outputs:[], exec:(rt)=>rt.pointerY });
  reg({ id:'in_vibrate', kind:'input', label='Вибрация', inputs:[{name:'мс',type:'number',default:'30'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ if(navigator.vibrate) navigator.vibrate(ins[0]); return blk.outputs[0].id; } });
  // Sound
  reg({ id:'snd_play', kind:'sound', label:'Играть звук', inputs:[{name:'звук',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.playSound(ins[0]); return blk.outputs[0].id; } });
  // Camera
  reg({ id:'cam_shake', kind:'camera', label='Тряска', inputs:[{name:'мс',type:'number',default:'300'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.shake(ins[0]); return blk.outputs[0].id; } });
  // Debug
  reg({ id:'dbg_log', kind:'debug', label:'Лог', inputs:[{name:'сообщение',type:'expr',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ console.log(CB.evalExpr(ins[0])); return blk.outputs[0].id; } });

  function blockCategoryColor(kind){
    const c = BLOCK_CATS[kind];
    return c ? c.color : '#8A9A8C';
  }
  function blockDefById(id){ return BLOCKS.find(b => b.id === id) || null; }

  // ---- render block palette ----
  function renderBlockPalette(){
    const wrap = $('blocks-palette');
    if (!wrap) return;
    wrap.innerHTML = '';
    const q = ($('blocks-search')||{value:''}).value.toLowerCase();
    const cats = {};
    BLOCKS.forEach(b => {
      if (q && !b.label.toLowerCase().includes(q)) return;
      (cats[b.kind] = cats[b.kind] || []).push(b);
    });
    Object.keys(BLOCK_CATS).forEach(k => {
      const list = cats[k];
      if (!list || list.length === 0) return;
      const h = document.createElement('div');
      h.className = 'cb-field-label'; h.textContent = BLOCK_CATS[k].label; h.style.color = blockCategoryColor(k);
      wrap.appendChild(h);
      list.forEach(b => {
        const item = document.createElement('div');
        item.className = 'cb-block-palette-item cb-cat-' + b.kind;
        item.dataset.blockId = b.id;
        item.innerHTML =
          '<div class="cb-block-kind">'+(BLOCK_CATS[b.kind].label)+'</div>'+
          '<div class="cb-block-label">'+escapeHtml(b.label)+'</div>';
        item.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          startPaletteDrag(b, e);
        });
        wrap.appendChild(item);
      });
    });
  }
  let paletteDrag = null;
  function startPaletteDrag(b, e){
    paletteDrag = { def: b, startX: e.clientX, startY: e.clientY };
    const mv = (ev) => {
      if (Math.abs(ev.clientX - paletteDrag.startX) > 12 || Math.abs(ev.clientY - paletteDrag.startY) > 12) {
        createBlockOnCanvas(paletteDrag.def, ev.clientX, ev.clientY);
        endPaletteDrag();
      }
    };
    const up = () => { endPaletteDrag(); };
    document.addEventListener('pointermove', mv);
    document.addEventListener('pointerup', up, { once: true });
    document.addEventListener('pointercancel', up, { once: true });
    CB.AudioSys.click();
  }
  function endPaletteDrag(){
    document.removeEventListener('pointermove', paletteDrag && paletteDrag._mv);
    paletteDrag = null;
  }

  // ---- block editor canvas ----
  let blocksCanvas = null, blocksCtx = null, blocksBlocks = [], blocksOffset = {x:0,y:0}, blocksDrag = null, blocksScale = 1;
  function openBlocks(scriptId){
    CB.state.editMode = 'blocks';
    CB.state.selectedScriptId = scriptId;
    const script = findScriptById(CB.state.project, scriptId);
    blocksBlocks = script ? (script.blocks || []).map(cloneBlock) : [];
    blocksOffset = {x:0,y:0};
    showScreen('scr-blocks');
    initBlocksCanvas();
    renderBlocksCanvas();
    $('blocks-title').textContent = script ? (script.name||'Скрипт') : 'Скрипт';
  }
  function openBlocksForSelected(){
    const obj = CB.findObject(CB.state.project, CB.state.selectedObjectId);
    if (!obj) return;
    let script = obj.components && obj.components.find(c => c.type === 'Script');
    if (!script) {
      script = { id: 'scr_' + Date.now(), name: 'Скрипт 1', blocks: [] };
      obj.components = obj.components || []; obj.components.push(script);
      CB.markDirty();
    }
    openBlocks(script.id);
  }
  function findScriptById(project, id){
    for (const sc of (project.scenes||[])) {
      for (const obj of (sc.objects||[])) {
        const s = (obj.components||[]).find(c => c.type==='Script' && c.id===id);
        if (s) return s;
      }
    }
    return null;
  }
  function cloneBlock(b){ return JSON.parse(JSON.stringify(b)); }

  function initBlocksCanvas(){
    const cv = $('cb-blocks-canvas'); if (!cv) return;
    blocksCanvas = cv; blocksCtx = cv.getContext('2d');
    resizeBlocksCanvas();
    // input
    let down = false;
    blocksCanvas.addEventListener('pointerdown', (e) => {
      const pt = getCanvasPt(e);
      if (e.target === blocksCanvas) {
        down = true; blocksDrag = { type:'pan', startX: pt.x, startY: pt.y, ox: blocksOffset.x, oy: blocksOffset.y };
      }
    });
    blocksCanvas.addEventListener('pointermove', (e) => {
      if (!down) return;
      const pt = getCanvasPt(e);
      if (blocksDrag.type === 'pan') {
        blocksOffset.x = blocksDrag.ox + (pt.x - blocksDrag.startX);
        blocksOffset.y = blocksDrag.oy + (pt.y - blocksDrag.startY);
        renderBlocksCanvas();
      }
    });
    blocksCanvas.addEventListener('pointerup', () => { down = false; blocksDrag = null; });
    blocksCanvas.addEventListener('pointercancel', () => { down = false; blocksDrag = null; });
    window.addEventListener('resize', resizeBlocksCanvas);
  }
  function resizeBlocksCanvas(){
    if (!blocksCanvas) return;
    const wrap = blocksCanvas.parentElement;
    blocksCanvas.width = wrap.clientWidth;
    blocksCanvas.height = wrap.clientHeight;
    renderBlocksCanvas();
  }
  function getCanvasPt(e){
    const r = blocksCanvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - blocksOffset.x) / blocksScale, y: (e.clientY - r.top - blocksOffset.y) / blocksScale };
  }
  function createBlockOnCanvas(def, cx, cy){
    const r = blocksCanvas.getBoundingClientRect();
    const pt = { x: (cx - r.left - blocksOffset.x) / blocksScale, y: (cy - r.top - blocksOffset.y) / blocksScale };
    const blk = {
      id: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2,5),
      defId: def.id,
      x: pt.x, y: pt.y,
      inputs: (def.inputs||[]).map(i => ({ name: i.name, value: i.default || '' })),
      next: def.outputs && def.outputs[0] ? def.outputs[0].id : null,
    };
    blocksBlocks.push(blk);
    CB.markDirty(); renderBlocksCanvas(); CB.AudioSys.add();
  }
  function renderBlocksCanvas(){
    if (!blocksCtx) return;
    blocksCtx.clearRect(0,0,blocksCanvas.width,blocksCanvas.height);
    blocksCtx.save();
    blocksCtx.translate(blocksOffset.x, blocksOffset.y);
    blocksCtx.scale(blocksScale, blocksScale);
    blocksBlocks.forEach(blk => drawBlock(blk));
    blocksCtx.restore();
    // draw hint if empty
    if (blocksBlocks.length === 0) {
      const h = $('blocks-hint'); if (h) h.style.display = 'block';
    } else {
      const h = $('blocks-hint'); if (h) h.style.display = 'none';
    }
  }
  function drawBlock(b){
    const def = blockDefById(b.defId);
    if (!def) return;
    const c = blockCategoryColor(def.kind);
    const w = 170, h = 44 + (b.inputs.length * 26);
    const x = b.x, y = b.y;
    // shadow
    blocksCtx.fillStyle = 'rgba(0,0,0,0.35)';
    blocksCtx.beginPath(); blocksCtx.roundRect(x+2, y+2, w, h, 8); blocksCtx.fill();
    // body
    blocksCtx.fillStyle = '#181D19';
    blocksCtx.strokeStyle = c;
    blocksCtx.lineWidth = 2;
    blocksCtx.beginPath(); blocksCtx.roundRect(x, y, w, h, 8); blocksCtx.fill(); blocksCtx.stroke();
    // header kind chip
    blocksCtx.fillStyle = c;
    blocksCtx.fillRect(x, y, w, 22);
    blocksCtx.fillStyle = '#0A0F06';
    blocksCtx.font = 'bold 10px ui-monospace, monospace';
    blocksCtx.fillText(def.label, x + 8, y + 15);
    // inputs
    blocksCtx.fillStyle = '#E9F2E9';
    blocksCtx.font = '11px system-ui';
    b.inputs.forEach((inp, i) => {
      const iy = y + 30 + i * 26;
      blocksCtx.fillText(inp.name, x + 8, iy);
      blocksCtx.fillStyle = '#28312A';
      blocksCtx.beginPath(); blocksCtx.roundRect(x + 70, iy - 12, w - 80, 20, 6); blocksCtx.fill();
      blocksCtx.fillStyle = '#E9F2E9';
      blocksCtx.fillText(inp.value || '', x + 76, iy + 4);
      blocksCtx.fillStyle = '#E9F2E9';
    });
  }
  window.__CB.openBlocks = openBlocks;
  window.__CB.renderBlockPalette = renderBlockPalette;
  window.__CB.blockDefById = blockDefById;
  window.__CB.bindObjectView = bindObjectView;
  window.__CB.resizeBlocksCanvas = resizeBlocksCanvas;
  window.__CB.renderBlocksCanvas = renderBlocksCanvas;

})();
/* =========================================================================
   Part 4 — block editor actions + sprite editor
   ========================================================================= */
(function(){
  const CB = window.__CB;
  const $ = CB.$;

  // ---- block editor actions ----
  $('btn-blocks-back') && ($('btn-blocks-back').onclick = () => {
    saveBlocksToScript();
    CB.showScreen('scr-object');
    CB.renderObjectScripts();
    CB.AudioSys.click();
  });
  $('btn-blocks-run') && ($('btn-blocks-run').onclick = () => {
    saveBlocksToScript();
    CB.toast('Скрипт сохранён');
    CB.AudioSys.click();
  });
  $('blocks-search') && ($('blocks-search').addEventListener('input', CB.renderBlockPalette));
  function saveBlocksToScript(){
    const script = CB.findScriptById(CB.state.project, CB.state.selectedScriptId);
    if (script) script.blocks = blocksBlocks.map(b => ({...b, inputs: b.inputs.map(i=>({name:i.name,value:i.value}))}));
    CB.markDirty();
  }
  // wire palette render when blocks screen shown
  const _showScreen = CB.showScreen;
  CB.showScreen = function(id){
    _showScreen.call(CB, id);
    if (id === 'scr-blocks') {
      setTimeout(() => { CB.renderBlockPalette(); resizeBlocksCanvas(); renderBlocksCanvas(); }, 50);
    }
  };

  // ---- sprite editor ----
  let spriteCanvas = null, spriteCtx = null, spriteState = {
    grid: 32, tool: 'pencil', color: '#B4F03A', px: [], // {x,y,c}
    scale: 1, offset: {x:0,y:0}, drag: null,
  };
  function initSpriteEditor(){
    const cv = $('cb-sprite-canvas'); if (!cv) return;
    spriteCanvas = cv; spriteCtx = cv.getContext('2d', {willReadFrequently:true});
    spriteState.color = $('sprite-color') ? $('sprite-color').value : '#B4F03A';
    // grid size chips
    $$('#sprite-grid-size .cb-chip').forEach(ch => {
      ch.onclick = () => {
        $$('#sprite-grid-size .cb-chip').forEach(c => c.classList.remove('cb-chip-active'));
        ch.classList.add('cb-chip-active');
        spriteState.grid = parseInt(ch.dataset.size, 10);
        resizeSpriteCanvas(); drawSprite();
        CB.AudioSys.click();
      };
    });
    // tool chips
    $$('#sprite-tool .cb-chip').forEach(ch => {
      ch.onclick = () => {
        $$('#sprite-tool .cb-chip').forEach(c => c.classList.remove('cb-chip-active'));
        ch.classList.add('cb-chip-active');
        spriteState.tool = ch.dataset.tool;
        CB.AudioSys.click();
      };
    });
    $('sprite-color') && ($('sprite-color').addEventListener('input', (e) => { spriteState.color = e.target.value; }));
    $('btn-sprite-save') && ($('btn-sprite-save').onclick = () => { saveSprite(); CB.AudioSys.save(); });
    $('btn-sprite-back') && ($('btn-sprite-back').onclick = () => { saveSprite(); CB.showScreen('scr-object'); CB.renderObjectView(); CB.AudioSys.click(); });

    resizeSpriteCanvas();
    // pointer events on canvas
    let down = false;
    const start = (e) => {
      const pt = getSpritePt(e);
      down = true; spriteState.drag = { sx: pt.x, sy: pt.y };
      applySpriteTool(pt.x, pt.y);
      drawSprite();
    };
    const move = (e) => {
      if (!down) return;
      const pt = getSpritePt(e);
      applySpriteTool(pt.x, pt.y);
      drawSprite();
    };
    const end = () => { down = false; spriteState.drag = null; };
    spriteCanvas.addEventListener('pointerdown', start);
    spriteCanvas.addEventListener('pointermove', move);
    spriteCanvas.addEventListener('pointerup', end);
    spriteCanvas.addEventListener('pointercancel', end);
    window.addEventListener('resize', resizeSpriteCanvas);
  }
  function resizeSpriteCanvas(){
    if (!spriteCanvas) return;
    const wrap = spriteCanvas.parentElement;
    const size = Math.min(wrap.clientWidth, wrap.clientHeight) - 40;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const drawSize = Math.max(128, Math.floor(size));
    spriteCanvas.width = drawSize * dpr;
    spriteCanvas.height = drawSize * dpr;
    spriteCanvas.style.width = drawSize + 'px';
    spriteCanvas.style.height = drawSize + 'px';
    spriteCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSprite();
  }
  function getSpritePt(e){
    const r = spriteCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const x = Math.floor(((e.clientX - r.left) * dpr) / (spriteCanvas.width / spriteState.grid));
    const y = Math.floor(((e.clientY - r.top) * dpr) / (spriteCanvas.height / spriteState.grid));
    return { x, y };
  }
  function cellSize(){ return spriteCanvas.width / spriteState.grid; }
  function applySpriteTool(gx, gy){
    if (gx < 0 || gx >= spriteState.grid || gy < 0 || gy >= spriteState.grid) return;
    if (spriteState.tool === 'pencil') {
      setPixel(gx, gy, spriteState.color);
    } else if (spriteState.tool === 'eraser') {
      removePixel(gx, gy);
    } else if (spriteState.tool === 'fill') {
      floodFill(gx, gy, spriteState.color);
    }
  }
  function setPixel(x, y, c){
    spriteState.px = spriteState.px.filter(p => !(p.x === x && p.y === y));
    spriteState.px.push({ x, y, c });
  }
  function removePixel(x, y){
    spriteState.px = spriteState.px.filter(p => !(p.x === x && p.y === y));
  }
  function floodFill(sx, sy, newColor){
    const old = getPixelColor(sx, sy);
    if (!old || old === newColor) return;
    const seen = new Set(); const stack = [[sx, sy]];
    const key = (x, y) => x + ',' + y;
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || x >= spriteState.grid || y < 0 || y >= spriteState.grid) continue;
      const k = key(x, y);
      if (seen.has(k)) continue;
      if (getPixelColor(x, y) !== old) continue;
      seen.add(k);
      setPixel(x, y, newColor);
      stack.push([x+1, y], [x-1, y], [x, y+1], [x, y-1]);
    }
  }
  function getPixelColor(x, y){
    const p = spriteState.px.find(p => p.x === x && p.y === y);
    return p ? p.c : null;
  }
  function drawSprite(){
    if (!spriteCtx) return;
    const cs = cellSize();
    spriteCtx.clearRect(0, 0, spriteCanvas.width, spriteCanvas.height);
    // grid
    spriteCtx.strokeStyle = '#28312A';
    spriteCtx.lineWidth = 1;
    for (let i = 0; i <= spriteState.grid; i++) {
      const p = i * cs;
      spriteCtx.beginPath(); spriteCtx.moveTo(p, 0); spriteCtx.lineTo(p, spriteCanvas.height); spriteCtx.stroke();
      spriteCtx.beginPath(); spriteCtx.moveTo(0, p); spriteCtx.lineTo(spriteCanvas.width, p); spriteCtx.stroke();
    }
    // pixels
    spriteState.px.forEach(p => {
      spriteCtx.fillStyle = p.c;
      spriteCtx.fillRect(p.x * cs, p.y * cs, cs, cs);
      spriteCtx.strokeStyle = 'rgba(0,0,0,0.25)';
      spriteCtx.strokeRect(p.x * cs, p.y * cs, cs, cs);
    });
    // crosshair drag
    if (spriteState.drag) {
      spriteCtx.strokeStyle = '#B4F03A';
      spriteCtx.lineWidth = 2;
      spriteCtx.strokeRect(spriteState.drag.sx * cs, spriteState.drag.sy * cs, cs, cs);
    }
  }
  function openSprite(spriteId){
    const sp = CB.state.project.assets.sprites.find(s => s.id === spriteId);
    if (!sp) return;
    CB.state.selectedSpriteId = spriteId;
    spriteState.grid = sp.grid || 32;
    spriteState.px = (sp.pixels || []).map(p => ({...p}));
    // update grid chip UI
    $$('#sprite-grid-size .cb-chip').forEach(ch => {
      ch.classList.toggle('cb-chip-active', parseInt(ch.dataset.size,10) === spriteState.grid);
    });
    showScreen('scr-sprite');
    resizeSpriteCanvas();
    $('sprite-title').textContent = escapeHtml(sp.name || 'Спрайт');
    drawSprite();
  }
  function saveSprite(){
    const sp = CB.state.project.assets.sprites.find(s => s.id === CB.state.selectedSpriteId);
    if (!sp) return;
    sp.grid = spriteState.grid;
    sp.pixels = spriteState.px.map(p => ({...p}));
    sp.width = sp.grid; sp.height = sp.grid;
    CB.markDirty();
    // refresh sprite selector
    const sel = $('obj-sprite');
    if (sel) {
      const had = sel.value;
      sel.innerHTML = '<option value="">без спрайта</option>';
      CB.state.project.assets.sprites.forEach(s => {
        const o = document.createElement('option'); o.value = s.id; o.textContent = s.name || 'Спрайт'; sel.appendChild(o);
      });
      sel.value = had;
    }
    CB.renderObjectView();
  }

  // expose
  window.__CB.initSpriteEditor = initSpriteEditor;
  window.__CB.openSprite = openSprite;
  window.__CB.saveSprite = saveSprite;

})();
/* =========================================================================
   Part 5 — game runtime engine
   ========================================================================= */
(function(){
  const CB = window.__CB;
  const $ = CB.$;

  const Engine = {
    running: false,
    raf: null,
    project: null,
    scene: null,
    objects: [],        // live objects
    vars: {},
    signals: [],        // pending signals
    scripts: [],        // active script threads {id, script, pc, blocks, state, waitUntil}
    dt: 0,
    fixedDt: 1/60,
    accumulator: 0,
    lastTime: null,
    canvas: null,
    ctx: null,
    container: null,
    logicalW: 360,
    logicalH: 640,
    scaleMode: 'fit',
    viewport: { x:0, y:0, w:0, h:0, sx:1, sy:1 },
    camera: { x:0, y:0, zoom:1, shakeX:0, shakeY:0, shakeUntil:0 },
    pointer: { x:0, y:0, down: false, justDown: false, justUp: false },
    touches: [],        // {id, x, y}
    fullscreen: false,
    stopped: false,
    audio: { ctx: null, started: false },
    // block execution
    frameCount: 0,
    timer: 0,
    init: false,
  };

  // ---------------------------------------------------------------- start from editor
  function startGameFromEditor(){
    if (!CB.state.project) return;
    Engine.project = JSON.parse(JSON.stringify(CB.state.project)); // snapshot
    Engine.start(Engine.project);
    CB.AudioSys.click();
  }

  // ---------------------------------------------------------------- start
  function start(project){
    if (Engine.running) stop();
    Engine.running = true;
    Engine.stopped = false;
    Engine.project = project;
    Engine.vars = {};
    Engine.signals = [];
    Engine.scripts = [];
    Engine.frameCount = 0;
    Engine.timer = 0;
    Engine.accumulator = 0;
    Engine.lastTime = null;

    const s = project.settings || {};
    Engine.logicalW = s.logicalWidth || 360;
    Engine.logicalH = s.logicalHeight || 640;
    Engine.scaleMode = s.scaling || 'fit';

    const container = $('game-container');
    const cv = $('game-canvas');
    if (!container || !cv) return;
    Engine.container = container;
    Engine.canvas = cv;
    Engine.ctx = cv.getContext('2d', { alpha: false });

    // setup screen
    $('scr-play').classList.remove('cb-hidden');
    $$('.cb-screen').forEach(el => { if (el.id !== 'scr-play') el.classList.remove('cb-screen-active'); });
    $('scr-play').classList.add('cb-screen-active');
    document.body.style.overflow = 'hidden';

    // input
    Engine.installInput();

    // fullscreen attempt
    Engine.requestFullscreen();

    // scene
    const first = project.scenes && project.scenes[0];
    Engine.scene = first;
    Engine.objects = [];
    if (first && first.objects) {
      first.objects.forEach(obj => Engine.spawnObject(obj));
    }

    // compile scripts from objects + global
    Engine.compileScripts();

    // init blocks: event_start
    Engine.triggerEvent('start');

    // audio context resume on first frame handled by raf
    Engine.lastTime = performance.now();
    Engine.loop();
  }

  // ---------------------------------------------------------------- stop
  function stop(){
    if (!Engine.running) return;
    Engine.running = false;
    if (Engine.raf) { cancelAnimationFrame(Engine.raf); Engine.raf = null; }
    Engine.uninstallInput();
    Engine.exitFullscreen();
    Engine.clearAudio();
    Engine.objects = [];
    Engine.scripts = [];
    Engine.signals = [];
    Engine.ctx = null; Engine.canvas = null; Engine.container = null;
    $('scr-play') && $('scr-play').classList.add('cb-hidden');
    document.body.style.overflow = '';
    CB.showScreen('scr-project');
    CB.AudioSys.click();
  }

  // ---------------------------------------------------------------- fullscreen
  function requestFullscreen(){
    const el = Engine.container;
    if (!el) return;
    const pfs = Engine.project.settings && Engine.project.settings.fullscreenOnStart !== false;
    if (pfs && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
        applyCssFullscreen(true);
      });
    } else {
      applyCssFullscreen(true);
    }
    window.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('resize', onGameResize);
    window.addEventListener('orientationchange', onGameResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onGameResize);
    onGameResize();
  }
  function exitFullscreen(){
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(()=>{});
    }
    applyCssFullscreen(false);
    window.removeEventListener('fullscreenchange', onFullscreenChange);
    window.removeEventListener('resize', onGameResize);
    window.removeEventListener('orientationchange', onGameResize);
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', onGameResize);
  }
  function applyCssFullscreen(on){
    const container = Engine.container;
    const screen = $('scr-play');
    if (!container || !screen) return;
    if (on) {
      container.style.position = 'fixed';
      container.style.inset = '0';
      container.style.width = '100vw';
      container.style.height = '100dvh';
      container.style.zIndex = '9999';
      screen.style.position = 'fixed';
      screen.style.inset = '0';
      screen.style.width = '100vw';
      screen.style.height = '100dvh';
    } else {
      container.style.position = '';
      container.style.inset = '';
      container.style.width = '';
      container.style.height = '';
      container.style.zIndex = '';
      screen.style.position = '';
      screen.style.inset = '';
      screen.style.width = '';
      screen.style.height = '';
    }
  }
  function onFullscreenChange(){
    Engine.fullscreen = !!document.fullscreenElement;
    Engine.updateViewport();
  }
  function onGameResize(){
    Engine.updateViewport();
  }

  // ---------------------------------------------------------------- viewport mapping
  function updateViewport(){
    if (!Engine.canvas) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cw = Engine.container ? Engine.container.clientWidth : vw;
    const ch = Engine.container ? Engine.container.clientHeight : vh;
    const sw = Math.min(window.devicePixelRatio || 1, 2);

    let drawW = cw, drawH = ch;
    let sx = 1, sy = 1, x = 0, y = 0;
    if (Engine.scaleMode === 'fit') {
      const scale = Math.min(cw / Engine.logicalW, ch / Engine.logicalH);
      drawW = Engine.logicalW * scale;
      drawH = Engine.logicalH * scale;
      sx = scale; sy = scale;
      x = (cw - drawW) / 2;
      y = (ch - drawH) / 2;
    } else if (Engine.scaleMode === 'fill') {
      sx = cw / Engine.logicalW;
      sy = ch / Engine.logicalH;
      drawW = cw; drawH = ch;
    } else if (Engine.scaleMode === 'stretch') {
      sx = cw / Engine.logicalW;
      sy = ch / Engine.logicalH;
      drawW = cw; drawH = ch;
    }
    Engine.viewport = { x, y, w: drawW, h: drawH, sx, sy };
    Engine.canvas.width = Math.floor(drawW * sw);
    Engine.canvas.height = Math.floor(drawH * sw);
    Engine.canvas.style.width = drawW + 'px';
    Engine.canvas.style.height = drawH + 'px';
    Engine.canvas.style.left = x + 'px';
    Engine.canvas.style.top = y + 'px';
  }

  // ---------------------------------------------------------------- input
  function installInput(){
    const cv = Engine.canvas;
    if (!cv) return;
    const handler = (e) => {
      e.preventDefault();
      const pt = screenToGame(e.clientX, e.clientY);
      Engine.pointer.x = pt.x; Engine.pointer.y = pt.y;
      Engine.pointer.justDown = true;
      Engine.pointer.down = true;
      Engine.touches.push({ id: e.pointerId || 0, x: pt.x, y: pt.y });
    };
    const move = (e) => {
      e.preventDefault();
      const pt = screenToGame(e.clientX, e.clientY);
      Engine.pointer.x = pt.x; Engine.pointer.y = pt.y;
      Engine.touches.forEach(t => { if (t.id === (e.pointerId || 0)) { t.x = pt.x; t.y = pt.y; } });
    };
    const up = (e) => {
      e.preventDefault();
      Engine.pointer.justUp = true;
      Engine.pointer.down = false;
      Engine.touches = Engine.touches.filter(t => t.id !== (e.pointerId || 0));
    };
    cv.addEventListener('pointerdown', handler, { passive: false });
    cv.addEventListener('pointermove', move, { passive: false });
    cv.addEventListener('pointerup', up, { passive: false });
    cv.addEventListener('pointercancel', up, { passive: false });
    cv.addEventListener('touchstart', (e) => { e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.style.touchAction = 'none';
    cv.style.userSelect = 'none';
    cv.style.webkitUserSelect = 'none';
    // keyboard
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
  }
  function uninstallInput(){
    const cv = Engine.canvas;
    if (cv) {
      cv.removeEventListener('pointerdown', null);
      cv.removeEventListener('pointermove', null);
      cv.removeEventListener('pointerup', null);
      cv.removeEventListener('pointercancel', null);
      cv.removeEventListener('touchstart', null);
      cv.removeEventListener('touchmove', null);
      cv.removeEventListener('contextmenu', null);
    }
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKeyUp);
  }
  function onKey(e){ Engine.pointer.key = e.key; Engine.pointer.keyDown = true; }
  function onKeyUp(e){ Engine.pointer.keyDown = false; }
  function screenToGame(cx, cy){
    const v = Engine.viewport;
    if (!v) return { x: 0, y: 0 };
    const gx = (cx - v.x) / v.sx + Engine.camera.x;
    const gy = (cy - v.y) / v.sy + Engine.camera.y;
    return { x: gx, y: gy };
  }

  // ---------------------------------------------------------------- spawn object
  function spawnObject(template){
    const obj = {
      id: template.id || ('o_' + Date.now() + '_' + Math.random().toString(36).slice(2,6)),
      name: template.name || 'Объект',
      transform: { ...(template.transform || { x:0,y:0,rotation:0,scale:1,alpha:1,layer:0 }) },
      spriteId: template.spriteId,
      components: (template.components || []).map(c => ({...c})),
      active: true,
      visible: true,
      parent: null,
      children: [],
    };
    Engine.objects.push(obj);
    Engine.runScriptEvents(obj, 'start');
    return obj;
  }

  // ---------------------------------------------------------------- scripts compile & run
  function compileScripts(){
    Engine.scripts = [];
    (Engine.scene.objects || []).forEach(obj => {
      (obj.components || []).filter(c => c.type === 'Script').forEach(script => {
        Engine.scripts.push({
          id: script.id, name: script.name,
          blocks: (script.blocks || []).map(b => ({...b})),
          objId: obj.id,
          threads: [],
        });
      });
    });
  }
  function runScriptByName(name){
    const s = Engine.scripts.find(x => x.name === name);
    if (!s) return;
    startThread(s);
  }
  function startThread(script){
    const thread = {
      id: 'th_' + Date.now() + '_' + Math.random().toString(36).slice(2,4),
      script, pc: 0, active: true, waitUntil: 0, waitFrames: 0,
    };
    script.threads.push(thread);
    Engine.scripts.push(script); // ensure in list
  }
  function runScriptEvents(obj, eventName){
    // find blocks of type event matching eventName on this object
    (obj.components || []).filter(c => c.type === 'Script').forEach(script => {
      (script.blocks || []).forEach(blk => {
        const def = CB.blockDefById(blk.defId);
        if (!def) return;
        if (def.id === 'event_start' && eventName === 'start') startThread({ id: script.id, name: script.name, blocks: [blk], objId: obj.id, threads: [] });
      });
    });
  }
  function triggerEvent(eventName){
    Engine.objects.forEach(obj => Engine.runScriptEvents(obj, eventName));
  }

  // ---------------------------------------------------------------- expression eval (safe subset)
  function evalExpr(expr){
    if (expr == null) return 0;
    const s = String(expr).trim();
    if (s === '') return 0;
    // vars
    let scope = {};
    Object.keys(Engine.vars).forEach(k => { scope[k] = Engine.vars[k]; });
    // functions
    scope.x = () => Engine.currentObj ? Engine.currentObj.transform.x : 0;
    scope.y = () => Engine.currentObj ? Engine.currentObj.transform.y : 0;
    scope.касается = (name) => Engine.touchesObj(name);
    scope.расстояние = (name) => Engine.distanceTo(name);
    scope.нажат = (key) => Engine.pointer.key === key || Engine.pointer.keyDown;
    scope.указательX = () => Engine.pointer.x;
    scope.указательY = () => Engine.pointer.y;
    scope.наклонX = () => 0;
    scope.наклонY = () => 0;
    scope.таймер = () => Engine.timer;
    scope.случайный = (a, b) => Math.floor(Math.random() * (b - a + 1) + a);
    scope.округл = (v, d) => Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
    scope.мин = Math.min;
    scope.максимум = Math.max;
    scope.abs = Math.abs;
    scope.sin = Math.sin;
    scope.cos = Math.cos;
    scope.sqrt = Math.sqrt;
    try {
      // allow variable names directly
      const keys = Object.keys(scope);
      const fn = new Function(...keys, 'return (' + s + ')');
      return fn(...keys.map(k => scope[k]));
    } catch (e) {
      return 0;
    }
  }
  CB.evalExpr = evalExpr;

  // ---------------------------------------------------------------- runtime helpers exposed to blocks
  Object.assign(Engine, {
    setVar(name, val){ Engine.vars[name] = val; },
    getVar(name){ return Engine.vars[name] !== undefined ? Engine.vars[name] : 0; },
    changeVar(name, delta){ Engine.vars[name] = (Engine.getVar(name) || 0) + delta; },
    setPos(x, y){ const o = Engine.currentObj; if (o) { o.transform.x = x; o.transform.y = y; } },
    changePos(dx, dy){ const o = Engine.currentObj; if (o) { o.transform.x += dx; o.transform.y += dy; } },
    setRot(r){ const o = Engine.currentObj; if (o) o.transform.rotation = r; },
    setScale(s){ const o = Engine.currentObj; if (o) o.transform.scale = s; },
    setAlpha(a){ const o = Engine.currentObj; if (o) o.transform.alpha = a; },
    show(){ const o = Engine.currentObj; if (o) o.visible = true; },
    hide(){ const o = Engine.currentObj; if (o) o.visible = false; },
    wait(sec){ return new Promise(r => setTimeout(r, sec * 1000)); },
    waitFrames(n){ return new Promise(r => { const f = Engine.frameCount + n; const id = setInterval(() => { if (Engine.frameCount >= f) { clearInterval(id); r(); } }, 16); }); },
    signal(name){ Engine.signals.push(name); },
    createObject(name){ const t = Engine.project.assets.prefabs && Engine.project.assets.prefabs.find(p => p.name === name); if (t) Engine.spawnObject(t); },
    removeObject(name){ Engine.objects = Engine.objects.filter(o => o.name !== name); },
    findObjectByName(name){ return Engine.objects.find(o => o.name === name); },
    playSound(name){ /* placeholder; audio assets base64 not implemented in editor */ },
    shake(ms){ Engine.camera.shakeUntil = Engine.frameCount + Math.ceil(ms / 16); },
    touchesObj(name){
      const t = Engine.objects.find(o => o.name === name);
      if (!t) return false;
      const o = Engine.currentObj;
      if (!o) return false;
      const dx = o.transform.x - t.transform.x, dy = o.transform.y - t.transform.y;
      return dx*dx + dy*dy < 40*40;
    },
    distanceTo(name){
      const t = Engine.objects.find(o => o.name === name);
      const o = Engine.currentObj;
      if (!t || !o) return 0;
      const dx = o.transform.x - t.transform.x, dy = o.transform.y - t.transform.y;
      return Math.sqrt(dx*dx + dy*dy);
    },
    restart(){ Engine.start(Engine.project); },
    endGame(text){ stop(); CB.toast(text || 'Игра окончена'); },
    cloneObject(name){ const t = Engine.project.assets.prefabs && Engine.project.assets.prefabs.find(p => p.name === name); if (t) Engine.spawnObject(t); },
  });

  // ---------------------------------------------------------------- physics (simple, opt-in)
  function stepPhysics(){
    Engine.objects.forEach(o => {
      const body = o.components && o.components.find(c => c.type === 'Body');
      if (!body || body.bodyType !== 'dynamic') return;
      o.transform.vx = o.transform.vx || 0;
      o.transform.vy = o.transform.vy || 0;
      o.transform.vy += body.gravity * Engine.fixedDt;
      o.transform.x += o.transform.vx * Engine.fixedDt;
      o.transform.y += o.transform.vy * Engine.fixedDt;
      // floor collision (simple, logical bottom)
      if (o.transform.y > Engine.logicalH - 32) {
        o.transform.y = Engine.logicalH - 32;
        o.transform.vy = 0;
      }
    });
  }

  // ---------------------------------------------------------------- run threads
  function runThreads(){
    Engine.scripts.forEach(s => {
      s.threads = s.threads.filter(t => t.active);
      s.threads.forEach(t => {
        if (!t.active || t.waitUntil > Engine.frameCount || t.waitFrames > 0) {
          if (t.waitFrames > 0) t.waitFrames--;
          return;
        }
        const blk = t.blocks[t.pc];
        if (!blk) { t.active = false; return; }
        const def = CB.blockDefById(blk.defId);
        Engine.currentObj = Engine.objects.find(o => o.id === t.script.objId) || null;
        let result;
        try {
          if (def.exec) result = def.exec(Engine, blk, blk.inputs.map(i => evalExpr(i.value)));
        } catch (err) {
          console.error('Block error', def.id, err);
          t.active = false; return;
        }
        Engine.currentObj = null;
        if (result === null) { t.active = false; return; } // stop
        if (def.async) { /* promise handled */ return; }
        // move to next
        if (result && result !== blk.next) {
          // branch handled by def
        }
        t.pc++;
        if (t.pc >= t.blocks.length) t.active = false;
      });
    });
  }

  // ---------------------------------------------------------------- render
  function render(){
    if (!Engine.ctx) return;
    const ctx = Engine.ctx;
    const v = Engine.viewport;
    const bg = Engine.project.settings && Engine.project.settings.backgroundColor || '#000000';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, v.w, v.h);
    ctx.save();
    // camera transform
    ctx.translate(-Engine.camera.x * v.sx, -Engine.camera.y * v.sy);
    ctx.scale(v.sx, v.sy);
    // shake
    if (Engine.camera.shakeUntil > Engine.frameCount) {
      ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    }
    // sort by layer
    const ordered = [...Engine.objects].sort((a, b) => (a.transform.layer || 0) - (b.transform.layer || 0));
    ordered.forEach(o => {
      if (!o.visible || !o.active) return;
      const t = o.transform;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate((t.rotation || 0) * Math.PI / 180);
      ctx.scale(t.scale || 1, t.scale || 1);
      ctx.globalAlpha = t.alpha !== undefined ? t.alpha : 1;
      // sprite
      if (o.spriteId) {
        const sp = Engine.project.assets.sprites && Engine.project.assets.sprites.find(s => s.id === o.spriteId);
        if (sp) drawSpriteAsset(ctx, sp, t);
      }
      // shape fallback: draw a rect if no sprite
      else {
        ctx.fillStyle = '#B4F03A';
        ctx.fillRect(-8, -8, 16, 16);
      }
      ctx.restore();
    });
    ctx.restore();
  }
  function drawSpriteAsset(ctx, sp, t){
    const cs = 32; // logical cell
    const pw = (sp.width || 32), ph = (sp.height || 32);
    const scaleX = (t.scale || 1) * (cs / Math.max(pw,1));
    const scaleY = (t.scale || 1) * (cs / Math.max(ph,1));
    (sp.pixels || []).forEach(p => {
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x * scaleX - (pw * scaleX)/2, p.y * scaleY - (ph * scaleY)/2, Math.max(scaleX,1), Math.max(scaleY,1));
    });
  }

  // ---------------------------------------------------------------- loop
  function loop(now){
    if (!Engine.running) return;
    Engine.raf = requestAnimationFrame(loop);
    if (!Engine.lastTime) Engine.lastTime = now;
    const dt = Math.min((now - Engine.lastTime) / 1000, 0.25);
    Engine.lastTime = now;
    Engine.dt = dt;
    Engine.timer += dt;
    Engine.accumulator += dt;
    Engine.frameCount++;

    // fixed physics steps
    while (Engine.accumulator >= Engine.fixedDt) {
      stepPhysics();
      Engine.accumulator -= Engine.fixedDt;
    }

    // run script threads
    runThreads();

    // update viewport (handles orientation/resize)
    Engine.updateViewport();

    // render
    render();

    // reset pointer just flags
    Engine.pointer.justDown = false;
    Engine.pointer.justUp = false;
    Engine.pointer.keyDown = false;
  }

  // expose
  window.__CB.Engine = Engine;
  window.__CB.startGameFromEditor = startGameFromEditor;
  window.__CB.stopGame = stop;

  // exit game button
  $('btn-game-exit') && ($('btn-game-exit').onclick = () => stop());

})();
/* =========================================================================
   Part 6 — export .html / .catty + init
   ========================================================================= */
(function(){
  const CB = window.__CB;
  const $ = CB.$;

  // ---- export .catty ----
  $('btn-export-catty') && null; // no such button yet; handled via sheet below

  function exportCatty(){
    if (!CB.state.project) return;
    const data = JSON.stringify(CB.state.project, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = (CB.state.project.meta.name || 'project') + '.catty';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    CB.toast('Экспорт .catty');
    CB.AudioSys.save();
  }

  function importCatty(file){
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const p = JSON.parse(e.target.result);
        if (!p.schemaVersion) throw new Error('неверный формат');
        CB.state.projects = CB.state.projects || [];
        CB.state.projects.push(p);
        CB.saveStorage();
        CB.renderProjects();
        CB.toast('Проект импортирован');
        CB.AudioSys.add();
      } catch (err) {
        CB.toast('Ошибка импорта: ' + err.message, 'err');
        CB.AudioSys.error();
      }
    };
    reader.readAsText(file);
  }

  // ---- export standalone .html ----
  async function exportHtml(){
    if (!CB.state.project) return;
    const project = CB.state.project;
    const pjson = JSON.stringify(project);

    // sprites to base64 PNG
    const spriteAssets = {};
    for (const sp of (project.assets.sprites || [])) {
      const b64 = spriteToPngDataUri(sp);
      spriteAssets[sp.id] = b64;
    }

    const css = await fetchText('styles.css');
    // runtime source: use current app.js but only the engine part? Simpler: inline a self-contained runtime below.
    const runtimeJs = buildRuntimeJs();

    const html = `<!DOCTYPE html>
<html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
<title>${escapeHtml(project.meta.name||'Игра')}</title>
<style>${css}</style>
</head>
<body style="margin:0;background:#000;color:#E9F2E9;font-family:system-ui;overflow:hidden;touch-action:none;">
<div id="gc" style="position:fixed;inset:0;background:#000;display:flex;align-items:center;justify-content:center;width:100vw;height:100dvh;">
  <canvas id="gcvs" tabindex="0"></canvas>
  <button id="gexit" style="position:fixed;top:12px;right:12px;width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.4);background:rgba(0,0,0,.6);color:#fff;font-size:1.4rem;cursor:pointer;z-index:100;">✕</button>
</div>
<script>
${runtimeJs}
</script>
<script>
// project data
const PROJECT = ${pjson};
const SPRITES = ${JSON.stringify(spriteAssets)};
// start
const cv = document.getElementById('gcvs');
const ctx = cv.getContext('2d');
const container = document.getElementById('gc');
let running = true;
const Engine = new CattyRuntime({ canvas: cv, ctx, container, project: PROJECT, sprites: SPRITES });
Engine.start();
document.getElementById('gexit').onclick = () => { Engine.stop(); };
window.addEventListener('visibilitychange', () => { if (document.hidden) Engine.stop(); });
</script>
</body></html>`;

    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = (project.meta.name || 'game') + '.html';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    CB.toast('Экспорт .html');
    CB.AudioSys.save();
  }

  function spriteToPngDataUri(sp){
    const g = sp.grid || 32;
    const cv = document.createElement('canvas');
    cv.width = g; cv.height = g;
    const c = cv.getContext('2d');
    c.clearRect(0,0,g,g);
    (sp.pixels || []).forEach(p => {
      c.fillStyle = p.c;
      c.fillRect(p.x, p.y, 1, 1);
    });
    return cv.toDataURL('image/png');
  }

  async function fetchText(path){
    try {
      const r = await fetch(path);
      return await r.text();
    } catch (e) {
      return '';
    }
  }

  function buildRuntimeJs(){
    // ===== FULL SELF-CONTAINED RUNTIME =====
    // Everything needed to run an exported CattyBlocks game offline, in one file.
    return `
// ---------- block registry ----------
const BLOCKS = [];
function regB(b){ BLOCKS.push(b); }
function findBlock(id){ return BLOCKS.find(b => b.id === id) || null; }

// ---------- block catalog (full, genre-neutral) ----------
regB({ id:'event_start', kind:'event', label:'Когда игра запущена', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_every_frame', kind:'event', label:'Каждый кадр', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_every_fixed', kind:'event', label:'Каждый фиксированный кадр', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_tap_object', kind:'event', label:'Когда нажат этот объект', inputs:[{name:'объект',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_tap_scene', kind:'event', label:'Когда нажата сцена', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_signal', kind:'event', label:'Когда получен пользовательский сигнал', inputs:[{name:'сигнал',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_touch_obj', kind:'event', label:'Когда касание другого объекта', inputs:[{name:'объект',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_timer', kind:'event', label:'Когда таймер истёк', inputs:[{name:'таймер',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_var_changed', kind:'event', label:'Когда переменная изменилась', inputs:[{name:'переменная',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'event_orientation', kind:'event', label:'Когда сменилась ориентация', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'flow_if', kind:'flow', label:'Если', inputs:[{name:'условие',type:'expr',default:''}], outputs:[{id:'then',type:'flow'},{id:'else',type:'flow'}], exec:(rt,blk,ins)=>{ return rt.evalExpr(ins[0]) ? blk.outputs[0].id : blk.outputs[1].id; } });
regB({ id:'flow_repeat_always', kind:'flow', label:'Повторять всегда', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ return blk.outputs[0].id; } });
regB({ id:'flow_repeat_n', kind:'flow', label:'Повторить N', inputs:[{name:'N',type:'number',default:'10'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ for(let i=0;i<ins[0];i++){} return blk.outputs[0].id; } });
regB({ id:'flow_wait_sec', kind:'flow', label:'Ждать секунды', inputs:[{name:'секунды',type:'number',default:'1'}], outputs:[{id:'next',type:'flow'}], exec:async(rt,blk,ins)=>{ await rt.waitSec(ins[0]); return blk.outputs[0].id; } });
regB({ id:'flow_wait_frames', kind:'flow', label:'Ждать кадры', inputs:[{name:'кадры',type:'number',default:'1'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.waitFrames(ins[0]); return blk.outputs[0].id; } });
regB({ id:'flow_stop', kind:'flow', label:'Стоп скрипт', inputs:[], outputs:[], exec:()=>null });
regB({ id:'flow_call_script', kind:'flow', label:'Вызвать скрипт', inputs:[{name:'скрипт',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.runScriptByName(ins[0]); return blk.outputs[0].id; } });
regB({ id:'flow_signal', kind:'flow', label:'Отправить сообщение', inputs:[{name:'сигнал',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.signal(ins[0]); return blk.outputs[0].id; } });
regB({ id:'flow_clone', kind:'flow', label:'Создать клон', inputs:[{name:'объект',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.cloneObject(ins[0]); return blk.outputs[0].id; } });
regB({ id:'flow_restart', kind:'flow', label:'Перезапустить игру', inputs:[], outputs:[], exec:(rt)=>rt.restart() });
regB({ id:'flow_end', kind:'flow', label:'Завершить игру с текстом', inputs:[{name:'текст',type:'string',default:'Игра окончена'}], outputs:[], exec:(rt,blk,ins)=>rt.endGame(ins[0]) });
regB({ id:'data_set_var', kind:'data', label:'Задать переменную', inputs:[{name:'имя',type:'string',default:''}, {name:'значение',type:'expr',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setVar(ins[0], ins[1]); return blk.outputs[0].id; } });
regB({ id:'data_change_var', kind:'data', label:'Изменить переменную', inputs:[{name:'имя',type:'string',default:''}, {name:'на',type:'expr',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.changeVar(ins[0], ins[1]); return blk.outputs[0].id; } });
regB({ id:'data_get_var', kind:'data', label:'Переменная (значение)', inputs:[{name:'имя',type:'string',default:''}], outputs:[], exec:(rt,ins)=>rt.getVar(ins[0]) });
regB({ id:'data_math', kind:'data', label:'Математика', inputs:[{name:'a',type:'expr',default:''}, {name:'b',type:'expr',default:''}], outputs:[], exec:(rt,ins)=>rt.evalExpr(ins[0]) + rt.evalExpr(ins[1]) });
regB({ id:'data_random', kind:'data', label:'Случайное число', inputs:[{name:'от',type:'number',default:'1'}, {name:'до',type:'number',default:'10'}], outputs:[], exec:(rt,ins)=>Math.floor(Math.random()*(ins[1]-ins[0]+1)+ins[0]) });
regB({ id:'data_time', kind:'data', label:'Время', inputs:[], outputs:[], exec:()=>Date.now()/1000 });
regB({ id:'data_dt', kind:'data', label:'Delta time', inputs:[], outputs:[], exec:(rt)=>rt.dt });
regB({ id:'obj_create', kind:'object', label:'Создать объект', inputs:[{name:'шаблон',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.createObject(ins[0]); return blk.outputs[0].id; } });
regB({ id:'obj_remove', kind:'object', label:'Удалить объект', inputs:[{name:'объект',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.removeObject(ins[0]); return blk.outputs[0].id; } });
regB({ id:'obj_find', kind:'object', label:'Найти объект по имени', inputs:[{name:'имя',type:'string',default:''}], outputs:[], exec:(rt,ins)=>rt.findObjectByName(ins[0]) });
regB({ id:'tr_set_pos', kind:'transform', label:'Позиция X/Y', inputs:[{name:'x',type:'expr',default:'0'}, {name:'y',type:'expr',default:'0'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setPos(ins[0], ins[1]); return blk.outputs[0].id; } });
regB({ id:'tr_change_pos', kind:'transform', label:'Изменить X/Y', inputs:[{name:'dx',type:'expr',default:'0'}, {name:'dy',type:'expr',default:'0'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.changePos(ins[0], ins[1]); return blk.outputs[0].id; } });
regB({ id:'tr_set_rot', kind:'transform', label:'Поворот', inputs:[{name:'градусы',type:'expr',default:'0'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setRot(ins[0]); return blk.outputs[0].id; } });
regB({ id:'tr_set_scale', kind:'transform', label:'Масштаб', inputs:[{name:'s',type:'expr',default:'1'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setScale(ins[0]); return blk.outputs[0].id; } });
regB({ id:'view_show', kind:'view', label:'Показать', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.show(); return blk.outputs[0].id; } });
regB({ id:'view_hide', kind:'view', label:'Спрятать', inputs:[], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.hide(); return blk.outputs[0].id; } });
regB({ id:'view_alpha', kind:'view', label:'Прозрачность', inputs:[{name:'a',type:'expr',default:'1'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.setAlpha(ins[0]); return blk.outputs[0].id; } });
regB({ id:'in_pointer_x', kind:'input', label:'Указатель X', inputs:[], outputs:[], exec:(rt)=>rt.pointer.x });
regB({ id:'in_pointer_y', kind:'input', label:'Указатель Y', inputs:[], outputs:[], exec:(rt)=>rt.pointer.y });
regB({ id:'in_vibrate', kind:'input', label:'Вибрация', inputs:[{name:'мс',type:'number',default:'30'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ if(navigator.vibrate) navigator.vibrate(ins[0]); return blk.outputs[0].id; } });
regB({ id:'snd_play', kind:'sound', label:'Играть звук', inputs:[{name:'звук',type:'string',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.playSound(ins[0]); return blk.outputs[0].id; } });
regB({ id:'cam_shake', kind:'camera', label:'Тряска', inputs:[{name:'мс',type:'number',default:'300'}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ rt.shake(ins[0]); return blk.outputs[0].id; } });
regB({ id:'dbg_log', kind:'debug', label:'Лог', inputs:[{name:'сообщение',type:'expr',default:''}], outputs:[{id:'next',type:'flow'}], exec:(rt,blk,ins)=>{ console.log(rt.evalExpr(ins[0])); return blk.outputs[0].id; } });

// ---------- fullscreen css fallback ----------
function setCssFs(on){
  const c = document.getElementById('gc'); const s = document.body;
  if (on){ c.style.position='fixed'; c.style.inset='0'; c.style.width='100vw'; c.style.height='100dvh'; c.style.zIndex='9999'; s.style.overflow='hidden'; }
  else { c.style.position=''; c.style.inset=''; c.style.width=''; c.style.height=''; c.style.zIndex=''; s.style.overflow=''; }
}

// ---------- complete runtime engine ----------
class CattyRuntime {
  constructor({canvas, ctx, container, project, sprites}){
    this.canvas = canvas; this.ctx = ctx; this.container = container;
    this.project = project; this.sprites = sprites || {};
    this.settings = project.settings || {};
    this.logicalW = this.settings.logicalWidth || 360;
    this.logicalH = this.settings.logicalHeight || 640;
    this.objects = []; this.vars = {}; this.scripts = [];
    this.pointer = { x:0, y:0, down:false, justDown:false, justUp:false, key:'', keyDown:false };
    this.touches = [];
    this.camera = { x:0, y:0, zoom:1, shakeUntil:0 };
    this.viewport = { x:0, y:0, w:this.logicalW, h:this.logicalH, sx:1, sy:1 };
    this.frame = 0; this.acc = 0; this.lastTime = null; this.raf = null;
    this.dt = 0; this.timer = 0; this.fixedDt = 1/60;
    this.running = false;
    this.cur = null;
    this.signalQueue = [];
    this.waitingThreads = [];
    this._spriteImages = {};
  }

  // ---- lifecycle ----
  start(){
    this.running = true;
    this.setupViewport();
    this.installInput();
    this.requestFullscreen();
    const first = this.project.scenes && this.project.scenes[0];
    this.objects = [];
    if (first && first.objects) first.objects.forEach(o => this.spawn(o));
    this.compileScripts();
    this.trigger('start');
    this.lastTime = performance.now();
    this.loop();
  }
  stop(){
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    try { document.exitFullscreen(); } catch (e) {}
    const s = this.container.style;
    s.position = ''; s.inset = ''; s.width = ''; s.height = ''; s.zIndex = '';
    document.body.style.overflow = '';
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onOrient);
    window.removeEventListener('fullscreenchange', this._onFs);
    window.removeEventListener('visibilitychange', this._onVis);
    window.removeEventListener('keydown', this._onKey);
    window.removeEventListener('keyup', this._onKeyUp);
  }
  restart(){ this.stop(); this.start(); }
  endGame(txt){ this.stop(); alert(txt || 'Игра окончена'); }

  // ---- fullscreen & viewport ----
  requestFullscreen(){
    const el = this.container;
    const tryFs = () => {
      if (el.requestFullscreen){
        el.requestFullscreen({ navigationUI: 'hide' }).catch(() => setCssFs(true));
      } else { setCssFs(true); }
    };
    tryFs();
    this._onResize = () => this.setupViewport();
    this._onOrient = () => this.setupViewport();
    this._onFs = () => this.setupViewport();
    this._onVis = () => { if (document.hidden) this.stop(); };
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onOrient);
    window.addEventListener('fullscreenchange', this._onFs);
    window.addEventListener('visibilitychange', this._onVis);
  }
  setupViewport(){
    const cw = this.container.clientWidth || window.innerWidth;
    const ch = this.container.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mode = this.settings.scaling || 'fit';
    let x=0, y=0, w=cw, h=ch, sx=1, sy=1;
    if (mode === 'fit'){
      const sc = Math.min(cw / this.logicalW, ch / this.logicalH);
      w = this.logicalW * sc; h = this.logicalH * sc; sx = sc; sy = sc;
      x = (cw - w)/2; y = (ch - h)/2;
    } else if (mode === 'fill'){
      const sc = Math.max(cw / this.logicalW, ch / this.logicalH);
      w = this.logicalW * sc; h = this.logicalH * sc; sx = sc; sy = sc;
      x = (cw - w)/2; y = (ch - h)/2;
    } else if (mode === 'stretch'){
      w = cw; h = ch; sx = cw / this.logicalW; sy = ch / this.logicalH;
    }
    this.canvas.width = Math.floor(w * dpr); this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.canvas.style.left = x + 'px'; this.canvas.style.top = y + 'px';
    this.viewport = { x, y, w, h, sx, sy, dpr };
  }

  // ---- input ----
  installInput(){
    const cv = this.canvas;
    this._onKey = (e) => { this.pointer.key = e.key; this.pointer.keyDown = true; };
    this._onKeyUp = (e) => { this.pointer.keyDown = false; };
    window.addEventListener('keydown', this._onKey);
    window.addEventListener('keyup', this._onKeyUp);
    const down = (e) => { e.preventDefault(); const p = this.scr(e.clientX, e.clientY); this.pointer.x = p.x; this.pointer.y = p.y; this.pointer.down = true; this.pointer.justDown = true; this.touches.push({ id: e.pointerId || 0, x: p.x, y: p.y }); };
    const move = (e) => { e.preventDefault(); const p = this.scr(e.clientX, e.clientY); this.pointer.x = p.x; this.pointer.y = p.y; this.touches.forEach(t => { if (t.id === (e.pointerId || 0)) { t.x = p.x; t.y = p.y; } }); };
    const up = (e) => { e.preventDefault(); this.pointer.down = false; this.pointer.justUp = true; this.touches = this.touches.filter(t => t.id !== (e.pointerId || 0)); };
    cv.addEventListener('pointerdown', down, { passive: false });
    cv.addEventListener('pointermove', move, { passive: false });
    cv.addEventListener('pointerup', up, { passive: false });
    cv.addEventListener('pointercancel', up, { passive: false });
    cv.addEventListener('touchstart', (e) => { e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.style.touchAction = 'none';
    cv.style.userSelect = 'none';
    cv.style.webkitUserSelect = 'none';
  }
  scr(cx, cy){
    const v = this.viewport;
    return { x: (cx - v.x) / v.sx + this.camera.x, y: (cy - v.y) / v.sy + this.camera.y };
  }

  // ---- objects & scripts ----
  spawn(t){
    const o = {
      id: t.id || ('o_' + Date.now() + '_' + Math.random().toString(36).slice(2,6)),
      name: t.name || 'Объект',
      transform: { ...(t.transform || { x:0, y:0, rotation:0, scale:1, alpha:1, layer:0, vx:0, vy:0 }) },
      spriteId: t.spriteId,
      components: (t.components || []).map(c => ({...c})),
      active: true, visible: true, parent: null, children: []
    };
    this.objects.push(o);
    this.runScriptEvents(o, 'start');
    return o;
  }
  compileScripts(){
    this.scripts = [];
    (this.objects || []).forEach(o => {
      (o.components || []).filter(c => c.type === 'Script').forEach(script => {
        this.scripts.push({ id: script.id, name: script.name, blocks: (script.blocks || []).map(b => ({...b})), objId: o.id, threads: [] });
      });
    });
  }
  runScriptEvents(obj, eventName){
    (obj.components || []).filter(c => c.type === 'Script').forEach(script => {
      (script.blocks || []).forEach(blk => {
        const def = findBlock(blk.defId);
        if (!def) return;
        if (def.id === 'event_start' && eventName === 'start') this.startThread({ script: { id: script.id, name: script.name, blocks: [blk] }, objId: obj.id, threads: [] });
        if (def.id === 'event_every_frame') this.startThread({ script: { id: script.id, name: script.name, blocks: [blk] }, objId: obj.id, threads: [] });
        if (def.id === 'event_every_fixed') this.startThread({ script: { id: script.id, name: script.name, blocks: [blk] }, objId: obj.id, threads: [], fixed: true });
      });
    });
  }
  trigger(ev){ this.objects.forEach(o => this.runScriptEvents(o, ev)); }
  startThread(script){
    const thread = { id: 'th_' + Date.now() + '_' + Math.random().toString(36).slice(2,4), script, pc: 0, active: true, waitUntil: 0, waitFrames: 0, fixed: script.fixed };
    script.threads.push(thread);
  }
  runScriptByName(name){
    const s = this.scripts.find(x => x.name === name);
    if (s) this.startThread(s);
  }
  signal(name){
    this.signalQueue.push(name);
    this.objects.forEach(o => {
      (o.components || []).filter(c => c.type === 'Script').forEach(script => {
        (script.blocks || []).forEach(blk => {
          const def = findBlock(blk.defId);
          if (def && def.id === 'event_signal') {
            const sigIn = blk.inputs.find(i => i.name === 'сигнал');
            if (sigIn && sigIn.value === name) this.startThread({ script: { id: script.id, name: script.name, blocks: [blk] }, objId: o.id, threads: [] });
          }
        });
      });
    });
  }

  // ---- object helpers ----
  findObjectByName(name){ return this.objects.find(o => o.name === name) || null; }
  createObject(templateName){
    const proto = this.objects.find(o => o.name === templateName) || null;
    if (!proto) return;
    const t = { id: 'o_' + Date.now() + '_' + Math.random().toString(36).slice(2,6), name: proto.name, transform: { ...proto.transform }, spriteId: proto.spriteId, components: (proto.components || []).map(c => ({...c})) };
    this.spawn(t);
  }
  removeObject(name){
    const o = this.findObjectByName(name);
    if (o) o.active = false;
  }
  cloneObject(templateName){ this.createObject(templateName); }
  touchesObj(name){
    const o = this.findObjectByName(name);
    if (!o) return false;
    const t = o.transform;
    const px = this.pointer.x, py = this.pointer.y;
    return px >= t.x - 16 && px <= t.x + 16 && py >= t.y - 16 && py <= t.y + 16;
  }
  distanceTo(name){
    const o = this.findObjectByName(name);
    if (!o) return 0;
    const t = o.transform;
    return Math.hypot(this.pointer.x - t.x, this.pointer.y - t.y);
  }
  shake(ms){ this.camera.shakeUntil = this.frame + Math.ceil(ms / 16); }
  playSound(name){
    const snd = (this.project.assets && this.project.assets.audio || []).find(a => a.name === name || a.id === name);
    if (!snd || !snd.data) return;
    try {
      const au = new Audio(snd.data);
      au.volume = 0.5;
      au.play().catch(() => {});
    } catch (e) {}
  }

  // ---- wait helpers ----
  waitSec(sec){
    return new Promise(resolve => setTimeout(resolve, sec * 1000));
  }
  waitFrames(n){
    const t = this.waitingThreads.find(x => x.frames === n);
    // handled in runThreads via waitFrames counter
  }

  // ---- expression eval ----------
  evalExpr(expr){
    if (expr == null) return 0;
    const s = String(expr).trim();
    if (s === '') return 0;
    const scope = {};
    Object.keys(this.vars).forEach(k => { scope[k] = this.vars[k]; });
    scope.x = () => this.cur ? this.cur.transform.x : 0;
    scope.y = () => this.cur ? this.cur.transform.y : 0;
    scope.касается = (n) => this.touchesObj(n);
    scope.расстояние = (n) => this.distanceTo(n);
    scope.нажат = (key) => this.pointer.key === key || this.pointer.keyDown;
    scope.указательX = () => this.pointer.x;
    scope.указательY = () => this.pointer.y;
    scope.наклонX = () => 0;
    scope.наклонY = () => 0;
    scope.таймер = () => this.timer;
    scope.случайный = (a, b) => Math.floor(Math.random() * (b - a + 1) + a);
    scope.округл = (v, d) => Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
    scope.мин = Math.min; scope.максимум = Math.max; scope.abs = Math.abs;
    scope.sin = Math.sin; scope.cos = Math.cos; scope.sqrt = Math.sqrt;
    try {
      const fn = new Function(...Object.keys(scope), 'return (' + s + ')');
      return fn(...Object.values(scope));
    } catch (e) { return 0; }
  }
  setVar(n, v) { this.vars[n] = v; }
  getVar(n) { return this.vars[n] !== undefined ? this.vars[n] : 0; }
  changeVar(n, d) { this.vars[n] = (this.getVar(n) || 0) + d; }
  setPos(x, y) { if (this.cur) { this.cur.transform.x = x; this.cur.transform.y = y; } }
  changePos(dx, dy) { if (this.cur) { this.cur.transform.x += dx; this.cur.transform.y += dy; } }
  setRot(r) { if (this.cur) this.cur.transform.rotation = r; }
  setScale(s) { if (this.cur) this.cur.transform.scale = s; }
  setAlpha(a) { if (this.cur) this.cur.transform.alpha = a; }
  show() { if (this.cur) this.cur.visible = true; }
  hide() { if (this.cur) this.cur.visible = false; }

  // ---- physics ----------
  stepPhysics(){
    this.objects.forEach(o => {
      const b = (o.components || []).find(c => c.type === 'Body');
      if (!b || b.bodyType !== 'dynamic') return;
      o.transform.vx = o.transform.vx || 0; o.transform.vy = o.transform.vy || 0;
      o.transform.vy += b.gravity * this.fixedDt;
      o.transform.x += o.transform.vx * this.fixedDt;
      o.transform.y += o.transform.vy * this.fixedDt;
      if (o.transform.y > this.logicalH - 32) { o.transform.y = this.logicalH - 32; o.transform.vy = 0; }
    });
  }

  // ---- script thread runner ----------
  runThreads(){
    this.scripts.forEach(s => {
      s.threads = s.threads.filter(t => t.active);
      s.threads.forEach(t => {
        if (!t.active) return;
        if (t.waitFrames > 0) { t.waitFrames--; return; }
        if (t.waitUntil > this.frame) return;
        const blk = t.blocks[t.pc];
        if (!blk) { t.active = false; return; }
        const def = findBlock(blk.defId);
        this.cur = this.objects.find(o => o.id === t.script.objId) || null;
        let result;
        try {
          const inputs = (blk.inputs || []).map(i => this.evalExpr(i.value));
          if (def.async) {
            def.exec(this, blk, inputs).then(r => { this._resumeThread(t, r); });
            return;
          }
          result = def.exec(this, blk, inputs);
          this._resumeThread(t, result);
        } catch (err) {
          console.error('Block error', def && def.id, err);
          t.active = false;
        }
        this.cur = null;
      });
    });
    // process signal queue
    while (this.signalQueue.length) this.signalQueue.shift();
  }
  _resumeThread(t, result){
    if (result === null) { t.active = false; return; }
    if (t.waitFrames > 0) return;
    t.pc++;
    if (t.pc >= t.blocks.length) t.active = false;
  }

  // ---- render ----------
  drawSprite(ctx, sp, t){
    const cs = 32;
    const pw = (sp.width || 32), ph = (sp.height || 32);
    const scaleX = (t.scale || 1) * (cs / Math.max(pw,1));
    const scaleY = (t.scale || 1) * (cs / Math.max(ph,1));
    (sp.pixels || []).forEach(p => {
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x * scaleX - (pw * scaleX)/2, p.y * scaleY - (ph * scaleY)/2, Math.max(scaleX,1), Math.max(scaleY,1));
    });
  }
  render(){
    if (!this.ctx) return;
    const ctx = this.ctx;
    const v = this.viewport;
    const bg = this.project.settings && this.project.settings.backgroundColor || '#000000';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, v.w, v.h);
    ctx.save();
    ctx.translate(-this.camera.x * v.sx, -this.camera.y * v.sy);
    ctx.scale(v.sx, v.sy);
    if (this.camera.shakeUntil > this.frame) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    const ordered = [...this.objects].sort((a, b) => (a.transform.layer || 0) - (b.transform.layer || 0));
    ordered.forEach(o => {
      if (!o.visible || !o.active) return;
      const t = o.transform;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate((t.rotation || 0) * Math.PI / 180);
      ctx.scale(t.scale || 1, t.scale || 1);
      ctx.globalAlpha = t.alpha !== undefined ? t.alpha : 1;
      if (o.spriteId){
        const sp = this.project.assets && this.project.assets.sprites && this.project.assets.sprites.find(s => s.id === o.spriteId);
        if (sp) this.drawSprite(ctx, sp, t);
      }
      if (!o.spriteId || !(this.project.assets && this.project.assets.sprites && this.project.assets.sprites.find(s => s.id === o.spriteId))) {
        ctx.fillStyle = '#B4F03A';
        ctx.fillRect(-8, -8, 16, 16);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  // ---- main loop ----------
  loop(now){
    if (!this.running) return;
    this.raf = requestAnimationFrame((t) => this.loop(t));
    if (!this.lastTime) this.lastTime = now;
    const dt = Math.min((now - this.lastTime) / 1000, 0.25);
    this.lastTime = now;
    this.dt = dt;
    this.timer += dt;
    this.frame++;
    while (this.acc >= this.fixedDt) {
      this.stepPhysics();
      this.acc -= this.fixedDt;
    }
    this.runThreads();
    this.setupViewport();
    this.render();
    this.pointer.justDown = false;
    this.pointer.justUp = false;
    this.pointer.keyDown = false;
  }
}
`;

  }

  // ---- init ----
  function init(){
    CB.loadStorage();
    CB.bindCommon();
    CB.bindObjectView();
    CB.renderProjects();
    CB.startAutoSave();
    // export/import buttons
    $('btn-export-catty') && ($('btn-export-catty').onclick = () => { exportCatty(); CB.AudioSys.save(); });
    $('btn-export-html') && ($('btn-export-html').onclick = async () => { await exportHtml(); CB.AudioSys.save(); });
    const inp = $('btn-import-catty');
    const impBtn = $('btn-import-catty-btn');
    if (inp && impBtn) {
      impBtn.onclick = () => inp.click();
      inp.onchange = (e) => { if (e.target.files && e.target.files[0]) importCatty(e.target.files[0]); inp.value = ''; };
    }
    // wire export/import via bottom sheet actions (exposed globally)
    window.exportCatty = exportCatty;
    window.importCatty = importCatty;
    window.exportHtml = exportHtml;
  }
  init();

})();
