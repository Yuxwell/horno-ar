import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { XREstimatedLight } from 'three/addons/webxr/XREstimatedLight.js';
import { CONFIG } from './config.js';

const $ = id => document.getElementById(id);
const M = CONFIG.modelo, real = CONFIG.medidas;

// ---------- escena ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('lienzo'), antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local');
renderer.xr.setFramebufferScaleFactor(.8); // menos carga: el seguimiento de la cámara necesita el procesador libre
// Con la capa clásica se puede seguir dibujando aunque la cámara pierda la referencia un instante; con la nueva, el horno parpadea.
try { if ('XRWebGLBinding' in window) delete XRWebGLBinding.prototype.createProjectionLayer; } catch { /* queda la capa por defecto */ }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, .05, 30);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: .7, maxDistance: 5, maxPolarAngle: 1.62, minPolarAngle: .25 });
controls.target.set(0, .62, 0);

// Entorno de reflejos propio: local con vitrinas y columnas, de donde salen las bandas del acero.
function entornoLocal() {
  const s = new THREE.Scene(), box = new THREE.BoxGeometry();
  const add = (c, i, x, y, z, a, b, d, side) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: side || THREE.FrontSide })); m.position.set(x, y, z); m.scale.set(a, b, d); s.add(m); };
  add('#c4c6c5', 1.0, 0, .7, 0, 7, 3.4, 7, THREE.BackSide);
  add('#aaa39a', .8, 0, -.95, 0, 6.9, .05, 6.9);
  for (const [x, w, i] of [[-2.5, .9, 2.3], [-1.25, .45, 2.7], [-.2, .35, 2.3], [.85, .6, 2.7], [2.4, 1, 2.3]]) add('#eef4ff', i, x, .75, 3.4, w, 2.4, .05);
  for (const [x, w] of [[-1.75, .4], [-.65, .3], [.3, .35], [1.55, .5]]) add('#2a2a2a', .6, x, .75, 3.38, w, 2.8, .05);
  add('#eef4ff', 2.2, -3.4, .9, .8, .05, 1.7, 1.2); add('#2a2a2a', .7, -3.4, .9, -.8, .05, 2.4, .8);
  add('#eef4ff', 2, 3.4, .9, .4, .05, 1.9, .6); add('#2a2a2a', .7, 3.4, .6, 1.6, .05, 2.4, .7);
  add('#fff4e0', 6, -1, 2.3, .2, .14, .05, 1.6); add('#fff4e0', 6, 1.1, 2.3, 0, .14, .05, 1.6);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .012).texture; p.dispose(); return t;
}
const ENTORNO = entornoLocal();
scene.environment = ENTORNO;
const sol = new THREE.DirectionalLight('#fff', .7); sol.position.set(-1.6, 2.4, 2.2); scene.add(sol);

// lugar: posición, giro y tamaño del horno. Su escala es 1 (medida real) salvo en el modo Ajustar.
const lugar = new THREE.Group(); scene.add(lugar);
const ESC = real ? { x: real.ancho / 100 / M.ancho, y: real.alto / 100 / M.alto, z: real.fondo / 100 / M.fondo } : { x: 1, y: 1, z: 1 };
const TAM = { ancho: M.ancho * ESC.x, alto: M.alto * ESC.y, fondo: M.fondo * ESC.z };

// ---------- sombra de contacto ----------
function sombra() {
  const n = 512, L = 1.7, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), k = n / L, a = TAM.ancho * k, f = TAM.fondo * k;
  const mancha = (x, y, w, h, bl, op) => { g.save(); g.shadowColor = `rgba(0,0,0,${op})`; g.shadowBlur = bl; g.shadowOffsetX = 4 * n; g.fillRect(x - w / 2 - 4 * n, y - h / 2, w, h); g.restore(); };
  mancha(n / 2, n / 2, a * .8, f * .8, 105, .5); mancha(n / 2, n / 2, a * .62, f * .62, 60, .28);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = n / 2 + sx * a * .45, y = n / 2 + sz * f * .37; mancha(x, y, .05 * k, .05 * k, 18, .6); mancha(x, y, .02 * k, .02 * k, 6, .85); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(L, L), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = .002; m.renderOrder = -1; return m;
}
lugar.add(sombra());

// ---------- medidas ----------
const medidas = new THREE.Group(), rotulos = []; medidas.visible = false; lugar.add(medidas);
{
  const x = TAM.ancho / 2, z = TAM.fondo / 2, h = TAM.alto, s = .07, t = .025, mat = new THREE.MeshBasicMaterial({ color: '#0b5f94', depthTest: false, toneMapped: false, transparent: true });
  const barra = (a, b, r = .0028) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), mat); m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.renderOrder = 10; medidas.add(m); };
  const V = (...p) => new THREE.Vector3(...p);
  const cota = (a, b, tope, texto) => { const e = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, toneMapped: false })); e.position.copy(a).lerp(b, .5); e.renderOrder = 11; medidas.add(e);
    barra(a, b); for (const p of [a, b]) barra(p.clone().sub(tope), p.clone().add(tope));
    rotulos.push(k => {
      const t = texto(k), c = document.createElement('canvas'), g = c.getContext('2d'), F = '600 54px system-ui,Roboto,sans-serif'; g.font = F; c.width = Math.ceil(g.measureText(t).width) + 48; c.height = 84;
      g.font = F; g.fillStyle = '#fff'; g.beginPath(); g.roundRect ? g.roundRect(0, 0, c.width, 84, 18) : g.rect(0, 0, c.width, 84); g.fill(); g.fillStyle = '#0b3f62'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(t, c.width / 2, 44);
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; e.material.map?.dispose(); e.material.map = map; e.material.needsUpdate = true; e.scale.set(.075 * c.width / 84 / k, .075 / k, 1);
    });
  };
  const tx = (n, d) => k => `${n} ${real ? '' : '≈ '}${(real ? real[d] * k : Math.round(TAM[d] * k * 100)).toLocaleString('en-US', { maximumFractionDigits: 1 })} cm`;
  cota(V(-x, h + s, z), V(x, h + s, z), V(0, t, 0), tx('Ancho', 'ancho'));
  cota(V(x + s, 0, z), V(x + s, h, z), V(t, 0, 0), tx('Alto', 'alto'));
  cota(V(x + s, .006, z), V(x + s, .006, -z), V(t, 0, 0), tx('Fondo', 'fondo'));
}
for (const f of rotulos) f(1);
function verMedidas(v) { medidas.visible = v; for (const id of ['v-medidas', 'a-medidas', 'f-medidas']) $(id).setAttribute('aria-pressed', v); }
for (const id of ['v-medidas', 'a-medidas', 'f-medidas']) $(id).onclick = () => verMedidas(!medidas.visible);

// ---------- modelo ----------
let horno = null, mixer = null; const puertas = {};
function ondular(m, amp) { // la lámina real no es perfectamente plana
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLam;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLam=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLam;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal=normalize(normal+${amp.toFixed(4)}*vec3(sin(vLam.x*13.+vLam.y*7.+1.3)+.6*sin(vLam.z*17.-vLam.y*11.),sin(vLam.y*12.-vLam.x*8.)+.6*sin(vLam.z*15.+vLam.x*19.+2.),0.));`);
  }; m.customProgramCacheKey = () => 'lamina' + amp;
}
new GLTFLoader().load('horno.glb', g => {
  horno = g.scene; horno.scale.set(ESC.x, ESC.y, ESC.z); mixer = new THREE.AnimationMixer(horno);
  const vistos = new Set();
  horno.traverse(o => {
    if (!o.isMesh || vistos.has(o.material)) return; const m = o.material; vistos.add(m);
    for (const t of [m.map, m.roughnessMap]) if (t) t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (/^acero_(cepillado|patas)/.test(m.name)) ondular(m, .005); if (m.name === 'acero_solapa') ondular(m, .014); if (m.name === 'acero_brillante') ondular(m, .05);
    if (m.name === 'vidrio' || m.name === 'lente') { m.depthWrite = false; m.side = THREE.FrontSide; }
  });
  for (const c of g.animations) {
    const r = /^abrir_(puerta_\d+)$/.exec(c.name); if (!r || !horno.getObjectByName(r[1])) continue;
    const a = mixer.clipAction(c); a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true;
    const nombre = CONFIG.puertas[r[1]] || r[1].replace('_', ' '), b = document.createElement('button'); b.onclick = () => mover(r[1]); $('v-puertas').append(b);
    puertas[r[1]] = { a, abierta: false, nombre, b }; b.textContent = 'Abrir ' + nombre;
  }
  lugar.add(horno); horno.updateMatrixWorld(true); for (const id in puertas) puertas[id].hueco = new THREE.Box3().setFromObject(horno.getObjectByName(id));
  window.hornoListo = true; document.body.classList.remove('sin3d'); document.body.classList.add('listo');
  $('herramientas').hidden = false; $('estado').textContent = 'Arrastra para girar. Toca la puerta para abrirla.';
  encuadrar(); revisarAR();
}, undefined, e => { console.error(e); window.fallo(); });

function mover(id) {
  const p = puertas[id]; if (!p) return; p.abierta = !p.abierta;
  p.a.paused = false; p.a.enabled = true; p.a.timeScale = p.abierta ? 1 : -1.25;
  if (!p.a.isRunning()) p.a.play(); p.b.textContent = (p.abierta ? 'Cerrar ' : 'Abrir ') + p.nombre;
}
const rh = new THREE.Ray(), mh = new THREE.Matrix4(), ph = new THREE.Vector3();
const rayo = new THREE.Raycaster(), pt = new THREE.Vector2();
function apuntar(e, cam) { const r = (enAR ? $('ar') : renderer.domElement).getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); rayo.setFromCamera(pt, cam); }
function tocado(e, cam) { // -> 'puerta_n', 'cuerpo' o null
  if (!horno || !lugar.visible) return null; apuntar(e, cam); const h = rayo.intersectObject(horno, true)[0];
  if (h) for (let o = h.object; o; o = o.parent) { const r = /^(?:puerta|pasador)_(\d+)$/.exec(o.name); if (r) return 'puerta_' + r[1]; }
  // con la puerta abierta, tocar su hueco también la cierra
  lugar.updateMatrixWorld(); rh.copy(rayo.ray).applyMatrix4(mh.copy(lugar.matrixWorld).invert());
  for (const id in puertas) if (puertas[id].abierta && rh.intersectBox(puertas[id].hueco, ph)) return id;
  return h ? 'cuerpo' : null;
}

// ---------- visor 3D ----------
let toque = null;
renderer.domElement.addEventListener('pointerdown', e => { toque = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; });
renderer.domElement.addEventListener('pointerup', e => { if (toque && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 9 && e.timeStamp - toque.t < 450) { const q = tocado(e, camera); if (puertas[q]) mover(q); } toque = null; });
function medirLienzo() { if (renderer.xr.isPresenting) return; const w = $('visor').clientWidth, h = $('visor').clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
function encuadrar() { medirLienzo(); const d = Math.max(1.02 / Math.tan(camera.fov * Math.PI / 360), .74 / (Math.tan(camera.fov * Math.PI / 360) * camera.aspect)); controls.maxDistance = d * 1.6; camera.position.set(-.5, .36, .86).normalize().multiplyScalar(d).add(controls.target); controls.update(); }
new ResizeObserver(medirLienzo).observe($('visor'));

// ---------- realidad aumentada ----------
let turnoF = 0, informe = null, enAR = false, sesion = null, fuente = null, fuentePuntos = null, ancla = null, pideAncla = false, colocado = false, vioAR = false, giro = 0, turno = 0;
const guiaPiso = new THREE.Group(); guiaPiso.visible = false; scene.add(guiaPiso);
{ // huella del horno en tamaño real, con flecha hacia el frente
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .95, toneMapped: false, side: THREE.DoubleSide, depthTest: false }), a = TAM.ancho / 2, f = TAM.fondo / 2, w = .012;
  const r = (x, y, s, o) => { const q = [[x, y], [x, -y], [-x, -y], [-x, y]]; o.moveTo(...q[0]); q.slice(1).forEach(p => o.lineTo(...p)); o.closePath(); return o; };
  const marco = r(a, f, 0, new THREE.Shape()); marco.holes.push(r(a - w, f - w, 0, new THREE.Path()));
  const fl = new THREE.Shape(); fl.moveTo(-.07, -f - .04); fl.lineTo(.07, -f - .04); fl.lineTo(0, -f - .12); fl.closePath();
  const relleno = new THREE.Mesh(new THREE.PlaneGeometry(a * 2, f * 2), new THREE.MeshBasicMaterial({ color: '#0b7dc4', transparent: true, opacity: .28, toneMapped: false, depthTest: false }));
  for (const m of [new THREE.Mesh(new THREE.ShapeGeometry(marco), mat), new THREE.Mesh(new THREE.ShapeGeometry(fl), mat), relleno]) { m.rotation.x = -Math.PI / 2; guiaPiso.add(m); }
}
// El reflejo que estima el celular puede volver dorado el acero. Se conservan los reflejos neutros propios
// y de la cámara solo se usan la cantidad de luz, su dirección y un tono leve.
const luz = new XREstimatedLight(renderer, false), tono = new THREE.Color(), blanco = new THREE.Color('#fff'); let hayLuz = false;
luz.addEventListener('estimationstart', () => { hayLuz = true; }); luz.addEventListener('estimationend', luzPropia);
function luzPropia() { hayLuz = false; scene.environmentIntensity = 1; sol.intensity = .7; sol.color.set('#fff'); sol.position.set(-1.6, 2.4, 2.2); }
function seguirLuz(dt) {
  if (!hayLuz) return; const c = luz.lightProbe.texture.image.data, [R, G, B] = [0, 1, 2].map(n => Math.max(0, THREE.DataUtils.fromHalfFloat(c[n]))), L = (.2126 * R + .7152 * G + .0722 * B) * .282; if (!(L > 0)) return;
  const f = Math.min(1.25, Math.max(.98, .85 + L * .45)), a = Math.min(1, dt * 3), m = Math.max(R, G, B);
  scene.environmentIntensity += (f - scene.environmentIntensity) * a; sol.intensity = .7 * scene.environmentIntensity;
  sol.color.lerp(tono.setRGB(R / m, G / m, B / m).lerp(blanco, .8), a);
  const d = luz.directionalLight.position; if (d.lengthSq() > 0) sol.position.lerp(v0.copy(d).normalize().multiplyScalar(3).setY(Math.max(1.4, d.y * 3)), a);
}

async function revisarAR() {
  let ok = false; try { ok = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'); } catch { /* sin permiso o sin soporte */ }
  $('ver-ar').hidden = !ok;
  $('aviso-ar').textContent = ok ? `Se usa la cámara para ver el piso. El horno aparece con su altura real: ${metros(TAM.alto)}.` : !isSecureContext ? 'La realidad aumentada necesita abrir esta página con HTTPS.' : 'Este equipo no tiene realidad aumentada en el navegador. Puedes girar el horno, acercarlo y abrir sus puertas aquí.';
}
let ocultar = 0;
const FIJO = 'Horno fijo. Camina para acercarte, alejarte o rodearlo.';
const MOVER = 'Arrastra el horno para moverlo. Toca una puerta para abrirla.';
const BUSCAR = 'Mueve el celular despacio de lado a lado, apuntando al piso.';
// Un piso lejano o mal medido deja el horno diminuto aunque su escala sea correcta: se acota la distancia y la altura del celular.
// Nada de esto bloquea: si no hay un piso creíble en unos segundos, se ofrece colocarlo con un piso estimado.
const PISO = { bajoMin: .3, bajoMax: 2.1, cerca: 1.8, lejos: 3.5, estimado: 1.3, respaldo: 4 };
let busca = null, origen = null; // busca: estado de la búsqueda; origen: 'plano', 'puntos' o 'estimado'
const nuevaBusqueda = () => { busca = { desde: performance.now(), bien: 0, y: null, visto: 'nada', bajo: 0 }; origen = null; };
nuevaBusqueda();
const decir = t => { if ($('guia').textContent === t) return; $('guia').textContent = t; $('guia').hidden = false; clearTimeout(ocultar); if (/^(Arrastra|Horno fijo|Escribe|Listo:|Vista libre|Piso detectado)/.test(t)) ocultar = setTimeout(() => { $('guia').hidden = true; }, 6000); };
const camAR = () => { const c = renderer.xr.getCamera(); return c.cameras[0] || c; };

$('ver-ar').onclick = async () => {
  $('ver-ar').disabled = true;
  try {
    $('ar').hidden = false;
    const s = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['anchors', 'light-estimation'], domOverlay: { root: $('ar') } });
    sesion = s; enAR = true; vioAR = true; s.addEventListener('end', finAR);
    controls.enabled = false; lugar.visible = false; colocado = false; turno++; botonesAR(); nuevaBusqueda(); decir(BUSCAR);
    await renderer.xr.setSession(s);
    informe = nuevoInforme(); await abrirFuentes(s);
  } catch (e) {
    console.error(e); if (sesion) { try { await sesion.end(); } catch { finAR(); } } else $('ar').hidden = true;
    $('aviso-ar').textContent = e.name === 'NotAllowedError' ? 'Para ver el horno en tu espacio, permite el uso de la cámara e inténtalo de nuevo.' : 'No se pudo abrir la realidad aumentada. Puedes seguir viendo el horno en 3D aquí.';
  } finally { $('ver-ar').disabled = false; }
};
async function abrirFuentes(s) { // planos y, como ayuda, puntos sueltos (con poca luz o piso brillante aparecen antes)
  if (fuente) return; const mio = ++turnoF, ojo = await s.requestReferenceSpace('viewer');
  const h = await s.requestHitTestSource({ space: ojo }); if (mio !== turnoF || sesion !== s) return h.cancel(); fuente = h;
  try { const p = await s.requestHitTestSource({ space: ojo, entityTypes: ['point'] }); if (mio === turnoF && sesion === s) fuentePuntos = p; else p.cancel(); } catch { /* opcional */ }
}
function cerrarFuentes() { turnoF++; for (const f of [fuente, fuentePuntos]) try { f?.cancel(); } catch { /* ya cerrada */ } fuente = fuentePuntos = null; }
function soltarAncla() { pideAncla = false; try { ancla?.delete(); } catch { /* ya no existe */ } ancla = null; turno++; }
function finAR() {
  if (!sesion) return; dejarVista(); soltarAncla(); cerrarFuentes(); mostrarInforme(); sesion = null; enAR = false; colocado = false; dedos.clear(); gesto = null; giro = 0; sube = 0; ajuste = false; fijo = false; ponerAltura(TAM.alto);
  $('ar').hidden = true; guiaPiso.visible = false; lugar.visible = true; lugar.position.set(0, 0, 0); lugar.rotation.set(0, 0, 0); controls.enabled = true; luzPropia(); actualizarOpinion();
  requestAnimationFrame(() => { camera.fov = 32; encuadrar(); });
}
// ---------- ajustar tamaño y fijar ----------
const metros = m => m.toFixed(2) + ' m', ALTO = { min: .3, max: 3 };
let altura = TAM.alto, ajuste = false, fijo = false, sube = 0;
const esReal = () => Math.abs(altura - TAM.alto) < .0005;
function ponerAltura(h) { // un solo factor para los tres ejes: nunca se deforma
  altura = Math.min(ALTO.max, Math.max(ALTO.min, h)); if (Math.abs(altura - TAM.alto) < .001) altura = TAM.alto;
  const k = altura / TAM.alto; lugar.scale.setScalar(k); guiaPiso.scale.setScalar(k); for (const f of rotulos) f(k); pintarAltura();
}
function pintarAltura() {
  if (document.activeElement !== $('alto')) $('alto').value = altura.toFixed(2); $('altura').textContent = 'Altura: ' + metros(altura);
  $('ajustado').hidden = esReal(); $('real').textContent = 'Altura real: ' + metros(TAM.alto); $('real').hidden = esReal(); $('a-real').disabled = esReal();
}
function leerAltura() { // acepta 1.20, 1,20 o 120 (cm)
  let v = parseFloat($('alto').value.trim().replace(',', '.')); if (v >= 30 && v <= 300) v /= 100;
  const ok = v >= ALTO.min && v <= ALTO.max; $('alto').setAttribute('aria-invalid', !ok); return ok ? Math.round(v * 100) / 100 : null;
}
$('alto').addEventListener('input', () => { const v = leerAltura(); if (v && /[.,]\d\d$|^\d{2,3}$/.test($('alto').value.trim())) ponerAltura(v); });
$('alto').addEventListener('focus', () => $('alto').select());
$('alto').addEventListener('keydown', e => { if (e.key === 'Enter') $('alto').blur(); });
$('alto').addEventListener('blur', () => { const v = leerAltura(); if (v) ponerAltura(v); else { decir(`Escribe una altura entre ${metros(ALTO.min)} y ${metros(ALTO.max)}.`); $('alto').removeAttribute('aria-invalid'); } $('alto').value = altura.toFixed(2); });
$('a-real').onclick = () => ponerAltura(TAM.alto);
$('ajustar').onclick = () => { ajuste = true; botonesAR(); };
$('listo').onclick = () => { ajuste = false; $('alto').blur(); botonesAR(); };
$('fijar').onclick = () => { fijo = true; ajuste = false; gesto = null; cerrarFuentes(); if (informe) informe.fijadoCon = origen || 'a mano'; botonesAR(); decir(origen === 'plano' || !origen ? FIJO : 'Horno fijo, con piso aproximado. Si se desliza al caminar: Desbloquear y Reubicar.'); };
$('desbloquear').onclick = () => { fijo = false; botonesAR(); decir(MOVER); };
function repetir(id, paso, fin) { // un toque = un paso; mantener = repetir
  const b = $(id); let r = 0; const parar = () => { if (!r) return; clearTimeout(r); r = 0; fin?.(); };
  b.addEventListener('pointerdown', e => { if (r) return; if (document.activeElement === $('alto')) $('alto').blur(); try { b.setPointerCapture(e.pointerId); } catch { /* ya se soltó */ } paso(); let n = 0; const otra = () => { paso(); r = setTimeout(otra, ++n > 12 ? 35 : 90); }; r = setTimeout(otra, 420); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, parar);
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); paso(); fin?.(); } });
}
const cm = d => Math.round(altura * 100 + d) / 100;
repetir('mas', () => ponerAltura(cm(1))); repetir('menos', () => ponerAltura(cm(-1)));
const subir = d => () => { sube = 1; origen = null; /* manda la altura elegida a mano */ lugar.position.y += d; };
repetir('subir', subir(.01), () => { sube = 0; fijar(); }); repetir('bajar', subir(-.01), () => { sube = 0; fijar(); });
// Vista libre: con el horno fijo, permite rodearlo, acercarlo y alejarlo sin caminar. Al volver queda donde estaba.
let vista = null; const fondo = new THREE.Mesh(new THREE.SphereGeometry(12, 24, 16), new THREE.MeshBasicMaterial({ color: '#d2d6d7', side: THREE.BackSide, depthWrite: false, toneMapped: false }));
fondo.renderOrder = -10; fondo.visible = false; fondo.frustumCulled = false; scene.add(fondo);
const DIST = { min: 1, max: 7 }, mv = new THREE.Matrix4(), mr = new THREE.Matrix4(), nada3 = new THREE.Vector3();
const zoom = f => { if (vista) vista.d = Math.min(DIST.max, Math.max(DIST.min, vista.d * f)); };
$('ver-vista').onclick = () => {
  const c = ultima ? v0.set(ultima.position.x, ultima.position.y, ultima.position.z) : v0.set(0, 0, 0); const alto = c.y - lugar.position.y - altura / 2, plano = Math.hypot(c.x - lugar.position.x, c.z - lugar.position.z);
  vista = { pos: lugar.position.clone(), yaw: lugar.rotation.y, d: Math.max(3, Math.hypot(alto, plano)), giro: lugar.rotation.y - Math.atan2(c.x - lugar.position.x, c.z - lugar.position.z), alza: Math.min(1.3, Math.max(0, Math.atan2(alto, plano))) };
  fondo.visible = true; gesto = null; botonesAR(); decir('Vista libre: arrastra para rodearlo y pellizca para acercar o alejar.');
};
function dejarVista() { if (!vista) return; lugar.position.copy(vista.pos); lugar.rotation.set(0, vista.yaw, 0); vista = null; fondo.visible = false; gesto = null; }
$('volver').onclick = () => { dejarVista(); botonesAR(); decir(FIJO); };
repetir('acercar', () => zoom(.94)); repetir('alejar', () => zoom(1 / .94));
function ponerVista(tr) { // el horno se coloca frente a la pantalla según el giro, la inclinación y la distancia elegidos
  const o = tr.orientation; v0.set(tr.position.x, tr.position.y, tr.position.z); fondo.position.copy(v0); mv.makeRotationFromQuaternion(q0.set(o.x, o.y, o.z, o.w)).setPosition(v0);
  mv.multiply(mr.makeTranslation(0, -.12 * vista.d * .3, -vista.d)).multiply(mr.makeRotationX(vista.alza)).multiply(mr.makeRotationY(vista.giro)).multiply(mr.makeTranslation(0, -altura / 2, 0));
  mv.decompose(lugar.position, lugar.quaternion, nada3);
}
function botonesAR() {
  const v = { 'fila-girar': colocado && !fijo, 'fila-modos': colocado && !fijo && !ajuste, 'fila-alto': colocado && ajuste, 'fila-subir': colocado && ajuste, 'fila-real': colocado && ajuste, 'fila-fijo': colocado && fijo, desbloquear: !vista, 'fila-vista': !!vista, 'fila-salir': !ajuste && !vista, 'ver-vista': fijo, distancia: !vista, reubicar: !fijo, tamano: colocado, 'fila-aqui': false };
  for (const id in v) $(id).hidden = !v[id]; $('reubicar').disabled = !colocado; pintarAltura();
}
$('salir').onclick = () => sesion?.end();
$('reubicar').onclick = () => { soltarAncla(); colocado = false; lugar.visible = false; nuevaBusqueda(); botonesAR(); decir(BUSCAR); abrirFuentes(sesion).catch(() => {}); };
for (const [id, s] of [['g-izq', 1], ['g-der', -1]]) { const b = $(id); b.addEventListener('pointerdown', e => { giro = s; try { b.setPointerCapture(e.pointerId); } catch { /* el puntero ya se soltó */ } }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { if (giro) { giro = 0; fijar(); } }); b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { lugar.rotation.y += s * .087; fijar(); } }); }

// Los gestos llegan por la capa HTML; se evita el evento duplicado de WebXR.
$('ar').addEventListener('beforexrselect', e => e.preventDefault());
const dedos = new Map(); let gesto = null;
const piso = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), corte = new THREE.Vector3();
const enPiso = e => { apuntar(e, camAR()); const p = rayo.ray.intersectPlane(piso, corte); return p && p.distanceTo(rayo.ray.origin) < 8 ? p : null; };
// Volumen completo del horno (también el hueco entre las patas), para arrastrarlo desde cualquier parte.
const caja = new THREE.Box3(new THREE.Vector3(-TAM.ancho / 2 - .04, 0, -TAM.fondo / 2 - .04), new THREE.Vector3(TAM.ancho / 2 + .04, TAM.alto, TAM.fondo / 2 + .08)), inv = new THREE.Matrix4(), rl = new THREE.Ray(), pc = new THREE.Vector3();
function agarrar(e) { // plano horizontal a la altura tocada: el horno sigue al dedo
  apuntar(e, camAR()); lugar.updateMatrixWorld(); rl.copy(rayo.ray).applyMatrix4(inv.copy(lugar.matrixWorld).invert());
  if (!rl.intersectBox(caja, pc)) return null; lugar.localToWorld(pc);
  piso.constant = -Math.max(lugar.position.y, Math.min(pc.y, rayo.ray.origin.y - .5)); const p = enPiso(e); return p ? lugar.position.clone().sub(p) : null;
}
const separacion = () => { const [a, b] = [...dedos.values()]; return Math.max(20, Math.hypot(b.x - a.x, b.y - a.y)); };
const angulo = () => { const [a, b] = [...dedos.values()]; return Math.atan2(b.y - a.y, b.x - a.x); };
$('ar').addEventListener('pointerdown', e => {
  if (e.target.closest('button,input,label')) return; if (document.activeElement === $('alto')) $('alto').blur(); dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (dedos.size === 1) { gesto = { x: e.clientX, y: e.clientY, q: colocado ? tocado(e, camAR()) : null, tap: true, off: colocado && !fijo ? agarrar(e) : null }; }
  else if (dedos.size === 2 && gesto) { gesto.tap = false; gesto.ang = angulo(); if (vista) gesto.sep = separacion(); }
});
$('ar').addEventListener('pointermove', e => {
  if (!dedos.has(e.pointerId) || !gesto) return; dedos.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (!colocado) return;
  if (vista) {
    if (dedos.size === 2) { const n = separacion(); if (gesto.sep) zoom(gesto.sep / n); gesto.sep = n; gesto.tap = false; return; }
    if (gesto.tap && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 12) { gesto.tap = false; gesto.x = e.clientX; gesto.y = e.clientY; }
    if (!gesto.tap && !gesto.sep) { vista.giro += (e.clientX - gesto.x) * .009; vista.alza = Math.min(1.45, Math.max(-.15, vista.alza + (e.clientY - gesto.y) * .006)); gesto.x = e.clientX; gesto.y = e.clientY; }
    return;
  }
  if (dedos.size === 2) { if (fijo) return; const a = angulo(); let d = a - gesto.ang; d = Math.atan2(Math.sin(d), Math.cos(d)); lugar.rotation.y -= d; gesto.ang = a; gesto.cambio = true; return; }
  if (gesto.tap && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 12) gesto.tap = false;
  if (!gesto.tap && gesto.off && gesto.ang === undefined) { const p = enPiso(e); if (p) { lugar.position.x = p.x + gesto.off.x; lugar.position.z = p.z + gesto.off.z; gesto.cambio = true; } }
});
function soltar(e) {
  if (!dedos.delete(e.pointerId) || dedos.size || !gesto) return; const g = gesto; gesto = null;
  if (g.cambio) return fijar(); if (!g.tap || e.type === 'pointercancel') return;
  if (!colocado) { if (guiaPiso.visible) colocar(); else if (!$('fila-aqui').hidden) $('aqui').click(); } else if (puertas[g.q]) mover(g.q);
}
$('ar').addEventListener('pointerup', soltar); $('ar').addEventListener('pointercancel', soltar);
// Busca un piso creíble: primero planos, luego puntos sueltos.
function buscarPiso(frame, ref, pose) {
  const c = pose.transform.position; let visto = 'no veo superficies';
  for (const [f, tipo] of [[fuente, 'plano'], [colocado || performance.now() - busca.desde > 2500 ? fuentePuntos : null, 'puntos']]) if (f) for (const h of frame.getHitTestResults(f)) {
    const p = h.getPose(ref); if (!p) continue; const o = p.transform.orientation, t = p.transform.position, bajo = c.y - t.y;
    if (tipo === 'plano' && up.set(0, 1, 0).applyQuaternion(q0.set(o.x, o.y, o.z, o.w)).y < .9) { visto = 'veo una pared'; continue; }
    if (bajo < PISO.bajoMin || bajo > PISO.bajoMax) { visto = `celular a ${bajo.toFixed(1)} m`; continue; }
    return { x: t.x, y: t.y, z: t.z, tipo };
  }
  busca.visto = visto; return null;
}
// Pone la huella entre 1.8 y 3.5 m: más cerca, el horno quedaría encima de quien mira; más lejos, se vería diminuto.
const ad = new THREE.Vector3(), ar = new THREE.Vector3();
function ponerGuia(tr, x, y, z) {
  const c = tr.position, o = tr.orientation; q0.set(o.x, o.y, o.z, o.w); ad.set(0, 0, -1).applyQuaternion(q0); ar.set(0, 1, 0).applyQuaternion(q0); ad.add(ar).setY(0); // hacia el borde superior de la pantalla
  let dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz); const n = ad.length();
  if (d < PISO.cerca && n > .1) { dx = ad.x / n; dz = ad.z / n; } else { dx /= d || 1; dz /= d || 1; if (!dx && !dz) dz = -1; }
  const e = Math.min(PISO.lejos, Math.max(PISO.cerca, d)); guiaPiso.position.set(c.x + dx * e, y, c.z + dz * e); guiaPiso.rotation.y = Math.atan2(-dx, -dz); guiaPiso.visible = true;
  v0.copy(guiaPiso.position).project(camAR()); guiaPiso.userData.fuera = Math.abs(v0.x) > .95 || Math.abs(v0.y) > .8 || v0.z > 1;
}
let ultima = null;
$('aqui').onclick = () => { // respaldo: piso estimado, siempre permite ver el horno
  const tr = ultima || { position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }; origen = 'estimado';
  const c = tr.position; q0.copy(tr.orientation); ad.set(0, 0, -1).applyQuaternion(q0); ar.set(0, 1, 0).applyQuaternion(q0); ad.add(ar).setY(0); if (ad.length() < .1) ad.set(0, 0, -1); ad.normalize();
  ponerGuia(tr, c.x + ad.x * 2, c.y - PISO.estimado, c.z + ad.z * 2); colocar();
};
let firmeY = null, firmeT = 0;
// Si se colocó sin plano y luego aparece el piso de verdad, el horno se apoya en él. Nunca con el horno fijo, y nunca
// sobre algo claramente más alto que el piso estimado: sería una mesa o una cama.
function corregirPiso(frame, ref, pose, dt) {
  if (fijo || origen === 'plano' || origen === null || gesto || sube || giro || !fuente) return;
  const p = buscarPiso(frame, ref, pose), sube_ = p ? p.y - lugar.position.y : 0; if (!p || p.tipo !== 'plano' || sube_ > .25 || sube_ < -.6) { firmeT = 0; return; }
  if (firmeY === null || Math.abs(firmeY - p.y) > .04) { firmeY = p.y; firmeT = 0; } if ((firmeT += dt) < .7) return;
  origen = 'plano'; if (Math.abs(sube_) > .015) {
    const c = pose.transform.position, k = Math.min(1.7, Math.max(.6, (p.y - c.y) / (lugar.position.y - c.y || -1))); // por la línea de visión: sigue en el mismo punto de la imagen
    lugar.position.set(c.x + (lugar.position.x - c.x) * k, p.y, c.z + (lugar.position.z - c.z) * k); if (informe) informe.pisoCorregido++; fijar(); decir('Piso detectado: el horno quedó apoyado.');
  }
}
// ---------- informe de prueba (solo con ?diag=1; no se envía a ninguna parte) ----------
const DIAG = new URLSearchParams(location.search).get('diag') === '1';
const nuevoInforme = () => ({ t: 0, cuadros: 0, perdidas: 0, tPerdido: 0, perdido: false, saltos: 0, saltoMax: 0, pisoCorregido: 0, dentro: 0, recorrido: 0, fijadoCon: 'no', ancla: 'no', bajo: 0, c: null, h: null });
function medirCuadro(pose, dtReal) {
  const f = informe; if (!f) return; f.t += dtReal; f.cuadros++; const mal = !pose || pose.emulatedPosition;
  if (mal) { if (!f.perdido) f.perdidas++; f.tPerdido += dtReal; } f.perdido = mal; if (mal) { f.c = f.h = null; return; }
  const c = pose.transform.position; if (f.c) f.recorrido += Math.hypot(c.x - f.c.x, c.y - f.c.y, c.z - f.c.z); f.c = { x: c.x, y: c.y, z: c.z };
  if (!colocado || vista) { f.h = null; return; } f.bajo = c.y - lugar.position.y; if (ancla) f.ancla = 'sí';
  if (fijo) { if (f.h) { const d = f.h.distanceTo(lugar.position); if (d > .03) { f.saltos++; f.saltoMax = Math.max(f.saltoMax, d); } } f.h = lugar.position.clone(); } else f.h = null;
}
function mostrarInforme() {
  const f = informe; informe = null; if (!DIAG || !f || !f.cuadros) return; $('informe').hidden = false;
  $('informe').textContent = ['INFORME DE LA PRUEBA', `Duración: ${f.t.toFixed(0)} s, ${(f.cuadros / f.t).toFixed(0)} cuadros/s`, `Cámara sin referencia: ${f.perdidas} veces, ${f.tPerdido.toFixed(1)} s`, `Saltos con el horno fijo: ${f.saltos} (mayor: ${(f.saltoMax * 100).toFixed(0)} cm)`, `Fijado con piso: ${f.fijadoCon}; ancla: ${f.ancla}`, `Piso corregido: ${f.pisoCorregido}; dentro del horno: ${f.dentro.toFixed(1)} s`, `Celular a ${f.bajo.toFixed(2)} m del piso; caminaste ${f.recorrido.toFixed(1)} m`].join('\n');
}
const pl = new THREE.Vector3();
function estaDentro(c) { lugar.updateMatrixWorld(); return caja.containsPoint(lugar.worldToLocal(pl.set(c.x, c.y, c.z))); }
function colocar() {
  lugar.position.copy(guiaPiso.position); lugar.rotation.set(0, guiaPiso.rotation.y, 0); lugar.visible = true; colocado = true; guiaPiso.visible = false; botonesAR(); fijar();
  firmeY = null; firmeT = 0; v0.copy(lugar.position).setY(lugar.position.y + altura / 2).project(camAR());
  decir(Math.abs(v0.x) > .9 || Math.abs(v0.y) > .9 || v0.z > 1 ? 'Listo: levanta el celular, el horno está frente a ti.' : MOVER);
}
function fijar() { if (colocado && enAR) { soltarAncla(); pideAncla = true; } } // nueva ancla en la posición actual
const q0 = new THREE.Quaternion(), e0 = new THREE.Euler(0, 0, 0, 'YXZ'), up = new THREE.Vector3(), v0 = new THREE.Vector3();
let dentro = false, sinRastreo = 0, cadaTanto = 0, avisado = false;
function cuadroAR(frame, dt) {
  const ref = renderer.xr.getReferenceSpace(); if (!ref) return;
  const pose = frame.getViewerPose(ref); if (pose) ultima = pose.transform; sinRastreo = pose && !pose.emulatedPosition ? 0 : sinRastreo + dt;
  if (sinRastreo > .5 && !avisado) { avisado = true; decir(colocado ? 'La cámara perdió la referencia. Apunta al piso un momento y el horno vuelve a su sitio.' : 'La cámara perdió la referencia. Apunta al piso, con buena luz.'); }
  else if (avisado && !sinRastreo) { avisado = false; decir(colocado ? (fijo ? FIJO : MOVER) : BUSCAR); }
  if (!colocado) {
    guiaPiso.visible = false; let h = pose && buscarPiso(frame, ref, pose);
    if (h) {
      busca.y = busca.y === null || Math.abs(busca.y - h.y) > .15 ? h.y : busca.y + (h.y - busca.y) * Math.min(1, dt * 6); busca.bien += dt;
      if (busca.bien > .5) { origen = h.tipo; ponerGuia(pose.transform, h.x, busca.y, h.z); }
    } else busca.bien = Math.max(0, busca.bien - dt * 2);
    const ayuda = !guiaPiso.visible && performance.now() - busca.desde > PISO.respaldo * 1000; if ($('fila-aqui').hidden === ayuda) $('fila-aqui').hidden = !ayuda;
    if (ayuda && !avisado) decir(`No encuentro bien el piso (${busca.visto}). Toca «Colocar aquí» y acomódalo con Ajustar.`);
    else if (!avisado) decir(guiaPiso.visible ? (guiaPiso.userData.fuera ? 'Toca la pantalla: el horno saldrá un par de pasos frente a ti.' : 'Toca la pantalla para colocar el horno aquí.') : BUSCAR);
    return;
  }
  if (pose && (cadaTanto -= dt) < 0) { cadaTanto = .25; const c = pose.transform.position; $('distancia').textContent = 'A ' + Math.hypot(c.x - lugar.position.x, c.z - lugar.position.z).toFixed(1) + ' m de ti'; }
  seguirLuz(dt);
  if (pose && !vista) { const d = estaDentro(pose.transform.position); if (d && informe) informe.dentro += dt; if (d && !dentro) decir('Estás dentro del horno: por eso no se ve. Da un paso atrás.'); else if (!d && dentro && !avisado) decir(fijo ? FIJO : MOVER); dentro = d; }
  if (vista) { if (pose) ponerVista(pose.transform); return; }
  if (pose) corregirPiso(frame, ref, pose, dt);
  if (giro) lugar.rotation.y += giro * dt * .7;
  if (pideAncla && !giro && !gesto && !sube) {
    pideAncla = false;
    if (frame.createAnchor) { const mia = turno, r = q0.setFromEuler(lugar.rotation); try { frame.createAnchor(new XRRigidTransform({ x: lugar.position.x, y: lugar.position.y, z: lugar.position.z }, { x: r.x, y: r.y, z: r.z, w: r.w }), ref).then(a => { if (mia === turno && enAR) ancla = a; else a.delete(); }, () => {}); } catch { /* sin anclas: queda fijo en el espacio local */ } }
  }
  if (ancla && !giro && !sube && !gesto?.cambio && (!frame.trackedAnchors || frame.trackedAnchors.has(ancla))) {
    const p = frame.getPose(ancla.anchorSpace, ref);
    if (p) { const o = p.transform.orientation; v0.copy(p.transform.position); lugar.position.copy(v0); e0.setFromQuaternion(q0.set(o.x, o.y, o.z, o.w)); lugar.rotation.set(0, e0.y, 0); } // siempre derecho
  }
}

// ---------- opinión ----------
function actualizarOpinion() {
  const n = String(CONFIG.whatsapp || '').replace(/\D/g, ''), ok = n.length >= 10; $('aviso-wa').hidden = ok; const donde = vioAR ? 'en mi espacio' : 'en 3D';
  if (vioAR) $('pregunta').textContent = '¿Qué te pareció el horno en tu espacio?';
  for (const [id, t] of [['si', `Hola, vi el ${CONFIG.nombre} ${donde} y me gustó.`], ['no', `Hola, vi el ${CONFIG.nombre} ${donde} y no me gustó porque: `]]) { const a = $(id); if (ok) { a.href = `https://wa.me/${n}?text=${encodeURIComponent(t)}`; a.removeAttribute('aria-disabled'); } else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); } }
}
actualizarOpinion();

renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); window.hornoListo = false; document.body.classList.remove('listo'); window.fallo('El celular se quedó sin memoria gráfica. Recarga la página para ver el 3D.'); });
let antes = 0;
renderer.setAnimationLoop((t, frame) => {
  const dtReal = Math.min(1, (t - antes) / 1000 || 0), dt = Math.min(.05, dtReal); antes = t; mixer?.update(dt);
  if (frame && enAR) { cuadroAR(frame, dt); medirCuadro(renderer.xr.getReferenceSpace() ? frame.getViewerPose(renderer.xr.getReferenceSpace()) : null, dtReal); } else controls.update();
  renderer.render(scene, camera);
});
