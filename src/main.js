import './style.css';
import { MorningSimulation } from './simulation.js';
import { KitchenScene } from './scene.js';
import { CanvasKitchenScene } from './fallback-scene.js';
import { createAudioEngine } from './audio.js';
import { createStudioBridge, createRecorder } from './studio.js';
import { drawHUD, formatTime, endingLayout } from './hud.js';
import { gameAriaLabel, hostedNotice } from './game-copy.js';
import { fitCanvasToBox } from './viewport.js';
import { canRestartFromUI } from './shift-controls.js';
import { SHIFT_MONITOR_FIELDS, createShiftStatusControls, shiftMonitor } from './shift-monitor.js';

const icons={
  sun:'<path d="M5 15a7 7 0 0 1 14 0M3 18h18M6 21h12M12 2v3M4.5 5.5l2 2M19.5 5.5l-2 2M1 12h3M20 12h3"/>',
  play:'<path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  volume:'<path d="m11 4-5 4H3v8h3l5 4V4ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>',
  mute:'<path d="m11 4-5 4H3v8h3l5 4V4ZM16 9l5 6M21 9l-5 6"/>',
  settings:'<path d="M4 7h6M15 7h5M4 17h11M20 17h0"/><circle cx="12" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  reset:'<path d="M4 5v5h5M4 10a8 8 0 1 1 1 8"/>',
  camera:'<rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 9 5-3v12l-5-3"/>',
  full:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  heart:'<path d="M12 20 4 12C-2 6 7 0 12 7c5-7 14-1 8 5Z"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17h0"/>',
  leaf:'<path d="M5 20c2-8 6-12 13-15M7 17C0 8 9 2 21 3c0 10-5 17-14 14Z"/>',
  egg:'<path d="M4 11c-5-6 6-10 9-6 9-2 11 8 7 10 0 8-12 7-13 3-5 0-6-4-3-7Z"/><circle cx="12" cy="11" r="4"/>',
  cheese:'<path d="m3 9 9-6 9 6-9 6-9-6ZM3 9v8l9 5 9-6V9M12 15v7"/><path d="m6 12 3 2M15 17l3-2"/>',
  tomato:'<path d="M10 6C1 2-1 19 10 21c13 2 15-20 4-15M12 8V2M8 3l4 5 5-5M5 11c0 3 1 5 3 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  download:'<path d="M12 3v12M7 10l5 5 5-5M4 16v4h16v-4"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
};
const svg=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.sun}</svg>`;
const app=document.querySelector('#app');
app.innerHTML=`
  <header class="topbar">
    <a class="brand" href="#" aria-label="Morning Counter หน้าหลัก"><span class="brand-mark">${svg('sun')}</span><span class="brand-wordmark">Morning Counter</span></a>
    <div class="topbar-center">A little breakfast. A slower morning.</div>
    <div class="top-actions"><button class="quiet-button" id="sound-button" aria-label="เปิดเสียง ASMR">${svg('volume')}<span class="sound-label">เปิดเสียง</span><span class="sound-light"></span></button><button class="quiet-button settings-toggle" id="settings-button" aria-label="เปิดการตั้งค่า" aria-expanded="false" aria-controls="creator-panel">${svg('settings')}</button></div>
  </header>
  <main class="workspace">
    <section class="intro" aria-label="เกี่ยวกับเกม">
      <p class="eyebrow">${svg('sun')} THE BREAKFAST CLUB</p>
      <h1>Small rituals.<br><em>Good mornings.</em></h1>
      <p class="intro-copy">กลิ่นขนมปัง เสียงเนยบนกระทะ<br>และเช้าที่ค่อย ๆ เป็นไป<br>ให้เชฟดูแลทุกจาน แล้วพักอยู่ตรงนี้ด้วยกัน</p>
      <div class="intro-rule"></div>
      <div class="menu-heading">ON THE MENU TODAY</div>
      <div class="menu-list">
        <div class="menu-item current" data-menu="egg"><span class="dish-icon">${svg('egg')}</span><div><strong>Sunny-side toast</strong><small>ไข่ดาวบนซาวร์โด · กรอบนอก นุ่มใน</small></div></div>
        <div class="menu-item" data-menu="cheese"><span class="dish-icon">${svg('cheese')}</span><div><strong>Golden grilled cheese</strong><small>แซนด์วิชชีสย่าง · อุ่นกำลังดี</small></div></div>
        <div class="menu-item" data-menu="tomato"><span class="dish-icon">${svg('tomato')}</span><div><strong>Tomato & basil</strong><small>มะเขือเทศโหระพา · สดจากสวน</small></div></div>
      </div>
      <div class="intro-note">${svg('leaf')} ไม่ต้องกดทำอาหาร แค่เริ่มแล้วเพลิดเพลิน</div>
    </section>
    <section class="stage-column" aria-label="Morning Counter game">
      <div class="stage" id="stage">
        <canvas id="game-canvas" width="720" height="1280" aria-label="Morning Counter. An autonomous breakfast café. Start a shift to begin." role="img"></canvas>
        <div class="stage-loader" id="loader" role="status"><span class="loading-brand">Morning Counter</span><div class="loading-bar"></div><p id="loading-message">Setting the counter for a new morning…</p></div>
        <div class="record-badge hidden" id="record-badge"><span></span> REC</div>
        <button class="stage-fullscreen" id="fullscreen-button" aria-label="View full screen">${svg('full')}</button>
        <button class="next-day" id="next-day-button" hidden disabled>Next day</button>
      </div>
      <section class="shift-monitor" id="shift-monitor" aria-labelledby="shift-monitor-heading" tabindex="0">
        <div class="shift-monitor-heading"><h2 id="shift-monitor-heading">กำลังเกิดอะไรขึ้น</h2><span>ข้อมูลนอกคลิป</span></div>
        <dl>${SHIFT_MONITOR_FIELDS.map(({id,label})=>`<div><dt>${label}</dt><dd id="monitor-${id}">กำลังเตรียมร้าน</dd></div>`).join('')}</dl>
      </section>
      <div class="stage-caption"><span></span> YOUR LITTLE WINDOW INTO A SLOWER MORNING</div>
    </section>
    <aside class="creator-panel" id="creator-panel" aria-label="ตั้งค่ากะเช้า">
      <h2 class="panel-title">MAKE YOURSELF AT HOME ${svg('settings')}<button class="panel-close" id="close-settings" aria-label="ปิดการตั้งค่า">${svg('close')}</button></h2>
      <section class="panel-section first"><div class="field-header"><span>มุมของเช้านี้</span><small>CANVAS</small></div>
        <div class="segmented" aria-label="สัดส่วนภาพ"><button data-ratio="9:16" aria-pressed="true"><span class="ratio-glyph"></span>9:16</button><button data-ratio="16:9" aria-pressed="false"><span class="ratio-glyph wide"></span>16:9</button><button data-ratio="1:1" aria-pressed="false"><span class="ratio-glyph square"></span>1:1</button></div>
        <div class="field-row"><div class="field"><label for="seed">กะที่ · Seed</label><input id="seed" type="number" min="1" max="999999" step="1" value="29" inputmode="numeric"></div><div class="field"><label for="speed">จังหวะเวลา</label><select id="speed"><option value="0.5">0.5× ละเมียด</option><option value="1" selected>1× ธรรมชาติ</option><option value="2">2× คล่องตัว</option><option value="4">4× เร่งกะ</option></select></div></div>
        <div class="field-row"><div class="field"><label for="difficulty">บรรยากาศร้าน</label><select id="difficulty"><option value="calm">เช้าสบาย ๆ</option><option value="standard" selected>เช้าปกติ</option><option value="rush">ช่วงเร่งรีบ</option></select></div><div class="field"><label for="quality">รายละเอียดภาพ</label><select id="quality"><option value="auto">สมดุล</option><option value="high">คมชัด</option><option value="low">ประหยัด</option></select></div></div>
      </section>
      <section class="panel-section"><div class="field-header"><span>เสียงของร้าน</span><small>ASMR · NO MUSIC</small></div><div class="volume-line">${svg('volume')}<input id="volume" type="range" min="0" max="100" value="65" aria-label="ระดับเสียง ASMR"><output id="volume-value" for="volume">65%</output></div><p class="sound-description" id="sound-status">เสียงทอด กระดาษ และจาน · ลองฟังผ่านหูฟัง</p></section>
      <section class="panel-section"><div class="shift-stats"><span class="stat-label">ความสุขที่เสิร์ฟไป</span><strong><b id="score">0</b> <span>/ 300</span></strong></div><div class="goal-track"><div class="goal-fill" id="goal-fill"></div></div><div class="goal-sub"><span id="delivered">0 จาก 3 จาน</span><span>เป้าหมาย 240 คะแนน</span></div></section>
      <div class="panel-actions"><button class="action-primary" id="play-button" disabled>${svg('play')}<span>เริ่มกะเช้า</span></button><button class="action-secondary" id="record-button" disabled><span class="record-dot"></span><span>บันทึกกะเช้านี้</span></button><a id="download-recording" class="download-ready hidden" download>ดาวน์โหลดคลิปของเช้านี้</a><button id="preview-recording" class="action-secondary hidden">${svg('play')} ดูและฟังคลิปที่บันทึก</button><div class="bottom-controls"><button id="restart-button" disabled>${svg('reset')} เริ่มใหม่</button><button id="help-button">${svg('help')} วิธีเล่น</button><button id="audit-button" title="ดาวน์โหลดบันทึกกะ">${svg('download')} บันทึกผล</button></div><div class="now-doing" id="now-doing" role="status" aria-live="polite">กำลังเตรียมร้าน</div></div>
    </aside>
  </main>
  <div class="mobile-dock"><button class="action-primary" id="mobile-play" disabled>${svg('play')}<span>เริ่มกะเช้า</span></button><span class="mobile-time" id="mobile-time">00:00</span><button class="mobile-record" id="mobile-record" disabled aria-label="บันทึกคลิป">${svg('camera')}</button></div>
  <footer class="footer"><div class="footer-left">${svg('heart')} A small world by SimVerse Studio</div><div class="footer-right"><span id="offline-status">ทุกอย่างพร้อมอยู่ในร้านนี้</span><a href="https://github.com/tanawutmalirum29-ux/Morning-Counter" target="_blank" rel="noopener noreferrer">Morning Counter · v2.5.1</a></div></footer>
  <div class="mobile-backdrop" id="settings-backdrop"></div>
  <audio id="live-audio" playsinline hidden></audio>
  <button class="hosted-unlock" id="hosted-unlock">${svg('volume')}<span>Tap to enable sound</span></button>
  <dialog class="modal" id="help-dialog"><h2>A slower kind of play.</h2><p>เริ่มกะครั้งเดียว แล้วดูเชฟทำอาหาร ลูกค้ารับออเดอร์ และพนักงานเสิร์ฟจนจบกะ ทั้งหมดทำงานเอง</p><ol><li>แตะ <strong>เริ่มกะเช้า</strong> เพื่อเปิดเสียงและเริ่มร้าน</li><li>เชฟทำ 3 เมนู เป้าหมายคือ <strong>240 จาก 300 คะแนน</strong> คุณพักหรือเร่งเวลาได้ทุกเมื่อ</li><li>เลือกกรอบภาพแนวตั้ง แนวนอน หรือจัตุรัส แล้วแตะ <strong>บันทึกกะเช้านี้</strong> ได้ตั้งแต่ต้นหรือกลางกะ</li><li>ตอนจบเกมจะค้างยอด 3 วินาที แล้วหยุดอัดให้อัตโนมัติ ดาวน์โหลดคลิปจากปุ่มที่ปรากฏได้เลย</li></ol><p>ช่วงเร่งรีบมีโอกาสส่งไม่ทัน คะแนนความสุกมาจากเวลาบนเตาจริงภายในเกม เปลี่ยน Seed เพื่อเริ่มเช้าที่ต่างออกไป</p><p>เสียงเป็น Foley สังเคราะห์ที่ผูกกับจังหวะสัมผัส ไม่มีเพลงประกอบ คลิปเป็น MP4 หรือ WebM ตามที่เบราว์เซอร์รองรับ</p><button class="action-primary close-modal">เข้าใจแล้ว มาเริ่มกัน</button></dialog>
  <dialog class="modal" id="record-dialog"><h2>Keep this morning.</h2><p>เลือกช่วงที่อยากเก็บไว้ ภาพอาหาร เวลา คะแนน และเสียงจะอยู่ในคลิป ส่วนแผงตั้งค่าจะอยู่นอกภาพ</p><p><label><input id="record-silent" type="checkbox"> บันทึกเฉพาะภาพ โดยไม่มีเสียง</label></p><button class="action-primary" id="record-current">${svg('camera')} บันทึกต่อจากตอนนี้</button><button class="action-secondary" id="record-new">${svg('reset')} บันทึกกะใหม่ตั้งแต่ต้น</button><button class="action-secondary close-modal">ไว้ก่อน</button></dialog>
  <dialog class="modal" id="playback-dialog"><h2>Morning, replayed.</h2><p>ลองดูภาพและฟังเสียงจากไฟล์คลิปจริงก่อนดาวน์โหลด</p><video id="recording-playback" controls playsinline preload="metadata" style="display:block;width:100%;max-height:65vh;border-radius:10px;background:#182b20"></video><button class="action-primary close-modal">กลับเข้าร้าน</button></dialog>
  <div class="notice hidden" id="notice" role="status" aria-live="polite"></div>
`;

const $=id=>document.getElementById(id);
const canvas=$('game-canvas'),ctx=canvas.getContext('2d',{alpha:false});
const defaults={seed:29,difficulty:'standard',ratio:'9:16',quality:'auto',speed:1,volume:65};
let settings={...defaults};
try{const saved=JSON.parse(localStorage.getItem('morning-counter-settings')||'null');if(saved)settings={...settings,...saved};}catch{}
settings.seed=Math.max(1,Math.min(999999,Math.floor(Number(settings.seed)||29)));
if(!['calm','standard','rush'].includes(settings.difficulty))settings.difficulty='standard';
if(!['9:16','16:9','1:1'].includes(settings.ratio))settings.ratio='9:16';
if(!['auto','high','low'].includes(settings.quality))settings.quality='auto';
if(![.5,1,2,4].includes(Number(settings.speed)))settings.speed=1;else settings.speed=Number(settings.speed);
settings.volume=Math.max(0,Math.min(100,Number(settings.volume)||0));
for(const key of ['seed','difficulty','speed','quality','volume'])$(key).value=settings[key];
$('volume-value').textContent=`${settings.volume}%`;
let ready=false,scene=null,studio=null,recorder=null,audio=null,hosted=false,noticeTimer=null,closingRealAt=null,autostopped=false,lastFrame=performance.now(),lastUITime=-1,lastUIPhase='',preparing=false,previousVolume=settings.volume||65,assetError=null;
let recordingAttempt=0,closingHeldSeconds=0,lastClosingFrame=null,renderFallback=false;
let fpsTime=0,fpsFrames=0,currentFPS=0,capturedOutput=null;
let stageDisplay={width:canvas.width,height:canvas.height,ending:endingLayout(canvas.width,canvas.height)};
const persist=()=>{try{localStorage.setItem('morning-counter-settings',JSON.stringify(settings));}catch{}};
function notify(message){$('notice').textContent=hosted?hostedNotice(message):message;$('notice').classList.remove('hidden');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').classList.add('hidden'),5500);}

const simulation=new MorningSimulation({seed:settings.seed,difficulty:settings.difficulty},event=>{
  audio?.event(event.type,event.detail);
  if(event.type==='shift_closing'){closingRealAt=performance.now();closingHeldSeconds=0;lastClosingFrame=null;}
});

function audioStatus(status){
  $('hosted-unlock').classList.toggle('hidden',!status.needsGesture);
  $('sound-status').textContent=!status.available?'ระบบเสียงไม่พร้อมในเบราว์เซอร์นี้':status.needsGesture?'แตะเปิดเสียงก่อนเริ่มกะหรือบันทึกคลิป':'เสียงทอด กระดาษ และจาน · ลองฟังผ่านหูฟัง';
  const muted=settings.volume===0;
  $('sound-button').innerHTML=`${svg(muted?'mute':'volume')}<span class="sound-label">${status.needsGesture?'เปิดเสียง':muted?'ปิดเสียงอยู่':'เสียงของร้าน'}</span><span class="sound-light"></span>`;
  $('sound-button').setAttribute('aria-label',status.needsGesture?'เปิดเสียง ASMR':muted?'เปิดเสียง ASMR':'ปิดเสียง ASMR');
}

function applyDimensions(){
  document.body.dataset.ratio=settings.ratio;
  document.querySelectorAll('button[data-ratio]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ratio===settings.ratio)));
  const dimensions=settings.ratio==='16:9'?[1280,720]:settings.ratio==='1:1'?[900,900]:[720,1280];
  if(canvas.width!==dimensions[0]||canvas.height!==dimensions[1]){canvas.width=dimensions[0];canvas.height=dimensions[1];}
  scene?.resize(canvas.width,canvas.height,settings.quality);
  fitStage();
}
function updateViewportSize(){
  const height=Math.max(1,Math.floor(window.visualViewport?.height||window.innerHeight));
  const value=`${height}px`;
  if(document.documentElement.style.getPropertyValue('--viewport-height')!==value)document.documentElement.style.setProperty('--viewport-height',value);
}
function fitStage(){
  const column=document.querySelector('.stage-column'),stage=$('stage');if(!column||!stage)return;
  if(document.fullscreenElement===stage){
    const bounds=stage.getBoundingClientRect(),fitted=fitCanvasToBox(bounds.width,bounds.height,canvas.width/canvas.height);
    cacheEndingLayout(fitted.width,fitted.height,(bounds.width-fitted.width)/2,(bounds.height-fitted.height)/2);return;
  }
  const style=getComputedStyle(column);
  const info=[document.querySelector('.stage-caption'),$('shift-monitor')].filter(element=>element&&getComputedStyle(element).display!=='none');
  const infoHeight=info.reduce((height,element)=>height+element.getBoundingClientRect().height,0);
  const gap=info.length*(parseFloat(style.rowGap)||0);
  const bounds=column.getBoundingClientRect();
  const width=Math.max(0,bounds.width-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0));
  const height=Math.max(0,bounds.height-infoHeight-gap-(parseFloat(style.paddingTop)||0)-(parseFloat(style.paddingBottom)||0));
  const fitted=fitCanvasToBox(width,height,canvas.width/canvas.height);
  if(stage.style.width!==`${fitted.width}px`)stage.style.width=`${fitted.width}px`;
  if(stage.style.height!==`${fitted.height}px`)stage.style.height=`${fitted.height}px`;
  cacheEndingLayout(fitted.width,fitted.height);
}
function cacheEndingLayout(width,height,left=0,top=0){
  if(width<=0||height<=0)return;
  const ending=endingLayout(canvas.width,canvas.height,{displayWidth:width,displayHeight:height});
  stageDisplay={width,height,ending};
  const button=$('next-day-button'),scale=ending.displayScale,buttonWidth=ending.button.width*scale;
  button.style.left=`${left+ending.offsetX+ending.button.x*scale}px`;
  button.style.top=`${top+ending.offsetY+ending.button.y*scale}px`;
  button.style.width=`${buttonWidth}px`;button.style.height=`${ending.button.height*scale}px`;
  button.style.setProperty('--next-day-padding',buttonWidth<140?'6px':'18px');
  button.style.setProperty('--next-day-gap',buttonWidth<140?'6px':'18px');
  button.style.setProperty('--next-day-font-size',`${Math.min(14,Math.max(10,buttonWidth*14/96))}px`);
}
let fitRequest=0;
function requestStageFit(){
  if(fitRequest)return;
  fitRequest=requestAnimationFrame(()=>{fitRequest=0;updateViewportSize();fitStage();});
}
updateViewportSize();
const stageObserver=new ResizeObserver(requestStageFit);stageObserver.observe(document.querySelector('.stage-column'));
stageObserver.observe($('shift-monitor'));
window.addEventListener('resize',requestStageFit,{passive:true});
window.visualViewport?.addEventListener('resize',requestStageFit,{passive:true});
document.addEventListener('fullscreenchange',requestStageFit);

function uiRestartAllowed(){return canRestartFromUI({ready,preparing,recordingBusy:!!recorder?.busy,capturePending:!!studio?.capturePending,status:simulation.state.status,closingHeldSeconds});}
function restartFromUI(overrides={}){if(!uiRestartAllowed())return false;prepareRestart(overrides);return true;}
function lockCreator(){const locked=!uiRestartAllowed();document.querySelectorAll('[data-ratio],#seed,#difficulty,#quality,#restart-button').forEach(el=>el.disabled=locked);$('speed').disabled=locked;}
function syncNextDayUI(){
  const complete=simulation.state.status==='complete',button=$('next-day-button');
  button.hidden=!complete;
  button.disabled=!complete||!uiRestartAllowed();
  button.setAttribute('aria-label',`Next day: start day ${(simulation.state.day||1)+1}`);
  if(complete)for(const id of ['play-button','mobile-play'])$(id).disabled=!uiRestartAllowed();
}
function syncRecordingUI(){
  const state=recorder?.state||'idle',active=recorder?.active||false;
  $('record-badge').classList.toggle('hidden',!active);
  const label=preparing||state==='preparing'?'ยกเลิกการเตรียมอัด':state==='finalizing'?'กำลังเก็บคลิป…':active?'หยุดและเก็บคลิป':'บันทึกกะเช้านี้';
  $('record-button').innerHTML=`<span class="record-dot"></span><span>${label}</span>`;
  const disabled=!ready||!recorder?.available||state==='finalizing';
  $('record-button').disabled=disabled;$('mobile-record').disabled=disabled;
  $('mobile-record').setAttribute('aria-label',label);
  $('preview-recording').disabled=preparing||recorder?.busy||false;
  lockCreator();
  syncNextDayUI();
}
function updateUI(force=false){
  const s=simulation.state,phaseKey=`${s.status}:${s.index}:${s.phase.id}:${s.service?.index}:${s.service?.phase.id}:${s.orders.filter(o=>o.status==='delivered').length}`;
  if(!force&&phaseKey===lastUIPhase&&Math.floor(s.time)===lastUITime)return;lastUIPhase=phaseKey;lastUITime=Math.floor(s.time);
  const running=['running','closing'].includes(s.status),complete=s.status==='complete';const label=!ready?'กำลังเตรียมร้าน':running?'พักสักครู่':s.status==='paused'?'กลับมาทำต่อ':complete?'เริ่มเช้าใหม่':'เริ่มกะเช้า';
  for(const id of ['play-button','mobile-play']){$(id).innerHTML=`${svg(running?'pause':'play')}<span>${label}</span>`;$(id).disabled=!ready||preparing||(complete&&!uiRestartAllowed());}
  $('score').textContent=String(s.score);$('goal-fill').style.width=`${Math.min(100,s.score/300*100)}%`;
  $('delivered').textContent=`${s.orders.filter(o=>o.status==='delivered').length} จาก 3 จาน`;
  $('now-doing').textContent=complete?(s.reachedTarget?'เช้านี้ถึงเป้าหมายแล้ว ขอบคุณนะ':'พรุ่งนี้ลองจังหวะใหม่กันนะ'):s.status==='ready'?'ไม่ต้องกดทำอาหาร เชฟดูแลให้เอง':s.status==='paused'?'กะนี้หยุดรอคุณอยู่':s.phase.label;
  $('mobile-time').textContent=formatTime(s.time);
  const monitor=shiftMonitor(s);
  for(const {id} of SHIFT_MONITOR_FIELDS)$(`monitor-${id}`).textContent=monitor[id];
  document.querySelectorAll('.menu-item').forEach(el=>{const o=s.orders.find(o=>o.menu===el.dataset.menu);el.classList.toggle('current',o===s.currentOrder);el.classList.toggle('finished',o?.status==='delivered');});
  canvas.setAttribute('aria-label',gameAriaLabel(s));
  syncRecordingUI();
}

function drawFrame(dt=1/60){
  if(!ready||!scene)return;
  const image=scene.render(simulation.state,dt);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  drawHUD(ctx,simulation.state,{width:canvas.width,height:canvas.height,displayWidth:stageDisplay.width,displayHeight:stageDisplay.height,ending:stageDisplay.ending,recording:recorder?.active,soundReady:audio?.status?.unlocked});
}

function prepareRestart(overrides={}){
  simulation.reset({seed:settings.seed,difficulty:settings.difficulty,...overrides});
  audio?.reset();closingRealAt=null;closingHeldSeconds=0;lastClosingFrame=null;autostopped=false;studio?.resetCompletion();lastFrame=performance.now();
  drawFrame(1);updateUI(true);
}
function launch(){
  if(!ready)return false;
  if(simulation.state.status==='complete')return false;
  simulation.launch();lastFrame=performance.now();audio?.update({playing:true,sizzle:simulation.state.food.sizzle,heat:simulation.state.food.heat});updateUI(true);return true;
}
function pause(){simulation.pause();lastClosingFrame=null;audio?.update({playing:false,sizzle:0,heat:0});updateUI(true);}

async function play(){
  if(!ready||preparing)return;
  if(['running','closing'].includes(simulation.state.status)){pause();recorder?.pause();return;}
  if(simulation.state.status==='complete'&&!restartFromUI())return;
  try{await audio?.unlock();}catch(error){notify(error.message||'แตะปุ่มเสียงอีกครั้งเพื่อเปิดเสียง');}
  if(recorder?.state==='paused')recorder.resume();launch();
}

async function nextDay(){
  syncNextDayUI();
  if($('next-day-button').disabled)return;
  const day=(simulation.state.day||1)+1,seed=settings.seed%999999+1;
  settings.seed=seed;$('seed').value=String(seed);persist();
  restartFromUI({day,seed});
  try{await audio?.unlock();}catch(error){notify(error.message||'แตะปุ่มเสียงอีกครั้งเพื่อเปิดเสียง');}
  launch();
}

async function startRecording(restart){
  $('record-dialog').close();
  if(!ready||preparing||recorder?.busy)return;
  if(restart&&!uiRestartAllowed())return;
  const token=++recordingAttempt;
  preparing=true;updateUI(true);
  try{
    const withAudio=!$('record-silent').checked;
    const unlocked=withAudio?await audio.unlock():true;
    if(token!==recordingAttempt)return;
    if(withAudio&&(!audio.available||!unlocked))throw new Error('แตะเปิดเสียงในเกมอีกครั้ง หรือเลือกบันทึกเฉพาะภาพในหน้าตั้งค่าคลิป');
    // A slow full shift needs a smaller bitrate to stay within the recorder's
    // memory budget; the gentle motion still fits a 720p/1080p capture well.
    await recorder.start({restart:restart?()=>prepareRestart():undefined,launch,withAudio,videoBitsPerSecond:settings.speed<=1?3_000_000*settings.speed:6_000_000});
  }catch(error){if(token===recordingAttempt)notify(`เริ่มบันทึกไม่ได้: ${error.message}`);}finally{if(token===recordingAttempt){preparing=false;updateUI(true);}}
}
function record(){
  if(!ready)return;
  if(preparing){recordingAttempt++;preparing=false;recorder.stop();updateUI(true);return;}
  if(recorder.busy){recorder.stop();return;}
  if((simulation.state.status==='ready'||simulation.state.status==='complete')&&audio.available){startRecording(true);return;}
  $('record-current').disabled=['ready','complete'].includes(simulation.state.status);
  $('record-dialog').showModal();
}

function setHostedUI(enabled){hosted=enabled;document.body.classList.toggle('hosted',enabled);if(enabled&&$('notice').textContent)$('notice').textContent=hostedNotice($('notice').textContent);fitStage();}
function resetSetting(key,value){
  if(!uiRestartAllowed()){$(key).value=settings[key];notify('ตั้งค่ากะใหม่ได้หลังบันทึกคลิปเสร็จ');return;}
  settings[key]=value;persist();restartFromUI();
}
function setRatio(value){if(recorder?.busy)return;settings.ratio=value;persist();applyDimensions();drawFrame(1);}
function setSpeed(value){settings.speed=Number(value);$('speed').value=String(value);persist();}
function setQuality(value){if(recorder?.busy)return;settings.quality=value;$('quality').value=value;persist();applyDimensions();drawFrame(1);}
function setVolume(value){settings.volume=Math.max(0,Math.min(100,Number(value)));$('volume').value=settings.volume;$('volume-value').textContent=`${settings.volume}%`;audio?.setVolume(settings.volume/100);audio&&audioStatus(audio.status);persist();}

const controls=[
  {id:'pause',label:'พักกะ',group:'กะเช้า',kind:'boolean',read:()=>!['running','closing'].includes(simulation.state.status),apply:value=>value?pause():launch()},
  {id:'seed',label:'กะที่ · Seed',group:'กะเช้า',kind:'number',min:1,max:999999,step:1,read:()=>settings.seed,apply:value=>{const n=Math.max(1,Math.min(999999,Math.floor(Number(value)||29)));$('seed').value=n;resetSetting('seed',n);},lockDuringRecording:true},
  {id:'difficulty',label:'บรรยากาศร้าน',group:'กะเช้า',kind:'select',options:[{label:'เช้าสบาย ๆ',value:'calm'},{label:'เช้าปกติ',value:'standard'},{label:'ช่วงเร่งรีบ',value:'rush'}],read:()=>settings.difficulty,apply:value=>{if(['calm','standard','rush'].includes(value)){$('difficulty').value=value;resetSetting('difficulty',value);}},lockDuringRecording:true},
  {id:'ratio',label:'สัดส่วนภาพ',group:'ภาพและเสียง',kind:'select',options:['9:16','16:9','1:1'].map(value=>({label:value,value})),read:()=>settings.ratio,apply:value=>['9:16','16:9','1:1'].includes(value)&&setRatio(value),lockDuringRecording:true},
  {id:'quality',label:'รายละเอียดภาพ',group:'ภาพและเสียง',kind:'select',options:[{label:'สมดุล',value:'auto'},{label:'คมชัด',value:'high'},{label:'ประหยัด',value:'low'}],read:()=>settings.quality,apply:value=>['auto','high','low'].includes(value)&&setQuality(value),lockDuringRecording:true},
  {id:'speed',label:'จังหวะเวลา',group:'กะเช้า',kind:'select',options:[.5,1,2,4].map(value=>({label:`${value}×`,value:String(value)})),read:()=>String(settings.speed),apply:value=>[.5,1,2,4].includes(Number(value))&&setSpeed(value),lockDuringRecording:true},
  {id:'volume',label:'เสียงของร้าน',group:'ภาพและเสียง',kind:'number',min:0,max:100,step:1,read:()=>settings.volume,apply:setVolume},
  {id:'restart',label:'เริ่มกะใหม่',group:'กะเช้า',kind:'action',apply:()=>restartFromUI(),lockDuringRecording:true},
  ...createShiftStatusControls(()=>simulation.state),
];

function openSettings(){$('creator-panel').classList.add('mobile-open');$('settings-backdrop').classList.add('open');$('settings-button').setAttribute('aria-expanded','true');$('close-settings').focus();}
function closeSettings(){$('creator-panel').classList.remove('mobile-open');$('settings-backdrop').classList.remove('open');$('settings-button').setAttribute('aria-expanded','false');}
$('settings-button').addEventListener('click',()=>{$('creator-panel').classList.contains('mobile-open')?closeSettings():openSettings();});
$('close-settings').addEventListener('click',closeSettings);$('settings-backdrop').addEventListener('click',closeSettings);
for(const id of ['play-button','mobile-play'])$(id).addEventListener('click',play);
$('next-day-button').addEventListener('click',nextDay);
for(const id of ['record-button','mobile-record'])$(id).addEventListener('click',record);
$('record-current').addEventListener('click',()=>startRecording(false));$('record-new').addEventListener('click',()=>startRecording(true));
$('restart-button').addEventListener('click',()=>{if(restartFromUI())notify('กะใหม่พร้อมแล้ว แตะเริ่มเมื่อคุณพร้อม');});
$('seed').addEventListener('change',()=>{const n=Math.max(1,Math.min(999999,Math.floor(Number($('seed').value)||29)));$('seed').value=n;resetSetting('seed',n);});
$('difficulty').addEventListener('change',()=>resetSetting('difficulty',$('difficulty').value));
$('speed').addEventListener('change',()=>setSpeed($('speed').value));$('quality').addEventListener('change',()=>setQuality($('quality').value));
$('volume').addEventListener('input',()=>setVolume($('volume').value));
document.querySelectorAll('[data-ratio]').forEach(b=>b.addEventListener('click',()=>setRatio(b.dataset.ratio)));
$('sound-button').addEventListener('click',async()=>{if(!audio)return;if(audio.status.needsGesture){await audio.unlock();if(settings.volume===0)setVolume(previousVolume);return;}if(settings.volume>0){previousVolume=settings.volume;setVolume(0);}else setVolume(previousVolume);});
$('hosted-unlock').addEventListener('click',()=>audio?.unlock());
canvas.addEventListener('pointerdown',()=>{if(audio?.status.needsGesture)void audio.unlock();});
$('preview-recording').addEventListener('click',()=>{
  if(!capturedOutput||preparing||recorder?.busy)return;
  pause();closeSettings();$('playback-dialog').showModal();
  $('recording-playback').play().catch(()=>{});
});
$('playback-dialog').addEventListener('close',()=>$('recording-playback').pause());
$('help-button').addEventListener('click',()=>$('help-dialog').showModal());
document.querySelectorAll('.close-modal').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
$('fullscreen-button').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('stage').requestFullscreen)await $('stage').requestFullscreen();else notify('ขยายภาพได้โดยซ่อนแถบเครื่องมือของเบราว์เซอร์');}catch{notify('เบราว์เซอร์นี้ไม่อนุญาตให้เปิดเต็มหน้าจอ');}});
$('audit-button').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({...simulation.audit(),renderer:scene?.diagnostics(),client:{ratio:settings.ratio,quality:settings.quality}},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`Morning-Counter-seed-${settings.seed}-audit.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeSettings();return;}if(e.code==='Space'&&!/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement?.tagName||'')&&!document.querySelector('dialog[open]')){e.preventDefault();play();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!hosted&&['running','closing'].includes(simulation.state.status)){pause();recorder?.pause();notify('พักกะไว้ให้แล้ว กลับมาแตะทำต่อได้เลย');}lastFrame=performance.now();});
document.querySelector('.brand').addEventListener('click',e=>{e.preventDefault();restartFromUI();});

function loop(now){
  const realDt=Math.max(0,Math.min((now-lastFrame)/1000,.1));lastFrame=now;
  if(ready){
    if(['running','closing'].includes(simulation.state.status))simulation.update(realDt*(simulation.state.status==='closing'?1:settings.speed));
    audio?.update({playing:['running','closing'].includes(simulation.state.status),sizzle:simulation.state.food.sizzle,heat:simulation.state.food.heat});
    drawFrame(realDt);updateUI();
    if(closingRealAt!==null&&['closing','complete'].includes(simulation.state.status)){
      if(lastClosingFrame!==null)closingHeldSeconds+=Math.max(0,Math.min((now-lastClosingFrame)/1000,.1));
      lastClosingFrame=now;
    }else lastClosingFrame=null;
    if(simulation.state.status==='complete'&&closingRealAt!==null&&closingHeldSeconds>=3){
      studio?.notifyOutroComplete();if(!autostopped&&recorder?.requestStop())autostopped=true;
      syncNextDayUI();lockCreator();
    }
    fpsFrames++;fpsTime+=realDt;if(fpsTime>=1){currentFPS=Math.round(fpsFrames/fpsTime);fpsTime=0;fpsFrames=0;}
  }
  requestAnimationFrame(loop);
}

async function prepareOffline(){
  if(!import.meta.env.PROD||window.SimVerse||window.self!==window.top||!('serviceWorker'in navigator))return;
  const reportText=text=>{$('offline-status').textContent=(renderFallback?'ภาพสำรอง 2 มิติ · ':'')+text;};
  try{
    reportText('กำลังเตรียมเล่นออฟไลน์');
    const registration=await navigator.serviceWorker.register('./sw.js',{scope:'./'});
    const worker=registration.installing||registration.waiting||registration.active;
    const report=()=>{if(registration.active?.state==='activated')reportText('พร้อมเล่นออฟไลน์ · เก็บครัวครบแล้ว');else if(worker?.state==='redundant')reportText('เล่นออนไลน์ได้ · ยังเก็บออฟไลน์ไม่สำเร็จ');};
    worker?.addEventListener('statechange',report);
    registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',report));report();
  }catch{reportText('เล่นออนไลน์ได้ · ยังเก็บออฟไลน์ไม่สำเร็จ');}
}

async function init(){
  applyDimensions();
  try{
    audio=createAudioEngine({livePlayer:$('live-audio'),onStatus:audioStatus});audio.setVolume(settings.volume/100);
    try{scene=new KitchenScene({quality:settings.quality,onContextLost:()=>{pause();notify('ระบบภาพพักการทำงาน กรุณาโหลดหน้าใหม่เพื่อกลับเข้าร้าน');}});}
    catch(error){renderFallback=true;scene=new CanvasKitchenScene({quality:settings.quality});console.warn('WebGL unavailable; using the Canvas scene.',error.message);}
    scene.resize(canvas.width,canvas.height,settings.quality);
    await Promise.all([scene.load(simulation.state),document.fonts.ready]);
    ready=true;
    recorder=createRecorder({canvas,audio,onState:()=>{syncRecordingUI();updateUI(true);},onComplete:result=>{
      capturedOutput=result;const link=$('download-recording');link.href=result.url;link.download=result.filename;
      link.textContent=`ดาวน์โหลดคลิป · ${(result.bytes/1048576).toFixed(1)} MB`;link.classList.remove('hidden');
      $('recording-playback').src=result.url;$('preview-recording').classList.remove('hidden');
      notify('เก็บคลิปเรียบร้อยแล้ว ดูและฟังคลิป หรือดาวน์โหลดได้จากแผงตั้งค่า');
    },onError:error=>notify(`บันทึกคลิปไม่สำเร็จ: ${error.message}`)});
    studio=createStudioBridge({canvas,audio,controls,prepareRestart,launch,setHostedUI,onError:error=>notify(`เชื่อม Studio ไม่สำเร็จ: ${error.message}`)});
    $('loader').classList.add('hidden');$('record-button').disabled=$('mobile-record').disabled=!recorder.available;$('restart-button').disabled=false;
    if(!recorder.available)$('record-button').title='เบราว์เซอร์นี้ไม่รองรับการอัด ใช้ SimVerse Studio เพื่อบันทึก';
    drawFrame(1);updateUI(true);fitStage();
    if(renderFallback){$('offline-status').textContent='ภาพสำรอง 2 มิติ · พร้อมเล่น';notify('เบราว์เซอร์นี้ปิดภาพ 3 มิติไว้ จึงเปิดภาพสำรอง 2 มิติให้ กะและการบันทึกยังใช้งานได้');}
    prepareOffline();
    window.MorningCounter={get state(){return simulation.state;},get settings(){return{...settings};},audit:()=>simulation.audit(),diagnostics:()=>({ready,hosted,fps:currentFPS,renderer:scene.diagnostics(),audio:audio.status,recording:recorder.state,closingHeldSeconds,output:capturedOutput?{bytes:capturedOutput.bytes,mimeType:capturedOutput.mimeType,duration:capturedOutput.duration}:null}),prepareRestart,launch,pause};
  }catch(error){assetError=error;console.error('Morning Counter initialization failed',error);$('loading-message').textContent='The café could not load. Please try again.';const button=document.createElement('button');button.className='action-primary';button.textContent='Open the café again';button.addEventListener('click',()=>location.reload());$('loader').append(button);}
}
requestAnimationFrame(loop);init();
