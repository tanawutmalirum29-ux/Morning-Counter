import { gameMenu, customerName, gameStatus, gameServiceStatus } from './game-copy.js';

const sans = '"Noto Sans Thai", sans-serif';
const serif = '"Cormorant Garamond", Georgia, serif';
const clamp = (n,a=0,b=1)=>Math.max(a,Math.min(b,n));
export const formatTime = seconds => { const n=Math.max(0,Math.ceil(seconds||0));return `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`; };

function rounded(c,x,y,w,h,r,fill,stroke){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}}
function text(c,value,x,y,size,color='#fdf6e5',family=sans,align='left',weight='400'){c.font=`${weight} ${size}px ${family}`;c.fillStyle=color;c.textAlign=align;c.textBaseline='alphabetic';c.fillText(value,x,y);}
function wrapped(c,value,width,size,{maxLines=20,weight='400',family=sans}={}){
  c.font=`${weight} ${size}px ${family}`;
  // Keep punctuation attached to its word so a recipe never leaves a lone
  // full stop on the next line at narrow canvas sizes.
  const parts=String(value).trim().split(/\s+/);
  const result=[];let line='';
  const append=()=>{if(line.trim())result.push(line.trim());line='';};
  for(const part of parts){
    const candidate=line?`${line} ${part}`:part;
    if(c.measureText(candidate).width<=width){line=candidate;continue;}
    if(line)append();
    if(c.measureText(part).width<=width){line=part;continue;}
    for(const char of part){if(line&&c.measureText(line+char).width>width)append();line+=char;}
  }
  if(line)append();
  if(result.length>maxLines){result.length=maxLines;let last=result[maxLines-1];while(last&&c.measureText(`${last}…`).width>width)last=last.slice(0,-1);result[maxLines-1]=`${last}…`;}
  return result;
}
function drawLines(c,rows,x,y,size,color,{lineHeight=1.5,align='left',weight='400',family=sans}={}){
  rows.forEach((row,i)=>text(c,row,x,y+i*size*lineHeight,size,color,family,align,weight));
  return y+rows.length*size*lineHeight;
}
function sun(c,x,y,r,color){c.save();c.strokeStyle=color;c.lineWidth=r*.12;c.lineCap='round';c.beginPath();c.arc(x,y,r*.55,Math.PI,0);c.moveTo(x-r*.8,y+r*.2);c.lineTo(x+r*.8,y+r*.2);c.moveTo(x-r*.55,y+r*.48);c.lineTo(x+r*.55,y+r*.48);for(let i=0;i<5;i++){const a=Math.PI+i*Math.PI/4;c.moveTo(x+Math.cos(a)*r*.8,y+Math.sin(a)*r*.8);c.lineTo(x+Math.cos(a)*r*1.07,y+Math.sin(a)*r*1.07);}c.stroke();c.restore();}
function star(c,x,y,r,color){c.fillStyle=color;c.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5;const rr=i%2?r*.45:r;c.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr);}c.closePath();c.fill();}

export function drawHUD(c,state,{width,height,recording=false,soundReady=false}={}){
  const portrait=width/height<.8,square=width/height>=.8&&width/height<1.3;
  const unit=Math.min(width,height)/360;
  c.save();c.scale(unit,unit);const w=width/unit,h=height/unit,pad=portrait?20:26;
  const short=h<500,compactEnding=short&&['closing','complete'].includes(state.status);
  const gradient=c.createLinearGradient(0,0,0,portrait?155:130);gradient.addColorStop(0,'rgba(27,43,30,.68)');gradient.addColorStop(.65,'rgba(27,43,30,.22)');gradient.addColorStop(1,'rgba(27,43,30,0)');c.fillStyle=gradient;c.fillRect(0,0,w,portrait?155:130);
  if(!compactEnding){sun(c,pad+10,32,10,'#f1d99c');text(c,'MORNING COUNTER',pad+30,33,11,'#fff7df',sans,'left','500');text(c,'S I M V E R S E   S T U D I O',pad+30,47,6.6,'#e2dec4');}
  const total=state.orders.length,current=Math.min(state.index+1,total);
  const order=state.currentOrder,ready=state.status==='ready';
  const reading=state.phase.id==='read_recipe'&&state.ticket.side==='recipe'&&!ready;
  if(!(reading&&short)&&!compactEnding)text(c,`${current.toString().padStart(2,'0')} / ${total.toString().padStart(2,'0')}`,w-pad,34,11,'#fff3d3',sans,'right');
  if(!['closing','complete'].includes(state.status)){
    const tw=portrait?76:96,tx=w-pad-tw;
    if(!(reading&&short)){
      const titleSize=w<400?16:19,titleWidth=ready?w-pad*2:tx-pad-14;
      const titleRows=wrapped(c,ready?'Your morning starts here':gameMenu(order.menu).name,titleWidth,titleSize,{maxLines:2,weight:'500'});
      const titleBottom=drawLines(c,titleRows,pad,77,titleSize,'#fff8e4',{lineHeight:1.35,weight:'500'});
      text(c,ready?'Start a shift. The chef takes it from here.':`TABLE ${String(order.table).padStart(2,'0')}  ·  ${customerName(order.index)}`,pad,Math.max(104,titleBottom+6),12,'#e4e4cb');
    }
    if(!ready){
      const ty=reading&&short?7:61,th=reading&&short?47:53;
      rounded(c,tx,ty,tw,th,8,'rgba(246,241,219,.95)');text(c,formatTime(order.timer),tx+tw/2,ty+(reading&&short?22:25),24,state.timerWarning?'#a66f2c':'#344d36',serif,'center','600');
      text(c,order.status==='delivered'||state.food.plateLocation==='customer'?'Served':state.food.plateLocation==='server'?'With the server':order.outcome==='success'?'On the pass':order.outcome==='expired'?'Time is up':'Time left',tx+tw/2,ty+th-(reading&&short?5:9),10,'#7b8168',sans,'center');
    }
  }
  const bottom=c.createLinearGradient(0,h-170,0,h);bottom.addColorStop(0,'rgba(27,42,30,0)');bottom.addColorStop(1,'rgba(27,42,30,.70)');c.fillStyle=bottom;c.fillRect(0,h-170,w,170);
  const pillWidth=portrait?w-2*pad:Math.min(w-2*pad,480),pillX=(w-pillWidth)/2;
  if(!reading&&!compactEnding){
    rounded(c,pillX,h-78,pillWidth,51,9,'rgba(250,246,229,.94)');
    const message=gameStatus(state);
    text(c,message,pillX+pillWidth/2,h-56,12,'#3f563c',sans,'center','500');
    const dotsWidth=54,dotStart=(w-dotsWidth)/2;
    state.orders.forEach((o,i)=>{c.beginPath();c.arc(dotStart+i*27,h-41,2.3,0,Math.PI*2);c.fillStyle=o.outcome==='expired'?'#b48756':o.status==='delivered'?'#426845':i===state.index?'#af9b64':'#d1d7be';c.fill();});
  }
  text(c,'slowly made, warmly served',w/2,h-13,9,'#e4ddc4',serif,'center');
  if(!ready&&!reading&&!['closing','complete'].includes(state.status)){
    const service=gameServiceStatus(state);
    if(service)text(c,service,pad,h-130,10,'#f4e5bf',sans,'left','500');
    const cook=order.menu==='egg'?state.food.eggDoneness:(state.food.toastSides[0]+state.food.toastSides[1])/2;
    if(cook>.03&&state.food.plateLocation==='board'){
      const x=pad,y=h-108;rounded(c,x,y,96,3,2,'rgba(255,249,221,.25)');rounded(c,x,y,96*clamp(cook),3,2,cook>1.1?'#be8852':'#e9d5a3');text(c,cook<.35?'Cooking gently':cook<.75?'Turning golden':cook<=1.1?'Just golden':'Getting too dark',x,y-7,9,'#fcf2d7');
    }
    text(c,`${state.score} / ${state.target}`,w-pad,h-102,12,'#fff4d6',serif,'right','600');
  }
  if(reading)drawRecipe(c,state,w,h,portrait);
  if(state.status==='closing'||state.status==='complete')drawEnding(c,state,w,h,portrait);
  if(state.status==='paused'){
    c.fillStyle='rgba(30,43,30,.25)';c.fillRect(0,0,w,h);rounded(c,w/2-83,h/2-38,166,76,12,'rgba(251,247,230,.96)');text(c,'A little pause.',w/2,h/2-1,18,'#39523a',serif,'center','600');text(c,'Your morning can wait.',w/2,h/2+21,10,'#79836b',sans,'center');
  }
  c.restore();
}

function drawRecipe(c,s,w,h,portrait){
  const compact=h<500,columns=w>500,recipe=gameMenu(s.currentOrder.menu);
  const cardW=Math.min(w-32,columns?600:360),padding=22,innerW=cardW-padding*2;
  const bodySize=compact?13:14,lineHeight=compact?18:21,gap=26,columnW=columns?(innerW-gap)/2:innerW;
  const titleRows=wrapped(c,recipe.name,innerW,compact?17:21,{maxLines:2,weight:'500',family:serif});
  const titleH=titleRows.length*(compact?22:26);
  const ingredientRows=columns?recipe.ingredients.map(value=>wrapped(c,value,columnW,bodySize)):[wrapped(c,recipe.ingredients.join(' · '),columnW,bodySize)];
  const stepRows=recipe.steps.map(value=>wrapped(c,value,columnW-22,bodySize));
  const ingredientsH=ingredientRows.reduce((sum,rows)=>sum+rows.length*lineHeight+(columns?5:0),0);
  const stepsH=stepRows.reduce((sum,rows)=>sum+rows.length*lineHeight+9,0);
  const headerH=(compact?52:65)+titleH,contentH=columns?Math.max(ingredientsH,stepsH):ingredientsH+27+stepsH;
  const cardH=headerH+contentH+(compact?40:48),x=(w-cardW)/2,y=Math.max(compact?62:116,(h-cardH)/2);
  c.save();c.shadowColor='rgba(25,36,24,.22)';c.shadowBlur=25;c.shadowOffsetY=8;rounded(c,x,y,cardW,cardH,5,'#faf3df');c.restore();
  c.strokeStyle='#ded3b9';c.lineWidth=.7;c.strokeRect(x+9,y+9,cardW-18,cardH-18);
  text(c,'FROM OUR RECIPE BOOK',w/2,y+23,8.5,'#8c8b70',sans,'center');
  drawLines(c,titleRows,w/2,y+47,compact?17:21,'#354c34',{lineHeight:(compact?22:26)/(compact?17:21),align:'center',weight:'500',family:serif});
  const left=x+padding,contentY=y+headerH;
  text(c,'INGREDIENTS',left,contentY-10,9,'#8b8c70',sans,'left','500');
  let yy=contentY+9;
  for(const rows of ingredientRows)yy=drawLines(c,rows,left,yy,bodySize,'#64725a',{lineHeight:lineHeight/bodySize})+(columns?5:0);
  const stepX=columns?left+columnW+gap:left;
  if(columns){yy=contentY+9;text(c,'THREE SIMPLE STEPS',stepX,contentY-10,9,'#8b8c70',sans,'left','500');}
  else{c.strokeStyle='#ded4b7';c.beginPath();c.moveTo(left,yy+3);c.lineTo(left+innerW,yy+3);c.stroke();yy+=27;}
  stepRows.forEach((rows,i)=>{text(c,String(i+1).padStart(2,'0'),stepX,yy,11,'#a58a51',serif,'left','600');yy=drawLines(c,rows,stepX+22,yy,bodySize,'#435b42',{lineHeight:lineHeight/bodySize})+9;});
  text(c,'Chef is reading · the timer keeps running',w/2,y+cardH-18,10,'#888c73',sans,'center');
}

function drawEnding(c,s,w,h,portrait){
  const short=h<500,cardW=Math.min(w-(short?24:32),430),padding=short?20:24,scoreColumn=short?78:86,nameWidth=cardW-padding*2-scoreColumn-14;
  const rows=s.orders.map(o=>({order:o,name:wrapped(c,gameMenu(o.menu).name,nameWidth,13,{maxLines:3})}));
  const rowHeights=rows.map(row=>Math.max(short?28:33,row.name.length*19+(short?7:10)));
  const cardH=Math.min(h-(short?24:100),(short?207:330)+rowHeights.reduce((sum,value)=>sum+value,0));
  const x=(w-cardW)/2,y=(h-cardH)/2;
  c.save();c.shadowColor='rgba(30,40,25,.22)';c.shadowBlur=30;c.shadowOffsetY=8;rounded(c,x,y,cardW,cardH,12,'#faf5e4');c.restore();
  if(!short){sun(c,w/2,y+39,15,'#b18d4e');text(c,'THE MORNING, WELL SPENT',w/2,y+72,9,'#8a8e72',sans,'center');}
  text(c,s.reachedTarget?'A lovely morning.':'A new day awaits.',w/2,y+(short?37:109),short?28:32,'#3d593f',serif,'center');
  text(c,s.reachedTarget?'Today’s goal, beautifully served.':'Try a fresh rhythm tomorrow.',w/2,y+(short?61:137),short?12:13,'#7a856b',sans,'center');
  const scoreSize=short?48:61,suffixSize=short?18:21,scoreY=y+(short?114:205);
  c.font=`500 ${scoreSize}px ${serif}`;const scoreWidth=c.measureText(String(s.score)).width;c.font=`400 ${suffixSize}px ${serif}`;const suffix=`/ ${s.maxScore}`,suffixWidth=c.measureText(suffix).width;
  const scoreX=(w-scoreWidth-suffixWidth-10)/2;
  text(c,String(s.score),scoreX,scoreY,scoreSize,'#34523a',serif,'left','500');text(c,suffix,scoreX+scoreWidth+10,scoreY,suffixSize,'#8c967c',serif,'left');
  for(let i=0;i<3;i++)star(c,w/2-26+i*26,y+(short?136:228),7,s.score>=80*(i+1)?'#b29558':'#ddd9c2');
  c.strokeStyle='#ddd4b8';c.lineWidth=.7;c.beginPath();c.moveTo(x+padding,y+(short?153:251));c.lineTo(x+cardW-padding,y+(short?153:251));c.stroke();
  let yy=y+(short?179:280);
  rows.forEach(({order:o,name},i)=>{drawLines(c,name,x+padding,yy,13,'#5f7056',{lineHeight:19/13});text(c,o.outcome==='expired'?'Timed out':`${o.score} pts`,x+cardW-padding,yy,13,o.outcome==='expired'?'#997344':'#3f5b3c',sans,'right','500');yy+=rowHeights[i];});
  text(c,`${s.orders.filter(o=>o.status==='delivered').length} dishes served  ·  Goal ${s.target} pts`,w/2,y+cardH-(short?18:25),12,'#7d8a6d',sans,'center');
}
