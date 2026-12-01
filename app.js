/* ========================================================================
   CattyBlocks — мобильный конструктор игр
   index.html + styles.css + app.js
   ======================================================================== */

/* ------------------------------------------------------------------ Utils */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const id = () => 'catty_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
const now = () => Date.now();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const hsl = (h, s, l) => `hsl(${h},${s}%,${l}%)`;

const safeParse = (text, fallback) => {
  try {
    return JSON.parse(text);
  } catch (e) {
    return fallback;
  }
};

const copyDeep = (o) => JSON.parse(JSON.stringify(o));

/* ------------------------------------------------------------------ Audio (editor) */
const AudioSys = {
  ctx: null,
  enabled: true,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) this.ctx = new AC();
  },
  resume() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, type = 'square', duration = 0.06, vol = 0.05) {
    if (!this.enabled || !this.ctx) return;
    this.resume();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  },
  click() { this.tone(900, 'square', 0.04, 0.03); },
  addBlock() { this.tone(1100, 'triangle', 0.08, 0.04); },
  deleteBlock() { this.tone(300, 'sawtooth', 0.08, 0.04); },
  snap() { this.tone(1400, 'sine', 0.05, 0.04); },
  save() { this.tone(1200, 'triangle', 0.06, 0.04); this.tone(1600, 'triangle', 0.06, 0.03); },
  error() { this.tone(150, 'sawtooth', 0.12, 0.05); }
};

/* ------------------------------------------------------------------ State */
const state = {
  project: null,
  screenStack: ['projects'],
  selectedSceneId: null,
  selectedObjectId: null,
  selectedBlockId: null,
  clipboard: null,
  audio: true,
  vibrate: true,
  dirty: false,
  editor: {
    blockCanvas: { zoom: 1, panX: 0, panY: 0, dragging: false, lastX: 0, lastY: 0 },
    sprite: { grid: 16, color: '#b4f03a', tool: 'pencil', frames: [], frameIdx: 0, animating: false },
    objectView: 'view'
  },
  game: null
};

const PROJECT_STORAGE_KEY = 'catty_projects';
const ACTIVE_PROJECT_KEY = 'catty_active_project';

/* ------------------------------------------------------------------ Block definitions (genre-neutral) */
const BLOCK_CATEGORIES = [
  { id: 'events', name: 'События', color: '#B4F03A' },
  { id: 'motion', name: 'Движение', color: '#4FC3F7' },
  { id: 'looks', name: 'Внешность', color: '#D946EF' },
  { id: 'sound', name: 'Звук', color: '#F472B6' },
  { id: 'control', name: 'Управление', color: '#F59E0B' },
  { id: 'sensing', name: 'Сенсоры', color: '#22D3EE' },
  { id: 'data', name: 'Данные', color: '#A855F7' },
  { id: 'physics', name: 'Физика', color: '#F97316' },
  { id: 'ui', name: 'UI', color: '#06B6D4' },
  { id: 'debug', name: 'Отладка', color: '#8A9A8C' }
];

const catColor = (cid) => {
  const c = BLOCK_CATEGORIES.find(x => x.id === cid);
  return c ? c.color : '#8A9A8C';
};

const BLOCKS = {
  events: [
    { id: 'event_when_start', cat: 'events', name: 'Когда игра запущена', inputs: [], color: '#B4F03A', runtime: 'event_start' },
    { id: 'event_every_frame', cat: 'events', name: 'Каждый кадр', inputs: [], color: '#B4F03A', runtime: 'event_frame' },
    { id: 'event_every_tick', cat: 'events', name: 'Каждый фиксированный кадр', inputs: [], color: '#B4F03A', runtime: 'event_tick' },
    { id: 'event_on_tap_this', cat: 'events', name: 'Когда нажат этот объект', inputs: [], color: '#B4F03A', runtime: 'event_tap_this' },
    { id: 'event_on_tap_scene', cat: 'events', name: 'Когда нажата сцена', inputs: [], color: '#B4F03A', runtime: 'event_tap_scene' },
    { id: 'event_on_signal', cat: 'events', name: 'Когда получен сигнал', inputs: [{ key: 'signal', label: 'Сигнал', type: 'string', value: 'signal' }], color: '#B4F03A', runtime: 'event_signal' },
    { id: 'event_on_touch', cat: 'events', name: 'Когда касание другого объекта', inputs: [{ key: 'target', label: 'Объект', type: 'string', value: '' }], color: '#B4F03A', runtime: 'event_touch' },
    { id: 'event_on_clone', cat: 'events', name: 'Когда клон создан', inputs: [], color: '#B4F03A', runtime: 'event_clone' },
    { id: 'event_on_timer', cat: 'events', name: 'Когда таймер истёк', inputs: [{ key: 'timer', label: 'Таймер', type: 'string', value: 't1' }], color: '#B4F03A', runtime: 'event_timer' },
    { id: 'event_on_var_change', cat: 'events', name: 'Когда переменная изменилась', inputs: [{ key: 'variable', label: 'Переменная', type: 'string', value: '' }], color: '#B4F03A', runtime: 'event_var_change' },
    { id: 'event_on_scene_load', cat: 'events', name: 'Когда сцена загружена', inputs: [], color: '#B4F03A', runtime: 'event_scene_load' },
    { id: 'event_on_pause', cat: 'events', name: 'Когда игра на паузе', inputs: [], color: '#B4F03A', runtime: 'event_pause' },
    { id: 'event_on_resume', cat: 'events', name: 'Когда игра снята с паузы', inputs: [], color: '#B4F03A', runtime: 'event_resume' },
    { id: 'event_on_orient', cat: 'events', name: 'Когда сменилась ориентация', inputs: [], color: '#B4F03A', runtime: 'event_orient' },
    { id: 'event_on_resize', cat: 'events', name: 'Когда изменился размер экрана', inputs: [], color: '#B4F03A', runtime: 'event_resize' }
  ],
  motion: [
    { id: 'motion_set_xy', cat: 'motion', name: 'Задать позицию X/Y', inputs: [{ key: 'x', label: 'X', type: 'number', value: '0' }, { key: 'y', label: 'Y', type: 'number', value: '0' }], color: '#4FC3F7', runtime: 'set_xy' },
    { id: 'motion_change_xy', cat: 'motion', name: 'Изменить X/Y', inputs: [{ key: 'dx', label: 'dX', type: 'number', value: '0' }, { key: 'dy', label: 'dY', type: 'number', value: '0' }], color: '#4FC3F7', runtime: 'change_xy' },
    { id: 'motion_set_rotation', cat: 'motion', name: 'Задать поворот', inputs: [{ key: 'rot', label: 'Градусы', type: 'number', value: '0' }], color: '#4FC3F7', runtime: 'set_rotation' },
    { id: 'motion_set_scale', cat: 'motion', name: 'Задать масштаб', inputs: [{ key: 'sx', label: 'SX', type: 'number', value: '1' }, { key: 'sy', label: 'SY', type: 'number', value: '1' }], color: '#4FC3F7', runtime: 'set_scale' },
    { id: 'motion_move_dir', cat: 'motion', name: 'Движение по направлению', inputs: [{ key: 'angle', label: 'Угол', type: 'number', value: '0' }, { key: 'dist', label: 'Дистанция', type: 'number', value: '0' }], color: '#4FC3F7', runtime: 'move_dir' },
    { id: 'motion_follow', cat: 'motion', name: 'Следовать за объектом', inputs: [{ key: 'target', label: 'Цель', type: 'string', value: '' }, { key: 'speed', label: 'Скорость', type: 'number', value: '100' }], color: '#4FC3F7', runtime: 'follow' },
    { id: 'motion_look_at', cat: 'motion', name: 'Смотреть на точку', inputs: [{ key: 'tx', label: 'TX', type: 'number', value: '0' }, { key: 'ty', label: 'TY', type: 'number', value: '0' }], color: '#4FC3F7', runtime: 'look_at' },
    { id: 'motion_tween', cat: 'motion', name: 'Твин (плавное движение)', inputs: [{ key: 'tx', label: 'TX', type: 'number', value: '0' }, { key: 'ty', label: 'TY', type: 'number', value: '0' }, { key: 't', label: 'Время (с)', type: 'number', value: '1' }], color: '#4FC3F7', runtime: 'tween' }
  ],
  looks: [
    { id: 'looks_show', cat: 'looks', name: 'Показать', inputs: [], color: '#D946EF', runtime: 'show' },
    { id: 'looks_hide', cat: 'looks', name: 'Спрятать', inputs: [], color: '#D946EF', runtime: 'hide' },
    { id: 'looks_set_sprite', cat: 'looks', name: 'Спрайт', inputs: [{ key: 'sprite', label: 'Спрайт', type: 'string', value: '' }], color: '#D946EF', runtime: 'set_sprite' },
    { id: 'looks_set_color', cat: 'looks', name: 'Цвет', inputs: [{ key: 'color', label: 'Цвет', type: 'color', value: '#ffffff' }], color: '#D946EF', runtime: 'set_color' },
    { id: 'looks_set_alpha', cat: 'looks', name: 'Прозрачность', inputs: [{ key: 'alpha', label: '0..1', type: 'number', value: '1' }], color: '#D946EF', runtime: 'set_alpha' },
    { id: 'looks_set_layer', cat: 'looks', name: 'Слой', inputs: [{ key: 'layer', label: 'Слой', type: 'number', value: '0' }], color: '#D946EF', runtime: 'set_layer' },
    { id: 'looks_set_text', cat: 'looks', name: 'Текст', inputs: [{ key: 'text', label: 'Текст', type: 'string', value: '' }], color: '#D946EF', runtime: 'set_text' },
    { id: 'looks_set_size', cat: 'looks', name: 'Размер', inputs: [{ key: 'w', label: 'Ширина', type: 'number', value: '32' }, { key: 'h', label: 'Высота', type: 'number', value: '32' }], color: '#D946EF', runtime: 'set_size' }
  ],
  sound: [
    { id: 'sound_play', cat: 'sound', name: 'Играть звук', inputs: [{ key: 'audio', label: 'Звук', type: 'string', value: '' }], color: '#F472B6', runtime: 'sound_play' },
    { id: 'sound_stop', cat: 'sound', name: 'Остановить звук', inputs: [{ key: 'audio', label: 'Звук', type: 'string', value: '' }], color: '#F472B6', runtime: 'sound_stop' },
    { id: 'sound_volume', cat: 'sound', name: 'Громкость', inputs: [{ key: 'vol', label: '0..1', type: 'number', value: '1' }], color: '#F472B6', runtime: 'sound_volume' },
    { id: 'sound_pitch', cat: 'sound', name: 'Питч', inputs: [{ key: 'pitch', label: 'Питч', type: 'number', value: '1' }], color: '#F472B6', runtime: 'sound_pitch' },
    { id: 'sound_synth', cat: 'sound', name: 'Синтезировать тон', inputs: [{ key: 'freq', label: 'Частота', type: 'number', value: '440' }, { key: 'dur', label: 'Длительность', type: 'number', value: '0.5' }], color: '#F472B6', runtime: 'sound_synth' }
  ],
  control: [
    { id: 'ctrl_if', cat: 'control', name: 'Если', inputs: [{ key: 'cond', label: 'Условие', type: 'expr', value: '' }], color: '#F59E0B', runtime: 'if', hasWrap: true },
    { id: 'ctrl_if_else', cat: 'control', name: 'Если иначе', inputs: [], color: '#F59E0B', runtime: 'if_else', hasWrap: true },
    { id: 'ctrl_repeat_forever', cat: 'control', name: 'Повторять всегда', inputs: [], color: '#F59E0B', runtime: 'repeat_forever', hasWrap: true },
    { id: 'ctrl_repeat_n', cat: 'control', name: 'Повторить N', inputs: [{ key: 'n', label: 'N', type: 'number', value: '10' }], color: '#F59E0B', runtime: 'repeat_n', hasWrap: true },
    { id: 'ctrl_repeat_while', cat: 'control', name: 'Повторять пока', inputs: [{ key: 'cond', label: 'Условие', type: 'expr', value: '' }], color: '#F59E0B', runtime: 'repeat_while', hasWrap: true },
    { id: 'ctrl_wait_sec', cat: 'control', name: 'Подождать секунды', inputs: [{ key: 'sec', label: 'Секунды', type: 'number', value: '1' }], color: '#F59E0B', runtime: 'wait_sec' },
    { id: 'ctrl_wait_frames', cat: 'control', name: 'Подождать кадры', inputs: [{ key: 'frames', label: 'Кадры', type: 'number', value: '1' }], color: '#F59E0B', runtime: 'wait_frames' },
    { id: 'ctrl_wait_signal', cat: 'control', name: 'Ждать сигнал', inputs: [{ key: 'signal', label: 'Сигнал', type: 'string', value: 'signal' }], color: '#F59E0B', runtime: 'wait_signal' },
    { id: 'ctrl_stop', cat: 'control', name: 'Стоп скрипт', inputs: [], color: '#F59E0B', runtime: 'stop_script' },
    { id: 'ctrl_call', cat: 'control', name: 'Вызвать скрипт', inputs: [{ key: 'script', label: 'Скрипт', type: 'string', value: '' }], color: '#F59E0B', runtime: 'call_script' },
    { id: 'ctrl_broadcast', cat: 'control', name: 'Отправить сообщение', inputs: [{ key: 'msg', label: 'Сообщение', type: 'string', value: 'msg' }], color: '#F59E0B', runtime: 'broadcast' },
    { id: 'ctrl_create_clone', cat: 'control', name: 'Создать клон', inputs: [{ key: 'proto', label: 'Объект', type: 'string', value: '' }], color: '#F59E0B', runtime: 'create_clone' },
    { id: 'ctrl_delete_clone', cat: 'control', name: 'Удалить клон', inputs: [], color: '#F59E0B', runtime: 'delete_clone' },
    { id: 'ctrl_restart', cat: 'control', name: 'Перезапустить игру', inputs: [], color: '#F59E0B', runtime: 'restart_game' },
    { id: 'ctrl_finish', cat: 'control', name: 'Завершить игру с текстом', inputs: [{ key: 'text', label: 'Текст', type: 'string', value: 'Конец' }], color: '#F59E0B', runtime: 'finish_game' },
    { id: 'ctrl_load_scene', cat: 'control', name: 'Открыть сцену', inputs: [{ key: 'scene', label: 'Сцена', type: 'string', value: '' }], color: '#F59E0B', runtime: 'load_scene' }
  ],
  sensing: [
    { id: 'sense_touching', cat: 'sensing', name: 'Касается объекта', inputs: [{ key: 'target', label: 'Объект', type: 'string', value: '' }], color: '#22D3EE', runtime: 'expr_touching', returns: 'bool' },
    { id: 'sense_distance', cat: 'sensing', name: 'Дистанция до объекта', inputs: [{ key: 'target', label: 'Объект', type: 'string', value: '' }], color: '#22D3EE', runtime: 'expr_distance', returns: 'number' },
    { id: 'sense_key', cat: 'sensing', name: 'Нажата клавиша', inputs: [{ key: 'key', label: 'Клавиша', type: 'string', value: ' ' }], color: '#22D3EE', runtime: 'expr_key', returns: 'bool' },
    { id: 'sense_pointer_xy', cat: 'sensing', name: 'Указатель X/Y', inputs: [{ key: 'axis', label: 'Ось', type: 'string', value: 'x' }], color: '#22D3EE', runtime: 'expr_pointer', returns: 'number' },
    { id: 'sense_tilt', cat: 'sensing', name: 'Наклон', inputs: [{ key: 'axis', label: 'Ось', type: 'string', value: 'x' }], color: '#22D3EE', runtime: 'expr_tilt', returns: 'number' },
    { id: 'sense_timer', cat: 'sensing', name: 'Таймер', inputs: [{ key: 'timer', label: 'Таймер', type: 'string', value: 't1' }], color: '#22D3EE', runtime: 'expr_timer', returns: 'number' },
    { id: 'sense_frame', cat: 'sensing', name: 'Номер кадра', inputs: [], color: '#22D3EE', runtime: 'expr_frame', returns: 'number' }
  ],
  data: [
    { id: 'data_create_var', cat: 'data', name: 'Создать переменную', inputs: [{ key: 'name', label: 'Имя', type: 'string', value: 'var1' }, { key: 'val', label: 'Значение', type: 'number', value: '0' }], color: '#A855F7', runtime: 'create_var' },
    { id: 'data_set_var', cat: 'data', name: 'Задать переменную', inputs: [{ key: 'name', label: 'Переменная', type: 'string', value: 'var1' }, { key: 'val', label: 'Значение', type: 'expr', value: '0' }], color: '#A855F7', runtime: 'set_var' },
    { id: 'data_change_var', cat: 'data', name: 'Изменить переменную', inputs: [{ key: 'name', label: 'Переменная', type: 'string', value: 'var1' }, { key: 'val', label: 'Дельта', type: 'expr', value: '1' }], color: '#A855F7', runtime: 'change_var' },
    { id: 'data_delete_var', cat: 'data', name: 'Удалить переменную', inputs: [{ key: 'name', label: 'Переменная', type: 'string', value: 'var1' }], color: '#A855F7', runtime: 'delete_var' },
    { id: 'data_math', cat: 'data', name: 'Математика', inputs: [{ key: 'expr', label: 'Выражение', type: 'expr', value: '1+1' }], color: '#A855F7', runtime: 'expr_math', returns: 'number' },
    { id: 'data_compare', cat: 'data', name: 'Сравнение', inputs: [{ key: 'a', label: 'A', type: 'expr', value: '' }, { key: 'b', label: 'B', type: 'expr', value: '' }], color: '#A855F7', runtime: 'expr_compare', returns: 'bool' },
    { id: 'data_random', cat: 'data', name: 'Случайное число', inputs: [{ key: 'a', label: 'От', type: 'number', value: '1' }, { key: 'b', label: 'До', type: 'number', value: '10' }], color: '#A855F7', runtime: 'expr_random', returns: 'number' },
    { id: 'data_time', cat: 'data', name: 'Время', inputs: [], color: '#A855F7', runtime: 'expr_time', returns: 'number' },
    { id: 'data_dt', cat: 'data', name: 'Delta time', inputs: [], color: '#A855F7', runtime: 'expr_dt', returns: 'number' }
  ],
  objects: [
    { id: 'obj_create', cat: 'objects', name: 'Создать объект', inputs: [{ key: 'proto', label: 'Объект', type: 'string', value: '' }], color: '#F97316', runtime: 'obj_create' },
    { id: 'obj_delete', cat: 'objects', name: 'Удалить объект', inputs: [{ key: 'target', label: 'Цель', type: 'string', value: 'this' }], color: '#F97316', runtime: 'obj_delete' },
    { id: 'obj_find', cat: 'objects', name: 'Найти объект по имени', inputs: [{ key: 'name', label: 'Имя', type: 'string', value: '' }], color: '#F97316', runtime: 'expr_find', returns: 'string' },
    { id: 'obj_add_component', cat: 'objects', name: 'Добавить компонент', inputs: [{ key: 'comp', label: 'Компонент', type: 'string', value: '' }], color: '#F97316', runtime: 'obj_add_comp' },
    { id: 'obj_remove_component', cat: 'objects', name: 'Удалить компонент', inputs: [{ key: 'comp', label: 'Компонент', type: 'string', value: '' }], color: '#F97316', runtime: 'obj_remove_comp' }
  ],
  physics: [
    { id: 'phys_enable_body', cat: 'physics', name: 'Включить тело', inputs: [{ key: 'type', label: 'Тип', type: 'string', value: 'dynamic' }], color: '#F97316', runtime: 'phys_enable' },
    { id: 'phys_set_gravity', cat: 'physics', name: 'Гравитация на объект', inputs: [{ key: 'gx', label: 'GX', type: 'number', value: '0' }, { key: 'gy', label: 'GY', type: 'number', value: '0' }], color: '#F97316', runtime: 'phys_gravity' },
    { id: 'phys_set_mass', cat: 'physics', name: 'Масса', inputs: [{ key: 'mass', label: 'Масса', type: 'number', value: '1' }], color: '#F97316', runtime: 'phys_mass' },
    { id: 'phys_set_friction', cat: 'physics', name: 'Трение', inputs: [{ key: 'friction', label: 'Трение', type: 'number', value: '0.1' }], color: '#F97316', runtime: 'phys_friction' },
    { id: 'phys_set_restitution', cat: 'physics', name: 'Упругость', inputs: [{ key: 'rest', label: 'Упругость', type: 'number', value: '0' }], color: '#F97316', runtime: 'phys_restitution' },
    { id: 'phys_set_velocity', cat: 'physics', name: 'Скорость', inputs: [{ key: 'vx', label: 'VX', type: 'number', value: '0' }, { key: 'vy', label: 'VY', type: 'number', value: '0' }], color: '#F97316', runtime: 'phys_velocity' },
    { id: 'phys_add_force', cat: 'physics', name: 'Сила / импульс', inputs: [{ key: 'fx', label: 'FX', type: 'number', value: '0' }, { key: 'fy', label: 'FY', type: 'number', value: '0' }], color: '#F97316', runtime: 'phys_force' },
    { id: 'phys_add_collider', cat: 'physics', name: 'Коллайдер', inputs: [{ key: 'wx', label: 'Ширина', type: 'number', value: '32' }, { key: 'wy', label: 'Высота', type: 'number', value: '32' }, { key: 'solid', label: 'Твёрдый', type: 'bool', value: 'true' }], color: '#F97316', runtime: 'phys_collider' }
  ],
  ui: [
    { id: 'ui_create_widget', cat: 'ui', name: 'Создать виджет', inputs: [{ key: 'type', label: 'Тип', type: 'string', value: 'label' }, { key: 'name', label: 'Имя', type: 'string', value: 'w1' }], color: '#06B6D4', runtime: 'ui_create' },
    { id: 'ui_set_text', cat: 'ui', name: 'Задать текст', inputs: [{ key: 'widget', label: 'Виджет', type: 'string', value: '' }, { key: 'text', label: 'Текст', type: 'string', value: '' }], color: '#06B6D4', runtime: 'ui_set_text' },
    { id: 'ui_set_value', cat: 'ui', name: 'Задать значение', inputs: [{ key: 'widget', label: 'Виджет', type: 'string', value: '' }, { key: 'val', label: 'Значение', type: 'expr', value: '0' }], color: '#06B6D4', runtime: 'ui_set_value' },
    { id: 'ui_show_hide', cat: 'ui', name: 'Показать/скрыть', inputs: [{ key: 'widget', label: 'Виджет', type: 'string', value: '' }, { key: 'show', label: 'Показать', type: 'bool', value: 'true' }], color: '#06B6D4', runtime: 'ui_show' },
    { id: 'ui_bind_var', cat: 'ui', name: 'Привязать к переменной', inputs: [{ key: 'widget', label: 'Виджет', type: 'string', value: '' }, { key: 'var', label: 'Переменная', type: 'string', value: '' }], color: '#06B6D4', runtime: 'ui_bind' }
  ],
  camera: [
    { id: 'cam_target', cat: 'camera', name: 'Задать цель камеры', inputs: [{ key: 'target', label: 'Объект', type: 'string', value: '' }], color: '#06B6D4', runtime: 'cam_target' },
    { id: 'cam_zoom', cat: 'camera', name: 'Зум камеры', inputs: [{ key: 'z', label: 'Зум', type: 'number', value: '1' }], color: '#06B6D4', runtime: 'cam_zoom' },
    { id: 'cam_shake', cat: 'camera', name: 'Тряска камеры', inputs: [{ key: 'int', label: 'Интенсивность', type: 'number', value: '5' }, { key: 'dur', label: 'Длительность', type: 'number', value: '0.5' }], color: '#06B6D4', runtime: 'cam_shake' },
    { id: 'cam_bounds', cat: 'camera', name: 'Границы камеры', inputs: [{ key: 'x', label: 'X', type: 'number', value: '0' }, { key: 'y', label: 'Y', type: 'number', value: '0' }, { key: 'w', label: 'Ш', type: 'number', value: '360' }, { key: 'h', label: 'В', type: 'number', value: '640' }], color: '#06B6D4', runtime: 'cam_bounds' }
  ],
  debug: [
    { id: 'dbg_log', cat: 'debug', name: 'Лог', inputs: [{ key: 'msg', label: 'Сообщение', type: 'string', value: 'log' }], color: '#8A9A8C', runtime: 'dbg_log' },
    { id: 'dbg_show_fps', cat: 'debug', name: 'Показать FPS', inputs: [{ key: 'on', label: 'Вкл', type: 'bool', value: 'true' }], color: '#8A9A8C', runtime: 'dbg_fps' },
    { id: 'dbg_show_colliders', cat: 'debug', name: 'Показать коллайдеры', inputs: [{ key: 'on', label: 'Вкл', type: 'bool', value: 'true' }], color: '#8A9A8C', runtime: 'dbg_colliders' }
  ]
};

/* Flatten blocks list for palette search */
const ALL_BLOCKS = Object.values(BLOCKS).flat();

/* ------------------------------------------------------------------ Project defaults */
const newProject = (name = 'Новый проект') => ({
  schemaVersion: 1,
  meta: { id: id(), name, created: now(), updated: now(), cover: '' },
  settings: {
    orientation: 'auto',
    scaling: 'fit',
    logicalWidth: 360,
    logicalHeight: 640,
    fullscreenOnStart: true,
    backgroundColor: '#000000'
  },
  assets: { sprites: [], animations: [], tilesets: [], audio: [], fonts: [], themes: [] },
  scenes: [{ id: id(), name: 'Главная', objects: [], bgColor: '#000000' }],
  prefabs: [],
  data: { project: [], profile: [] },
  scripts: [],
  ui: [],
  input: {},
  localization: {}
});

const getScene = (pid, sid) => {
  const p = state.project;
  if (!p) return null;
  return p.scenes.find(s => s.id === sid) || p.scenes[0];
};

const getObject = (scene, oid) => scene.objects.find(o => o.id === oid);

const findScript = (scene, oid) => {
  return (state.project.scripts || []).find(s => s.objectId === oid && s.sceneId === scene.id);
};

/* ------------------------------------------------------------------ Storage */
const storageLoad = () => {
  try {
    const raw = localStorage.getItem(PROJECT_STORAGE_KEY);
    if (!raw) return {};
    return safeParse(raw, {});
  } catch (e) { return {}; }
};

const storageSave = (projects) => {
  try {
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(projects));
  } catch (e) {
    // storage may be full; ignore gracefully
  }
};

const storageGetActive = () => {
  try { return localStorage.getItem(ACTIVE_PROJECT_KEY); } catch (e) { return null; }
};

const storageSetActive = (pid) => {
  try { localStorage.setItem(ACTIVE_PROJECT_KEY, pid); } catch (e) {}
};

const loadProjectById = (pid) => {
  const projects = storageLoad();
  const p = projects[pid];
  if (!p) return false;
  state.project = copyDeep(p);
  state.selectedSceneId = state.project.scenes[0]?.id || null;
  state.selectedObjectId = null;
  storageSetActive(pid);
  state.dirty = false;
  return true;
};

const saveProject = () => {
  if (!state.project) return;
  state.project.meta.updated = now();
  const projects = storageLoad();
  projects[state.project.meta.id] = state.project;
  storageSave(projects);
  state.dirty = false;
};

const createNewProject = (name) => {
  state.project = newProject(name);
  state.selectedSceneId = state.project.scenes[0]?.id || null;
  state.selectedObjectId = null;
  state.dirty = true;
  saveProject();
};

/* ------------------------------------------------------------------ Toast / Sheet */
const toast = (msg, type = 'ok') => {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast show ' + (type === 'err' ? 'err' : type === 'ok' ? 'ok' : '');
  setTimeout(() => { el.classList.remove('show'); }, 2200);
};

const openSheet = (title, html, onClose) => {
  const overlay = $('#sheet-overlay');
  const sheet = $('#sheet');
  const content = $('#sheet-content');
  $('#sheet-content').innerHTML = html;
  overlay.classList.add('open');
  sheet.classList.add('open');
  return { close: () => { overlay.classList.remove('open'); sheet.classList.remove('open'); if (onClose) onClose(); } };
};

const closeSheet = () => {
  $('#sheet-overlay').classList.remove('open');
  $('#sheet').classList.remove('open');
};

$('#sheet-close').addEventListener('click', closeSheet);
$('#sheet-overlay').addEventListener('click', (e) => { if (e.target === $('#sheet-overlay')) closeSheet(); });

/* ------------------------------------------------------------------ Screen navigation */
const screens = {
  projects: $('#scr-projects'),
  project: $('#scr-project'),
  object: $('#scr-object'),
  blocks: $('#scr-blocks'),
  palette: $('#scr-palette'),
  sprite: $('#scr-sprite'),
  play: $('#scr-play')
};

const showScreen = (name, data) => {
  const leaving = state.screenStack[state.screenStack.length - 1];
  if (leaving === 'play' && name !== 'play' && state.game) state.game.stop();
  const app = $('#app');
  if (name === 'play') app.classList.add('playing');
  else app.classList.remove('playing');
  Object.values(screens).forEach(s => s.classList.remove('active'));
  const target = screens[name];
  if (!target) return;
  target.classList.add('active');
  state.screenStack.push(name);
  updateBottomNav();
  if (name === 'project') renderProjectScreen();
  else if (name === 'object') renderObjectScreen(data && data.objectId);
  else if (name === 'blocks') renderBlocksScreen();
  else if (name === 'palette') renderPaletteScreen();
  else if (name === 'sprite') renderSpriteScreen(data && data.spriteId);
  else if (name === 'play') startGame();
  else if (name === 'projects') renderProjectsScreen();
};

const goBack = () => {
  if (state.screenStack.length <= 1) return;
  const leaving = state.screenStack[state.screenStack.length - 1];
  if (leaving === 'play' && state.game) state.game.stop();
  state.screenStack.pop();
  const prev = state.screenStack[state.screenStack.length - 1];
  showScreen(prev);
};

/* ------------------------------------------------------------------ Header / Nav */
const updateHeader = () => {
  const top = state.screenStack[state.screenStack.length - 1];
  const back = $('#btn-back');
  const title = $('#app-title');
  const actions = $('#app-actions');

  back.style.display = top === 'projects' ? 'none' : 'flex';
  actions.style.display = top === 'projects' ? 'flex' : 'flex';

  if (top === 'projects') {
    title.textContent = 'CattyBlocks';
    $('#app-actions').innerHTML = `
      <button id="btn-sound" class="icon-btn" aria-label="Звук редактора">🔊</button>
      <button id="btn-menu" class="icon-btn" aria-label="Меню">⋮</button>
    `;
    setupHeaderButtons();
  } else if (top === 'project') {
    title.textContent = state.project ? state.project.meta.name : 'Проект';
    $('#app-actions').innerHTML = `
      <button id="btn-play" class="icon-btn" style="background:var(--acc);color:var(--accink);box-shadow:0 0 16px rgba(180,240,58,0.4)">▶</button>
      <button id="btn-export" class="icon-btn">⬇</button>
      <button id="btn-settings" class="icon-btn">⚙</button>
    `;
    setupHeaderButtons();
    $('#btn-play')?.addEventListener('click', () => showScreen('play'));
    $('#btn-export')?.addEventListener('click', openExportSheet);
    $('#btn-settings')?.addEventListener('click', openSettingsSheet);
  } else if (top === 'object') {
    title.textContent = 'Объект';
    $('#app-actions').innerHTML = `
      <button id="btn-save-obj" class="icon-btn" style="background:var(--acc);color:var(--accink)">💾</button>
      <button id="btn-add-comp" class="icon-btn">+</button>
    `;
    setupHeaderButtons();
    $('#btn-save-obj')?.addEventListener('click', () => { saveProject(); toast('Сохранено', 'ok'); });
    $('#btn-add-comp')?.addEventListener('click', addComponentSheet);
  } else if (top === 'blocks') {
    title.textContent = 'Блоки';
    $('#app-actions').innerHTML = `
      <button id="btn-block-add" class="icon-btn" style="background:var(--acc);color:var(--accink)">+</button>
      <button id="btn-block-run" class="icon-btn">▶</button>
    `;
    setupHeaderButtons();
    $('#btn-block-add')?.addEventListener('click', () => showScreen('palette'));
  } else if (top === 'sprite') {
    title.textContent = 'Спрайт';
    $('#app-actions').innerHTML = `
      <button id="btn-sprite-save-header" class="icon-btn" style="background:var(--acc);color:var(--accink)">💾</button>
    `;
    setupHeaderButtons();
    $('#btn-sprite-save-header')?.addEventListener('click', () => { saveSprite(); toast('Спрайт сохранён', 'ok'); });
  } else if (top === 'play') {
    title.textContent = 'Игра';
    $('#app-actions').innerHTML = '';
  }
};

const setupHeaderButtons = () => {
  $('#btn-sound')?.addEventListener('click', () => {
    state.audio = !state.audio;
    AudioSys.enabled = state.audio;
    toast(state.audio ? 'Звук вкл' : 'Звук выкл', state.audio ? 'ok' : 'err');
  });
  $('#btn-menu')?.addEventListener('click', openProjectMenu);
  $('#btn-back')?.addEventListener('click', goBack);
};

const updateBottomNav = () => {
  const nav = $('#bottom-nav');
  const top = state.screenStack[state.screenStack.length - 1];
  const items = [
    { key: 'projects', label: 'Проекты', icon: '📦' },
    { key: 'project', label: 'Проект', icon: '🎮' },
    { key: 'blocks', label: 'Блоки', icon: '🧱' },
    { key: 'sprite', label: 'Спрайт', icon: '🎨' }
  ];
  nav.innerHTML = items.map(it => `
    <div class="nav-item ${top === it.key ? 'active' : ''}" data-nav="${it.key}">
      <div class="icon">${it.icon}</div>
      <div class="label">${it.label}</div>
    </div>
  `).join('');
  $$('.nav-item', nav).forEach(el => {
    el.addEventListener('click', () => {
      const k = el.dataset.nav;
      if (k === top) return;
      showScreen(k);
    });
  });
};

/* ------------------------------------------------------------------ Projects screen */
const renderProjectsScreen = () => {
  const container = $('#scr-projects');
  const projects = storageLoad();
  const list = Object.values(projects);
  const activeId = storageGetActive();

  let html = `<div class="empty-state" style="${list.length ? 'display:none' : ''}">
    <div class="icon">🐾</div>
    <div style="font-weight:800;color:var(--ink);margin-bottom:6px">Проектов пока нет</div>
    <div style="color:var(--mut);font-size:13px">Создайте первый — всё начнёте с нуля.</div>
  </div>`;

  if (list.length) {
    html = `<div class="projects-list">
      ${list.map(p => {
        const sel = p.meta.id === activeId ? 'selected' : '';
        return `<div class="project-card ${sel}" data-pid="${p.meta.id}">
          <div>
            <h3>${escapeHtml(p.meta.name)}</h3>
            <p>Обновлён ${new Date(p.meta.updated || 0).toLocaleDateString('ru-RU', {day:'numeric',month:'short'})}</p>
          </div>
          <div class="card-actions">
            <button class="icon-btn" style="color:var(--acc)" onclick="event.stopPropagation();appOpenProject('${p.meta.id}')">Открыть</button>
            <button class="icon-btn warn" onclick="event.stopPropagation();appDeleteProject('${p.meta.id}')">🗑</button>
          </div>
        </div>`;
      }).join('')}
    </div>`;
  }

  html += `<button class="btn-new-project" id="btn-create-project">Создать проект</button>`;
  container.innerHTML = html;

  container.querySelectorAll('.project-card').forEach(card => {
    card.addEventListener('click', () => appOpenProject(card.dataset.pid));
  });
  $('#btn-create-project')?.addEventListener('click', () => {
    const name = prompt('Название проекта:', 'Моя игра');
    if (name) {
      createNewProject(name.trim() || 'Новый проект');
      showScreen('project');
    }
  });
};

window.appOpenProject = (pid) => {
  if (loadProjectById(pid)) showScreen('project');
};

window.appDeleteProject = (pid) => {
  if (!confirm('Удалить проект без возможности восстановления?')) return;
  const projects = storageLoad();
  delete projects[pid];
  storageSave(projects);
  if (storageGetActive() === pid) localStorage.removeItem(ACTIVE_PROJECT_KEY);
  renderProjectsScreen();
  toast('Проект удалён', 'ok');
};

/* ------------------------------------------------------------------ Project screen */
const renderProjectScreen = () => {
  const container = $('#project-content');
  const tab = 'scene'; // default
  renderProjectTab(container, tab);
  setupProjectTabs(container);
};

const setupProjectTabs = (container) => {
  $$('.tab', $('#project-tabs')).forEach(t => {
    t.addEventListener('click', () => {
      $$('.tab', $('#project-tabs')).forEach(x => x.setAttribute('aria-pressed', 'false'));
      t.setAttribute('aria-pressed', 'true');
      renderProjectTab(container, t.dataset.tab);
    });
  });
};

const renderProjectTab = (container, tab) => {
  const p = state.project;
  if (!p) return;
  let html = '';
  if (tab === 'scene') {
    html = `<div class="field"><label>Сцена</label><select id="scene-select">${p.scenes.map(s => `<option value="${s.id}" ${s.id === state.selectedSceneId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Фон сцены (цвет)</label><input type="color" id="scene-bg" value="${p.scenes.find(s => s.id === state.selectedSceneId)?.bgColor || '#000000'}"></div>
    <div class="field"><label>Объектов на сцене</label><div style="color:var(--mut);font-size:13px">${p.scenes.find(s => s.id === state.selectedSceneId)?.objects.length || 0}</div></div>
    <div class="row">
      <button class="btn acc" id="btn-add-object">+ Объект</button>
      <button class="btn secondary" id="btn-add-scene">+ Сцена</button>
    </div>
    <div class="list-view" id="objects-list">
      ${renderObjectsList(p.scenes.find(s => s.id === state.selectedSceneId))}
    </div>`;
  } else if (tab === 'objects') {
    html = `<div class="list-view">${renderObjectsList(p.scenes.find(s => s.id === state.selectedSceneId))}</div>
    <div style="margin-top:12px"><button class="btn acc" id="btn-add-object-list">+ Создать объект</button></div>`;
  } else if (tab === 'data') {
    html = renderDataTab();
  } else if (tab === 'ui') {
    html = renderUITab();
  } else if (tab === 'assets') {
    html = renderAssetsTab();
  }
  container.innerHTML = html;
  wireProjectTab(tab);
};

const renderObjectsList = (scene) => {
  if (!scene) return '<div style="color:var(--mut)">Нет сцены</div>';
  const objs = scene.objects || [];
  if (!objs.length) return '<div style="color:var(--mut);padding:20px;text-align:center">Нет объектов. Создайте первый объект.</div>';
  return objs.map(o => {
    const sel = o.id === state.selectedObjectId ? 'selected' : '';
    return `<div class="list-item ${sel}" data-oid="${o.id}">
      <div><div class="name">${escapeHtml(o.name || 'Безымянный')}</div><div class="sub">Компонентов: ${(o.components || []).length}</div></div>
      <div class="chevron">›</div>
    </div>`;
  }).join('');
};

const wireProjectTab = (tab) => {
  if (tab === 'scene' || tab === 'objects') {
    $('#scene-select')?.addEventListener('change', (e) => {
      state.selectedSceneId = e.target.value;
      state.selectedObjectId = null;
      renderProjectTab($('#project-content'), tab);
    });
    $('#scene-bg')?.addEventListener('input', (e) => {
      const s = getScene(state.project.meta.id, state.selectedSceneId);
      if (s) { s.bgColor = e.target.value; state.dirty = true; saveProject(); }
    });
    $('#btn-add-object')?.addEventListener('click', () => addObject());
    $('#btn-add-scene')?.addEventListener('click', () => addScene());
    $('#btn-add-object-list')?.addEventListener('click', () => addObject());
    $('#objects-list')?.addEventListener('click', (e) => {
      const item = e.target.closest('.list-item');
      if (!item) return;
      state.selectedObjectId = item.dataset.oid;
      showScreen('object', { objectId: item.dataset.oid });
    });
  }
  if (tab === 'data') {
    $('#btn-add-var')?.addEventListener('click', () => {
      const name = prompt('Имя переменной:', 'var1');
      if (name) {
        state.project.data.project = state.project.data.project || [];
        state.project.data.project.push({ id: id(), name, value: 0 });
        state.dirty = true;
        saveProject();
        renderProjectTab($('#project-content'), 'data');
      }
    });
  }
};

const addObject = () => {
  const scene = getScene(state.project.meta.id, state.selectedSceneId);
  if (!scene) return;
  const obj = { id: id(), name: 'Объект ' + (scene.objects.length + 1), components: ['Transform'], x: 100, y: 100, rotation: 0, scaleX: 1, scaleY: 1, visible: true, layer: 0 };
  scene.objects.push(obj);
  state.selectedObjectId = obj.id;
  state.dirty = true;
  saveProject();
  renderProjectTab($('#project-content'), 'scene');
};

const addScene = () => {
  const s = { id: id(), name: 'Сцена ' + (state.project.scenes.length + 1), objects: [], bgColor: '#000000' };
  state.project.scenes.push(s);
  state.selectedSceneId = s.id;
  state.selectedObjectId = null;
  state.dirty = true;
  saveProject();
  renderProjectTab($('#project-content'), 'scene');
};

const addComponentSheet = () => {
  const scene = getScene(state.project.meta.id, state.selectedSceneId);
  const obj = scene ? getObject(scene, state.selectedObjectId) : null;
  if (!obj) return;
  const comps = ['Sprite', 'Shape', 'Text', 'Animator', 'Body', 'Collider', 'Script', 'Particles', 'AudioEmitter', 'UIElement', 'Camera', 'Data', 'Tween', 'Timer'];
  const existing = obj.components || [];
  const close = openSheet('Компонент', `
    <div class="sheet-content">
      ${comps.map(c => {
        const has = existing.includes(c);
        return `<button class="sheet-btn ${has ? 'secondary' : 'acc'}" onclick="event.stopPropagation();appAddComp('${c}')" ${has ? 'disabled' : ''}>${c} ${has ? '— уже есть' : ''}</button>`;
      }).join('')}
    </div>
  `);
  window.appAddComp = (c) => {
    if (!obj.components) obj.components = [];
    if (!obj.components.includes(c)) obj.components.push(c);
    if (c === 'Body' && !obj.physics) obj.physics = { type: 'dynamic', gravityX: 0, gravityY: 0, mass: 1, friction: 0.1, restitution: 0 };
    state.dirty = true;
    saveProject();
    close.close();
    renderObjectSubTab('view', obj);
    renderObjectSubTab('physics', obj);
  };
};

/* ------------------------------------------------------------------ Object screen */
const renderObjectScreen = (oid) => {
  const scene = getScene(state.project.meta.id, state.selectedSceneId);
  const obj = scene ? getObject(scene, oid) : null;
  const container = $('#object-content');
  if (!obj) {
    container.innerHTML = '<div style="color:var(--mut);padding:20px;text-align:center">Объект не найден</div>';
    return;
  }
  const comps = obj.components || [];
  let html = `<div class="field"><label>Имя объекта</label><input type="text" id="obj-name" value="${escapeHtml(obj.name || '')}"></div>
  <div class="row">
    <div style="flex:1"><label style="font-size:11px">X</label><input type="number" id="obj-x" value="${obj.x}" step="1"></div>
    <div style="flex:1"><label style="font-size:11px">Y</label><input type="number" id="obj-y" value="${obj.y}" step="1"></div>
  </div>
  <div class="row">
    <div style="flex:1"><label style="font-size:11px">Поворот</label><input type="number" id="obj-rot" value="${obj.rotation}" step="1"></div>
    <div style="flex:1"><label style="font-size:11px">Слой</label><input type="number" id="obj-layer" value="${obj.layer}" step="1"></div>
  </div>
  <div class="row">
    <label style="flex:1;font-size:11px">Видимый</label>
    <select id="obj-visible"><option value="true" ${obj.visible !== false ? 'selected' : ''}>Да</option><option value="false">Нет</option></select>
  </div>
  <h3 style="margin:16px 0 8px 0;font-size:14px;color:var(--mut);text-transform:uppercase;letter-spacing:0.5px">Компоненты</h3>
  <div class="list-view" id="obj-comps-list">${renderCompList(comps)}</div>
  <div class="object-tabs" id="object-tabs">
    <button class="tab" data-tab="view" aria-pressed="true">Вид</button>
    <button class="tab" data-tab="physics" aria-pressed="false">Физика</button>
    <button class="tab" data-tab="logic" aria-pressed="false">Логика</button>
  </div>
  <div id="object-sub-content"></div>`;
  container.innerHTML = html;
  wireObjectScreen(obj, comps);
  renderObjectSubTab('view', obj);
};

const renderCompList = (comps) => {
  if (!comps.length) return '<div style="color:var(--mut);padding:16px;text-align:center">Только Transform. Добавьте компоненты.</div>';
  return comps.map(c => `<div class="list-item"><div class="name">${escapeHtml(c)}</div><div class="chevron">›</div></div>`).join('');
};

const wireObjectScreen = (obj, comps) => {
  const saveObj = () => {
    obj.name = $('#obj-name').value || obj.name;
    obj.x = parseFloat($('#obj-x').value) || 0;
    obj.y = parseFloat($('#obj-y').value) || 0;
    obj.rotation = parseFloat($('#obj-rot').value) || 0;
    obj.layer = parseInt($('#obj-layer').value) || 0;
    obj.visible = $('#obj-visible').value !== 'false';
    state.dirty = true;
    saveProject();
  };
  $('#obj-name')?.addEventListener('input', saveObj);
  $('#obj-x')?.addEventListener('input', saveObj);
  $('#obj-y')?.addEventListener('input', saveObj);
  $('#obj-rot')?.addEventListener('input', saveObj);
  $('#obj-layer')?.addEventListener('input', saveObj);
  $('#obj-visible')?.addEventListener('change', saveObj);

  $$('.tab', $('#object-tabs')).forEach(t => {
    t.addEventListener('click', () => {
      $$('.tab', $('#object-tabs')).forEach(x => x.setAttribute('aria-pressed', 'false'));
      t.setAttribute('aria-pressed', 'true');
      renderObjectSubTab(t.dataset.tab, obj);
    });
  });
};

const renderObjectSubTab = (tab, obj) => {
  const container = $('#object-sub-content');
  let html = '';
  if (tab === 'view') {
    html = `<div class="field"><label>Спрайт</label><select id="obj-sprite"><option value="">Нет</option>${state.project.assets.sprites.map(s => `<option value="${s.id}" ${obj.spriteId === s.id ? 'selected' : ''}>${escapeHtml(s.name || s.id)}</option>`).join('')}</select></div>
    <div class="field"><label>Анимация</label><select id="obj-anim"><option value="">Нет</option>${state.project.assets.animations.map(a => `<option value="${a.id}" ${obj.animId === a.id ? 'selected' : ''}>${escapeHtml(a.name || a.id)}</option>`).join('')}</select></div>
    <div class="field"><label>Цвет спрайта</label><input type="color" id="obj-sprite-color" value="${obj.spriteColor || '#ffffff'}"></div>
    <div style="margin-top:12px"><button class="btn acc" id="btn-open-sprite-editor">Редактор спрайта</button></div>`;
  } else if (tab === 'physics') {
    const body = obj.components.includes('Body');
    html = `<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
      <label style="flex:1;font-size:13px;color:var(--mut)">Физическое тело</label>
      <label style="position:relative;display:inline-block;width:44px;height:24px">
        <input type="checkbox" id="phys-body" ${body ? 'checked' : ''}>
        <span style="position:absolute;inset:0;background:var(--line);border-radius:12px;transition:background .2s"></span>
        <span style="position:absolute;top:2px;left:2px;width:20px;height:20px;background:#fff;border-radius:50%;transition:transform .2s"></span>
      </label>
    </div>
    <div class="field" id="phys-fields" style="${body ? '' : 'display:none'}">
      <label style="font-size:11px;color:var(--mut);text-transform:uppercase">Тип тела</label>
      <select id="phys-type"><option value="static">Static</option><option value="dynamic">Dynamic</option><option value="kinematic">Kinematic</option></select>
    </div>
    <div class="field" style="${body ? '' : 'display:none'}"><label>Гравитация X</label><input type="number" id="phys-gx" value="0" step="0.1"></div>
    <div class="field" style="${body ? '' : 'display:none'}"><label>Гравитация Y</label><input type="number" id="phys-gy" value="0" step="0.1"></div>
    <div class="field" style="${body ? '' : 'display:none'}"><label>Масса</label><input type="number" id="phys-mass" value="1" step="0.1"></div>
    <div class="field" style="${body ? '' : 'display:none'}"><label>Трение</label><input type="number" id="phys-friction" value="0.1" step="0.01"></div>
    <div class="field" style="${body ? '' : 'display:none'}"><label>Упругость</label><input type="number" id="phys-restitution" value="0" step="0.01"></div>
    <div style="margin-top:12px"><button class="btn acc" id="btn-add-collider">+ Коллайдер</button></div>`;
  } else if (tab === 'logic') {
    const script = findScript(getScene(state.project.meta.id, state.selectedSceneId), obj.id) || { id: id(), objectId: obj.id, sceneId: getScene(state.project.meta.id, state.selectedSceneId).id, blocks: [] };
    html = `<div class="blocks-header"><h2>Логика объекта</h2><button class="btn acc" id="btn-open-blocks">Открыть редактор блоков</button></div>
    <div class="list-view" id="obj-blocks-list">${renderScriptBlocks(script.blocks || [])}</div>`;
  }
  container.innerHTML = html;
  wireObjectSubTab(tab, obj);
};

const renderScriptBlocks = (blocks) => {
  if (!blocks.length) return '<div style="color:var(--mut);padding:16px;text-align:center">Нет блоков. Откройте редактор блоков, чтобы добавить логику.</div>';
  return blocks.map((b, i) => {
    const def = ALL_BLOCKS.find(x => x.id === b.id) || { name: b.id, color: '#8A9A8C' };
    return `<div class="list-item" style="border-left:4px solid ${def.color}">
      <div><div class="name" style="color:${def.color}">${escapeHtml(def.name)}</div><div class="sub">Блок #${i+1} • Параметров: ${(b.inputs || []).length}</div></div>
      <div class="chevron">›</div>
    </div>`;
  }).join('');
};

const wireObjectSubTab = (tab, obj) => {
  if (tab === 'view') {
    $('#obj-sprite')?.addEventListener('change', (e) => { obj.spriteId = e.target.value || null; state.dirty = true; saveProject(); });
    $('#obj-anim')?.addEventListener('change', (e) => { obj.animId = e.target.value || null; state.dirty = true; saveProject(); });
    $('#obj-sprite-color')?.addEventListener('input', (e) => { obj.spriteColor = e.target.value; state.dirty = true; saveProject(); });
    $('#btn-open-sprite-editor')?.addEventListener('click', () => showScreen('sprite', { spriteId: obj.spriteId || null }));
  } else if (tab === 'physics') {
    const toggle = $('#phys-body');
    const fields = $('#phys-fields');
    toggle?.addEventListener('change', (e) => {
      const checked = e.target.checked;
      fields.style.display = checked ? '' : 'none';
      if (checked) {
        if (!obj.components.includes('Body')) obj.components.push('Body');
      } else {
        obj.components = obj.components.filter(c => c !== 'Body');
      }
      state.dirty = true;
      saveProject();
    });
    const map = { 'phys-type':'type','phys-gx':'gravityX','phys-gy':'gravityY','phys-mass':'mass','phys-friction':'friction','phys-restitution':'restitution' };
    Object.entries(map).forEach(([sel, key]) => {
      const el = $(sel);
      if (!el) return;
      el.value = obj.physics && obj.physics[key] !== undefined ? obj.physics[key] : '';
      el.addEventListener('input', (ev) => {
        if (!obj.physics) obj.physics = {};
        obj.physics[key] = el.type === 'checkbox' ? ev.target.checked : parseFloat(ev.target.value) || 0;
        state.dirty = true;
        saveProject();
      });
    });
    $('#btn-add-collider')?.addEventListener('click', () => {
      if (!obj.components.includes('Collider')) obj.components.push('Collider');
      state.dirty = true;
      saveProject();
      renderObjectSubTab('physics', obj);
    });
  } else if (tab === 'logic') {
    $('#btn-open-blocks')?.addEventListener('click', () => showScreen('blocks'));
  }
};

/* ------------------------------------------------------------------ Blocks editor (canvas) */
const blocksCanvas = $('#blocks-canvas');
const blocksWrap = $('#blocks-canvas-wrap');

let blocksCtx;
let blocksWidth = 0, blocksHeight = 0;

const initBlocksCanvas = () => {
  blocksCtx = blocksCanvas.getContext('2d');
  resizeBlocksCanvas();
};

const resizeBlocksCanvas = () => {
  const r = blocksWrap.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  blocksCanvas.width = r.width * dpr;
  blocksCanvas.height = r.height * dpr;
  blocksCtx.scale(dpr, dpr);
  blocksWidth = r.width;
  blocksHeight = r.height;
  drawBlocks();
};

window.addEventListener('resize', resizeBlocksCanvas);

const blockRadius = 10;

const drawBlocks = () => {
  if (!blocksCtx) return;
  blocksCtx.clearRect(0, 0, blocksWidth, blocksHeight);
  // draw grid dots
  blocksCtx.fillStyle = '#28312A';
  const { panX, panY, zoom } = state.editor.blockCanvas;
  blocksCtx.save();
  blocksCtx.translate(panX, panY);
  blocksCtx.scale(zoom, zoom);
  const step = 40;
  for (let x = -step; x < blocksWidth / zoom + step; x += step) {
    for (let y = -step; y < blocksHeight / zoom + step; y += step) {
      blocksCtx.beginPath();
      blocksCtx.arc(x, y, 1.5, 0, Math.PI * 2);
      blocksCtx.fill();
    }
  }
  // draw blocks from current script
  const scene = getScene(state.project.meta.id, state.selectedSceneId);
  const obj = scene ? getObject(scene, state.selectedObjectId) : null;
  const script = obj ? findScript(scene, obj.id) : null;
  const blocks = script ? (script.blocks || []) : [];
  let y = 60;
  blocks.forEach((b, i) => {
    drawBlock(b, 40, y, i, b.id === state.selectedBlockId);
    y += 80;
  });
  blocksCtx.restore();
};

const drawBlock = (b, x, y, idx, selected) => {
  const def = ALL_BLOCKS.find(d => d.id === b.id) || { name: b.id, color: '#8A9A8C' };
  const w = 240;
  const h = 56 + (b.inputs || []).length * 22;
  const c = def.color;
  // shadow
  blocksCtx.fillStyle = 'rgba(0,0,0,0.35)';
  blocksCtx.roundRect(x + 2, y + 2, w, h, blockRadius).fill();
  // body
  blocksCtx.fillStyle = '#181D19';
  blocksCtx.roundRect(x, y, w, h, blockRadius).fill();
  // border
  blocksCtx.strokeStyle = selected ? c : '#3A463C';
  blocksCtx.lineWidth = selected ? 3 : 1;
  blocksCtx.roundRect(x, y, w, h, blockRadius).stroke();
  // header dot
  blocksCtx.fillStyle = c;
  blocksCtx.beginPath();
  blocksCtx.arc(x + 12, y + 14, 5, 0, Math.PI * 2);
  blocksCtx.fill();
  // name
  blocksCtx.fillStyle = '#E9F2E9';
  blocksCtx.font = '700 12px system-ui';
  blocksCtx.fillText(escapeHtml(def.name), x + 24, y + 18);
  // inputs
  blocksCtx.font = '11px ui-monospace, monospace';
  blocksCtx.fillStyle = '#8A9A8C';
  let iy = y + 34;
  (b.inputs || []).forEach((inp, ii) => {
    blocksCtx.fillText(inp.key + ':', x + 14, iy);
    const vx = x + 100;
    blocksCtx.strokeStyle = '#3A463C';
    blocksCtx.strokeRect(vx, iy - 10, 120, 18);
    blocksCtx.fillStyle = '#E9F2E9';
    blocksCtx.fillText(String(inp.value), vx + 6, iy + 4);
    iy += 22;
  });
  // indentation for wrapped blocks
  if (def.hasWrap) {
    blocksCtx.strokeStyle = '#3A463C';
    blocksCtx.lineWidth = 1;
    blocksCtx.beginPath();
    blocksCtx.moveTo(x + 14, y + h - 8);
    blocksCtx.lineTo(x + 14, y + h + 4);
    blocksCtx.lineTo(x + w - 14, y + h + 4);
    blocksCtx.stroke();
  }
};

let blockDrag = null;

blocksCanvas.addEventListener('mousedown', onBlockPointerDown, { passive: false });
blocksCanvas.addEventListener('touchstart', onBlockPointerDown, { passive: false });

const getBlockPointerPos = (e) => {
  const r = blocksCanvas.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  const x = (clientX - r.left - state.editor.blockCanvas.panX) / state.editor.blockCanvas.zoom;
  const y = (clientY - r.top - state.editor.blockCanvas.panY) / state.editor.blockCanvas.zoom;
  return { x, y };
};

const onBlockPointerDown = (e) => {
  e.preventDefault();
  const pos = getBlockPointerPos(e);
  const scene = getScene(state.project.meta.id, state.selectedSceneId);
  const obj = scene ? getObject(scene, state.selectedObjectId) : null;
  const script = obj ? findScript(scene, obj.id) : null;
  const blocks = script ? (script.blocks || []) : [];
  // check hit from bottom to top (later blocks on top)
  let hit = null;
  let y = 60;
  for (let i = blocks.length - 1; i >= 0; i--) {
    const def = ALL_BLOCKS.find(d => d.id === blocks[i].id) || { color: '#8A9A8C' };
    const h = 56 + (blocks[i].inputs || []).length * 22;
    if (pos.x >= 40 && pos.x <= 40 + 240 && pos.y >= y && pos.y <= y + h) {
      hit = { block: blocks[i], index: i };
      break;
    }
    y += 80;
  }
  if (hit) {
    state.selectedBlockId = hit.block.id;
    blockDrag = { block: hit.block, index: hit.index, startX: pos.x, startY: pos.y, offsetX: pos.x - 40, offsetY: pos.y - y + 80 };
    AudioSys.click();
  } else {
    state.selectedBlockId = null;
    blockDrag = { canvas: true, startX: pos.x, startY: pos.y };
  }
  drawBlocks();
};

window.addEventListener('mousemove', onBlockPointerMove);
window.addEventListener('touchmove', onBlockPointerMove, { passive: false });

const onBlockPointerMove = (e) => {
  if (!blockDrag) return;
  e.preventDefault();
  const pos = getBlockPointerPos(e);
  if (blockDrag.canvas) {
    const dx = pos.x - blockDrag.startX;
    const dy = pos.y - blockDrag.startY;
    state.editor.blockCanvas.panX += dx;
    state.editor.blockCanvas.panY += dy;
    blockDrag.startX = pos.x;
    blockDrag.startY = pos.y;
    drawBlocks();
  } else if (blockDrag.block) {
    // move block vertically only (simple stack)
    const dy = pos.y - blockDrag.startY;
    blockDrag.blockStartY = blockDrag.blockStartY !== undefined ? blockDrag.blockStartY : 0;
    // store offset
    if (blockDrag.initialY === undefined) blockDrag.initialY = blockDrag.blockStartY;
    // We'll keep stack positions, drag just visual; snap on release
    drawBlocks();
  }
};

window.addEventListener('mouseup', onBlockPointerUp);
window.addEventListener('touchend', onBlockPointerUp);

const onBlockPointerUp = (e) => {
  if (!blockDrag) return;
  if (blockDrag.block && blockDrag.initialY !== undefined) {
    // reorder block based on drag distance (simplified: just deselect)
  }
  blockDrag = null;
  state.selectedBlockId = null;
  drawBlocks();
  AudioSys.snap();
};

blocksCanvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const zoom = state.editor.blockCanvas.zoom;
  const newZoom = clamp(zoom - e.deltaY * 0.001, 0.5, 2);
  if (newZoom !== zoom) {
    state.editor.blockCanvas.zoom = newZoom;
    drawBlocks();
  }
}, { passive: false });

/* ------------------------------------------------------------------ Palette screen */
const renderPaletteScreen = () => {
  const container = $('#palette-list');
  const search = $('#palette-search').value.toLowerCase();
  const filtered = ALL_BLOCKS.filter(b => b.name.toLowerCase().includes(search));
  const byCat = {};
  filtered.forEach(b => { (byCat[b.cat] = byCat[b.cat] || []).push(b); });
  let html = '';
  BLOCK_CATEGORIES.forEach(cat => {
    const blocks = byCat[cat.id];
    if (!blocks || !blocks.length) return;
    html += `<div class="palette-category"><div class="palette-category-title">${cat.name}</div>`;
    blocks.forEach(b => {
      html += `<div class="palette-block" data-bid="${b.id}" style="border-left-color:${b.color}">
        <div class="dot" style="background:${b.color}"></div>
        <div class="name">${escapeHtml(b.name)}</div>
        <div class="params">${(b.inputs || []).map(i => i.key).join(', ')}</div>
      </div>`;
    });
    html += `</div>`;
  });
  if (!html) html = '<div style="color:var(--mut);padding:20px;text-align:center">Блоки не найдены</div>';
  container.innerHTML = html;
  $$('.palette-block', container).forEach(el => {
    el.addEventListener('click', () => {
      const bid = el.dataset.bid;
      const def = ALL_BLOCKS.find(b => b.id === bid);
      if (!def) return;
      addBlockToScript(def);
      AudioSys.addBlock();
      toast('Блок добавлен', 'ok');
      showScreen('blocks');
    });
  });
};

/* ------------------------------------------------------------------ Blocks screen */
const renderBlocksScreen = () => {
  initBlocksCanvas();
  resizeBlocksCanvas();
  drawBlocks();
  setupBlocksToolbar();
};

const setupBlocksToolbar = () => {
  $('#btn-block-zoom-in')?.addEventListener('click', () => {
    const z = clamp(state.editor.blockCanvas.zoom + 0.1, 0.5, 2);
    state.editor.blockCanvas.zoom = z;
    drawBlocks();
    $('#blocks-zoom-val').textContent = Math.round(z * 100) + '%';
  });
  $('#btn-block-zoom-out')?.addEventListener('click', () => {
    const z = clamp(state.editor.blockCanvas.zoom - 0.1, 0.5, 2);
    state.editor.blockCanvas.zoom = z;
    drawBlocks();
    $('#blocks-zoom-val').textContent = Math.round(z * 100) + '%';
  });
  $('#btn-block-delete')?.addEventListener('click', () => {
    deleteSelectedBlock();
  });
};

const addBlockToScript = (def) => {
  const scene = getScene(state.project.meta.id, state.selectedSceneId);
  if (!scene) return;
  let obj = getObject(scene, state.selectedObjectId);
  if (!obj) {
    obj = { id: id(), name: 'Новый объект', components: ['Transform'], x: 100, y: 100, rotation: 0, scaleX: 1, scaleY: 1, visible: true, layer: 0 };
    scene.objects.push(obj);
    state.selectedObjectId = obj.id;
  }
  let script = findScript(scene, obj.id);
  if (!script) {
    script = { id: id(), objectId: obj.id, sceneId: scene.id, blocks: [] };
    state.project.scripts = state.project.scripts || [];
    state.project.scripts.push(script);
  }
  script.blocks = script.blocks || [];
  const b = { id: def.id + '_' + Date.now(), type: def.id, inputs: (def.inputs || []).map(i => ({ key: i.key, value: i.value === undefined ? '' : i.value })) };
  script.blocks.push(b);
  state.dirty = true;
  saveProject();
  drawBlocks();
};

const deleteSelectedBlock = () => {
  if (!state.selectedBlockId) return;
  const scene = getScene(state.project.meta.id, state.selectedSceneId);
  const obj = scene ? getObject(scene, state.selectedObjectId) : null;
  const script = obj ? findScript(scene, obj.id) : null;
  if (!script) return;
  script.blocks = (script.blocks || []).filter(b => b.id !== state.selectedBlockId);
  state.selectedBlockId = null;
  state.dirty = true;
  saveProject();
  drawBlocks();
  AudioSys.deleteBlock();
  toast('Блок удалён', 'ok');
};

/* ------------------------------------------------------------------ Sprite editor */
let spriteCanvas = $('#sprite-canvas');
let spriteCtx;
let spriteState = state.editor.sprite;

const renderSpriteScreen = (spriteId) => {
  spriteCanvas = $('#sprite-canvas');
  spriteCtx = spriteCanvas.getContext('2d');
  const gridSelect = $('#sprite-grid-size');
  gridSelect.value = spriteState.grid;
  $('#sprite-color').value = spriteState.color;

  // init sprite data
  if (!spriteState.frames || !spriteState.frames.length) {
    spriteState.frames = [{ data: new Uint32Array(spriteState.grid * spriteState.grid).fill(0) }];
  }

  const size = spriteState.grid;
  const cell = 16;
  spriteCanvas.width = size * cell;
  spriteCanvas.height = size * cell;
  spriteCanvas.style.width = (size * cell) + 'px';
  spriteCanvas.style.height = (size * cell) + 'px';

  drawSprite();
  wireSpriteControls(gridSelect);
};

const wireSpriteControls = (gridSelect) => {
  gridSelect?.addEventListener('change', (e) => {
    spriteState.grid = parseInt(e.target.value);
    const oldData = spriteState.frames && spriteState.frames[0] ? spriteState.frames[0].data : null;
    spriteState.frames = [{ data: new Uint32Array(spriteState.grid * spriteState.grid).fill(0) }];
    if (oldData) {
      const minG = Math.min(oldData.length, spriteState.frames[0].data.length);
      for (let i = 0; i < minG; i++) spriteState.frames[0].data[i] = oldData[i];
    }
    renderSpriteScreen();
  });

  const colorPick = $('#sprite-color');
  colorPick?.addEventListener('input', (e) => { spriteState.color = e.target.value; });

  $$('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.tool-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      spriteState.tool = btn.dataset.tool;
    });
  });

  // canvas drawing
  const start = (e) => {
    e.preventDefault();
    const pos = getSpritePos(e);
    if (pos) paintCell(pos.x, pos.y);
  };
  const move = (e) => {
    if (!spriteState._drawing) return;
    e.preventDefault();
    const pos = getSpritePos(e);
    if (pos) paintCell(pos.x, pos.y);
  };
  const end = () => { spriteState._drawing = false; };

  spriteCanvas.addEventListener('pointerdown', (e) => { spriteState._drawing = true; start(e); });
  spriteCanvas.addEventListener('pointermove', move);
  spriteCanvas.addEventListener('pointerup', end);
  spriteCanvas.addEventListener('pointerout', end);

  $('#btn-sprite-save')?.addEventListener('click', saveSprite);
  $('#btn-sprite-preview')?.addEventListener('click', previewSprite);
};

const getSpritePos = (e) => {
  const r = spriteCanvas.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  const x = Math.floor((clientX - r.left) / (spriteCanvas.width / spriteState.grid));
  const y = Math.floor((clientY - r.top) / (spriteCanvas.height / spriteState.grid));
  if (x < 0 || x >= spriteState.grid || y < 0 || y >= spriteState.grid) return null;
  return { x, y };
};

const parseColor = (css) => {
  const c = new Option();
  c.style.color = css;
  const computed = c.style.color;
  const m = computed.match(/rgb\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return 0x00000000;
  return (255 << 24) | (parseInt(m[1]) << 16) | (parseInt(m[2]) << 8) | parseInt(m[3]);
};

const paintCell = (x, y) => {
  const idx = y * spriteState.grid + x;
  const frame = spriteState.frames[0];
  if (!frame) return;
  if (spriteState.tool === 'pencil') {
    frame.data[idx] = parseColor(spriteState.color) | 0xFF000000;
  } else if (spriteState.tool === 'eraser') {
    frame.data[idx] = 0;
  } else if (spriteState.tool === 'fill') {
    floodFill(x, y, parseColor(spriteState.color) | 0xFF000000);
  } else if (spriteState.tool === 'picker') {
    spriteState.color = rgbaToHex(frame.data[idx]);
    $('#sprite-color').value = spriteState.color;
  }
  drawSprite();
};

const floodFill = (sx, sy, newColor) => {
  const g = spriteState.grid;
  const frame = spriteState.frames[0];
  const target = frame.data[sy * g + sx];
  if (target === newColor) return;
  const stack = [{ x: sx, y: sy }];
  while (stack.length) {
    const { x, y } = stack.pop();
    if (x < 0 || x >= g || y < 0 || y >= g) continue;
    const idx = y * g + x;
    if (frame.data[idx] !== target) continue;
    frame.data[idx] = newColor;
    stack.push({ x: x + 1, y });
    stack.push({ x: x - 1, y });
    stack.push({ x, y: y + 1 });
    stack.push({ x, y: y - 1 });
  }
};

const rgbaToHex = (v) => {
  if (v === 0) return '#000000';
  const r = (v >> 16) & 0xFF;
  const g = (v >> 8) & 0xFF;
  const b = v & 0xFF;
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

const drawSprite = () => {
  if (!spriteCtx) return;
  const g = spriteState.grid;
  const frame = spriteState.frames && spriteState.frames[0];
  if (!frame) return;
  const cellW = spriteCanvas.width / g;
  const cellH = spriteCanvas.height / g;
  spriteCtx.clearRect(0, 0, spriteCanvas.width, spriteCanvas.height);
  // grid
  spriteCtx.strokeStyle = '#28312A';
  spriteCtx.lineWidth = 1;
  for (let i = 0; i <= g; i++) {
    spriteCtx.beginPath();
    spriteCtx.moveTo(i * cellW, 0);
    spriteCtx.lineTo(i * cellW, spriteCanvas.height);
    spriteCtx.stroke();
    spriteCtx.beginPath();
    spriteCtx.moveTo(0, i * cellH);
    spriteCtx.lineTo(spriteCanvas.width, i * cellH);
    spriteCtx.stroke();
  }
  // pixels
  for (let y = 0; y < g; y++) {
    for (let x = 0; x < g; x++) {
      const v = frame.data[y * g + x];
      if (v === 0) continue;
      const a = ((v >> 24) & 0xFF) / 255;
      const r = (v >> 16) & 0xFF;
      const col = (v >> 8) & 0xFF;
      const bl = v & 0xFF;
      spriteCtx.fillStyle = `rgba(${r},${col},${bl},${a})`;
      spriteCtx.fillRect(x * cellW + 1, y * cellH + 1, cellW - 2, cellH - 2);
    }
  }
};

const saveSprite = () => {
  // convert frame to png data URI and register as asset
  const g = spriteState.grid;
  const frame = spriteState.frames[0];
  const cw = spriteCanvas.width / g;
  const ch = spriteCanvas.height / g;
  const offCanvas = document.createElement('canvas');
  offCanvas.width = g;
  offCanvas.height = g;
  const octx = offCanvas.getContext('2d');
  octx.fillStyle = '#000';
  octx.fillRect(0, 0, g, g);
  for (let y = 0; y < g; y++) {
    for (let x = 0; x < g; x++) {
      const v = frame.data[y * g + x];
      if (v === 0) continue;
      octx.fillStyle = rgbaToHex(v);
      octx.fillRect(x, y, 1, 1);
    }
  }
  const dataUrl = offCanvas.toDataURL('image/png');
  const asset = {
    id: id(),
    name: 'Спрайт ' + (state.project.assets.sprites.length + 1),
    type: 'sprite',
    dataUrl,
    width: g,
    height: g,
    created: now()
  };
  // replace if editing existing
  const idx = state.project.assets.sprites.findIndex(s => s.id === (state.editingSpriteId || ''));
  if (idx >= 0) state.project.assets.sprites[idx] = asset;
  else state.project.assets.sprites.push(asset);
  state.dirty = true;
  saveProject();
  toast('Спрайт сохранён как ассет', 'ok');
};

const previewSprite = () => {
  const g = spriteState.grid;
  const scale = 4;
  const sheet = document.createElement('canvas');
  sheet.width = g * scale;
  sheet.height = g * scale;
  const sctx = sheet.getContext('2d');
  sctx.fillStyle = '#000';
  sctx.fillRect(0, 0, sheet.width, sheet.height);
  const frame = spriteState.frames[0];
  for (let y = 0; y < g; y++) {
    for (let x = 0; x < g; x++) {
      const v = frame.data[y * g + x];
      if (v === 0) continue;
      sctx.fillStyle = rgbaToHex(v);
      sctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  openSheet('Предпросмотр спрайта', `
    <div style="display:flex;flex-direction:column;align-items:center;gap:12px">
      <canvas width="${sheet.width}" height="${sheet.height}" style="image-rendering:pixelated;background:#000;border:1px solid var(--line);border-radius:8px"></canvas>
      <div style="color:var(--mut);font-size:12px">${g}×${g} пикселей</div>
    </div>
  `);
  const canvas = $('canvas', $('#sheet-content'));
  if (canvas) {
    const sctx2 = canvas.getContext('2d');
    sctx2.drawImage(sheet, 0, 0);
  }
};

/* ------------------------------------------------------------------ Data tab */
const renderDataTab = () => {
  const vars = state.project.data.project || [];
  return `<div class="field"><label>Переменные проекта</label></div>
  <div class="list-view" id="data-list">${vars.map((v, i) => `<div class="list-item"><div><div class="name">${escapeHtml(v.name)}</div><div class="sub">${typeof v.value}</div></div><div class="chevron">›</div></div>`).join('') || '<div style="color:var(--mut);padding:16px;text-align:center">Нет переменных</div>'}</div>
  <div class="row" style="margin-top:12px">
    <button class="btn acc" id="btn-add-var">+ Переменная</button>
    <button class="btn secondary" id="btn-add-profile">Профиль</button>
  </div>`;
};

const wireDataTab = () => {
  $('#btn-add-var')?.addEventListener('click', () => {
    const name = prompt('Имя переменной:', 'var1');
    if (name) {
      state.project.data.project = state.project.data.project || [];
      state.project.data.project.push({ id: id(), name, value: 0 });
      state.dirty = true;
      saveProject();
      renderProjectTab($('#project-content'), 'data');
    }
  });
};

/* ------------------------------------------------------------------ UI tab */
const renderUITab = () => {
  const widgets = state.project.ui || [];
  return `<div class="list-view" id="ui-list">${widgets.map((w, i) => `<div class="list-item"><div><div class="name">${escapeHtml(w.name || w.type)}</div><div class="sub">${w.type}</div></div><div class="chevron">›</div></div>`).join('') || '<div style="color:var(--mut);padding:16px;text-align:center">Нет виджетов UI</div>'}</div>
  <div class="row" style="margin-top:12px"><button class="btn acc" id="btn-add-ui">+ Виджет</button></div>`;
};

/* ------------------------------------------------------------------ Assets tab */
const renderAssetsTab = () => {
  const sprites = state.project.assets.sprites || [];
  const audio = state.project.assets.audio || [];
  return `<div style="margin-bottom:12px"><h3 style="margin:0 0 8px 0;font-size:13px;color:var(--mut);text-transform:uppercase">Спрайты (${sprites.length})</h3>
  <div class="list-view" id="assets-list">${sprites.map(s => `<div class="list-item"><div><div class="name">${escapeHtml(s.name)}</div><div class="sub">${s.width}×${s.height}</div></div><div class="chevron">›</div></div>`).join('') || '<div style="color:var(--mut);padding:12px;text-align:center">Нет спрайтов</div>'}</div></div>
  <div style="margin-bottom:12px"><h3 style="margin:0 0 8px 0;font-size:13px;color:var(--mut);text-transform:uppercase">Звуки (${audio.length})</h3>
  <div class="list-view">${audio.map(s => `<div class="list-item"><div><div class="name">${escapeHtml(s.name)}</div><div class="sub">Аудио</div></div><div class="chevron">›</div></div>`).join('') || '<div style="color:var(--mut);padding:12px;text-align:center">Нет звуков</div>'}</div></div>
  <div class="row"><button class="btn acc" id="btn-import-asset">Импорт файла</button><button class="btn secondary" id="btn-synth-sound">Синтезатор</button></div>`;
};

/* ------------------------------------------------------------------ Project menu / Settings / Export */
const openProjectMenu = () => {
  const p = state.project;
  const close = openSheet('Проект', `
    <div class="sheet-content">
      <button class="sheet-btn acc" onclick="appRenameProject()">Переименовать</button>
      <button class="sheet-btn" onclick="appExportCatty()">Экспорт .catty</button>
      <button class="sheet-btn" onclick="appImportCatty()">Импорт .catty</button>
      <button class="sheet-btn warn" onclick="appDeleteCurrentProject()">Удалить проект</button>
    </div>
  `);
  window.appRenameProject = () => {
    const name = prompt('Новое название:', p.meta.name);
    if (name) { p.meta.name = name; state.dirty = true; saveProject(); close.close(); renderProjectsScreen(); toast('Переименовано', 'ok'); }
  };
  window.appExportCatty = () => {
    const blob = new Blob([JSON.stringify(state.project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.meta.name || 'project'}.catty`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Экспорт .catty', 'ok');
    close.close();
  };
  window.appImportCatty = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.catty,.json';
    input.onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const pj = safeParse(ev.target.result, null);
        if (!pj || !pj.schemaVersion) { toast('Неверный файл проекта', 'err'); return; }
        state.project = copyDeep(pj);
        state.selectedSceneId = pj.scenes[0]?.id || null;
        state.selectedObjectId = null;
        saveProject();
        showScreen('project');
        toast('Проект импортирован', 'ok');
      };
      reader.readAsText(f);
    };
    input.click();
    close.close();
  };
  window.appDeleteCurrentProject = () => {
    if (!confirm('Удалить текущий проект?')) return;
    appDeleteProject(p.meta.id);
    close.close();
    showScreen('projects');
  };
};

const openSettingsSheet = () => {
  const s = state.project.settings;
  const close = openSheet('Настройки проекта', `
    <div class="sheet-content">
      <div class="field"><label>Ориентация</label><select id="st-orientation"><option value="auto" ${s.orientation === 'auto' ? 'selected' : ''}>Авто</option><option value="portrait" ${s.orientation === 'portrait' ? 'selected' : ''}>Только портрет</option><option value="landscape" ${s.orientation === 'landscape' ? 'selected' : ''}>Только ландшафт</option></select></div>
      <div class="field"><label>Масштабирование</label><select id="st-scaling"><option value="fit" ${s.scaling === 'fit' ? 'selected' : ''}>Fit (вписать)</option><option value="fill" ${s.scaling === 'fill' ? 'selected' : ''}>Fill (заполнить)</option><option value="stretch" ${s.scaling === 'stretch' ? 'selected' : ''}>Stretch (растянуть)</option></select></div>
      <div class="field"><label>Логическая ширина</label><input type="number" id="st-lw" value="${s.logicalWidth}"></div>
      <div class="field"><label>Логическая высота</label><input type="number" id="st-lh" value="${s.logicalHeight}"></div>
      <div class="field"><label>Цвет фона</label><input type="color" id="st-bg" value="${s.backgroundColor}"></div>
      <div style="margin-top:12px"><button class="btn acc" id="st-save">Сохранить настройки</button></div>
    </div>
  `);
  $('#st-save')?.addEventListener('click', () => {
    s.orientation = $('#st-orientation').value;
    s.scaling = $('#st-scaling').value;
    s.logicalWidth = parseInt($('#st-lw').value) || 360;
    s.logicalHeight = parseInt($('#st-lh').value) || 640;
    s.backgroundColor = $('#st-bg').value || '#000000';
    state.dirty = true;
    saveProject();
    close.close();
    toast('Настройки сохранены', 'ok');
  });
};

const openExportSheet = () => {
  const close = openSheet('Экспорт игры', `
    <div class="sheet-content">
      <div class="field"><label>Экранный режим</label><select id="ex-fullscreen"><option value="true">Полноэкранный при старте</option><option value="false">Окно</option></select></div>
      <div style="margin-top:14px"><button class="btn acc" id="ex-html">Экспорт .html</button></div>
      <div style="margin-top:10px"><button class="btn secondary" id="ex-catty">Экспорт .catty</button></div>
    </div>
  `);
  $('#ex-html')?.addEventListener('click', () => {
    state.project.settings.fullscreenOnStart = $('#ex-fullscreen').value === 'true';
    exportHtml();
    close.close();
  });
  $('#ex-catty')?.addEventListener('click', () => {
    appExportCatty();
    close.close();
  });
};

/* ------------------------------------------------------------------ Game Runtime */
class GameRuntime {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.project = null;
    this.scene = null;
    this.objects = [];
    this.variables = {};
    this.uiWidgets = [];
    this.running = false;
    this.rafId = null;
    this.lastTime = 0;
    this.accumulator = 0;
    this.fixedDt = 1 / 60;
    this.maxDt = 0.25;
    this.camera = { x: 0, y: 0, zoom: 1, shakeX: 0, shakeY: 0, shakeTime: 0, target: null, damping: 0.1 };
    this.input = { pointers: [], keys: {} };
    this.scripts = [];
    this.audioCtx = null;
    this.sounds = {};
    this.debug = { showFps: false, showColliders: false };
    this.frameCount = 0;
    this.time = 0;
    this.dt = 0;
    this.fullscreenActive = false;
    this._boundLoop = this.loop.bind(this);
    this._boundResize = this.resize.bind(this);
    this._boundVisibility = this.onVisibilityChange.bind(this);
    this._boundFSChange = this.onFullscreenChange.bind(this);
    this._boundPointer = this.onPointer.bind(this);
  }

  async start(project) {
    this.stop();
    this.project = copyDeep(project);
    this.scene = this.project.scenes[0];
    if (!this.scene) return;
    this.objects = [];
    this.variables = {};
    this.uiWidgets = [];
    this.scripts = [];
    this.startedBlocks = new Set();
    this.frameCount = 0;
    this.time = 0;
    this.camera = { x: 0, y: 0, zoom: 1, shakeX: 0, shakeY: 0, shakeTime: 0, target: null, damping: 0.1 };

    // init objects from scene
    (this.scene.objects || []).forEach(o => this.spawnObject(o));

    // init variables from data
    (this.project.data.project || []).forEach(v => { this.variables[v.name] = v.value !== undefined ? v.value : 0; });

    // init scripts
    (this.project.scripts || []).forEach(s => {
      if (s.sceneId === this.scene.id) this.scripts.push({ ...s, pc: 0, running: false, wait: 0, locals: {} });
    });

    // audio context
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { this.audioCtx = new AC(); if (this.audioCtx.state === 'suspended') await this.audioCtx.resume(); }
    } catch (e) { console.warn('AudioContext failed', e); }

    this.resize();
    this.enterFullscreen();
    this.addListeners();
    this.running = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this._boundLoop);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.removeListeners();
    this.exitFullscreen();
    if (this.audioCtx) {
      try { this.audioCtx.close(); } catch (e) {}
      this.audioCtx = null;
    }
    this.objects = [];
    this.scripts = [];
    this.uiWidgets = [];
  }

  addListeners() {
    window.addEventListener('resize', this._boundResize);
    window.addEventListener('orientationchange', this._boundResize);
    if (document.fullscreenEnabled) document.addEventListener('fullscreenchange', this._boundFSChange);
    this.canvas.addEventListener('pointerdown', this._boundPointer);
    this.canvas.addEventListener('pointermove', this._boundPointer);
    this.canvas.addEventListener('pointerup', this._boundPointer);
    this.canvas.addEventListener('pointercancel', this._boundPointer);
    this._boundKeyDown = (e) => { this.input.keys[e.code] = true; };
    this._boundKeyUp = (e) => { this.input.keys[e.code] = false; };
    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('keyup', this._boundKeyUp);
    window.addEventListener('visibilitychange', this._boundVisibility);
  }

  removeListeners() {
    window.removeEventListener('resize', this._boundResize);
    window.removeEventListener('orientationchange', this._boundResize);
    document.removeEventListener('fullscreenchange', this._boundFSChange);
    this.canvas.removeEventListener('pointerdown', this._boundPointer);
    this.canvas.removeEventListener('pointermove', this._boundPointer);
    this.canvas.removeEventListener('pointerup', this._boundPointer);
    this.canvas.removeEventListener('pointercancel', this._boundPointer);
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
    window.removeEventListener('visibilitychange', this._boundVisibility);
  }

  onVisibilityChange() {
    if (document.hidden) {
      // pause handled in loop
    }
  }

  enterFullscreen() {
    const el = this.canvas;
    const fs = this.project.settings.fullscreenOnStart !== false;
    if (!fs) return;
    if (el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).then(() => { this.fullscreenActive = true; }).catch(() => { this.pseudoFullscreen(); });
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen().then(() => { this.fullscreenActive = true; }).catch(() => { this.pseudoFullscreen(); });
    } else {
      this.pseudoFullscreen();
    }
  }

  pseudoFullscreen() {
    const el = this.canvas;
    el.style.position = 'fixed';
    el.style.inset = '0';
    el.style.width = '100vw';
    el.style.height = '100dvh';
    el.style.zIndex = '9999';
    document.body.style.overflow = 'hidden';
    this.fullscreenActive = true;
  }

  exitFullscreen() {
    this.canvas.style.position = '';
    this.canvas.style.inset = '';
    this.canvas.style.width = '';
    this.canvas.style.height = '';
    this.canvas.style.zIndex = '';
    document.body.style.overflow = '';
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen().catch(() => {});
    }
    this.fullscreenActive = false;
  }

  onFullscreenChange() {
    this.fullscreenActive = !!document.fullscreenElement;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.scale(dpr, dpr);
    this.viewportW = w;
    this.viewportH = h;
  }

  spawnObject(proto) {
    const obj = {
      id: proto.id,
      name: proto.name,
      x: proto.x !== undefined ? proto.x : 0,
      y: proto.y !== undefined ? proto.y : 0,
      rotation: proto.rotation || 0,
      scaleX: proto.scaleX !== undefined ? proto.scaleX : 1,
      scaleY: proto.scaleY !== undefined ? proto.scaleY : 1,
      visible: proto.visible !== undefined ? proto.visible : true,
      layer: proto.layer || 0,
      spriteId: proto.spriteId,
      animId: proto.animId,
      spriteColor: proto.spriteColor || '#ffffff',
      components: proto.components ? [...proto.components] : ['Transform'],
      physics: proto.physics ? { ...proto.physics } : null,
      vx: 0, vy: 0,
      alpha: 1,
      alive: true,
      parent: null,
      children: []
    };
    this.objects.push(obj);
    return obj;
  }

  loop(t) {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this._boundLoop);
    const dt = Math.min((t - this.lastTime) / 1000, this.maxDt);
    this.lastTime = t;
    this.dt = dt;
    this.time += dt;
    this.frameCount++;

    this.accumulator += dt;
    while (this.accumulator >= this.fixedDt) {
      this.updateFixed(this.fixedDt);
      this.accumulator -= this.fixedDt;
    }
    const alpha = this.accumulator / this.fixedDt;
    this.render(alpha);
  }

  updateFixed(dt) {
    // input update
    this.input.pointers = this.input.pointers.filter(p => p.active);

    // update scripts (triggers)
    this.runTriggers(dt);

    // physics
    this.updatePhysics(dt);

    // tweens / timers
    this.objects.forEach(o => {
      if (o.tween) {
        o.tween.elapsed += dt;
        const t = Math.min(o.tween.elapsed / o.tween.duration, 1);
        o.x = o.tween.startX + (o.tween.tx - o.tween.startX) * t;
        o.y = o.tween.startY + (o.tween.ty - o.tween.startY) * t;
        if (t >= 1) o.tween = null;
      }
    });

    // camera
    this.updateCamera(dt);

    // UI variable binding
    this.uiWidgets.forEach(w => {
      if (w.bindVar && this.variables[w.bindVar] !== undefined) {
        if (w.type === 'label' || w.type === 'text') w.text = String(this.variables[w.bindVar]);
        if (w.type === 'progress' || w.type === 'slider') w.value = this.variables[w.bindVar];
      }
    });

    // remove dead objects
    this.objects = this.objects.filter(o => o.alive);
  }

  runTriggers(dt) {
    const scene = this.scene;
    const pointer = this.input.pointers[this.input.pointers.length - 1];
    const px = pointer ? this.screenToGameX(pointer.x) : 0;
    const py = pointer ? this.screenToGameY(pointer.y) : 0;

    this.scripts.forEach(script => {
      const obj = this.objects.find(o => o.id === script.objectId);
      if (!obj || !obj.alive) return;
      const blocks = script.blocks || [];
      blocks.forEach(block => {
        const def = ALL_BLOCKS.find(b => b.id === block.type);
        if (!def) return;
        // event triggers
        if (def.runtime === 'event_start') {
          const key = script.id + ':' + block.id;
          if (!this.startedBlocks.has(key)) {
            this.startedBlocks.add(key);
            this.execBlock(script, obj, block, 0);
          }
        }
        if (def.runtime === 'event_frame') { this.execBlock(script, obj, block, dt); }
        if (def.runtime === 'event_tap_this') {
          if (this.input.pointers.some(p => this.hitTest(obj, p.x, p.y))) this.execBlock(script, obj, block, dt);
        }
        if (def.runtime === 'event_tap_scene') {
          if (this.input.pointers.length > 0) this.execBlock(script, obj, block, dt);
        }
        // expressions that return values are handled in execBlock context
      });
    });
  }

  execBlock(script, obj, block, dt) {
    const def = ALL_BLOCKS.find(b => b.id === block.type);
    if (!def) return;
    const getInput = (key) => {
      const inp = (block.inputs || []).find(i => i.key === key);
      if (!inp) return '';
      return this.evalExpr(inp.value, obj);
    };
    const setInput = (key, val) => {
      const inp = (block.inputs || []).find(i => i.key === key);
      if (inp) inp.value = val;
    };
    const getVar = (name) => this.variables[name] !== undefined ? this.variables[name] : 0;
    const setVar = (name, val) => { this.variables[name] = val; };

    try {
      switch (def.runtime) {
        case 'set_xy': obj.x = getInput('x'); obj.y = getInput('y'); break;
        case 'change_xy': obj.x += getInput('dx'); obj.y += getInput('dy'); break;
        case 'set_rotation': obj.rotation = getInput('rot'); break;
        case 'set_scale': obj.scaleX = getInput('sx'); obj.scaleY = getInput('sy'); break;
        case 'move_dir': {
          const ang = getInput('angle') * Math.PI / 180;
          const d = getInput('dist');
          obj.x += Math.cos(ang) * d; obj.y += Math.sin(ang) * d;
          break;
        }
        case 'follow': {
          const target = this.objects.find(o => o.name === getInput('target'));
          const speed = getInput('speed');
          if (target) {
            const dx = target.x - obj.x;
            const dy = target.y - obj.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.001) { obj.x += (dx / dist) * speed * dt; obj.y += (dy / dist) * speed * dt; }
          }
          break;
        }
        case 'look_at': {
          const tx = getInput('tx');
          const ty = getInput('ty');
          obj.rotation = Math.atan2(ty - obj.y, tx - obj.x) * 180 / Math.PI;
          break;
        }
        case 'tween': {
          obj.tween = { startX: obj.x, startY: obj.y, tx: getInput('tx'), ty: getInput('ty'), duration: Math.max(getInput('t'), 0.01), elapsed: 0 };
          break;
        }
        case 'show': obj.visible = true; break;
        case 'hide': obj.visible = false; break;
        case 'set_sprite': obj.spriteId = getInput('sprite'); break;
        case 'set_color': obj.spriteColor = getInput('color'); break;
        case 'set_alpha': obj.alpha = clamp(parseFloat(getInput('alpha')) || 1, 0, 1); break;
        case 'set_layer': obj.layer = parseInt(getInput('layer')) || 0; break;
        case 'set_text': obj.text = getInput('text'); break;
        case 'set_size': obj.width = parseFloat(getInput('w')) || 32; obj.height = parseFloat(getInput('h')) || 32; break;
        case 'create_var': {
          const name = getInput('name');
          const val = parseFloat(getInput('val')) || 0;
          if (this.variables[name] === undefined) this.variables[name] = val;
          break;
        }
        case 'set_var': setVar(getInput('name'), this.evalExpr(getInput('val'), obj)); break;
        case 'change_var': setVar(getInput('name'), (getVar(getInput('name')) || 0) + this.evalExpr(getInput('val'), obj)); break;
        case 'delete_var': delete this.variables[getInput('name')]; break;
        case 'sound_play': this.playSound(getInput('audio')); break;
        case 'sound_stop': this.stopSound(getInput('audio')); break;
        case 'sound_volume': /* handled per sound */ break;
        case 'sound_pitch': break;
        case 'sound_synth': this.synthTone(parseFloat(getInput('freq')) || 440, parseFloat(getInput('dur')) || 0.5); break;
        case 'phys_enable': {
          if (!obj.components.includes('Body')) obj.components.push('Body');
          if (!obj.physics) obj.physics = {};
          obj.physics.type = getInput('type');
          break;
        }
        case 'phys_gravity': { if (!obj.physics) obj.physics = {}; obj.physics.gravityX = parseFloat(getInput('gx')) || 0; obj.physics.gravityY = parseFloat(getInput('gy')) || 0; break; }
        case 'phys_mass': { if (!obj.physics) obj.physics = {}; obj.physics.mass = parseFloat(getInput('mass')) || 1; break; }
        case 'phys_friction': { if (!obj.physics) obj.physics = {}; obj.physics.friction = parseFloat(getInput('friction')) || 0.1; break; }
        case 'phys_restitution': { if (!obj.physics) obj.physics = {}; obj.physics.restitution = parseFloat(getInput('rest')) || 0; break; }
        case 'phys_velocity': { obj.vx = parseFloat(getInput('vx')) || 0; obj.vy = parseFloat(getInput('vy')) || 0; break; }
        case 'phys_force': { obj.vx += parseFloat(getInput('fx')) || 0; obj.vy += parseFloat(getInput('fy')) || 0; break; }
        case 'phys_collider': { if (!obj.components.includes('Collider')) obj.components.push('Collider'); break; }
        case 'cam_target': this.camera.target = getInput('target'); break;
        case 'cam_zoom': this.camera.zoom = parseFloat(getInput('z')) || 1; break;
        case 'cam_shake': this.camera.shakeIntensity = parseFloat(getInput('int')) || 5; this.camera.shakeTime = parseFloat(getInput('dur')) || 0.5; break;
        case 'cam_bounds': this.camera.bounds = { x: parseFloat(getInput('x')) || 0, y: parseFloat(getInput('y')) || 0, w: parseFloat(getInput('w')) || 360, h: parseFloat(getInput('h')) || 640 }; break;
        case 'ui_create': {
          const type = getInput('type');
          const name = getInput('name') || 'widget_' + this.uiWidgets.length;
          this.uiWidgets.push({ id: id(), name, type, x: 50, y: 50, w: 100, h: 40, text: '', value: 0, visible: true, bindVar: null });
          break;
        }
        case 'ui_set_text': {
          const w = this.uiWidgets.find(w => w.name === getInput('widget'));
          if (w) w.text = getInput('text');
          break;
        }
        case 'ui_set_value': {
          const w = this.uiWidgets.find(w => w.name === getInput('widget'));
          if (w) w.value = this.evalExpr(getInput('val'), obj);
          break;
        }
        case 'ui_show': {
          const w = this.uiWidgets.find(w => w.name === getInput('widget'));
          if (w) w.visible = getInput('show') === 'true';
          break;
        }
        case 'ui_bind': {
          const w = this.uiWidgets.find(w => w.name === getInput('widget'));
          if (w) w.bindVar = getInput('var');
          break;
        }
        case 'dbg_log': console.log('[Catty]', getInput('msg')); break;
        case 'restart_game': this.stop(); break;
        case 'finish_game': { /* just log, user can show UI */ console.log('[Catty] Finish:', getInput('text')); break; }
        case 'load_scene': { /* scene loading placeholder */ break; }
        default: break;
      }
    } catch (e) {
      console.error('[Catty] Block error', def.runtime, e);
    }
  }

  evalExpr(expr, obj) {
    if (expr === undefined || expr === '') return 0;
    // safe eval of simple expressions
    const vars = { ...this.variables };
    const ctx = {
      x: () => obj ? obj.x : 0,
      y: () => obj ? obj.y : 0,
      касается: (t) => this.objects.some(o => o.name === t && this.hitTest(obj, o.x, o.y)),
      расстояние: (t) => { const o = this.objects.find(o => o.name === t); return o ? Math.hypot(o.x - obj.x, o.y - obj.y) : 0; },
      нажат: (k) => !!this.input.keys[k],
      указательX: () => this.input.pointers[0] ? this.screenToGameX(this.input.pointers[0].x) : 0,
      указательY: () => this.input.pointers[0] ? this.screenToGameY(this.input.pointers[0].y) : 0,
      наклонX: () => 0,
      наклонY: () => 0,
      таймер: () => this.time,
      случайный: (a, b) => Math.floor(Math.random() * (b - a + 1)) + a,
      округл: (v, d) => Math.round(v * Math.pow(10, d)) / Math.pow(10, d),
      мин: (...a) => Math.min(...a),
      максимум: (...a) => Math.max(...a),
      sin: Math.sin, cos: Math.cos, sqrt: Math.sqrt, abs: Math.abs,
      round: Math.round, floor: Math.floor, ceil: Math.ceil,
      ...vars
    };
    const keys = Object.keys(ctx);
    const code = 'return (' + expr + ')';
    try {
      const fn = new Function(...keys, code);
      return fn(...keys.map(k => ctx[k]));
    } catch (e) {
      return 0;
    }
  }

  updatePhysics(dt) {
    const gravityX = 0;
    const gravityY = this.project.settings.backgroundColor ? 0 : 0; // no global gravity by default
    this.objects.forEach(o => {
      if (!o.components.includes('Body') || !o.physics) return;
      const p = o.physics;
      if (p.type === 'static') return;
      // apply gravity per-object
      if (p.gravityX) o.vx += p.gravityX * dt;
      if (p.gravityY) o.vy += p.gravityY * dt;
      // friction
      if (p.friction) { o.vx *= (1 - p.friction * dt); o.vy *= (1 - p.friction * dt); }
      o.x += o.vx * dt;
      o.y += o.vy * dt;
    });
    // simple AABB collision response
    const solids = this.objects.filter(o => o.components.includes('Collider') && o.physics && o.physics.solid !== false);
    this.objects.forEach(o => {
      if (!o.components.includes('Collider')) return;
      solids.forEach(s => {
        if (s === o) return;
        if (this.aabb(o, s)) {
          // push out
          const dx = o.x - s.x;
          const dy = o.y - s.y;
          const ax = Math.abs(dx);
          const ay = Math.abs(dy);
          const ow = (o.width || 32) / 2;
          const oh = (o.height || 32) / 2;
          const sw = (s.width || 32) / 2;
          const sh = (s.height || 32) / 2;
          const overlapX = ow + sw - ax;
          const overlapY = oh + sh - ay;
          if (overlapX > 0 && overlapY > 0) {
            if (overlapX < overlapY) {
              const dir = dx >= 0 ? 1 : -1;
              o.x += overlapX * dir;
              o.vx = 0;
            } else {
              const dir = dy >= 0 ? 1 : -1;
              o.y += overlapY * dir;
              o.vy = 0;
            }
          }
        }
      });
    });
  }

  aabb(a, b) {
    const aw = (a.width || 32) / 2;
    const ah = (a.height || 32) / 2;
    const bw = (b.width || 32) / 2;
    const bh = (b.height || 32) / 2;
    return Math.abs(a.x - b.x) < aw + bw && Math.abs(a.y - b.y) < ah + bh;
  }

  hitTest(obj, px, py) {
    if (!obj.visible) return false;
    const w = (obj.width || 32) / 2;
    const h = (obj.height || 32) / 2;
    return Math.abs(obj.x - px) < w && Math.abs(obj.y - py) < h;
  }

  updateCamera(dt) {
    if (this.camera.target) {
      const target = this.objects.find(o => o.name === this.camera.target);
      if (target) {
        this.camera.x += (target.x - this.camera.x) * this.camera.damping;
        this.camera.y += (target.y - this.camera.y) * this.camera.damping;
      }
    }
    if (this.camera.shakeTime > 0) {
      this.camera.shakeTime -= dt;
      this.camera.shakeX = (Math.random() - 0.5) * this.camera.shakeIntensity;
      this.camera.shakeY = (Math.random() - 0.5) * this.camera.shakeIntensity;
    } else {
      this.camera.shakeX = 0;
      this.camera.shakeY = 0;
    }
  }

  screenToGameX(sx) {
    return sx / this.viewportW * this.project.settings.logicalWidth + this.camera.x - this.project.settings.logicalWidth / 2;
  }

  screenToGameY(sy) {
    return sy / this.viewportH * this.project.settings.logicalHeight + this.camera.y - this.project.settings.logicalHeight / 2;
  }

  render(alpha) {
    const ctx = this.ctx;
    const w = this.viewportW;
    const h = this.viewportH;
    const bg = this.scene.bgColor || '#000000';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    // apply camera
    ctx.translate(w / 2, h / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x + this.camera.shakeX, -this.camera.y + this.camera.shakeY);

    // draw objects sorted by layer
    const sorted = [...this.objects].sort((a, b) => a.layer - b.layer);
    sorted.forEach(o => {
      if (!o.visible || !o.alive) return;
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.rotate(o.rotation * Math.PI / 180);
      ctx.scale(o.scaleX, o.scaleY);
      ctx.globalAlpha = o.alpha;
      const size = Math.max(o.width || 32, o.height || 32);
      const hw = (o.width || 32) / 2;
      const hh = (o.height || 32) / 2;
      // sprite
      if (o.spriteId) {
        const sprite = this.project.assets.sprites.find(s => s.id === o.spriteId);
        if (sprite && sprite.dataUrl) {
          const img = new Image();
          img.src = sprite.dataUrl;
          img.decode ? img.decode().then(() => ctx.drawImage(img, -hw, -hh, o.width || 32, o.height || 32)).catch(() => {}) : ctx.drawImage(img, -hw, -hh, o.width || 32, o.height || 32);
        }
      }
      // color rect fallback
      ctx.fillStyle = o.spriteColor || '#ffffff';
      ctx.fillRect(-hw, -hh, o.width || 32, o.height || 32);
      // text
      if (o.text) {
        ctx.fillStyle = o.spriteColor || '#ffffff';
        ctx.font = '16px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(o.text, 0, 0);
      }
      // collider debug
      if (this.debug.showColliders && o.components.includes('Collider')) {
        ctx.strokeStyle = '#4FC3F7';
        ctx.lineWidth = 2;
        ctx.strokeRect(-hw, -hh, o.width || 32, o.height || 32);
      }
      ctx.restore();
    });

    // draw UI widgets (screen space, no camera)
    ctx.restore();
    this.uiWidgets.filter(w => w.visible).forEach(w => {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.fillStyle = '#000';
      ctx.font = '16px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(w.text || w.name, w.x + w.w / 2, w.y + w.h / 2 + 6);
    });

    if (this.debug.showFps) {
      ctx.fillStyle = '#0f0';
      ctx.font = '16px ui-monospace';
      ctx.fillText('FPS: ' + Math.round(1 / this.dt), 10, 30);
    }
  }

  onPointer(e) {
    if (!this.running) return;
    const r = this.canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const x = clientX - r.left;
    const y = clientY - r.top;
    if (e.type === 'pointerdown') {
      this.input.pointers.push({ id: e.pointerId, x, y, active: true });
    } else if (e.type === 'pointermove') {
      const p = this.input.pointers.find(p => p.id === e.pointerId);
      if (p) { p.x = x; p.y = y; }
    } else if (e.type === 'pointerup' || e.type === 'pointercancel') {
      this.input.pointers = this.input.pointers.filter(p => p.id !== e.pointerId);
    }
  }

  playSound(name) {
    if (!this.audioCtx) return;
    const asset = this.project.assets.audio.find(a => a.id === name || a.name === name);
    if (!asset || !asset.dataUrl) return;
    fetch(asset.dataUrl).then(r => r.arrayBuffer()).then(buf => this.audioCtx.decodeAudioData(buf)).then(b => {
      const s = this.audioCtx.createBufferSource();
      s.buffer = b;
      s.connect(this.audioCtx.destination);
      s.start();
    }).catch(() => {});
  }

  stopSound(name) {
    // placeholder
  }

  synthTone(freq, dur) {
    if (!this.audioCtx) return;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);
    gain.gain.setValueAtTime(0.05, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + dur);
    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    osc.start();
    osc.stop(this.audioCtx.currentTime + dur);
  }
}

/* ------------------------------------------------------------------ Start Game */
function startGame() {
  const screen = $('#scr-play');
  screen.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.id = 'game-canvas';
  canvas.className = 'game-canvas';
  canvas.touchAction = 'none';
  screen.appendChild(canvas);
  // exit button
  const exit = document.createElement('button');
  exit.id = 'btn-exit-game';
  exit.className = 'icon-btn exit-btn';
  exit.setAttribute('aria-label', 'Выйти из игры');
  exit.textContent = '✕';
  screen.appendChild(exit);
  exit.addEventListener('click', () => {
    state.game.stop();
    showScreen('project');
  });

  // prevent context menu, selection, zoom
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('selectstart', e => e.preventDefault());
  canvas.addEventListener('dblclick', e => e.preventDefault());

  state.game = new GameRuntime(canvas);
  state.game.start(state.project).catch(e => {
    console.error('Game start failed', e);
    toast('Ошибка запуска игры', 'err');
  });
}

/* ------------------------------------------------------------------ Export HTML */
function exportHtml() {
  const p = state.project;
  const css = document.getElementById('css-source')?.textContent || '';
  const js = document.getElementById('js-source')?.textContent || '';

  const assetsInline = {
    sprites: (p.assets.sprites || []).map(s => ({ ...s, dataUrl: s.dataUrl })),
    audio: (p.assets.audio || []).map(a => ({ ...a, dataUrl: a.dataUrl }))
  };

  const gameJs = `
    (function(){
      const PROJECT = ${JSON.stringify(p, null, 2)};
      const canvas = document.createElement('canvas');
      canvas.id = 'game-canvas';
      canvas.style.position = 'fixed';
      canvas.style.inset = '0';
      canvas.style.width = '100vw';
      canvas.style.height = '100dvh';
      canvas.style.background = '#000';
      canvas.style.display = 'block';
      canvas.touchAction = 'none';
      document.body.style.margin = '0';
      document.body.style.overflow = 'hidden';
      document.body.style.background = '#000';
      document.body.appendChild(canvas);
      const ctx = canvas.getContext('2d');

      let running = false;
      let rafId = null;
      let lastTime = 0;
      let accumulator = 0;
      const fixedDt = 1 / 60;
      const maxDt = 0.25;

      const project = PROJECT;
      const scene = project.scenes[0];
      const objects = [];
      const variables = {};
      const uiWidgets = [];
      const camera = { x: 0, y: 0, zoom: 1, shakeX: 0, shakeY: 0, shakeTime: 0, target: null, damping: 0.1 };
      const input = { pointers: [], keys: {} };
      const scripts = [];
      let frameCount = 0, time = 0, dt = 0;

      (scene.objects || []).forEach(o => {
        objects.push({
          id: o.id, name: o.name, x: o.x || 0, y: o.y || 0, rotation: o.rotation || 0,
          scaleX: o.scaleX || 1, scaleY: o.scaleY || 1, visible: o.visible !== false, layer: o.layer || 0,
          spriteId: o.spriteId, spriteColor: o.spriteColor || '#ffffff', width: o.width || 32, height: o.height || 32,
          components: o.components ? [...o.components] : ['Transform'], physics: o.physics ? { ...o.physics } : null,
          vx: 0, vy: 0, alpha: 1, alive: true
        });
      });
      (project.data.project || []).forEach(v => { variables[v.name] = v.value !== undefined ? v.value : 0; });
      (project.scripts || []).forEach(s => { if (s.sceneId === scene.id) scripts.push({ ...s, blocks: (s.blocks || []).map(b => ({ ...b, inputs: (b.inputs || []).map(i => ({ ...i }))) }) }); });

      const ALL_BLOCKS = ${JSON.stringify(ALL_BLOCKS)};

      const evalExpr = (expr, obj) => {
        if (expr === undefined || expr === '') return 0;
        const vars = { ...variables };
        const ctx2 = {
          x: () => obj ? obj.x : 0,
          y: () => obj ? obj.y : 0,
          касается: (t) => objects.some(o => o.name === t && Math.abs(o.x - obj.x) < (o.width||32)/2 + (obj.width||32)/2 && Math.abs(o.y - obj.y) < (o.height||32)/2 + (obj.height||32)/2),
          расстояние: (t) => { const o = objects.find(o => o.name === t); return o ? Math.hypot(o.x - obj.x, o.y - obj.y) : 0; },
          нажат: (k) => !!input.keys[k],
          указательX: () => input.pointers[0] ? input.pointers[0].x / canvas.clientWidth * project.settings.logicalWidth : 0,
          указательY: () => input.pointers[0] ? input.pointers[0].y / canvas.clientHeight * project.settings.logicalHeight : 0,
          таймер: () => time,
          случайный: (a, b) => Math.floor(Math.random() * (b - a + 1)) + a,
          округл: (v, d) => Math.round(v * Math.pow(10, d)) / Math.pow(10, d),
          мин: (...a) => Math.min(...a),
          максимум: (...a) => Math.max(...a),
          sin: Math.sin, cos: Math.cos, sqrt: Math.sqrt, abs: Math.abs,
          round: Math.round,
          ...vars
        };
        const keys = Object.keys(ctx2);
        try {
          const fn = new Function(...keys, 'return (' + expr + ')');
          return fn(...keys.map(k => ctx2[k]));
        } catch (e) { return 0; }
      };

      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = window.innerWidth * dpr;
        canvas.height = window.innerHeight * dpr;
        canvas.style.width = window.innerWidth + 'px';
        canvas.style.height = window.innerHeight + 'px';
        ctx.scale(dpr, dpr);
      };

      const screenToGameX = (sx) => sx / window.innerWidth * project.settings.logicalWidth + camera.x - project.settings.logicalWidth / 2;
      const screenToGameY = (sy) => sy / window.innerHeight * project.settings.logicalHeight + camera.y - project.settings.logicalHeight / 2;

      const hitTest = (obj, px, py) => {
        if (!obj.visible) return false;
        const w = (obj.width || 32) / 2;
        const h = (obj.height || 32) / 2;
        return Math.abs(obj.x - px) < w && Math.abs(obj.y - py) < h;
      };

      const execBlock = (obj, block) => {
        const def = ALL_BLOCKS.find(b => b.id === block.type);
        if (!def) return;
        const getInput = (key) => { const i = (block.inputs || []).find(x => x.key === key); return i ? i.value : ''; };
        const setVar = (name, val) => { variables[name] = val; };
        const getVar = (name) => variables[name] !== undefined ? variables[name] : 0;
        try {
          switch (def.runtime) {
            case 'set_xy': obj.x = parseFloat(getInput('x')) || 0; obj.y = parseFloat(getInput('y')) || 0; break;
            case 'change_xy': obj.x += parseFloat(getInput('dx')) || 0; obj.y += parseFloat(getInput('dy')) || 0; break;
            case 'set_rotation': obj.rotation = parseFloat(getInput('rot')) || 0; break;
            case 'set_scale': obj.scaleX = parseFloat(getInput('sx')) || 1; obj.scaleY = parseFloat(getInput('sy')) || 1; break;
            case 'move_dir': { const ang = (parseFloat(getInput('angle')) || 0) * Math.PI / 180; const d = parseFloat(getInput('dist')) || 0; obj.x += Math.cos(ang) * d; obj.y += Math.sin(ang) * d; break; }
            case 'show': obj.visible = true; break;
            case 'hide': obj.visible = false; break;
            case 'set_color': obj.spriteColor = getInput('color'); break;
            case 'set_alpha': obj.alpha = Math.min(Math.max(parseFloat(getInput('alpha')) || 1, 0), 1); break;
            case 'set_text': obj.text = getInput('text'); break;
            case 'create_var': { const n = getInput('name'); if (variables[n] === undefined) variables[n] = parseFloat(getInput('val')) || 0; break; }
            case 'set_var': setVar(getInput('name'), evalExpr(getInput('val'), obj)); break;
            case 'change_var': setVar(getInput('name'), (getVar(getInput('name')) || 0) + evalExpr(getInput('val'), obj)); break;
            case 'sound_synth': {
              const AC = window.AudioContext || window.webkitAudioContext;
              if (AC) { const ctx2 = new AC(); const osc = ctx2.createOscillator(); const g = ctx2.createGain(); osc.type = 'square'; osc.frequency.setValueAtTime(parseFloat(getInput('freq')) || 440, ctx2.currentTime); g.gain.setValueAtTime(0.05, ctx2.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx2.currentTime + (parseFloat(getInput('dur')) || 0.5)); osc.connect(g); g.connect(ctx2.destination); osc.start(); osc.stop(ctx2.currentTime + (parseFloat(getInput('dur')) || 0.5)); }
              break;
            }
            case 'phys_enable': { if (!obj.components.includes('Body')) obj.components.push('Body'); if (!obj.physics) obj.physics = {}; obj.physics.type = getInput('type'); break; }
            case 'phys_gravity': { if (!obj.physics) obj.physics = {}; obj.physics.gravityX = parseFloat(getInput('gx')) || 0; obj.physics.gravityY = parseFloat(getInput('gy')) || 0; break; }
            case 'phys_mass': { if (!obj.physics) obj.physics = {}; obj.physics.mass = parseFloat(getInput('mass')) || 1; break; }
            case 'phys_friction': { if (!obj.physics) obj.physics = {}; obj.physics.friction = parseFloat(getInput('friction')) || 0.1; break; }
            case 'phys_restitution': { if (!obj.physics) obj.physics = {}; obj.physics.restitution = parseFloat(getInput('rest')) || 0; break; }
            case 'phys_velocity': { obj.vx = parseFloat(getInput('vx')) || 0; obj.vy = parseFloat(getInput('vy')) || 0; break; }
            case 'phys_force': { obj.vx += parseFloat(getInput('fx')) || 0; obj.vy += parseFloat(getInput('fy')) || 0; break; }
            case 'phys_collider': { if (!obj.components.includes('Collider')) obj.components.push('Collider'); break; }
            case 'ui_create': { uiWidgets.push({ id: 'w' + Date.now(), name: getInput('name') || 'w', type: getInput('type') || 'label', x: 50, y: 50, w: 120, h: 44, text: '', value: 0, visible: true }); break; }
            case 'ui_set_text': { const w = uiWidgets.find(w => w.name === getInput('widget')); if (w) w.text = getInput('text'); break; }
            case 'ui_show': { const w = uiWidgets.find(w => w.name === getInput('widget')); if (w) w.visible = getInput('show') === 'true'; break; }
            default: break;
          }
        } catch (e) { console.error('Block error', def.runtime, e); }
      };

      let started = false;
      const startGame = () => {
        if (started) return;
        started = true;
        const fs = project.settings.fullscreenOnStart !== false;
        const el = canvas;
        const tryFS = () => {
          if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
          else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen().catch(() => {});
        };
        if (fs) tryFS();
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) { const actx = new AC(); if (actx.state === 'suspended') actx.resume(); }
        resize();
        running = true;
        lastTime = performance.now();
        rafId = requestAnimationFrame(loop);
      };
      canvas.addEventListener('pointerdown', startGame, { once: true });

      canvas.addEventListener('pointerdown', (e) => {
        const r = canvas.getBoundingClientRect();
        input.pointers.push({ id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top, active: true });
      }, { passive: false });
      canvas.addEventListener('pointermove', (e) => {
        const r = canvas.getBoundingClientRect();
        const p = input.pointers.find(p => p.id === e.pointerId);
        if (p) { p.x = e.clientX - r.left; p.y = e.clientY - r.top; }
      });
      canvas.addEventListener('pointerup', (e) => { input.pointers = input.pointers.filter(p => p.id !== e.pointerId); });
      canvas.addEventListener('pointercancel', (e) => { input.pointers = input.pointers.filter(p => p.id !== e.pointerId); });
      canvas.addEventListener('contextmenu', e => e.preventDefault());
      canvas.addEventListener('selectstart', e => e.preventDefault());
      canvas.addEventListener('dblclick', e => e.preventDefault());
      window.addEventListener('keydown', e => { input.keys[e.code] = true; });
      window.addEventListener('keyup', e => { input.keys[e.code] = false; });
      window.addEventListener('resize', resize);
      window.addEventListener('orientationchange', resize);

      const loop = (t) => {
        if (!running) return;
        rafId = requestAnimationFrame(loop);
        const dt2 = Math.min((t - lastTime) / 1000, maxDt);
        lastTime = t;
        dt = dt2;
        time += dt2;
        frameCount++;
        accumulator += dt2;
        while (accumulator >= fixedDt) {
          accumulator -= fixedDt;
          // physics
          objects.forEach(o => {
            if (!o.components.includes('Body') || !o.physics) return;
            const p = o.physics;
            if (p.type === 'static') return;
            if (p.gravityX) o.vx += p.gravityX * fixedDt;
            if (p.gravityY) o.vy += p.gravityY * fixedDt;
            if (p.friction) { o.vx *= (1 - p.friction * fixedDt); o.vy *= (1 - p.friction * fixedDt); }
            o.x += o.vx * fixedDt;
            o.y += o.vy * fixedDt;
          });
          // simple collision
          const solids = objects.filter(o => o.components.includes('Collider') && o.physics && o.physics.solid !== false);
          objects.forEach(o => {
            if (!o.components.includes('Collider')) return;
            solids.forEach(s => {
              if (s === o) return;
              if (Math.abs(o.x - s.x) < (o.width||32)/2 + (s.width||32)/2 && Math.abs(o.y - s.y) < (o.height||32)/2 + (s.height||32)/2) {
                const dx = o.x - s.x; const dy = o.y - s.y;
                const ax = Math.abs(dx); const ay = Math.abs(dy);
                const ovx = (o.width||32)/2 + (s.width||32)/2 - ax;
                const ovy = (o.height||32)/2 + (s.height||32)/2 - ay;
                if (ovx > 0 && ovy > 0) {
                  if (ovx < ovy) { const dir = dx >= 0 ? 1 : -1; o.x += ovx * dir; o.vx = 0; }
                  else { const dir = dy >= 0 ? 1 : -1; o.y += ovy * dir; o.vy = 0; }
                }
              }
            });
          });
        }
        const alpha = accumulator / fixedDt;
        // render
        const w = window.innerWidth, h = window.innerHeight;
        ctx.fillStyle = scene.bgColor || '#000000';
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.scale(camera.zoom, camera.zoom);
        ctx.translate(-camera.x, -camera.y);
        objects.sort((a, b) => a.layer - b.layer).forEach(o => {
          if (!o.visible || !o.alive) return;
          ctx.save();
          ctx.translate(o.x, o.y);
          ctx.rotate(o.rotation * Math.PI / 180);
          ctx.scale(o.scaleX, o.scaleY);
          ctx.globalAlpha = o.alpha;
          const hw = (o.width || 32) / 2;
          const hh = (o.height || 32) / 2;
          if (o.spriteId) {
            const spr = project.assets.sprites.find(s => s.id === o.spriteId);
            if (spr && spr.dataUrl) {
              const img = new Image();
              img.src = spr.dataUrl;
              img.decode ? img.decode().then(() => ctx.drawImage(img, -hw, -hh, o.width || 32, o.height || 32)).catch(() => {}) : ctx.drawImage(img, -hw, -hh, o.width || 32, o.height || 32);
            }
          }
          ctx.fillStyle = o.spriteColor || '#ffffff';
          ctx.fillRect(-hw, -hh, o.width || 32, o.height || 32);
          if (o.text) { ctx.fillStyle = o.spriteColor || '#ffffff'; ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.fillText(o.text, 0, 0); }
          ctx.restore();
        });
        ctx.restore();
        uiWidgets.filter(w => w.visible).forEach(w => {
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.fillRect(w.x, w.y, w.w, w.h);
          ctx.fillStyle = '#000';
          ctx.font = '16px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText(w.text || w.name, w.x + w.w / 2, w.y + w.h / 2 + 6);
        });
      };
    })();
  `;

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
<title>${escapeHtml(p.meta.name || 'Игра')} — CattyBlocks</title>
<style>
html,body{margin:0;overflow:hidden;background:#000;width:100vw;height:100vh;touch-action:none}
#game-canvas{position:fixed;inset:0;width:100vw;height:100dvh;display:block;background:#000}
</style>
</head>
<body>
<script>
${gameJs}
</script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${p.meta.name || 'game'}.html`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Экспорт .html готов', 'ok');
}

/* ------------------------------------------------------------------ Auto-save */
const autoSave = () => {
  if (state.project && state.dirty) saveProject();
};
setInterval(autoSave, 20000);
window.addEventListener('beforeunload', () => { if (state.project && state.dirty) saveProject(); });
window.addEventListener('visibilitychange', () => { if (document.hidden && state.project && state.dirty) saveProject(); });

/* ------------------------------------------------------------------ Escape helper */
function escapeHtml(t) {
  if (t == null) return '';
  return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/* ------------------------------------------------------------------ Init */
window.addEventListener('DOMContentLoaded', () => {
  AudioSys.init();
  const active = storageGetActive();
  if (active && loadProjectById(active)) {
    showScreen('project');
  } else {
    showScreen('projects');
  }
});
