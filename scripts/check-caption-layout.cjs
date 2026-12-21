// Run from the built workspace with Electron. No real media or visible windows.
const {app,dialog,ipcMain}=require("electron");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"caption-layout-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
process.env.ROUGHCUT_HIDDEN_TEST="1";
app.setPath("userData",path.join(dir,"profile"));
app.disableHardwareAcceleration();
if(process.platform==="darwin")app.setActivationPolicy("prohibited");
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));

const live=process.env.ROUGHCUT_LIVE_CAPTION==="1";
const register=ipcMain.handle.bind(ipcMain);
let mode="offline",calls=0,transcribed,chapters;
const steps=[];
ipcMain.handle=(channel,callback)=>register(channel,async(event,...args)=>{
  if(!live&&channel==="asr:codex-available")return true;
  if(!live&&channel==="asr:test-llm")return {ok:true};
  if(channel==="asr:transcribe")return {engine:"test",segments:transcribed};
  if(channel==="asr:proofread")return {boundaries:[],fixes:{}};
  if(channel==="speech:anchors"){steps.push("review");return [];}
  if(channel==="chapters:analyze"){steps.push("chapters");chapters=args[1].rows;return [];}
  if(channel==="captions:group"){
    steps.push("group");
    calls++;
    if(mode==="offline")throw Error("synthetic failure");
    if(mode==="slow"){await sleep(500);return {ends:[3],glue:[]};}
    if(!live)return {ends:[3],glue:[],marks:[{id:2,at:args[1].units[1][0].length,mark:"，"},{id:3,at:args[1].units[2][0].length,mark:"。"}]};
  }
  return callback(event,...args);
});

async function inspect(win){
  assert.equal(win.isVisible(),false);
  win.webContents.setBackgroundThrottling(false);
  win.setContentSize(1440,1090);
  const js=code=>win.webContents.executeJavaScript(code,true);
  async function wait(code){
    for(let i=0;i<(live?1200:200);i++){if(await js(code))return;await sleep(50);}
    throw Error(code+"\n"+await js("document.body.innerText"));
  }
  async function click(text){
    const button="Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==="+JSON.stringify(text)+"&&!b.disabled&&b.getBoundingClientRect().width)";
    await wait("!!"+button);await js(button+".click()");
  }
  async function shot(name,selector=".caption-editor"){
    if(!process.env.ROUGHCUT_UI_EVIDENCE)return;
    await sleep(350);
    const area=await js("(()=>{const {x,y,width,height}=document.querySelector("+JSON.stringify(selector)+").getBoundingClientRect();return {x,y,width,height}})()");
    const cropped=await win.webContents.capturePage({x:Math.floor(area.x),y:Math.floor(area.y),width:Math.floor(area.width),height:Math.min(Math.floor(area.height),395)},{stayHidden:true,stayAwake:true});
    fs.writeFileSync(path.join(process.env.ROUGHCUT_UI_EVIDENCE,name+".png"),cropped.toPNG());
  }
  const {runFfmpeg,probeMedia,uncutPlan,DEFAULT_PARAMS}=await import("@roughcut/core");
  const file=path.join(dir,"demo.mp4");
  await runFfmpeg(["-f","lavfi","-i","color=c=navy:s=640x360:r=10:d=14","-f","lavfi","-i","anullsrc=r=16000:cl=mono:d=14","-c:v","libx264","-c:a","aac",file]);
  const media=await probeMedia(file),plan=uncutPlan(media,DEFAULT_PARAMS);
  const lead="今天我们来学习怎样使用本地工具完成字幕的制作，";
  const data=[["今天我们",0,1],["来介绍一下",1.05,2],["OpenFilm",2.05,3.5],
    ["先看这里。",5,6],["下一步。",6,7],[lead+"Claude",7,11,[{text:lead,start:7,end:10},{text:"Claude",start:10,end:11}]],["Code 的设置",11,13]];
  plan.transcript={engine:"test",reviewedBy:null,timingSource:"whisper",segments:data.map(([text,start,end,words],i)=>({id:i+1,text,start,end,words,dropped:false}))};
  const input={format:"roughcut-project-v1",assets:[{id:"a",media}],clips:[{id:"a",asset:"a",plan}],selected:"a",backgrounds:[]};
  const load=async(name,value)=>{
    await require("./import-test-project.cjs")(js,dir,name,value);
    await js("Array.from(document.querySelectorAll('.spoken-tabs button')).find(b=>b.textContent==='字幕').click()");
  };
  const texts=expected=>wait("JSON.stringify(Array.from(document.querySelectorAll('.caption-row'),r=>r.querySelector('textarea,input').value))==="+JSON.stringify(JSON.stringify(expected)));
  const before=data.map(r=>r[0]),after=["今天我们来介绍一下 OpenFilm","先看这里。","下一步。",lead,"Claude Code 的设置"];
  const sample=structuredClone(input),chunks=["这份教程里面其实讲了","我是怎么做的","然后以及最终展示出来的一些效果"];
  sample.clips[0].plan.transcript.segments=chunks.map((text,i)=>({id:i+1,text,start:[0,2,3.58][i],end:[2,3,6][i],dropped:false}));
  await load("semantic.json",sample);
  await texts(chunks);
  if(!live){
    mode="slow";await click("自动整理");await click("取消整理");await sleep(600);await texts(chunks);
    await click("自动整理");await sleep(60);
    await load("switch.json",input);await sleep(600);await texts(before);
    await load("return.json",sample);await texts(chunks);
  }
  mode="model";
  await click("自动整理");
  await wait("!!document.querySelector('.caption-editor [role=status]')?.textContent.includes('AI 已按原时间戳整理')");
  await wait("document.querySelectorAll('.caption-row textarea').length===1");
  const sentence=await js("document.querySelector('.caption-row textarea').value");
  assert.equal(sentence.replace(/[，。？！、；：]/gu,""),chunks.join(""));
  assert.match(sentence,/[，。？！、；：]/);
  assert.ok(await js("document.querySelector('.caption-row textarea').clientHeight>=document.querySelector('.caption-row textarea').scrollHeight"));
  await shot("ai-group");
  await click("撤销整理");await texts(chunks);
  await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:true}))");
  await texts([sentence]);
  const grouped=path.join(dir,"ai.json");
  dialog.showSaveDialog=async()=>({canceled:false,filePath:grouped});
  await click("保存项目");
  for(let i=0;i<200&&!fs.existsSync(grouped);i++)await sleep(30);
  const replay=JSON.parse(fs.readFileSync(grouped,"utf8"));
  assert.ok(replay.captionChanges.modelLayout);
  await load("replay.json",replay);await texts([sentence]);
  const previous=calls;
  await click("自动整理");
  await wait("document.querySelector('.caption-editor [role=status]')?.textContent.includes('已复用')");
  assert.equal(calls,previous);
  console.log("PASS "+(live?"live Codex":"synthetic")+" caption grouping, save, reopen and reuse");
  if(live)return;
  transcribed=sample.clips[0].plan.transcript.segments;
  await load("one-click.json",sample);
  await click("快捷");
  steps.length=0;
  await click("一键口播剪辑");
  await wait("document.querySelector('.caption-result')?.textContent.includes('3 → 1')");
  await shot("one-click-status",".spoken-card");
  assert.deepEqual(steps,["review","group","chapters"]);
  assert.deepEqual(chapters.map(c=>[c.start,c.end,c.text]),[[0,6,sentence]]);
  await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true}))");
  await wait("!document.querySelector('.caption-result')");
  await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:true}))");
  await wait("document.querySelector('.caption-result')?.textContent.includes('3 → 1')");
  await click("字幕");await texts([sentence]);
  await shot("one-click");
  const groupedCalls=calls;
  await click("自动整理");
  await wait("document.querySelector('.caption-editor [role=status]')?.textContent.includes('已复用')");
  assert.equal(calls,groupedCalls);
  console.log("PASS one-click review, punctuation, counts, chapter input and reuse");
  mode="offline";
  await load("input.json",input);
  await texts(before);await shot("before");
  await click("自动整理");await texts(after);
  await wait("document.querySelector('.subtitle-overlay span')?.textContent==="+JSON.stringify(after[0]));
  await wait("document.querySelector('.caption-editor [role=status]')?.textContent.includes('已使用本地整理')");
  await shot("after");
  await click("撤销整理");await texts(before);
  await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:true}))");
  await texts(after);
  const saved=path.join(dir,"saved.json"),srt=path.join(dir,"final.srt");
  dialog.showSaveDialog=async(_,opts)=>({canceled:false,filePath:opts.defaultPath.endsWith(".srt")?srt:saved});
  await click("保存项目");
  for(let i=0;i<200&&!fs.existsSync(saved);i++)await sleep(30);
  const result=JSON.parse(fs.readFileSync(saved,"utf8"));
  assert.deepEqual(result.clips[0].plan.transcript,JSON.parse(JSON.stringify(plan.transcript)));
  await load("reopen.json",result);await texts(after);
  await click("导出成片");await click("仅字幕");await click("导出字幕");
  await wait("!!document.querySelector('.modal')?.textContent.includes('字幕已导出')");
  const body=fs.readFileSync(srt,"utf8");
  assert.match(body,/00:00:00,000 --> 00:00:03,500\n今天我们来介绍一下 OpenFilm/);
  assert.match(body,/00:00:10,000 --> 00:00:13,000\nClaude Code 的设置/);
  await js("document.querySelector('.modal-actions .primary').click()");
  await js("document.querySelectorAll('.caption-merge')[2].click()");
  await texts([after[0],after[1]+after[2],...after.slice(3)]);
  await click("自动整理");await texts([after[0],after[1]+after[2],...after.slice(3)]);
  // Check a cue straddling a 2x clip and the next asset at normal speed.
  const second=path.join(dir,"second.mp4");
  fs.copyFileSync(file,second);
  const two={...input,assets:[...input.assets,{id:"b",media:await probeMedia(second)}]};
  two.clips=two.assets.map(({id,media},i)=>{
    const plan=uncutPlan(media,DEFAULT_PARAMS);
    plan.transcript={engine:"test",reviewedBy:null,timingSource:"whisper",segments:[
      {id:1,start:i?0:12,end:i?1:14,text:i?"继续":"今天",dropped:false}]};
    return {id,asset:id,plan,speeds:i?[]:[{start:0,end:14,rate:2}]};
  });
  await load("two.json",two);await texts(["今天","继续"]);
  await click("自动整理");await texts(["今天继续"]);
  const target=path.join(dir,"speed.mp4"),timed=path.join(dir,"speed.srt");
  dialog.showSaveDialog=async(_,opts)=>({canceled:false,filePath:opts.defaultPath.endsWith(".srt")?timed:target});
  await click("导出成片");await click("仅字幕");await click("导出字幕");
  await wait("!!document.querySelector('.modal')?.textContent.includes('字幕已导出')");
  assert.equal(fs.readFileSync(timed,"utf8").trim(),"1\n00:00:06,000 --> 00:00:08,000\n今天继续");
  await js("document.querySelector('.modal-actions .primary').click()");
  await click("导出成片");
  await js("document.querySelector('.modal .path-row button').click()");
  await wait("document.querySelector('.modal .path-row input').value.endsWith('speed.mp4')");
  await click("开始导出");await wait("!!document.querySelector('.export-done')");
  for(const time of [5.5,6.5,7.5,8.5]){
    const raw=path.join(dir,time+".gray");
    await runFfmpeg(["-ss",String(time),"-i",target,"-vf","crop=iw:ih/3:0:2*ih/3","-frames:v","1","-pix_fmt","gray","-f","rawvideo",raw]);
    assert.equal(fs.readFileSync(raw).filter(v=>v>160).length>20,time>6&&time<8,"Subtitle pixels at "+time);
  }
  console.log("PASS scaled multi-clip SRT and burned MP4 before, across and after the edit");
  console.log("PASS grouping, word split, pause, overlay, undo/redo, save/reopen, SRT and manual override");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>inspect(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
