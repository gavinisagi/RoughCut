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
let fail=false, badConfig=false;
const handle=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(channel,callback)=>handle(channel,async(event,...args)=>{
  if(channel==="asr:test-llm"){calls.push(0);return badConfig?{ok:false,message:"测试凭据无效"}:{ok:true};}
  if(channel==="asr:available")return true;
  if(channel==="asr:transcribe"){calls.push(1);event.sender.send("asr:progress",.42);await sleep(450);return {engine:"fixture",segments:[{id:1,start:.1,end:.8,text:"hack hack",dropped:false},{id:2,start:1,end:1.5,text:"其他",words:[{text:"其",start:1,end:1.2},{text:"他",start:1.2,end:1.5}],dropped:false}]};}
  if(channel==="asr:proofread"){calls.push(2);await sleep(450);return {boundaries:[{previous:1,next:2,prefix:"其",accepted:false}],fixes:{1:[{start:0,end:1,original:"hack hack",replacement:"hack hack!",uncertain:true,accepted:false,reason:"合成测试"}]}};}
  if(channel==="asr:llm-review"){calls.push(3);event.sender.send("asr:review-progress",args[4],"模型分析",1,2);await sleep(450);if(fail)throw Error("测试审查失败");return [{id:1,verdict:"keep"}];}
  return callback(event,...args);
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function run(win){
 const {runFfmpeg}=await import("@roughcut/core");
 await runFfmpeg(["-f","lavfi","-i","testsrc2=s=160x90:r=8","-f","lavfi","-i","aevalsrc=if(between(t\\,1\\,3)\\,0\\,0.3*sin(2800*t)):s=16000","-t","5","-c:v","libx264","-c:a","aac",input]);
 const js=code=>win.webContents.executeJavaScript(code).catch(e=>{throw Error(code+" · "+e.message);});
 const wait=async code=>{for(let i=0;i<200;i++){if(await js(code))return;await sleep(50);}throw Error(code);};
 const click=label=>js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==="+JSON.stringify(label)+").click()");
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
  await click("粗剪");await wait("!!document.querySelector('.rough-band')");
  if(depth===1){
    const base=await snapshot();
    await js("const s=document.querySelector('.slider-field input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'.55');s.dispatchEvent(new Event('input',{bubbles:true}));");
    await sleep(350);assert.deepEqual(await snapshot(),base);
    assert.ok(await js("!document.querySelector('.rough-debug').open"));
    await click("确认粗剪");await shot("rough-pending");await click("取消");assert.deepEqual(await snapshot(),base);
    await click("确认粗剪");await click("应用到主轨");await wait("!document.querySelector('.banner.loading') && !document.querySelector('.rough-confirm')");
    const after=await snapshot();assert.ok(after.confirmedStage);assert.ok(after.stats.outputDuration<base.stats.outputDuration-0.5);
  }
  await click("AI 剪辑");await wait("!!document.querySelector('.pipeline-card')");
  calls.length=0;
  if(depth===1){await click("仅生成转录");}
  if(depth===2){
    await click("模型设置");
    await js("{const select=document.querySelector('.settings-dialog select');select.value='codex';select.dispatchEvent(new Event('change',{bubbles:true}));}");
    await click("保存");
    await click("独立窗口 ↗");await wait("!!document.querySelector('.trim-workspace.detached')");
    const inspector=BrowserWindow.getAllWindows().find(w=>w!==win);
    await inspector.webContents.executeJavaScript("document.querySelector('.inspector-grip button').click()");
    await wait("!!document.querySelector('.inspector-anchor .pipeline-card')");
    badConfig=true;await click("开始 AI 剪辑");await wait("document.querySelector('[role=alert]')?.textContent.includes('测试凭据无效')");
    assert.deepEqual(calls,[0]);badConfig=false;await click("从未完成步骤重试");
    await wait("document.querySelector('.pipeline-meter')?.getAttribute('aria-valuenow')==='42'");
    await wait("document.querySelector('.pipeline-meter')?.getAttribute('aria-label')==='校对进度'");
    await shot("proof-progress");
    await wait("document.querySelector('.pipeline-meter')?.getAttribute('aria-valuenow')==='50'");
  }
  if(depth===3){
    fail=true;await click("开始 AI 剪辑");await wait("document.querySelector('[role=alert]')?.textContent.includes('测试审查失败')");
    assert.equal(await js("document.querySelector('.review-stages [aria-pressed=true]').textContent"),"审查");
    await shot("review-failed");fail=false;await click("从未完成步骤重试");
  }
  await wait("document.querySelector('.pipeline-card .wide').textContent==='已完成'");
  assert.deepEqual(calls,depth===1?[1]:depth===2?[0,0,1,2,3]:[0,1,2,3,0,3]);
  if(depth===2){
    await click("校对");await click("一键采纳（1）");await wait("document.querySelector('.proof-heading button').textContent==='已全部采纳'");await click("撤销修改");await click("确认断句");await click("字幕");
    await wait("Array.from(document.querySelectorAll('.caption-row input')).some(el=>el.value==='hack hack其')");
    await click("AI 剪辑");await click("校对");await click("撤销归并");
  }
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
 await win.webContents.executeJavaScript("document.querySelector('.transport-buttons .accent').click()",true);
 await wait("document.querySelectorAll('.track-item')[3].getAttribute('aria-pressed')==='true'");
 await wait("document.querySelectorAll('.track-item')[4].getAttribute('aria-pressed')==='true'");
 await wait("!!document.querySelector('button[title^=停止]')");
 await wait("!!document.querySelector('button[title^=紧凑预览]')");
 await locate(2,.5);
 await js("document.querySelectorAll('.track-item')[2].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");
 await click("移除片段");
 await wait("document.querySelectorAll('.track-item').length===4");
 await click("字幕");
 await wait("Array.from(document.querySelectorAll('.caption-row input')).filter(el=>el.value==='hack hack').length===2");
 await shot("retained-track-captions");
 console.log("PASS real playback crossed split and different-file seams and ended on last clip");
 console.log("PASS rough draft/cancel/commit, model preflight, transcript fallback, review retry, scoped caption filter/replace/undo");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>run(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
