// Production renderer and stage persistence; deterministic speech/model responses.
const {app,ipcMain,dialog,BrowserWindow}=require("electron");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"roughcut-guided-"));
app.setPath("userData",path.join(dir,"profile"));app.disableHardwareAcceleration();
if(process.platform==="darwin"&&process.env.ROUGHCUT_HIDDEN_TEST)app.setActivationPolicy("prohibited");
const input=path.join(dir,"speech.mp4"),saved=path.join(dir,"project.json");
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[input]});
dialog.showSaveDialog=async()=>({canceled:false,filePath:saved});
const calls=[];let jointPass=0;
const healthMode=process.env.ROUGHCUT_MODEL_HEALTH==="1", probes=[];
let resolveProbe;
let codexPresent=true,codexPresentForBasic=false;
let fail=false, badConfig=false;
const handle=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(channel,callback)=>handle(channel,async(event,...args)=>{
  if(channel==="captions:group")return {ends:args[1].required,glue:[],marks:[]};
  if(channel==="chapters:analyze")return [];
  if(channel==="layout:preview")throw Error("Timeline preview invoked offline rendering");
  if(process.env.ROUGHCUT_JOINT_TEST&&channel==="asr:codex-available")return true;
  if(channel==="filler:audio"){assert.equal(calls.at(-1),3);calls.push(4);return {text:"",words:[]};}
  if(channel==="speech:anchors"){calls.push(3);const selected=args[0].find(row=>row.text==="hack hack!其");assert.ok(selected);return jointPass++===0?[]:[{id:selected.id,anchor:selected.text,reason:"Repeated word"}];}
  if(channel==="asr:codex-available")return healthMode?codexPresent:!!process.env.ROUGHCUT_AI_STATES||codexPresentForBasic;
  if(healthMode&&channel==="asr:test-llm"){
    probes.push(args[0]==="codex"?"codex":"http");
    if(args[0]!=="codex")return {ok:true};
    return new Promise(resolve=>{resolveProbe=resolve;});
  }
  if(channel==="asr:test-llm"){calls.push(0);if(process.env.ROUGHCUT_AI_STATES)await sleep(600);return badConfig?{ok:false,message:"测试凭据无效"}:{ok:true};}
  if(channel==="asr:available")return true;
  if(channel==="asr:transcribe"){if(process.env.ROUGHCUT_JOINT_TEST)assert.ok(args[0].timeline?.length);calls.push(1);event.sender.send("asr:progress",.42);await sleep(450);return {engine:"fixture",segments:[{id:1,start:.1,end:.8,text:"hack hack",dropped:false},{id:2,start:1,end:1.5,text:"其他",words:[{text:"其",start:1,end:1.2},{text:"他",start:1.2,end:1.5}],dropped:false}]};}
  if(channel==="asr:proofread"){calls.push(2);await sleep(450);return {boundaries:[{previous:1,next:2,prefix:"其",accepted:false}],fixes:{1:[{start:0,end:1,original:"hack hack",replacement:"hack hack!",uncertain:true,accepted:false,reason:"合成测试"}]}};}
  if(channel==="asr:llm-review"){calls.push(3);event.sender.send("asr:review-progress",args[4],"模型分析",1,2);await sleep(450);if(fail)throw Error("测试审查失败");return [{id:1,verdict:"keep"},{id:2,verdict:"drop"}];}
  return callback(event,...args);
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function run(win){
 win.setContentSize(1280,1120);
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
 const add=async(n)=>{
   await js("document.querySelector('.asset-card').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");
   await js("document.querySelector('.asset-menu button').click()");
   await wait("document.querySelectorAll('.track-item').length==="+n+" && !document.querySelector('.banner.loading')");
 };
 await add(1);
 const header=(name)=>js("Array.from(document.querySelectorAll('.spoken-disclosure')).find(b=>b.textContent.startsWith("+JSON.stringify(name)+")).click()");
 await wait("!!document.querySelector('.spoken-start')");
 if(process.env.ROUGHCUT_JOINT_TEST){
   const reviewRecord=".fine-inspector .ai-details[open] [aria-label=剪辑记录]";
   for(let i=0;i<2;i++){
     calls.length=0;await click("一键口播剪辑");
     await wait("document.querySelector('.spoken-card small[role=status]')?.textContent.includes('已完成')");
     const plan=await snapshot();
     assert.ok(plan.confirmedStage&&plan.transcript.boundaries[0].accepted);
     assert.ok(JSON.parse(fs.readFileSync(saved)).smoothSeams);
     assert.equal(calls.filter(c=>c===3).length,1);
     assert.equal(calls.filter(c=>c===4).length,0);
     assert.equal(calls.filter(c=>c===1).length,1);
     assert.equal(calls.filter(c=>c===2).length,1);
     await click("查看结果");
     await js("document.querySelector('.fine-inspector .ai-details:not([open]) > summary')?.click()");
     await click("审查");
     const record=JSON.stringify(reviewRecord);
     await wait("document.querySelector("+record+")?.innerText.includes('已自动剪除 0 处')");
     assert.equal(await js("document.querySelector('.fine-inspector .analysis-options')"),null);
     if(i===0){
       await wait("document.querySelector("+record+")?.innerText.includes('没有待处理候选')");
       await click("快捷");
     }else{
       await wait("document.querySelector("+record+")?.innerText.includes('已保留')");
       await wait("document.querySelector("+record+")?.innerText.includes('试听原句')");
       await click("校对");
       assert.equal(await js("document.querySelector("+record+").getBoundingClientRect().height"),0);
       await click("审查");
       await wait("document.querySelector("+record+").getBoundingClientRect().height>0");
     }
   }
   await shot("joint-review");
   console.log("PASS corrected merged text, one joint request, retained stages, smooth seams");return;
 }
 if(healthMode){
   const status=color=>wait("document.querySelector('.model-connection[data-health="+color+"]')?.getBoundingClientRect().height>0");
   await status("pending");await shot("quick-pending");
   const before=probes.length;
   assert.ok(before>0);assert.ok(probes.every(p=>p==="codex"));
   resolveProbe({ok:true});await status("ok");await shot("quick-connected");
   await header("高级设置");await header("AI 剪辑");await status("ok");await shot("ai-connected");
   assert.equal(probes.length,before);
   await js("document.querySelector('.ai-status .model-config').click()");
   assert.ok(await js("document.querySelector('.provider-list').textContent.includes('未配置 API Key · 已跳过')"));
   await click("取消");await click("快捷");
   await js("location.reload()");await wait("!!document.querySelector('.project-library header button')");
   // Reload discards the project; open settings from the application menu.
   await js("document.querySelector('.file-menu summary').click()");await click("设置");
   await status("pending");resolveProbe({ok:false,message:"模拟连接失败"});await status("failed");await shot("config-failed");
   assert.ok(probes.every(p=>p==="codex"));
   codexPresent=false;const count=probes.length;await click("重新检测");
   await wait("document.querySelector('.provider-list').textContent.includes('未发现本机 Codex')");
   assert.equal(probes.length,count);
   codexPresent=true;
   await js("localStorage.setItem('roughcut-settings',JSON.stringify({reviewProvider:'http',llmKey:'synthetic-fixture'}));location.reload()");
   await wait("!!document.querySelector('.file-menu summary')");
   await js("document.querySelector('.file-menu summary').click()");await click("设置");
   await status("ok");assert.deepEqual(probes.slice(count).sort(),["codex","http"]);
   assert.ok(await js("document.querySelector('.provider-list').textContent.includes('正在测试 Codex')"));
   resolveProbe({ok:true});
   console.log("PASS startup shared yellow/green/red, absent CLI and blank key skipped, concurrent HTTP/Codex probes and independent success");return;
 }
 await shot("default");
 assert.equal(await js("!!document.querySelector('.rough-band')"),false);
 await wait("!!document.querySelector('.spoken-tabs')");await shot("advanced");
 await click("粗剪");assert.equal(await js("Array.from(document.querySelectorAll('.rough-scroll input')).filter(i=>i.getBoundingClientRect().height>0).length"),5);await shot("rough");
 assert.equal(await js("!!document.querySelector('.spoken-start')"),false);await click("AI 剪辑");await shot("ai");await click("快捷");
 assert.ok(calls.every(call=>call===0));calls.length=0;
 assert.equal(await js("!!document.querySelector('.rough-band')"),false);
 if(process.env.ROUGHCUT_AI_STATES){
   await js("document.querySelector('.file-menu summary').click()");await click("设置");
   await js("{const s=document.querySelector('.settings-dialog select');s.value='codex';s.dispatchEvent(new Event('change',{bubbles:true}));}");await click("保存");
   await click("AI 剪辑");fail=true;
   async function state(name){
     await wait("!!document.querySelector('.ai-status[data-phase="+name+"]')");
     const rect=await js("document.querySelector('.inspector-anchor').getBoundingClientRect().toJSON()");
     const frame=await win.webContents.capturePage({x:Math.ceil(rect.x),y:Math.ceil(rect.y),width:Math.floor(rect.width),height:Math.floor(rect.height)});
     fs.writeFileSync(path.join(process.env.ROUGHCUT_UI_EVIDENCE,name+".png"),frame.toPNG());
   }
   await state("ready");await click("开始 AI 剪辑");await state("transcribe");await state("proofread");await state("review");await state("failure");
   assert.ok(await js("document.querySelector('.ai-status').textContent.includes('转录与校对已保留')"));
   fail=false;await click("重试审查");await state("complete");
   assert.deepEqual(calls,[1,2,3,3]);
   await click("采纳全部 3 项");await click("确认采纳");await click("撤销本次采纳");
   await js("document.querySelector('.ai-details summary').click()");
   assert.ok(await js("document.querySelector('.review-stages').getBoundingClientRect().height>0"));
   console.log("PASS seven actual AI states, retry at review, bulk accept and undo");return;
 }
 await click("一键口播剪辑");await wait("document.querySelector('.spoken-card small[role=status]')?.textContent.includes('已完成')");
 const first=await snapshot();assert.ok(first.confirmedStage);assert.ok(first.transcript);assert.deepEqual(calls,[1]);
 await add(2);await add(3);
 await js("document.querySelectorAll('.track-item')[1].dispatchEvent(new MouseEvent('click',{bubbles:true,metaKey:true}))");
 await wait("document.querySelector('.spoken-card header span')?.textContent.includes('2 个')");
 await click("一键口播剪辑");await wait("document.querySelector('.spoken-card small[role=status]')?.textContent.includes('已完成 2 段')");
 assert.deepEqual(calls,[1,1]);await snapshot();
 const clips=JSON.parse(fs.readFileSync(saved)).clips;
 assert.ok(clips.every(c=>c.plan.transcript&&c.plan.confirmedStage));
 await js("document.querySelectorAll('.track-item')[0].click()");
 await wait("document.querySelector('.spoken-card header span')?.textContent.includes('3 个')");
 await js("document.querySelector('.file-menu summary').click()");await click("设置");
 await js("{const s=document.querySelector('.settings-dialog select');s.value='codex';s.dispatchEvent(new Event('change',{bubbles:true}));}");await click("保存");
 calls.length=0;codexPresentForBasic=true;
 await js("document.querySelector('.model-config').click()");await click("重新检测");
 await wait("!!document.querySelector('.settings-dialog [data-health=ok]')");await click("取消");
 await click("一键口播剪辑");await wait("document.querySelector('.spoken-card small[role=status]')?.textContent.includes('已完成')");
 assert.equal(calls.filter(c=>c===3).length,1);await wait("document.body.innerText.includes('已自动剪除')");
 await add(4);await click("一键口播剪辑");
 await wait("document.querySelector('.spoken-start').textContent.includes('转录')");
 await click("取消");await wait("document.querySelector('.spoken-card small[role=status]')?.textContent.includes('已取消')");
 await snapshot();assert.ok(!JSON.parse(fs.readFileSync(saved)).clips[3].plan.transcript);
 console.log("PASS configured preflight failure, checkpoint retry, review and cancellation");
 console.log("PASS four card states, explicit start, single and multi-clip rough + transcription; selection restored");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>run(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
