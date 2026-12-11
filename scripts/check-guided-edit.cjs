// Production renderer and stage persistence; deterministic speech/model responses.
const {app,ipcMain,dialog,BrowserWindow}=require("electron");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"roughcut-guided-"));
app.setPath("userData",path.join(dir,"profile"));app.disableHardwareAcceleration();
const input=path.join(dir,"speech.mp4"),saved=path.join(dir,"project.json");
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[input]});
dialog.showSaveDialog=async()=>({canceled:false,filePath:saved});
const calls=[];
let fail=false, codexPresent=false, badConfig=false;
const handle=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(channel,callback)=>handle(channel,async(event,...args)=>{
  if(channel==="layout:preview")throw Error("Timeline preview invoked offline rendering");
  if(channel==="asr:codex-available")return codexPresent;
  if(channel==="asr:test-llm"){calls.push(0);return badConfig && args[0]==="codex"?{ok:false,message:"测试凭据无效"}:{ok:true};}
  if(channel==="asr:available")return true;
  if(channel==="asr:transcribe"){calls.push(1);event.sender.send("asr:progress",.42);await sleep(450);return {engine:"fixture",segments:[{id:1,start:.1,end:.8,text:"hack hack",dropped:false},{id:2,start:1,end:1.5,text:"其他",words:[{text:"其",start:1,end:1.2},{text:"他",start:1.2,end:1.5}],dropped:false}]};}
  if(channel==="asr:proofread"){calls.push(2);await sleep(450);return {boundaries:[{previous:1,next:2,prefix:"其",accepted:false}],fixes:{1:[{start:0,end:1,original:"hack hack",replacement:"hack hack!",uncertain:true,accepted:false,reason:"合成测试"}]}};}
  if(channel==="asr:llm-review"){calls.push(3);event.sender.send("asr:review-progress",args[4],"模型分析",1,2);await sleep(450);if(fail)throw Error("测试审查失败");return [{id:1,verdict:"keep"},{id:2,verdict:"drop"}];}
  return callback(event,...args);
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function run(win){
 const {runFfmpeg}=await import("@roughcut/core");
 await runFfmpeg(["-f","lavfi","-i","testsrc2=s=160x90:r=8","-f","lavfi","-i","aevalsrc=if(between(t\\,1\\,3)\\,0\\,0.3*sin(2800*t)):s=16000","-t","5","-c:v","libx264","-c:a","aac",input]);
 const js=code=>win.webContents.executeJavaScript(code).catch(e=>{throw Error(code+" · "+e.message);});
 const wait=async code=>{for(let i=0;i<200;i++){if(await js(code))return;await sleep(50);}throw Error(code);};
 const click=label=>js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==="+JSON.stringify(label)+").click()");
 const openSection=async name=>{if(await js("!!document.querySelector('.spoken-tabs')")){await click(name);return;}await wait("!!document.querySelector('.spoken-card')");await js(`{const a=document.querySelector('.spoken-card>.spoken-disclosure');if(a.getAttribute('aria-expanded')!=='true')a.click();}`);await js(`{const b=Array.from(document.querySelectorAll('.spoken-options>.spoken-disclosure')).find(b=>b.textContent.startsWith(${JSON.stringify(name)}));if(b.getAttribute('aria-expanded')!=='true')b.click();}`);};
 const snapshot=async()=>{if(fs.existsSync(saved))fs.unlinkSync(saved);await click("保存项目");for(let i=0;i<100&&!fs.existsSync(saved);i++)await sleep(30);return JSON.parse(fs.readFileSync(saved)).clips[0].plan;};
 const shot=async label=>{if(process.env.ROUGHCUT_UI_EVIDENCE){await sleep(150);fs.writeFileSync(path.join(process.env.ROUGHCUT_UI_EVIDENCE,label+".png"),(await win.webContents.capturePage()).toPNG());}};
 await js("localStorage.setItem('roughcut-settings',JSON.stringify({reviewProvider:'http'}));location.reload()");
 await wait("!!document.querySelector('.project-library header button')");
 await js("document.querySelector('.project-library header button').click()");
 await wait("!!document.querySelector('.asset-card') && !document.querySelector('.asset-duration').textContent.includes('准备中')");
 for(const depth of [1,2,3]){
  await js("document.querySelector('.asset-card').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");
  await js("document.querySelector('.asset-menu button').click()");
  await wait("document.querySelectorAll('.track-item').length==="+depth+" && !document.querySelector('.banner.loading')");
  await openSection("粗剪");await click("分析停顿");await wait("!!document.querySelector('.rough-band')");
  if(depth===1){
    await click("＋ 背景");await wait("!!document.querySelector('.bg-monitor canvas')");
    await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
    await wait("!document.querySelector('.bg-block')");
    await click("＋ 背景");await wait("!!document.querySelector('.bg-monitor canvas')");
    const gesture=async(selector,x1,y1,x2,y2)=>{
      const r=await js("document.querySelector("+JSON.stringify(selector)+").getBoundingClientRect().toJSON()");
      const event=(type,x,y)=>win.webContents.sendInputEvent({type,x:Math.round(r.x+r.width*x),y:Math.round(r.y+r.height*y),button:"left",clickCount:1});
      event("mouseDown",x1,y1);event("mouseMove",x2,y2);await sleep(80);event("mouseUp",x2,y2);
    };
    await gesture(".bg-monitor canvas",.4,.4,.48,.5);await wait("!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='确认人像').disabled");
    await shot("circle-confirm");await click("确认人像");await wait("!!document.querySelector('.bg-block[aria-pressed=true]')");
    await gesture(".bg-block i:last-child",.5,.5,-28,.5);
    await shot("background-lane");
    await win.webContents.executeJavaScript("document.querySelector('button[title^=紧凑预览]').click()",true);
    await wait("!!document.querySelector('button[title^=停止]') && !!document.querySelector('.bg-monitor canvas')");
    await js("document.querySelector('button[title^=停止]').click()");
    await click("移除背景");await click("确认删除");await wait("!document.querySelector('.bg-block')");
    await click("撤销");await wait("!!document.querySelector('.bg-block')");
    await click("重做");await wait("!document.querySelector('.bg-block')");
    const still=path.join(dir,"background.png");
    await runFfmpeg(["-f","lavfi","-i","color=red:s=160x90","-frames:v","1",still]);
    const lane=await js("document.querySelector('.background-lane').getBoundingClientRect().toJSON()");
    const debug=win.webContents.debugger;debug.attach("1.3");
    try{
      const data={items:[],files:[still],dragOperationsMask:1};
      for(const type of ["dragEnter","dragOver","drop"])await debug.sendCommand("Input.dispatchDragEvent",{type,x:lane.x+35,y:lane.bottom-5,data});
    }finally{debug.detach();}
    await wait("!!document.querySelector('.bg-monitor-tools')");
    await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");await wait("!document.querySelector('.bg-block')");
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[still]});
    await click("＋ 背景");await wait("!!document.querySelector('.bg-monitor canvas')");
    await gesture(".bg-monitor canvas",.4,.4,.48,.5);await click("确认人像");
    await wait("!!document.querySelector('.bg-monitor img') && document.querySelector('.bg-monitor img').naturalWidth===160");
    await sleep(250);
    const pixel=await js("document.querySelector('.bg-monitor canvas').getBoundingClientRect().toJSON()");
    const sample=(await win.webContents.capturePage({x:Math.round(pixel.x+pixel.width*.2),y:Math.round(pixel.y+pixel.height*.2),width:2,height:2})).toBitmap();
    assert.ok(sample[2]>235&&sample[1]<20&&sample[0]<20,"Monitor should show red background");

    await snapshot();
    const savedClip=JSON.parse(fs.readFileSync(saved)).clips[0];
    const {exportCut}=await import("@roughcut/core");
    const composed=path.join(dir,"composed.mp4"),pixels=path.join(dir,"sample.rgb");
    await exportCut(savedClip.plan,{output:composed,presenter:savedClip.layout.layout});
    await runFfmpeg(["-ss","0.1","-i",composed,"-vf","crop=2:2:8:8","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo",pixels]);
    const rgb=fs.readFileSync(pixels);assert.ok(rgb[0]>235&&rgb[1]<20&&rgb[2]<20);
    await shot("background-image");
    await click("移除背景");await click("确认删除");await wait("!document.querySelector('.bg-block')");
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[input]});
    await openSection("粗剪");
    const base=await snapshot();
    await js("const s=document.querySelector('.slider-field input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'.55');s.dispatchEvent(new Event('input',{bubbles:true}));");
    await sleep(350);assert.deepEqual(await snapshot(),base);
    assert.ok(await js("!document.querySelector('.rough-debug').open"));
    win.setContentSize(1100,700);
    await js("document.querySelector('.rough-debug').open=true");
    const visibleAction=label=>js(`{const b=Array.from(document.querySelectorAll('.rough-footer button')).find(el=>el.textContent===${JSON.stringify(label)}),r=b.getBoundingClientRect();b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}`);
    await wait("document.querySelector('.rough-scroll').scrollHeight>document.querySelector('.rough-scroll').clientHeight");
    assert.ok(await visibleAction("确认粗剪"));
    await click("确认粗剪");assert.ok(await visibleAction("应用到主轨"));await shot("rough-pending");await click("取消");assert.deepEqual(await snapshot(),base);
    await click("确认粗剪");await click("应用到主轨");await wait("!document.querySelector('.banner.loading') && !document.querySelector('.rough-confirm')");
    const after=await snapshot();assert.ok(after.confirmedStage);
    await click("平滑接缝");await wait("!!document.querySelector('.seam-pin')");
    await js("document.querySelector('.seam-pin').click()");
    await wait("document.querySelector('.seam-listen')?.textContent.includes('循环试听中')");
    await shot("smooth-seams");await click("原声");await click("结束试听");await click("平滑接缝");
    assert.deepEqual(await snapshot(),after);assert.ok(after.stats.outputDuration<base.stats.outputDuration-0.5);
  }
  await openSection("AI 剪辑");await wait("!!document.querySelector('.pipeline-card')");
  calls.length=0;
  if(depth===1){
    await click("开始 AI 剪辑");await wait("!!document.querySelector('.pipeline-meter')");
    await js("document.querySelector('.pipeline-card footer .btn').click()");
    await sleep(500);await wait("!document.querySelector('.review-panel')");
    await click("继续 AI 剪辑");
  }
  if(depth===2){
    codexPresent=true;badConfig=true;
    await click("⚙ 模型配置");
    await js("const key=document.querySelector('.settings-dialog input[type=password]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(key,'synthetic');key.dispatchEvent(new Event('input',{bubbles:true}))");
    await click("保存");
    await click("独立窗口 ↗");await wait("!!document.querySelector('.trim-workspace.detached')");
    const inspector=BrowserWindow.getAllWindows().find(w=>w!==win);
    await inspector.webContents.executeJavaScript("document.querySelector('.inspector-grip button').click()");
    await wait("!!document.querySelector('.inspector-anchor .pipeline-card')");
    badConfig=true;await click("开始 AI 剪辑");await wait("document.querySelector('[role=alert]')?.textContent.includes('测试凭据无效')");
    assert.deepEqual(calls,[0,0]);badConfig=false;
    await click("⚙ 模型配置");await click("重新检测");await click("保存");await js("document.querySelector('.pipeline-card[data-phase=failure] footer .primary').click()");
    await wait("document.querySelector('.pipeline-meter')?.getAttribute('aria-valuenow')==='42'");
    await wait("!!document.querySelector('.pipeline-card[data-phase=proofread] [role=progressbar]')");
    await shot("proof-progress");
    await wait("document.querySelector('.pipeline-meter')?.getAttribute('aria-valuenow')==='50'");
  }
  if(depth===3){
    fail=true;await click("开始 AI 剪辑");await wait("document.querySelector('[role=alert]')?.textContent.includes('测试审查失败')");
    assert.equal(await js("document.querySelector('.pipeline-card[data-phase=failure] h3').textContent.trim()"),"!审查 失败");
    await shot("review-failed");fail=false;await js("document.querySelector('.pipeline-card[data-phase=failure] footer .primary').click()");
  }
  await wait("document.querySelector('.pipeline-card[data-phase=complete] h3')?.textContent.includes('AI 剪辑完成')");
  assert.deepEqual(calls,depth===1?[1,1]:depth===2?[0,0,0,0,1,2,3]:[1,2,3,3]);
  if(depth===2){
    await shot("completion");
    await click("采纳全部 3 项");await click("确认采纳");await click("撤销本次采纳");
    await click("校对");await click("一键采纳（2）");await wait("document.querySelector('.proof-heading button').textContent==='已全部采纳'");await click("撤销修改");await click("字幕");
    await wait("Array.from(document.querySelectorAll('.caption-row input')).some(el=>el.value==='hack hack其')");
    await click("AI 剪辑");await click("校对");await click("撤销归并");
  }
  if(depth===1){assert.equal(await js("document.querySelectorAll('.spoken-tabs button').length"),4);continue;}
  await click("字幕");await wait("!!document.querySelector('.caption-editor')");
  await js("let field=document.querySelector('.caption-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'hack');field.dispatchEvent(new Event('input',{bubbles:true}))".replace("let field","var field"));
  await wait("document.querySelectorAll('.caption-row').length===" + depth + " && document.querySelector('.caption-count').textContent.includes('" + (depth*2) + " 处')");
  await click("全部替换");await wait("!document.querySelector('.caption-row')");await click("撤销替换");
  await wait("document.querySelectorAll('.caption-row').length==="+depth);

 }
 // Use the real transport across a same-source split and a second asset.
 const other=path.join(dir,"second.mp4");
 fs.copyFileSync(input,other);
 dialog.showOpenDialog=async()=>({canceled:false,filePaths:[other]});
 await js("document.querySelector('.project-library header button').click()");
 await wait("document.querySelectorAll('.asset-card').length===2 && !document.querySelector('.banner.loading')");
 await js("document.querySelectorAll('.asset-card')[1].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");
 await js("document.querySelector('.asset-menu button').click()");
 await wait("document.querySelectorAll('.track-item').length===4 && !document.querySelector('.banner.loading')");
 const locate=(index,ratio)=>js(`{const el=document.querySelectorAll('.track-item')[${index}],r=el.getBoundingClientRect();el.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,clientX:r.left+r.width*${ratio}}))}`);
 await locate(2,.8);await wait("!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('分割片段')).disabled");
 await click("分割片段");
 await wait("document.querySelectorAll('.track-item').length===5 && !document.querySelector('.banner.loading')");
 await locate(2,.90);await wait("document.querySelectorAll('.track-item')[2].getAttribute('aria-pressed')==='true'");
 win.webContents.setBackgroundThrottling(false);
 await wait("!!document.querySelector('button[title^=紧凑预览]') && !document.querySelector('.banner.loading')");
 await win.webContents.executeJavaScript("document.querySelector('button[title^=紧凑预览]').click()",true);
 // Transport advances independently of the clip selected for editing.
 const playheadInside=index=>wait(`(()=>{const x=document.querySelector('.track-playhead').getBoundingClientRect().left;
   const clip=document.querySelectorAll('.track-item')[${index}].getBoundingClientRect();return x>=clip.left && x<clip.right;})()`);
 await playheadInside(3);await playheadInside(4);
 await wait("!!document.querySelector('button[title^=停止]')");
 await wait("!!document.querySelector('button[title^=紧凑预览]')");
 await locate(2,.5);
 await js("document.querySelectorAll('.track-item')[2].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");
 await click("移除片段");
 await wait("document.querySelectorAll('.track-item').length===4");
 await openSection("AI 剪辑");await click("字幕");
 await wait("Array.from(document.querySelectorAll('.caption-row input')).filter(el=>el.value==='hack hack').length===2");
 await shot("retained-track-captions");
 // Reopen a legacy per-clip layout, then drag a library recording across two main instances.
 await snapshot();
 const fixture=JSON.parse(fs.readFileSync(saved)),source=fixture.clips.find(c=>c.plan);
 const first={...source,id:"first"},second={...source,id:"second"};
 const span=first.plan.stats.outputDuration;
 const circle={x:.8,y:.7,size:.3,focusX:.4,focusY:.5,cropSize:.4};
 first.layout={sourceCoordinates:false,keep:first.plan.keepSegments,layout:{mode:"circle",circle,clips:[{path:input,kind:"video",start:0,from:0,to:.5,holds:[],circle}]}};
 delete second.layout;
 const legacy={...fixture,clips:[first,second],selected:"first"};
 delete legacy.backgrounds;
 await require("./import-test-project.cjs")(js,dir,"legacy.json",legacy);
 await wait("document.querySelectorAll('.track-item').length===2 && document.querySelectorAll('.bg-block').length===1 && !document.querySelector('.banner.loading')");
 await js(`{const el=document.querySelector('.background-lane'),r=document.querySelector('.track-item').getBoundingClientRect(),dataTransfer=new DataTransfer();dataTransfer.setData('roughcut/assets',JSON.stringify([${JSON.stringify(first.asset)}]));el.dispatchEvent(new DragEvent('drop',{bubbles:true,clientX:r.right-r.width*.15,dataTransfer}));}`);
 await wait("!!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='确认人像')");
 const rect=await js("document.querySelector('.bg-monitor canvas').getBoundingClientRect().toJSON()");
 for(const [type,dx,dy] of [["mouseDown",.4,.4],["mouseMove",.50,.50],["mouseUp",.50,.50]]){
   win.webContents.sendInputEvent({type,x:Math.round(rect.x+rect.width*dx),y:Math.round(rect.y+rect.height*dy),button:"left",clickCount:1});await sleep(60);
 }
 await click("确认人像");await snapshot();
 const across=JSON.parse(fs.readFileSync(saved)).clips;
 const added=across[0].layout.layout.clips.find(c=>across[1].layout.layout.clips.some(v=>v.instanceId===c.instanceId));
 assert.ok(added&&across[1].layout.layout.clips.some(c=>c.instanceId===added.instanceId && c.offset>0));
 assert.deepEqual(across[0].layout.layout.clips[0].circle,circle);
 console.log("PASS legacy layout, library drag across clips, independent confirmed crop and source offsets");
 console.log("PASS real playback crossed split and different-file seams and ended on last clip");
 console.log("PASS rough draft/cancel/commit, model preflight, transcript fallback, review retry, scoped caption filter/replace/undo");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>run(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
