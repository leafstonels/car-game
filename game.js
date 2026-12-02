/* Road Rumble — third-person 3D driving with Firebase Realtime Database relay. */
const canvas = document.querySelector('#game');
const lobby = document.querySelector('#lobby');
const panel = document.querySelector('#game-panel');
const statusEl = document.querySelector('#lobby-status');
const connectedEl = document.querySelector('#connection-status');
const roomText = document.querySelector('#room-display strong');
const firebaseInput = document.querySelector('#firebase-url');
const keys = {};
const blankInput = () => ({ up:false, down:false, left:false, right:false });
let role, room, databaseUrl = '', remoteInput = blankInput(), lastTime = performance.now();
let lastStateSent = 0, lastInputSent = 0, pollTimer;
let state = { cars:[makeCar(-15,0,0,'#38a6d8'), makeCar(15,0,Math.PI,'#fa5959')] };
function makeCar(x,z,a,color) { return {x,z,a,color,speed:0}; }

// ---- 3D scene ----
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9bdcff');
scene.fog = new THREE.Fog('#9bdcff',35,105);
const camera = new THREE.PerspectiveCamera(64,1100/620,.1,180);
const cameraTarget = new THREE.Vector3();
const renderer = new THREE.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.setSize(1100,620,false); renderer.shadowMap.enabled = true;
scene.add(new THREE.HemisphereLight('#f1fbff','#46602d',2.7));
const sun = new THREE.DirectionalLight('#fff3ce',2.5); sun.position.set(25,35,16); sun.castShadow = true; scene.add(sun);
function worldMesh(shape,color,x=0,y=0,z=0) { const m=new THREE.Mesh(shape,new THREE.MeshStandardMaterial({color,roughness:.78})); m.position.set(x,y,z); m.castShadow=m.receiveShadow=true; scene.add(m); return m; }
const grass=worldMesh(new THREE.PlaneGeometry(140,100),'#72ae55'); grass.rotation.x=-Math.PI/2;
const road=worldMesh(new THREE.PlaneGeometry(78,48),'#303840',0,.02,0); road.rotation.x=-Math.PI/2;
for(let z=-20;z<=20;z+=8) worldMesh(new THREE.BoxGeometry(.28,.05,4),'#ffd84f',0,.05,z);
[[-35,-20],[35,-20],[-35,20],[35,20]].forEach(([x,z])=>worldMesh(new THREE.ConeGeometry(.75,2.5,16),'#ff7748',x,1.25,z));
function buildCar(car) {
  const group=new THREE.Group();
  const body=new THREE.Mesh(new THREE.BoxGeometry(3.1,.72,5.2),new THREE.MeshStandardMaterial({color:car.color,metalness:.25,roughness:.3})); body.position.y=.75; body.castShadow=true; group.add(body);
  const cabin=new THREE.Mesh(new THREE.BoxGeometry(2.45,.72,2.25),new THREE.MeshStandardMaterial({color:'#c9efff',roughness:.1,metalness:.15})); cabin.position.set(0,1.37,-.25); cabin.castShadow=true; group.add(cabin);
  [[-1.6,-1.55],[1.6,-1.55],[-1.6,1.55],[1.6,1.55]].forEach(([x,z])=>{const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.55,.55,.4,12),new THREE.MeshStandardMaterial({color:'#101419',roughness:.85}));wheel.rotation.z=Math.PI/2;wheel.position.set(x,.55,z);wheel.castShadow=true;group.add(wheel);});
  scene.add(group); return group;
}
const carModels=state.cars.map(buildCar);

// ---- Network relay (Firebase REST) ----
function cleanCode(value) { return value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6); }
function normalizeUrl(value) { return value.trim().replace(/\/$/,''); }
function gamePath(part='') { return `road-rumble/${room}${part ? `/${part}` : ''}`; }
async function db(part='', method='GET', data) {
  const response=await fetch(`${databaseUrl}/${gamePath(part)}.json`, {method, headers:{'Content-Type':'application/json'}, body:data===undefined ? undefined : JSON.stringify(data)});
  if(!response.ok) throw new Error(`Database returned ${response.status}`);
  return method==='GET' ? response.json() : null;
}
function databaseReady() {
  databaseUrl=normalizeUrl(firebaseInput.value);
  if(!/^https:\/\/.+\.(firebaseio\.com|firebasedatabase\.app)$/.test(databaseUrl)) { statusEl.textContent='Enter your Firebase Realtime Database URL first.'; return false; }
  localStorage.setItem('road-rumble-database-url',databaseUrl); return true;
}
firebaseInput.value=localStorage.getItem('road-rumble-database-url') || '';
function randomRoom() { return Math.random().toString(36).slice(2,8).toUpperCase(); }
function showGame() { lobby.classList.add('hidden'); panel.classList.remove('hidden'); roomText.textContent=room; document.querySelector('#control-hint').textContent=role===1?'WASD to drive':'Arrow keys to drive'; fitRenderer(); }
function reportNetworkError() { connectedEl.textContent='Network error — confirm the database URL and Firebase rules.'; }

async function hostGame() {
  if(!databaseReady()) return;
  room=randomRoom(); statusEl.textContent='Opening your online room…';
  try {
    await db('', 'PUT', {state, input:blankInput(), hostAt:Date.now()});
    showGame(); connectedEl.textContent='Room online — waiting for Player 2…';
    pollTimer=setInterval(async()=>{try { remoteInput=await db('input') || blankInput(); } catch { reportNetworkError(); }},70);
  } catch { statusEl.textContent='Could not reach Firebase. Check the URL and database rules.'; }
}
async function joinGame() {
  if(!databaseReady()) return;
  room=cleanCode(document.querySelector('#room-code').value);
  if(room.length<4) { statusEl.textContent='Enter Player 1’s room code.'; return; }
  statusEl.textContent='Joining online room…';
  try {
    const existing=await db();
    if(!existing?.state) throw new Error('Room missing');
    state=existing.state; showGame(); connectedEl.textContent='Connected to Player 1';
    pollTimer=setInterval(async()=>{try { const next=await db('state'); if(next) state=next; } catch { reportNetworkError(); }},50);
  } catch { statusEl.textContent='Room not found. Check the code, URL, and make sure Player 1 is waiting.'; }
}

// ---- Lobby and controls ----
document.querySelectorAll('.role-button').forEach(button=>button.addEventListener('click',()=>{
  role=Number(button.dataset.role);
  if(role===1) hostGame();
  else { document.querySelector('#join-form').classList.remove('hidden'); statusEl.textContent='Enter the shared Firebase URL and Player 1’s room code.'; }
}));
document.querySelector('#room-code').addEventListener('input',event=>event.target.value=cleanCode(event.target.value));
document.querySelector('#join-button').addEventListener('click',joinGame);
document.querySelector('#room-code').addEventListener('keydown',event=>{if(event.key==='Enter')joinGame();});
document.querySelector('#fullscreen-button').addEventListener('click',async()=>{try { if(document.fullscreenElement) await document.exitFullscreen(); else await panel.requestFullscreen(); } catch {} });
window.addEventListener('keydown',event=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(event.key)){event.preventDefault();keys[event.key]=true;}});
window.addEventListener('keyup',event=>keys[event.key]=false);
document.addEventListener('fullscreenchange',fitRenderer);
function playerInput(player) { const map=player===1?{up:'w',down:'s',left:'a',right:'d'}:{up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'}; return Object.fromEntries(Object.entries(map).map(([action,key])=>[action,!!keys[key]])); }

// ---- Game simulation and third-person camera ----
function drive(car,input,dt) {
  car.speed+=(input.up?20:input.down?-15:0)*dt; car.speed*=Math.pow(.14,dt); car.speed=Math.max(-8,Math.min(25,car.speed));
  if(Math.abs(car.speed)>.25) car.a+=(input.left?-1:input.right?1:0)*2.4*dt*Math.sign(car.speed);
  car.x+=Math.sin(car.a)*car.speed*dt; car.z+=Math.cos(car.a)*car.speed*dt;
  car.x=Math.max(-36,Math.min(36,car.x)); car.z=Math.max(-21,Math.min(21,car.z));
}
function crash(a,b) { const x=b.x-a.x,z=b.z-a.z,d=Math.hypot(x,z); if(d&&d<4.2) { const p=(4.2-d)/2;a.x-=x/d*p;a.z-=z/d*p;b.x+=x/d*p;b.z+=z/d*p;[a.speed,b.speed]=[b.speed*.62,a.speed*.62]; } }
function followCar(car) {
  const forwardX=Math.sin(car.a), forwardZ=Math.cos(car.a);
  const desired=new THREE.Vector3(car.x-forwardX*11,6.7,car.z-forwardZ*11);
  camera.position.lerp(desired,.09);
  cameraTarget.set(car.x+forwardX*7,1.25,car.z+forwardZ*7); camera.lookAt(cameraTarget);
}
async function sendState() { try { await db('state','PUT',state); } catch { reportNetworkError(); } }
async function sendInput(input) { try { await db('input','PUT',input); } catch { reportNetworkError(); } }
function fitRenderer() { const box=canvas.getBoundingClientRect(); if(box.width&&box.height){camera.aspect=box.width/box.height;camera.updateProjectionMatrix();renderer.setSize(box.width,box.height,false);} }
function loop(now) {
  const dt=Math.min(.04,(now-lastTime)/1000); lastTime=now;
  if(role===1) { drive(state.cars[0],playerInput(1),dt); drive(state.cars[1],remoteInput,dt); crash(...state.cars); if(now-lastStateSent>33){lastStateSent=now;sendState();} }
  if(role===2&&now-lastInputSent>45){lastInputSent=now;sendInput(playerInput(2));}
  state.cars.forEach((car,index)=>{carModels[index].position.set(car.x,0,car.z);carModels[index].rotation.y=car.a;});
  const viewed=state.cars[role===2?1:0]; followCar(viewed);
  document.querySelector('#p1-speed').textContent=Math.round(Math.abs(state.cars[0].speed)*10); document.querySelector('#p2-speed').textContent=Math.round(Math.abs(state.cars[1].speed)*10);
  renderer.render(scene,camera); requestAnimationFrame(loop);
}
window.addEventListener('resize',fitRenderer); requestAnimationFrame(loop);
