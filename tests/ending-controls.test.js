import test from 'node:test';
import assert from 'node:assert/strict';
import { drawHUD,endingLayout } from '../src/hud.js';
import { canRestartFromUI } from '../src/shift-controls.js';
import { createStudioBridge } from '../src/studio.js';

const close=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);

test('the end card reserves a real 44 px button without clipping or covering its goal',()=>{
  const displays=[
    [720,1280,123,219], [1280,720,360,202.5],
    [720,1280,360,640], [1280,720,640,360], [900,900,360,360],
    [720,1280,432,768], [1280,720,960,540], [900,900,600,600],
  ];
  for(const[width,height,displayWidth,displayHeight]of displays){
    const layout=endingLayout(width,height,{displayWidth,displayHeight}),button=layout.button,scale=layout.displayScale;
    const label=`${displayWidth}×${displayHeight}`;
    const left=layout.offsetX+(button.x-button.width/2)*scale,right=left+button.width*scale;
    const top=layout.offsetY+(button.y-button.height/2)*scale,bottom=top+button.height*scale;
    close(bottom-top,44);assert.ok(left>=0&&right<=displayWidth,`${label}: button clips the stage`);
    assert.ok(top>=0&&bottom<=displayHeight,`${label}: button clips vertically`);
    assert.ok(button.x-button.width/2>=layout.x&&button.x+button.width/2<=layout.x+layout.width,`${label}: button exceeds its card`);
    assert.ok(button.y+button.height/2<layout.y+layout.height,`${label}: card does not contain button`);
    assert.ok(button.y-button.height/2>=layout.goalBaseline+7,`${label}: button covers the goal text`);
    assert.ok((button.y-button.height/2-layout.goalBaseline-7)*scale>=8-1e-7,`${label}: focus ring covers the goal text`);
    assert.ok(layout.y>=0&&layout.y+layout.height<=layout.h,`${label}: card exceeds the capture`);
    assert.ok(button.reserveHeight>=44&&button.reserveHeight*scale>=44);
  }
});

test('normal display sizes preserve the established end-card spacing',()=>{
  for(const[width,height]of[[360,640],[640,360],[360,360]]){
    const layout=endingLayout(width,height,{displayWidth:width,displayHeight:height});
    close(layout.height,232);close(layout.width,328);close(layout.button.y-layout.y,197);
  }
});

test('captured card and cached DOM geometry share the same displayed-size layout',()=>{
  const ending=endingLayout(720,1280,{displayWidth:123,displayHeight:219}),rectangles=[],labels=[];
  const context=new Proxy({
    roundRect:(...args)=>rectangles.push(args),fillText:(value,x,y)=>labels.push({value,x,y}),
    measureText:value=>({width:String(value).length*10}),
  },{get:(object,key)=>key in object?object[key]:()=>{}});
  const state={status:'complete',day:2,reachedTarget:false,score:210,maxScore:300,target:240,orders:[{outcome:'expired'},{outcome:'delivered'}]};
  drawHUD(context,state,{width:720,height:1280,displayWidth:123,displayHeight:219,ending});
  assert.deepEqual(rectangles[0].slice(0,4),[ending.x,ending.y,ending.width,ending.height]);
  const goal=labels.find(label=>label.value.includes('Goal'));
  close(goal.y,ending.goalBaseline);
  assert.ok(goal.y+7<ending.button.y-ending.button.height/2);
});

test('UI restart guard preserves a pending hosted take until its stop is accepted',()=>{
  let accept=false,reset=0;
  const bridge=createStudioBridge({canvas:{},controls:[],prepareRestart(){reset++;},launch(){},setHostedUI(){}});
  bridge.registration.recording.onCaptureStart({requestStop:()=>accept});
  const permission=()=>canRestartFromUI({ready:true,status:'complete',closingHeldSeconds:3,capturePending:bridge.capturePending});
  assert.equal(permission(),false);
  assert.equal(bridge.notifyOutroComplete(),false);
  assert.equal(permission(),false,'A paused take must still block Space, replay, settings and Next day.');
  assert.equal(bridge.capturePending,true);assert.equal(reset,0);
  accept=true;assert.equal(bridge.notifyOutroComplete(),true);assert.equal(permission(),true);
});

test('UI restarts wait for local finalization and the rendered hold, while SDK prepareRestart stays explicit',()=>{
  const complete={ready:true,status:'complete',closingHeldSeconds:3};
  assert.equal(canRestartFromUI({...complete,closingHeldSeconds:2.999}),false);
  assert.equal(canRestartFromUI({...complete,recordingBusy:true}),false);
  assert.equal(canRestartFromUI({...complete,preparing:true}),false);
  assert.equal(canRestartFromUI({...complete,ready:false}),false);
  assert.equal(canRestartFromUI(complete),true);
  assert.equal(canRestartFromUI({ready:true,status:'ready'}),true,'A fresh launch has no outro to wait for.');
  let reset=0;
  const bridge=createStudioBridge({canvas:{},controls:[],prepareRestart(){reset++;},launch(){},setHostedUI(){}});
  bridge.registration.recording.onCaptureStart({requestStop:()=>false});
  assert.equal(canRestartFromUI({...complete,capturePending:bridge.capturePending}),false);
  bridge.registration.recording.prepareRestart();
  assert.equal(reset,1,'The SDK prepares its next capture through the unguarded recording contract.');
  assert.equal(bridge.capturePending,false);
});
