// Exercise a five-minute source through the production renderer and IPC.
const {app,dialog,ipcMain}=require("electron");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {pathToFileURL}=require("node:url");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"roughcut-source-reuse-"));
app.setPath("userData",path.join(dir,"profile"));
app.disableHardwareAcceleration();
const input=path.join(dir,"five-minutes.mp4"), other=path.join(dir,"second.mp4");
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[input,other]});
const evidence=process.env.ROUGHCUT_UI_EVIDENCE;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const counts={};
const processes=require("node:child_process");
const spawn=processes.spawn;
let mediaJobs=0;
processes.spawn=function(file,...args){
  if(/ff(mpeg|probe)/i.test(path.basename(file)))mediaJobs++;
  return spawn.call(this,file,...args);
};
require("node:module").syncBuiltinESMExports();
const gates={};
for(const level of ["coarse","detail"])gates[level]=Promise.withResolvers();
const handle=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(channel,callback)=>handle(channel,async(event,...args)=>{
  counts[channel]=(counts[channel]??0)+1;
  if(channel==="project:overview"&&args[0]===input&&gates[args[1]])await gates[args[1]].promise;
  return callback(event,...args);
});
const fingerprint=()=>[fs.statSync(input).mtimeMs,createHash("sha256").update(fs.readFileSync(input)).digest("hex")];
async function inspect(win){
  win.webContents.setBackgroundThrottling(false);
  const {runFfmpeg}=await import("@roughcut/core");
  await runFfmpeg(["-f","lavfi","-i","testsrc2=s=160x90:r=2","-f","lavfi","-i","aevalsrc=(0.3+0.2*sin(2*t))*sin(2800*t):s=16000","-t","300","-threads","1","-c:v","libx264","-preset","ultrafast","-c:a","aac",input]);
  await runFfmpeg(["-i",input,"-t","2","-c","copy",other]);
  const before=fingerprint();
  const js=code=>win.webContents.executeJavaScript(code);
  const wait=async condition=>{for(let i=0;i<600;i++){if(await js(condition))return;await sleep(50);}throw Error(condition);};
  const shot=async label=>{if(evidence){fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,label+".png"),(await win.webContents.capturePage()).toPNG());}};
  await js("window.audioDecodes=0;const decode=AudioContext.prototype.decodeAudioData;AudioContext.prototype.decodeAudioData=function(...args){window.audioDecodes++;return decode.apply(this,args);};void 0");
  await js("document.querySelector('.project-library header button').click()");
  await wait("document.querySelectorAll('.asset-card').length===2 && !document.querySelector('.project-library').textContent.includes('准备中')");
  for(let i=0;i<2;i++){
    await js(`document.querySelectorAll('.asset-card')[${i}].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));`);
    await wait("!!document.querySelector('.asset-menu')");
    await js("document.querySelector('.asset-menu button').click()");
    await wait("document.querySelectorAll('.track-item').length==="+(i+1)+" && !!document.querySelector('.video-pane') && !document.querySelector('.banner.loading')");
  }
  for(const level of ["wave","coarse","detail"]){
    if(gates[level])gates[level].resolve();
    await wait(`document.querySelector('.track-item canvas')?.dataset.level==='${level}'`);
    await shot("progress-"+level);
  }
  await js("document.querySelector('.track-item').click()");
  await wait("document.querySelector('.track-item').getAttribute('aria-pressed')==='true'");
  const ruler=await js("document.querySelector('.track-ruler').getBoundingClientRect().toJSON()");
  for(const type of ["mouseDown","mouseUp"])win.webContents.sendInputEvent({type,button:"left",clickCount:1,x:Math.round(ruler.x+ruler.width*.4),y:Math.round(ruler.y+7)});
  await wait("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='分割片段'&&!b.disabled)");
  const operations=["session:open","project:prepareClip","project:overview"];
  const jobs=mediaJobs,decodes=await js("window.audioDecodes");
  const cold=operations.map(k=>counts[k]);
  await js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='分割片段').click()");
  await wait("document.querySelectorAll('.track-item').length===3 && !document.querySelector('.banner.loading')");
  const latency=await js(`(async()=>{
    let banners=0;const obs=new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1&&n.matches('.banner.loading'))banners++;});obs.observe(document.body,{subtree:true,childList:true});
    const times=[];
    for(const i of [0,1,2,1,0,2,1,0]){
      const start=performance.now();document.querySelectorAll('.track-item')[i].click();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(document.querySelectorAll('.track-item')[i].getAttribute('aria-pressed')!=='true')throw Error('wrong selection');
      times.push(Math.round(performance.now()-start));
    }obs.disconnect();return {times,banners};
  })()`);
  assert.equal(latency.banners,0);assert.deepEqual(operations.map(k=>counts[k]),cold);
  assert.equal(mediaJobs,jobs);assert.equal(await js("window.audioDecodes"),decodes);
  assert.deepEqual(fingerprint(),before);
  console.log("PASS progressive levels, unchanged source, zero additional media-open/prepare/overview requests; two-frame times (ms)",latency.times);
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>inspect(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
