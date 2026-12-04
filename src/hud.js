import { gameStatus } from './game-copy.js';

const sans = '"Noto Sans Thai", sans-serif';
const serif = '"Cormorant Garamond", Georgia, serif';
export const formatTime = seconds => { const n=Math.max(0,Math.ceil(seconds||0));return `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`; };

function rounded(c,x,y,w,h,r,fill){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();}
function text(c,value,x,y,size,color='#fdf6e5',family=sans,align='left',weight='400'){c.font=`${weight} ${size}px ${family}`;c.fillStyle=color;c.textAlign=align;c.textBaseline='alphabetic';c.fillText(value,x,y);}
function wrapped(c,value,width,size){
  c.font=`500 ${size}px ${sans}`;
  const rows=[];let line='';
  for(const word of value.split(/\s+/)){const next=line?`${line} ${word}`:word;if(line&&c.measureText(next).width>width){rows.push(line);line=word;}else line=next;}
  if(line)rows.push(line);return rows;
}
function sun(c,x,y,r,color){c.save();c.strokeStyle=color;c.lineWidth=r*.12;c.lineCap='round';c.beginPath();c.arc(x,y,r*.55,Math.PI,0);c.moveTo(x-r*.8,y+r*.2);c.lineTo(x+r*.8,y+r*.2);c.moveTo(x-r*.55,y+r*.48);c.lineTo(x+r*.55,y+r*.48);for(let i=0;i<5;i++){const a=Math.PI+i*Math.PI/4;c.moveTo(x+Math.cos(a)*r*.8,y+Math.sin(a)*r*.8);c.lineTo(x+Math.cos(a)*r*1.07,y+Math.sin(a)*r*1.07);}c.stroke();c.restore();}
function star(c,x,y,r,color){c.fillStyle=color;c.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rr=i%2?r*.45:r;c.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr);}c.closePath();c.fill();}

/** Shared by the captured ending and its real, keyboard-accessible DOM button. */
export function endingLayout(width,height,{displayWidth=width,displayHeight=height}={}){
  const unit=Math.min(width,height)/360,w=width/unit,h=height/unit;
  const cssWidth=displayWidth>0?displayWidth:width,cssHeight=displayHeight>0?displayHeight:height;
  const displayScale=Math.min(cssWidth/w,cssHeight/h),offsetX=(cssWidth-w*displayScale)/2,offsetY=(cssHeight-h*displayScale)/2;
  const cardW=Math.min(w-32,328),touchHeight=44/displayScale;
  // Text stays in capture coordinates; the real DOM control keeps a 44 CSS px
  // target even when a portrait canvas is shown in a short landscape window.
  const reserveHeight=Math.max(44,touchHeight),buttonTop=Math.max(175,164+8/displayScale);
  const cardH=buttonTop+reserveHeight+Math.max(13,8/displayScale);
  const x=(w-cardW)/2,y=(h-cardH)/2,cardCssWidth=cardW*displayScale;
  const sidePadding=Math.min(12,Math.max(8,cardCssWidth*.04));
  const buttonCssWidth=Math.max(1,Math.min(cardCssWidth-sidePadding*2,Math.max(140,Math.min(200,cssWidth*.46))));
  return{unit,w,h,x,y,width:cardW,height:cardH,displayScale,offsetX,offsetY,
    goalBaseline:y+157,
    button:{x:w/2,y:y+buttonTop+reserveHeight/2,width:buttonCssWidth/displayScale,height:touchHeight,reserveHeight}};
}

export function drawHUD(c,state,{width,height,displayWidth=width,displayHeight=height,ending}={}){
  const unit=Math.min(width,height)/360,w=width/unit,h=height/unit,pad=18;
  c.save();c.scale(unit,unit);
  if(['closing','complete'].includes(state.status)){
    drawEnding(c,state,ending||endingLayout(width,height,{displayWidth,displayHeight}));c.restore();return;
  }
  // One small task cue, in the upper-right. Time belongs to the real desk
  // clock and the recipe belongs to the paper held in the chef's hands.
  const shade=c.createLinearGradient(0,0,0,88);shade.addColorStop(0,'rgba(27,43,30,.48)');shade.addColorStop(1,'rgba(27,43,30,0)');c.fillStyle=shade;c.fillRect(0,0,w,88);
  sun(c,pad+7,29,7,'#f1d99c');text(c,'MORNING COUNTER',pad+23,30,9,'#fff7df',sans,'left','500');
  text(c,`Day ${state.day||1}`,pad+23,45,8,'#e4e5ce');
  if(state.status!=='ready'){
    const badgeW=Math.min(166,w*.44),rows=wrapped(c,gameStatus(state),badgeW-24,10.5),badgeH=rows.length*14+18,x=w-pad-badgeW;
    rounded(c,x,17,badgeW,badgeH,7,'rgba(250,246,229,.91)');
    rows.forEach((row,i)=>text(c,row,x+12,36+i*14,10.5,'#3e553f',sans,'left','500'));
  }else{
    const shade=c.createLinearGradient(0,h-115,0,h);shade.addColorStop(0,'rgba(27,43,30,0)');shade.addColorStop(1,'rgba(27,43,30,.48)');c.fillStyle=shade;c.fillRect(0,h-115,w,115);
    text(c,'A fresh morning.',w/2,h-49,27,'#fff5dd',serif,'center','500');
    text(c,'Start a shift. Your chef takes it from here.',w/2,h-28,10,'#f3ead1',sans,'center');
  }
  if(state.status==='paused'){
    rounded(c,w/2-68,h/2-24,136,48,10,'rgba(251,247,230,.95)');text(c,'Paused',w/2,h/2+7,23,'#39523a',serif,'center','500');
  }
  c.restore();
}

function drawEnding(c,s,layout){
  const{x,y,width:w,height:h,button}=layout,center=x+w/2;
  c.save();c.shadowColor='rgba(30,40,25,.20)';c.shadowBlur=24;c.shadowOffsetY=8;rounded(c,x,y,w,h,12,'#faf5e4');c.restore();
  text(c,`DAY ${s.day||1} COMPLETE`,center,y+28,9,'#7c846b',sans,'center','500');
  text(c,s.reachedTarget?'A lovely morning.':'A fresh start tomorrow.',center,y+62,s.reachedTarget?30:27,'#3d593f',serif,'center','500');
  text(c,`${s.score}`,center-15,y+112,49,'#34523a',serif,'center','500');
  c.font=`500 49px ${serif}`;const scoreWidth=c.measureText(String(s.score)).width;
  text(c,`/ ${s.maxScore||300}`,center-15+scoreWidth/2+10,y+110,17,'#899479',serif);
  for(let i=0;i<3;i++)star(c,center-22+i*22,y+132,6,s.score>=80*(i+1)?'#b29558':'#ddd9c2');
  const expired=s.orders.filter(order=>order.outcome==='expired').length;
  text(c,expired?`${expired} timed out · Goal ${s.target} points`:`Goal ${s.target} points · ${s.reachedTarget?'Reached':'Keep practicing'}`,center,y+157,10,'#78856a',sans,'center');
  if(s.status==='closing')text(c,'See you tomorrow.',button.x,button.y+4,11,'#7b866d',serif,'center');
}
