import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './style.css';

const colors = ['#64e9fd','#ffc76d','#f17bc5','#a996ff','#80edb6','#73a8ff'];
const $ = (id) => document.getElementById(id);
const format = new Intl.NumberFormat('zh-TW');
let stack = [];
let sceneView;
let webglMissing = false;

function button(label, action) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  node.addEventListener('click', action);
  return node;
}

function createScene(mount) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  mount.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 140);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 6;
  controls.maxDistance = 45;
  function reset() {
    camera.position.set(0, 3, camera.aspect < 1 ? 27 : 19);
    controls.target.set(0, 0, 0);
    controls.update();
  }
  const stars = new Float32Array(2700);
  for (let i = 0; i < stars.length; i++) stars[i] = (Math.random() - 0.5) * 100;
  const background = new THREE.BufferGeometry();
  background.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  scene.add(new THREE.Points(background, new THREE.PointsMaterial({ color: 0x8ea8d8, size: 0.085, transparent: true, opacity: 0.66 })));
  const model = new THREE.Group();
  scene.add(model);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(64,64,5,64,64,64);
  glow.addColorStop(0,'#fff'); glow.addColorStop(0.3,'#ffffff99'); glow.addColorStop(1,'#ffffff00');
  ctx.fillStyle = glow; ctx.fillRect(0,0,128,128);
  const texture = new THREE.CanvasTexture(canvas);
  const pick = [];
  function orb(position, color, radius, child) {
    const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 2), new THREE.MeshBasicMaterial({ color }));
    sphere.position.copy(position);
    model.add(sphere);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
    halo.scale.setScalar(radius * 7);
    sphere.add(halo);
    if (child) {
      sphere.userData.child = child;
      pick.push(sphere);
    }
  }
  function draw(node) {
    for (const object of [...model.children]) {
      object.traverse(part => {
        part.geometry?.dispose();
        part.material?.dispose();
      });
      model.remove(object);
    }
    pick.length = 0;
    if (!node) return;
    orb(new THREE.Vector3(), '#c5dfff', 1.05);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.85 + i * 0.32, 0.016, 8, 80), new THREE.MeshBasicMaterial({color:colors[i],transparent:true,opacity:0.7}));
      ring.rotation.set(0.62 + i * 0.83, i * 0.61, 0);
      model.add(ring);
    }
    // Limit the plotted nodes for legibility. The sidebar keeps every category.
    const children = node.children.slice(0, 60);
    const maximum = Math.max(1, children[0]?.count ?? 1);
    children.forEach((child, i) => {
      const angle = i * 2.399963;
      const tilt = children.length <= 7 ? (i % 3 - 1) * 0.25 : 1 - 2 * (i + 0.5) / children.length;
      const radial = Math.sqrt(1 - tilt * tilt);
      const radius = children.length > 16 && i % 2 ? 5.8 : 4.6;
      const position = new THREE.Vector3(Math.cos(angle)*radial, Math.sin(angle)*radial, tilt).multiplyScalar(radius);
      const color = colors[i % colors.length];
      orb(position, color, 0.18 + 0.43 * Math.sqrt(child.count / maximum), child);
      model.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),position]), new THREE.LineBasicMaterial({color,transparent:true,opacity:0.27})));
    });
  }
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let start;
  renderer.domElement.addEventListener('pointerdown', e => { start = [e.pointerId,e.clientX,e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!start || start[0] !== e.pointerId || Math.hypot(e.clientX-start[1],e.clientY-start[2]) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
    ray.setFromCamera(pointer,camera);
    const hit = ray.intersectObjects(pick,false)[0];
    if (hit) drill(hit.object.userData.child);
  });
  new ResizeObserver(() => {
    const {clientWidth:w,clientHeight:h} = mount;
    if (!w || !h) return;
    camera.aspect = w/h;
    camera.updateProjectionMatrix();
    renderer.setSize(w,h);
  }).observe(mount);
  camera.aspect = mount.clientWidth / Math.max(1,mount.clientHeight);
  camera.updateProjectionMatrix();
  reset();
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene,camera);
  });
  return {draw,reset};
}

function drill(node) {
  stack.push(node);
  render();
}

function render() {
  const node = stack.at(-1);
  $('crumb').replaceChildren();
  $('rows').replaceChildren();
  $('name').textContent = node?.label ?? '全部案件';
  $('total').textContent = node ? format.format(node.count) : '—';
  sceneView?.draw(node);
  if (!node) return;
  const state = node.children.length ? '選擇分類查看下一層' : '已到第 4 層分類';
  $('status').textContent = [
    state,
    node.children.length > 60 ? '星圖顯示前 60 類，列表顯示全部' : '',
    webglMissing ? '此裝置無法顯示 3D，仍可操作分類列表' : ''
  ].filter(Boolean).join(' · ');
  stack.slice(0,-1).forEach((parent,i) => {
    $('crumb').append(button(parent.label, () => { stack = stack.slice(0,i+1); render(); }));
  });
  node.children.forEach((child,i) => {
    const row = document.createElement('li');
    const item = button(child.label, () => drill(child));
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.backgroundColor = colors[i % colors.length];
    const count = document.createElement('strong');
    count.textContent = format.format(child.count);
    item.prepend(dot);
    item.append(count);
    row.append(item);
    $('rows').append(row);
  });
}

let authorization;
async function request(query = '') {
  const headers = authorization ? {Authorization:authorization} : {};
  const response = await fetch('/api/report' + query, {headers});
  if (response.status === 401) {
    if (!$('signin').open) $('signin').showModal();
    throw new Error('請使用月報帳號登入。');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? '讀取失敗');
  return data;
}

let version = 0;
async function load() {
  const current = ++version;
  stack = [];
  render();
  $('status').textContent = '正在讀取當月報表…';
  try {
    const {root} = await request('?month=' + encodeURIComponent($('month').value));
    if (current !== version) return;
    stack = [root];
    render();
  } catch (error) {
    if (current === version) $('status').textContent = error.message;
  }
}

try {
  sceneView = createScene($('space'));
} catch {
  webglMissing = true;
  $('reset').disabled = true;
  document.querySelector('.hint').textContent = '此裝置無法顯示 3D';
}
$('reset').addEventListener('click', () => sceneView?.reset());
$('month').addEventListener('change', load);
async function openReport() {
  const {months,demo} = await request();
  $('signin').close();
  $('month').replaceChildren();
  $('source').textContent = demo ? '示範資料' : 'Google Drive 即時資料';
  for (const month of months) $('month').add(new Option(month.replace('-', ' 年 ') + ' 月', month));
  if (months.length) {
    $('month').disabled = false;
    await load();
  } else {
    $('status').textContent = '資料夾裡沒有符合命名規則的月報。';
  }
}
$('credentials').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const bytes = new TextEncoder().encode(data.get('username') + ':' + data.get('password'));
  authorization = 'Basic ' + btoa(String.fromCharCode(...bytes));
  form.elements.password.value = '';
  const submit = form.querySelector('button');
  submit.disabled = true;
  try {
    await openReport();
    $('signin-status').textContent = '';
  } catch (error) {
    authorization = undefined;
    $('signin-status').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});
openReport().catch(error => { $('status').textContent = error.message; });
