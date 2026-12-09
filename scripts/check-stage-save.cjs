// Run with Electron after building core and desktop. Use an isolated profile.
const {app} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const {tmpdir} = require("node:os");
const {pathToFileURL} = require("node:url");
const {createHash} = require("node:crypto");
const assert = require("node:assert/strict");
const processes = require("node:child_process");
const dir = fs.mkdtempSync(path.join(tmpdir(),"roughcut-stage-check-"));
const profile = path.join(dir,"profile");
app.setPath("userData",profile);
const spawn = processes.spawn;
let mediaJobs = 0;
processes.spawn = function(file,...args) {
  if (/ff(mpeg|probe)/i.test(path.basename(file))) mediaJobs++;
  return spawn.call(this,file,...args);
};
require("node:module").syncBuiltinESMExports();

async function check(win) {
  const {runFfmpeg,probeMedia,buildPlan,normalizePlan,roughStageChild,defaultLayout,DEFAULT_PARAMS} = await import("@roughcut/core");
  const source = path.join(dir,"source.mp4");
  await runFfmpeg(["-f","lavfi","-i","testsrc2=s=96x64:r=10","-f","lavfi","-i","sine=frequency=440","-t","10","-c:v","libx264","-c:a","aac",source]);
  const fingerprint = () => [fs.statSync(source).mtimeMs,createHash("sha256").update(fs.readFileSync(source)).digest("hex")];
  const before = fingerprint();
  const media = await probeMedia(source);
  const initial = buildPlan(media,{sampleRate:100,hopSec:.01,windowSec:.02,durationSec:10,
    rmsDb:new Float32Array(1000),peaks:new Float32Array(2000)},DEFAULT_PARAMS);
  function cut(plan,a,b) {
    return normalizePlan({...plan,cuts:[{id:1,kind:"pause",enabled:true,pause:[a,b],remove:[a,b],removedDuration:b-a}]});
  }
  const legacy = roughStageChild(cut(initial,3,5),{...media,path:path.join(dir,"missing.mp4")});
  const project = {format:"roughcut-project-v1",assets:[{id:"a",media}],selected:"first",
    clips:[{id:"first",asset:"a",plan:cut(legacy,4,5)},{id:"second",asset:"a",plan:legacy}]};
  const js = code => win.webContents.executeJavaScript(code);
  const wait = async code => {
    for(let i=0;i<200;i++){
      if(await js(code)) return;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error("Timed out: "+code+" "+await js("document.body.innerText"));
  };
  await require("./import-test-project.cjs")(js,dir,"project.json",project);
  await js("document.querySelector('.spoken-card>.spoken-disclosure').click();Array.from(document.querySelectorAll('.spoken-options>.spoken-disclosure')).find(b=>b.textContent.startsWith('粗剪')).click()");
  const button = "Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='确认粗剪')";
  await wait(button+"?.disabled===false && document.querySelectorAll('.track-item canvas[data-ready]').length===2");
  const jobs = mediaJobs;
  await js(button+".click()");
  await js("document.querySelector('.rough-confirm .primary').click()");
  const history = () => js(`window.roughcut.stages(${JSON.stringify(source)},undefined,undefined,undefined,undefined,undefined,"first")`);
  await wait("document.querySelector('.history-item[aria-current=step]')?.dataset.stage==='2'");
  if(process.env.ROUGHCUT_UI_EVIDENCE){
    await js("document.querySelector('.save-menu summary').click()");
    const bounds=await js("document.querySelector('.save-menu>div').getBoundingClientRect().toJSON()");
    assert.ok(bounds.width>200 && bounds.bottom<win.getContentBounds().height);
    await new Promise(resolve=>setTimeout(resolve,250));
    const image=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});
    fs.writeFileSync(path.join(process.env.ROUGHCUT_UI_EVIDENCE,"stage-menu.png"),image.toPNG());
  }
  const saved = await history();
  assert.deepEqual(saved.plan.confirmedStage.sourceKeep,[[0,3],[5,6],[7,10]]);
  assert.equal(saved.plan.input.path,source);
  await js(`{document.querySelector('.save-menu').open=true;document.querySelector('.history-item[data-stage=\"1\"]').click();}`);
  await wait(button+"?.disabled===false");
  assert.equal((await history()).head,1);
  assert.equal(mediaJobs,jobs,"confirm and rollback started media processing");
  assert.deepEqual(fs.readdirSync(path.join(profile,"edit-stages")).map(f=>path.extname(f)),[".json"]);
  const semantic = await js(`window.roughcut.stages(${JSON.stringify(source)},${(await history()).revision},${JSON.stringify(saved.plan)},undefined,"语义修剪","segment","first")`);
  assert.equal(semantic.plan.input.durationSec,7);
  assert.equal(mediaJobs,jobs);
  const sibling=await js(`window.roughcut.stages(${JSON.stringify(source)},undefined,undefined,undefined,undefined,undefined,"second")`);
  assert.equal(sibling.revision,0);
  const recomputed=await js(`window.roughcut.recomputeClip(${JSON.stringify(legacy)},${JSON.stringify(DEFAULT_PARAMS)})`);
  assert.deepEqual(recomputed.confirmedStage.sourceKeep,legacy.confirmedStage.sourceKeep);
  assert.equal(recomputed.stats.originalDuration,8);
  const output=path.join(dir,"result.mp4");
  const background = path.join(dir,"blue.png");
  await runFfmpeg(["-f","lavfi","-i","color=blue:s=96x64","-frames:v","1",background]);
  const presenter = {...defaultLayout(),mode:"circle",clips:[
    {path:background,kind:"image",start:3,from:0,to:2,holds:[]}
  ]};
  const caption = await js(`(()=>{const canvas=document.createElement("canvas");canvas.width=96;canvas.height=12;
    const ctx=canvas.getContext("2d");ctx.fillStyle="red";ctx.fillRect(0,0,96,12);return canvas.toDataURL().split(",")[1];})()`);
  await js(`window.roughcut.renderTrack(${JSON.stringify([{plan:saved.plan,presenter,captionImages:[{start:3,end:4,png:caption}]},{plan:legacy}])},${JSON.stringify(output)})`);
  assert.ok(Math.abs((await probeMedia(output)).durationSec-15)<.15);
  const {ffmpegPath} = await import("@roughcut/core");
  const frame = processes.execFileSync(ffmpegPath(),["-v","error","-ss","3.5","-i",output,"-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"]);
  const pixel = (x,y) => Array.from(frame.subarray((y*96+x)*3,(y*96+x)*3+3));
  assert.ok(pixel(5,5)[2]>200,"background missing at mapped time");
  assert.ok(pixel(5,59)[0]>200,"caption missing at mapped time");
  assert.deepEqual(fingerprint(),before);
}

app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>{
  check(win).then(()=>{console.log("PASS missing stage media, confirmation, rollback, zero media jobs, two-stage export and source integrity");app.exit(0);},
    error=>{console.error(error);app.exit(1);});
}));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
