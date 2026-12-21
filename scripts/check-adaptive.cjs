// Run with Electron from a built checkout. Only synthetic media and an isolated profile.
const {app,dialog,ipcMain}=require("electron");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"adaptive-check-"));
const saved=path.join(dir,"saved.json");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
process.env.ROUGHCUT_HIDDEN_TEST="1";
app.setPath("userData",path.join(dir,"profile"));
app.disableHardwareAcceleration();
if(process.platform==="darwin")app.setActivationPolicy("prohibited");
dialog.showSaveDialog=async()=>({canceled:false,filePath:saved});
const handle=ipcMain.handle.bind(ipcMain);
let delay=false;
ipcMain.handle=(channel,callback)=>handle(channel,async(event,...args)=>{
  if(channel==="asr:codex-available")return false;
  if(channel==="asr:transcribe")return {engine:"fixture",segments:[]};
  const result=await callback(event,...args);
  if(channel==="project:advice"&&delay)await sleep(600);
  return result;
});

async function inspect(win){
  win.webContents.setBackgroundThrottling(false);
  win.setContentSize(1440,940);
  const {runFfmpeg,probeMedia,uncutPlan,DEFAULT_PARAMS}=await import("@roughcut/core");
  const {speechFixture}=await import("./adaptive-fixture.mjs");
  const assets=[],clips=[];
  for(const [id,db] of [["quiet",-65],["fan",-35],["silent",null]]){
    const raw=path.join(dir,id+".pcm"),file=path.join(dir,id+".mov");
    fs.writeFileSync(raw,db===null?Buffer.alloc(192000):speechFixture(db));
    await runFfmpeg(["-f","lavfi","-i","testsrc2=s=320x180:r=10:d=6","-f","s16le","-ar","16000","-ac","1","-i",raw,"-c:v","libx264","-c:a","pcm_s16le",file]);
    const media=await probeMedia(file);
    assets.push({id,media});
    clips.push({id,asset:id,plan:uncutPlan(media,DEFAULT_PARAMS)});
  }
  const js=code=>win.webContents.executeJavaScript(code,true);
  async function wait(code){
    for(let i=0;i<160;i++){if(await js(code))return;await sleep(50);}
    throw Error(code+"\n"+await js("document.body.innerText"));
  }
  const button=text=>"Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==="+JSON.stringify(text)+" && !b.disabled && b.getBoundingClientRect().width)";
  async function click(text){await wait("!!"+button(text));await js(button(text)+".click()");}
  async function choose(index){
    await js("document.querySelectorAll('.track-item')["+index+"].click()");
    await wait("document.querySelectorAll('.track-item')["+index+"].getAttribute('aria-pressed')==='true'&&!document.querySelector('.banner.loading')");
  }
  const shot=async label=>{
    if(!process.env.ROUGHCUT_UI_EVIDENCE)return;
    await sleep(220);
    const image=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});
    fs.writeFileSync(path.join(process.env.ROUGHCUT_UI_EVIDENCE,label+".png"),image.toPNG());
  };
  async function snapshot(){
    if(fs.existsSync(saved))fs.unlinkSync(saved);
    await click("保存项目");
    for(let i=0;i<100&&!fs.existsSync(saved);i++)await sleep(30);
    return JSON.parse(fs.readFileSync(saved,"utf8"));
  }
  const load=require("./import-test-project.cjs");
  await load(js,dir,"input.json",{format:"roughcut-project-v1",assets,clips,selected:"quiet",backgrounds:[]});
  await click("粗剪");
  delay=true;
  await click("推荐参数");await click("取消");await sleep(680);
  assert.equal(await js("!!document.querySelector('.rough-summary')"),false);
  await click("推荐参数");await choose(1);await sleep(680);
  assert.equal(await js("!!document.querySelector('.rough-summary')"),false);
  delay=false;
  await choose(2);await click("推荐参数");await wait("document.body.innerText.includes('无法区分人声与底噪')");
  await shot("unclear");
  const threshold="Number(document.querySelectorAll('.rough-fields input')[2].value)";
  await choose(0);await click("推荐参数");await wait("!!"+button("试听切点"));
  const quiet=await js(threshold);
  await js("(()=>{const e=document.querySelectorAll('.rough-fields input')[2];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'-46');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(350);await click("推荐参数");await sleep(200);
  assert.equal(await js(threshold),-46);
  await choose(1);await click("推荐参数");await wait("!!"+button("试听切点"));
  const fan=await js(threshold);
  assert.ok(fan>quiet);
  await shot("adaptive");
  for (const language of ["en","zh-CN"]) {
    await js("(()=>{const e=document.querySelector('.interface-language');e.value='"+language+"';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
    await wait("!!"+button(language==="en"?"Audition cut":"试听切点"));
    assert.equal(await js(threshold),fan);
  }
  await click("试听切点");
  await js("document.querySelector('.rough-debug').open=true;document.querySelector('.rough-candidates input').click()");
  await wait("document.querySelector('.rough-summary').textContent.includes('1 / 2')");
  for(const [min,count] of [[2,0],[.45,2]]){
    await js("(()=>{const e=document.querySelectorAll('.rough-fields input')[1];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'"+min+"');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await wait("document.querySelectorAll('.rough-candidates input').length==="+count);
  }
  await click("推荐参数");await sleep(200);
  assert.equal(await js("document.querySelector('.rough-candidates input').checked"),false);
  await click("快捷");
  await click("一键口播剪辑");
  await wait("document.querySelector('.spoken-card small[role=status]')?.textContent.includes('已完成')");
  const data=await snapshot();
  const [a,b,c]=data.clips.map(clip=>clip.plan);
  assert.equal(a.params.thresholdDb,-46);
  assert.equal(b.params.thresholdDb,fan);
  assert.equal(a.confirmedStage.sourceKeep.length,3);
  assert.equal(b.confirmedStage.sourceKeep.length,2);
  assert.ok(!c.confirmedStage);
  await load(js,dir,"reload.json",data);
  const reopened=await snapshot();
  assert.deepEqual(reopened.clips.map(c=>c.plan.confirmedStage),data.clips.map(c=>c.plan.confirmedStage));
  console.log("PASS adaptive inspector, canceled/stale drafts, manual override, veto, mixed one-click and reopen",quiet,fan);
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>inspect(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
