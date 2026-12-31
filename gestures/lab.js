import { createCamera } from '../camera.js';
import { classify, createReader } from './classifier.js';
import { example, tips } from './examples.js';
import { icon, draw } from './diagram.js';

const el = (id) => document.getElementById(id);
const video = el('video'),
  canvas = el('bones'),
  button = el('camera'),
  reader = createReader();
let selected = '张掌',
  points = null,
  aspect = 1,
  live = false,
  started = false,
  frame,
  lastSeen = 0;
const meters = ['食指', '中指', '无名指', '小指'].map((name) => {
  const row = document.createElement('div');
  row.className = 'meter';
  row.innerHTML = '<b>' + name + '</b><i></i><span></span>';
  el('meters').append(row);
  return row;
});
const choices = ['张掌', '握拳', '单指', '双指', '捏合'].map((name) => {
  const item = document.createElement('button');
  item.innerHTML = icon(example(name)) + name;
  item.setAttribute('aria-label', name + '示例');
  item.onclick = () => {
    selected = name;
    message('');
    if (started) camera.stop();
    else demo();
  };
  el('samples').append(item);
  return item;
});
function message(text) {
  el('notice').textContent = text;
  el('notice').hidden = !text;
}
const percent = (value) => Math.round(value * 100) + '%';
function paint() {
  draw(canvas, points, aspect, live, el('numbers').checked);
}
function show(name, description, stats) {
  if (el('name').textContent !== name) el('name').textContent = name;
  el('explain').textContent = description;
  el('count').textContent = points ? '21 个关键点' : '等待手部入镜';
  el('average').textContent = stats ? '平均 ' + percent(stats.openness) : '—';
  meters.forEach((row, i) => {
    const value = stats ? percent(stats.open[i]) : '—';
    row.lastElementChild.textContent = value;
    row.style.setProperty('--width', stats ? value : '0%');
  });
  for (const choice of choices) {
    choice.setAttribute('aria-pressed', String(!started && choice.textContent === name));
    choice.title = (started ? '关闭摄像头并查看' : '查看') + choice.textContent + '示例';
  }
  paint();
}
function demo() {
  points = example(selected);
  aspect = 1;
  const stats = classify(points, 1);
  show(stats.kind, tips[stats.kind], stats);
}
function waitForHand() {
  reader.clear();
  points = null;
  show('等待识别', '请把一只手放进画面，让手腕和指尖都清晰可见。');
}
function onHands(hands, ratio) {
  message('');
  const time = performance.now();
  if (hands.length !== 1) {
    waitForHand();
    if (hands.length > 1) el('explain').textContent = '检测到两只手，请只保留一只手在画面中。';
    return;
  }
  points = hands[0];
  aspect = ratio;
  lastSeen = time;
  const sample = reader.read(points, aspect, time);
  show(sample.stable || '识别中', tips[sample.stable] || '请将这个动作保持片刻。', sample);
}
function tick(now) {
  camera.tick(now);
  if (live && points && now - lastSeen > 550) waitForHand();
  if (started) frame = requestAnimationFrame(tick);
}
function onState(active, pendingOrActive) {
  const wasStarted = started;
  live = active;
  started = pendingOrActive;
  video.hidden = !started;
  el('stage').classList.toggle('live', started);
  el('mode').textContent = live ? '实时识别' : started ? '正在开启' : '示例演示';
  el('source').textContent = started ? '识别结果' : '示例手势';
  button.setAttribute('aria-pressed', String(live));
  button.querySelector('span').textContent = live
    ? '关闭摄像头'
    : started
      ? '取消开启'
      : '开启摄像头测试';
  if (started) {
    waitForHand();
    if (!live) show('准备中', '请允许浏览器访问摄像头，首次使用需要加载模型。');
    if (!wasStarted) frame = requestAnimationFrame(tick);
  } else {
    cancelAnimationFrame(frame);
    reader.clear();
    demo();
  }
}
const camera = createCamera(video, { onHands, onState, message });
button.onclick = () => {
  message('');
  camera.toggle();
};
el('numbers').onchange = paint;
new ResizeObserver(paint).observe(canvas);
demo();
