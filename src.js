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

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const labelFont = '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';

function labelTexture(title, count, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 150;
  const ctx = canvas.getContext('2d');
  ctx.font = `600 44px ${labelFont}`;
  let text = title;
  while (ctx.measureText(text).width > 420 && text.length > 2) text = text.slice(0, -2) + '…';
  const number = format.format(count);
  ctx.font = `700 44px ${labelFont}`;
  const numberWidth = ctx.measureText(number).width;
  ctx.font = `600 44px ${labelFont}`;
  const width = Math.min(620, ctx.measureText(text).width + numberWidth + 90);
  const x = (640 - width) / 2;
  ctx.fillStyle = 'rgba(9,14,27,0.78)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(x, 30, width, 90, 45); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e9f2ff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 34, 76);
  ctx.font = `700 44px ${labelFont}`;
  ctx.fillStyle = color;
  ctx.fillText(number, x + width - 34 - numberWidth, 76);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(64,64,4,64,64,64);
  glow.addColorStop(0,'#ffffff'); glow.addColorStop(0.25,'#ffffffaa'); glow.addColorStop(1,'#ffffff00');
  ctx.fillStyle = glow; ctx.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

function createScene(mount, {onPick, onUp}) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  mount.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 6;
  controls.maxDistance = 60;
  controls.autoRotateSpeed = 0.55;
  let resumeTimer;
  controls.addEventListener('start', () => { clearTimeout(resumeTimer); controls.autoRotate = false; zoomFrom = null; });
  controls.addEventListener('end', () => { resumeTimer = setTimeout(() => { controls.autoRotate = !paused && !reduceMotion; }, 4000); });

  let fitDistance = 16;
  let zoomFrom = null;
  function fit() {
    return fitDistance * (camera.aspect < 1 ? 1.45 : 1);
  }
  function reset() {
    zoomFrom = null;
    camera.position.set(0, 0.33, 1).normalize().multiplyScalar(fit());
    controls.target.set(0, 0, 0);
    controls.update();
  }

  scene.add(new THREE.AmbientLight(0x8fa9d8, 0.7));
  const sunLight = new THREE.PointLight(0xfff1d6, 3.2, 0, 0);
  scene.add(sunLight);

  // Two star layers drifting at different speeds.
  const starLayers = [[1800, 0.09, 0.7, 140], [600, 0.16, 0.9, 90]].map(([n, size, opacity, spread]) => {
    const points = new Float32Array(n * 3);
    for (let i = 0; i < points.length; i++) points[i] = (Math.random() - 0.5) * spread;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    const layer = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xa9c1ec, size, transparent: true, opacity, depthWrite: false }));
    scene.add(layer);
    return layer;
  });

  const glow = glowTexture();
  const model = new THREE.Group();
  scene.add(model);
  const pick = [];
  let planets = [];
  let sun;
  let paused = false;
  let speed = 1;
  let hovered = null;
  let built = 0;

  function clear() {
    for (const object of [...model.children]) {
      object.traverse(part => {
        part.geometry?.dispose();
        if (part.material) {
          if (part.material.map && part.material.map !== glow) part.material.map.dispose();
          part.material.dispose();
        }
      });
      model.remove(object);
    }
    pick.length = 0;
    planets = [];
    hovered = null;
  }

  function buildSun(node, canGoUp) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(1.1, 48, 32), new THREE.MeshBasicMaterial({ color: 0xffe3a8 }));
    core.userData.up = canGoUp;
    pick.push(core);
    group.add(core);
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 1), new THREE.MeshBasicMaterial({ color: 0xffc76d, wireframe: true, transparent: true, opacity: 0.35 }));
    group.add(shell);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffc76d, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(7);
    group.add(halo);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(node.label, node.count, '#ffc76d'), transparent: true, depthWrite: false }));
    label.scale.set(6, 1.4, 1);
    label.position.y = -2.3;
    group.add(label);
    model.add(group);
    return { group, shell, halo, core };
  }

  function draw(node, depth = 0) {
    clear();
    if (!node) return;
    built = performance.now();
    sun = buildSun(node, depth > 0);
    const shown = Math.min(60, node.children.length);
    const outer = 3.6 + ((shown <= 6 ? 1 : shown <= 16 ? 2 : shown <= 32 ? 3 : 4) - 1) * 2.1;
    fitDistance = Math.max(13, outer * 2.5 + 3);
    zoomFrom = { distance: camera.position.length(), time: built };
    // Limit the plotted nodes for legibility. The sidebar keeps every category.
    const children = node.children.slice(0, 60);
    const maximum = Math.max(1, children[0]?.count ?? 1);
    const bands = children.length <= 6 ? 1 : children.length <= 16 ? 2 : children.length <= 32 ? 3 : 4;
    const bandGroups = [];
    for (let b = 0; b < bands; b++) {
      const radius = 3.6 + b * 2.1;
      const plane = new THREE.Group();
      plane.rotation.set(0.32 - b * 0.16, 0, (b % 2 ? -1 : 1) * 0.12);
      const curve = new THREE.EllipseCurve(0, 0, radius, radius).getPoints(160).map(p => new THREE.Vector3(p.x, 0, p.y));
      plane.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(curve), new THREE.LineBasicMaterial({ color: 0x5b7bb4, transparent: true, opacity: 0.35 })));
      model.add(plane);
      bandGroups.push({ plane, radius, count: 0 });
    }
    children.forEach((child, i) => bandGroups[i % bands].count++);
    const seen = Array(bands).fill(0);
    children.forEach((child, i) => {
      const band = bandGroups[i % bands];
      const slot = seen[i % bands]++;
      const color = new THREE.Color(colors[i % colors.length]);
      const size = 0.24 + 0.5 * Math.sqrt(child.count / maximum);
      const pivot = new THREE.Group();
      band.plane.add(pivot);
      const holder = new THREE.Group();
      pivot.add(holder);
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(size, 32, 20),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.55, metalness: 0.1 })
      );
      body.rotation.z = 0.4;
      body.userData.child = child;
      pick.push(body);
      holder.add(body);
      if (i < 3 && size > 0.45) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(size * 1.45, size * 1.85, 64), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.45 }));
        ring.rotation.x = Math.PI / 2.4;
        body.add(ring);
      }
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(size * 5.5);
      holder.add(halo);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(child.label, child.count, colors[i % colors.length]), transparent: true, depthWrite: false, depthTest: false }));
      label.scale.set(4.3, 1, 1);
      label.position.y = size + 0.85;
      label.renderOrder = 10;
      label.visible = i < 10;
      holder.add(label);
      planets.push({
        pivot, holder, body, label, radius: band.radius, alwaysLabel: i < 10,
        phase: (slot / band.count) * Math.PI * 2 + (i % bands) * 0.7,
        angular: 0.42 / Math.sqrt(band.radius),
        spin: 0.4 + (i % 5) * 0.15,
        delay: i * 35,
        scale: 1
      });
    });
  }

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerInside = false;
  function setPointer(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(2*(e.clientX-rect.left)/rect.width-1, 1-2*(e.clientY-rect.top)/rect.height);
  }
  function hitTest() {
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(pick, false)[0]?.object;
  }
  renderer.domElement.addEventListener('pointermove', e => { setPointer(e); pointerInside = true; });
  renderer.domElement.addEventListener('pointerleave', () => { pointerInside = false; });
  let start;
  renderer.domElement.addEventListener('pointerdown', e => { start = [e.pointerId,e.clientX,e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!start || start[0] !== e.pointerId || Math.hypot(e.clientX-start[1],e.clientY-start[2]) > 5) return;
    setPointer(e);
    const object = hitTest();
    if (object?.userData.child) onPick(object.userData.child);
    else if (object?.userData.up) onUp();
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
  controls.autoRotate = !reduceMotion;

  const timer = new THREE.Timer();
  let orbitTime = 0;
  const easeOutBack = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
  renderer.setAnimationLoop(() => {
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.05);
    const now = performance.now();
    // Hover: highlight the planet and slow everything down.
    const object = pointerInside ? hitTest() : null;
    const next = object?.userData.child ? planets.find(p => p.body === object) : null;
    if (next !== hovered) {
      if (hovered) hovered.label.visible = hovered.alwaysLabel;
      hovered = next;
      if (hovered) hovered.label.visible = true;
    }
    renderer.domElement.style.cursor = object && (object.userData.child || object.userData.up) ? 'pointer' : '';
    const targetSpeed = paused || reduceMotion ? 0 : hovered ? 0.15 : 1;
    speed += (targetSpeed - speed) * Math.min(1, delta * 4);
    orbitTime += delta * speed;
    for (const planet of planets) {
      const t = Math.min(1, Math.max(0, (now - built - planet.delay) / 900));
      const grow = reduceMotion ? 1 : easeOutBack(t);
      planet.pivot.rotation.y = planet.phase + orbitTime * planet.angular;
      planet.holder.position.x = planet.radius * Math.max(0, grow);
      planet.holder.rotation.y = -planet.pivot.rotation.y;
      planet.body.rotation.y += delta * planet.spin * (0.3 + speed);
      planet.scale += ((planet === hovered ? 1.4 : 1) - planet.scale) * Math.min(1, delta * 8);
      planet.body.scale.setScalar(Math.max(0.001, grow * planet.scale));
    }
    if (sun) {
      sun.shell.rotation.y += delta * 0.25;
      sun.shell.rotation.x += delta * 0.1;
      sun.halo.scale.setScalar(7 + Math.sin(now / 700) * 0.5);
    }
    if (zoomFrom) {
      const t = Math.min(1, (now - zoomFrom.time) / 1100);
      const eased = 1 - Math.pow(1 - t, 3);
      const distance = zoomFrom.distance + (fit() - zoomFrom.distance) * eased;
      camera.position.sub(controls.target).normalize().multiplyScalar(distance).add(controls.target);
      if (t >= 1) zoomFrom = null;
    }
    starLayers[0].rotation.y += delta * 0.006;
    starLayers[1].rotation.y -= delta * 0.012;
    controls.update();
    renderer.render(scene,camera);
  });
  return {
    draw,
    reset,
    setPaused(value) {
      paused = value;
      controls.autoRotate = !paused && !reduceMotion;
    }
  };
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
  sceneView?.draw(node, stack.length - 1);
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
  sceneView = createScene($('space'), {
    onPick: drill,
    onUp: () => { if (stack.length > 1) { stack.pop(); render(); } }
  });
} catch {
  webglMissing = true;
  $('reset').disabled = true;
  $('pause').disabled = true;
  document.querySelector('.hint').textContent = '此裝置無法顯示 3D';
}
$('reset').addEventListener('click', () => sceneView?.reset());
let paused = false;
$('pause').addEventListener('click', () => {
  paused = !paused;
  sceneView?.setPaused(paused);
  $('pause').textContent = paused ? '繼續旋轉' : '暫停旋轉';
  $('pause').setAttribute('aria-pressed', String(paused));
});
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
