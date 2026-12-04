const sans = '"Noto Sans Thai", sans-serif';
const serif = '"Cormorant Garamond", Georgia, serif';
const clamp = (n,a=0,b=1)=>Math.max(a,Math.min(b,n));
export const formatTime = seconds => { const n=Math.max(0,Math.ceil(seconds||0));return `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`; };

function rounded(c,x,y,w,h,r,fill,stroke){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}}
function text(c,value,x,y,size,color='#fdf6e5',family=sans,align='left',weight='400'){c.font=`${weight} ${size}px ${family}`;c.fillStyle=color;c.textAlign=align;c.textBaseline='alphabetic';c.fillText(value,x,y);}
function wrapped(c,value,width,size,{maxLines=20,weight='400',family=sans}={}){
  c.font=`${weight} ${size}px ${family}`;
  const parts=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('th',{granularity:'word'}).segment(value)].map(s=>s.segment):[...value];
  const result=[];let line='';
  const append=()=>{if(line.trim())result.push(line.trim());line='';};
  for(const part of parts){
    if(c.measureText(line+part).width<=width){line+=part;continue;}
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
      const titleRows=wrapped(c,ready?'เช้าวันใหม่กำลังรอคุณ':order.recipe.name,titleWidth,titleSize,{maxLines:2,weight:'500'});
      const titleBottom=drawLines(c,titleRows,pad,77,titleSize,'#fff8e4',{lineHeight:1.35,weight:'500'});
      text(c,ready?'เริ่มกะ แล้วปล่อยให้เชฟดูแลทุกจาน':`โต๊ะ ${String(order.table).padStart(2,'0')}  ·  ${order.customerName}`,pad,Math.max(104,titleBottom+6),12,'#e4e4cb');
    }
    if(!ready){
      const ty=reading&&short?7:61,th=reading&&short?47:53;
      rounded(c,tx,ty,tw,th,8,'rgba(246,241,219,.95)');text(c,formatTime(order.timer),tx+tw/2,ty+(reading&&short?22:25),24,state.timerWarning?'#a66f2c':'#344d36',serif,'center','600');
      text(c,order.outcome==='success'?'ส่งทันเวลา':order.outcome==='expired'?'หมดเวลา':'เวลาที่เหลือ',tx+tw/2,ty+th-(reading&&short?5:9),10,'#7b8168',sans,'center');
    }
  }
  const bottom=c.createLinearGradient(0,h-170,0,h);bottom.addColorStop(0,'rgba(27,42,30,0)');bottom.addColorStop(1,'rgba(27,42,30,.70)');c.fillStyle=bottom;c.fillRect(0,h-170,w,170);
  const pillWidth=portrait?w-2*pad:Math.min(w-2*pad,480),pillX=(w-pillWidth)/2;
  if(!reading&&!compactEnding){
    rounded(c,pillX,h-78,pillWidth,51,9,'rgba(250,246,229,.94)');
    const everyOrderDelivered=state.orders.every(o=>o.status==='delivered');
    const message=ready?'พร้อมเปิดร้าน · แตะเริ่มกะเช้า':state.status==='complete'?'จบกะเช้าแล้ว · ขอบคุณที่มาด้วยกัน':state.status==='closing'?(everyOrderDelivered?'ส่งครบแล้ว กำลังปิดยอดกะนี้':'กะสิ้นสุดแล้ว กำลังปิดยอดวันนี้'):state.phase.label;
    text(c,message,pillX+pillWidth/2,h-56,12,'#3f563c',sans,'center','500');
    const dotsWidth=54,dotStart=(w-dotsWidth)/2;
    state.orders.forEach((o,i)=>{c.beginPath();c.arc(dotStart+i*27,h-41,2.3,0,Math.PI*2);c.fillStyle=o.outcome==='expired'?'#b48756':o.status==='delivered'?'#426845':i===state.index?'#af9b64':'#d1d7be';c.fill();});
  }
  text(c,'slowly made, warmly served',w/2,h-13,9,'#e4ddc4',serif,'center');
  if(!ready&&!reading&&!['closing','complete'].includes(state.status)){
    const cook=order.menu==='egg'?state.food.eggDoneness:(state.food.toastSides[0]+state.food.toastSides[1])/2;
    if(cook>.03&&state.food.plateLocation==='board'){
      const x=pad,y=h-108;rounded(c,x,y,96,3,2,'rgba(255,249,221,.25)');rounded(c,x,y,96*clamp(cook),3,2,cook>1.1?'#be8852':'#e9d5a3');text(c,cook<.35?'กำลังสุก':cook<.75?'เริ่มเหลือง':cook<=1.1?'สีเหลืองกำลังดี':'เริ่มเกรียม',x,y-7,9,'#fcf2d7');
    }
    text(c,`${state.score} / ${state.target}`,w-pad,h-102,12,'#fff4d6',serif,'right','600');
  }
  if(reading)drawRecipe(c,state,w,h,portrait);
  if(state.status==='closing'||state.status==='complete')drawEnding(c,state,w,h,portrait);
  if(state.status==='paused'){
    c.fillStyle='rgba(30,43,30,.25)';c.fillRect(0,0,w,h);rounded(c,w/2-83,h/2-38,166,76,12,'rgba(251,247,230,.96)');text(c,'พักเชฟสักครู่',w/2,h/2-1,18,'#39523a',serif,'center','600');text(c,'เวลาและอาหารจะหยุดรอคุณ',w/2,h/2+21,10,'#79836b',sans,'center');
  }
  c.restore();
}

function drawRecipe(c,s,w,h,portrait){
  if(h<500){drawCompactRecipe(c,s,w,h);return;}
  const cardW=Math.min(w-32,portrait?360:430),innerW=cardW-48,bodySize=13.5,lineHeight=1.5;
  const nameRows=wrapped(c,s.currentOrder.recipe.name,innerW,16,{maxLines:2,weight:'500'});
  const ingredientRows=s.currentOrder.recipe.ingredients.map(value=>wrapped(c,value,innerW,bodySize));
  const stepRows=s.currentOrder.recipe.steps.map(value=>wrapped(c,value,innerW-24,bodySize));
  const nameHeight=nameRows.length*22;
  const ingredientsHeight=ingredientRows.reduce((sum,rows)=>sum+rows.length*bodySize*lineHeight+3,0);
  const stepsHeight=stepRows.reduce((sum,rows)=>sum+rows.length*bodySize*lineHeight+10,0);
  const cardH=Math.min(h-164,Math.max(398,193+nameHeight+ingredientsHeight+stepsHeight));
  const x=(w-cardW)/2,y=Math.max(140,Math.min((h-cardH)/2,h-cardH-24));
  c.save();c.shadowColor='rgba(25,36,24,.22)';c.shadowBlur=25;c.shadowOffsetY=8;rounded(c,x,y,cardW,cardH,3,'#faf3dc');c.restore();
  c.strokeStyle='#ddd1af';c.lineWidth=.6;c.strokeRect(x+10,y+10,cardW-20,cardH-20);
  text(c,'FROM OUR RECIPE BOOK',w/2,y+28,9,'#8c8d70',sans,'center');
  drawLines(c,nameRows,w/2,y+57,16,'#354c34',{lineHeight:22/16,align:'center',weight:'500'});
  text(c,`สำหรับโต๊ะ ${String(s.currentOrder.table).padStart(2,'0')}`,w/2,y+57+nameHeight+4,12,'#83876c',sans,'center');
  const innerX=x+24;let yy=y+nameHeight+91;
  text(c,'วัตถุดิบ',innerX,yy,13.5,'#6c7a56',sans,'left','600');yy+=24;
  ingredientRows.forEach(rows=>{yy=drawLines(c,rows,innerX,yy,bodySize,'#69725c',{lineHeight})+3;});
  c.strokeStyle='#ded4b7';c.beginPath();c.moveTo(innerX,yy+2);c.lineTo(innerX+innerW,yy+2);c.stroke();yy+=28;
  stepRows.forEach((rows,i)=>{text(c,`${i+1}`,innerX,yy,14,'#b09255',serif,'left','600');yy=drawLines(c,rows,innerX+24,yy,bodySize,'#536349',{lineHeight})+10;});
  text(c,'เชฟกำลังอ่าน · เวลายังคงเดิน',w/2,y+cardH-24,12,'#8b8c72',sans,'center');
}

function drawCompactRecipe(c,s,w,h){
  const columns=w>500,cardW=Math.min(w-24,columns?600:360),padding=columns?20:18,innerW=cardW-padding*2;
  const bodySize=13,lineHeight=18/13,gap=24,columnW=columns?(innerW-gap)/2:innerW;
  const titleRows=wrapped(c,s.currentOrder.recipe.name,innerW,14.5,{maxLines:2,weight:'500'});
  const titleExtra=(titleRows.length-1)*20;
  const ingredients=s.currentOrder.recipe.ingredients.map(value=>wrapped(c,value,columnW,bodySize));
  const steps=s.currentOrder.recipe.steps.map(value=>wrapped(c,value,columnW-22,bodySize));
  const ingredientHeight=ingredients.reduce((sum,rows)=>sum+rows.length*18+(columns?4:0),0);
  const stepsHeight=steps.reduce((sum,rows)=>sum+rows.length*18+(columns?9:4),0);
  const contentHeight=columns?Math.max(ingredientHeight,stepsHeight):ingredientHeight+12+stepsHeight;
  const naturalHeight=(columns?101:86)+titleExtra+contentHeight+28;
  const cardH=Math.min(h-74,naturalHeight),x=(w-cardW)/2,y=Math.max(62,(h-cardH)/2);
  c.save();c.shadowColor='rgba(25,36,24,.22)';c.shadowBlur=18;c.shadowOffsetY=5;rounded(c,x,y,cardW,cardH,5,'#faf3dc');c.restore();
  c.strokeStyle='#ddd1af';c.lineWidth=.6;c.strokeRect(x+8,y+8,cardW-16,cardH-16);
  drawLines(c,titleRows,w/2,y+25,14.5,'#354c34',{lineHeight:20/14.5,align:'center',weight:'500'});
  text(c,`สูตรสำหรับโต๊ะ ${String(s.currentOrder.table).padStart(2,'0')}`,w/2,y+44+titleExtra,12,'#7d876a',sans,'center');
  const left=x+padding;let yy=y+(columns?101:86)+titleExtra;
  text(c,'วัตถุดิบ',left,yy-22,13,'#64754f',sans,'left','600');
  for(const rows of ingredients)yy=drawLines(c,rows,left,yy,bodySize,'#5f7056',{lineHeight})+(columns?4:0);
  const stepX=columns?left+columnW+gap:left;
  if(columns){yy=y+101+titleExtra;text(c,'วิธีทำ',stepX,yy-22,13,'#64754f',sans,'left','600');c.strokeStyle='#e1d7bd';c.beginPath();c.moveTo(stepX-gap/2,y+72+titleExtra);c.lineTo(stepX-gap/2,y+cardH-37);c.stroke();}
  else{c.strokeStyle='#ded4b7';c.beginPath();c.moveTo(left,yy+1);c.lineTo(left+innerW,yy+1);c.stroke();yy+=12;}
  steps.forEach((rows,i)=>{text(c,String(i+1),stepX,yy,13,'#a48448',serif,'left','600');yy=drawLines(c,rows,stepX+22,yy,bodySize,'#536349',{lineHeight})+(columns?9:4);});
  text(c,'เชฟกำลังอ่าน · เวลายังคงเดิน',w/2,y+cardH-15,12,'#8b8c72',sans,'center');
}

function drawEnding(c,s,w,h,portrait){
  const short=h<500,cardW=Math.min(w-(short?24:32),430),padding=short?20:24,scoreColumn=short?78:86,nameWidth=cardW-padding*2-scoreColumn-14;
  const rows=s.orders.map(o=>({order:o,name:wrapped(c,o.recipe.name,nameWidth,13,{maxLines:3})}));
  const rowHeights=rows.map(row=>Math.max(short?28:33,row.name.length*19+(short?7:10)));
  const cardH=Math.min(h-(short?24:100),(short?207:330)+rowHeights.reduce((sum,value)=>sum+value,0));
  const x=(w-cardW)/2,y=(h-cardH)/2;
  c.save();c.shadowColor='rgba(30,40,25,.22)';c.shadowBlur=30;c.shadowOffsetY=8;rounded(c,x,y,cardW,cardH,12,'#faf5e4');c.restore();
  if(!short){sun(c,w/2,y+39,15,'#b18d4e');text(c,'THE MORNING, WELL SPENT',w/2,y+72,9,'#8a8e72',sans,'center');}
  text(c,s.reachedTarget?'A lovely morning.':'A new day awaits.',w/2,y+(short?37:109),short?28:32,'#3d593f',serif,'center');
  text(c,s.reachedTarget?'ทำได้ถึงเป้าหมายประจำวัน':'ลองอีกเช้าด้วยจังหวะใหม่',w/2,y+(short?61:137),short?12:13,'#7a856b',sans,'center');
  const scoreSize=short?48:61,suffixSize=short?18:21,scoreY=y+(short?114:205);
  c.font=`500 ${scoreSize}px ${serif}`;const scoreWidth=c.measureText(String(s.score)).width;c.font=`400 ${suffixSize}px ${serif}`;const suffix=`/ ${s.maxScore}`,suffixWidth=c.measureText(suffix).width;
  const scoreX=(w-scoreWidth-suffixWidth-10)/2;
  text(c,String(s.score),scoreX,scoreY,scoreSize,'#34523a',serif,'left','500');text(c,suffix,scoreX+scoreWidth+10,scoreY,suffixSize,'#8c967c',serif,'left');
  for(let i=0;i<3;i++)star(c,w/2-26+i*26,y+(short?136:228),7,s.score>=80*(i+1)?'#b29558':'#ddd9c2');
  c.strokeStyle='#ddd4b8';c.lineWidth=.7;c.beginPath();c.moveTo(x+padding,y+(short?153:251));c.lineTo(x+cardW-padding,y+(short?153:251));c.stroke();
  let yy=y+(short?179:280);
  rows.forEach(({order:o,name},i)=>{drawLines(c,name,x+padding,yy,13,'#5f7056',{lineHeight:19/13});text(c,o.outcome==='expired'?'หมดเวลา':`${o.score} คะแนน`,x+cardW-padding,yy,13,o.outcome==='expired'?'#997344':'#3f5b3c',sans,'right','500');yy+=rowHeights[i];});
  text(c,`เสิร์ฟ ${s.orders.filter(o=>o.status==='delivered').length} จาน  ·  เป้าหมาย ${s.target} คะแนน`,w/2,y+cardH-(short?18:25),12,'#7d8a6d',sans,'center');
}
