const {app, dialog, shell} = require("electron");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const {pathToFileURL} = require("node:url");

const temp = fs.mkdtempSync(path.join(os.tmpdir(),"roughcut-overlay-seams-"));
process.env.ROUGHCUT_HIDDEN_TEST = "1";
app.setPath("userData",path.join(temp,"profile"));
app.disableHardwareAcceleration();
if(process.platform==="darwin") app.setActivationPolicy("prohibited");
app.on("quit",()=>fs.rmSync(temp,{recursive:true,force:true}));
shell.showItemInFolder=()=>{};

async function run(win) {
  win.webContents.setBackgroundThrottling(false);
  const {runFfmpeg,ffmpegPath,probeMedia,uncutPlan,normalizePlan,addManualCut,DEFAULT_PARAMS,defaultLayout}=await import("@roughcut/core");
  const source=path.join(temp,"presenter.mp4"),back=path.join(temp,"background.mp4");
  await runFfmpeg(["-f","lavfi","-i","color=blue:s=320x180:r=30000/1001:d=3",
    "-f","lavfi","-i","sine=frequency=440:sample_rate=16000:duration=3","-c:v","libx264","-c:a","aac",source]);
  await runFfmpeg(["-f","lavfi","-i","color=red:s=320x180:r=25:d=4","-c:v","libx264",back]);
  const media=await probeMedia(source),plan=uncutPlan(media,DEFAULT_PARAMS);
  const first=normalizePlan({...plan,sourceRange:[0,1.01]});
  let second=normalizePlan({...plan,sourceRange:[.014,2.7]});
  for(let i=0;i<8;i++) second=addManualCut(second,.48+i*.22,.55+i*.22);
  const secondEnd=first.stats.outputDuration+second.stats.outputDuration;
  const project={format:"roughcut-project-v1",assets:[{id:"a",media}],selected:"first",
    clips:[{id:"first",asset:"a",plan:first},{id:"second",asset:"a",plan:second},{id:"third",asset:"a",plan:first}],
    backgrounds:[{id:"bg",path:back,kind:"video",start:0,from:0,to:4,visibleDuration:secondEnd,holds:[]},
      {id:"moved",path:back,kind:"video",start:secondEnd,from:0,to:.4,holds:[],circle:{...defaultLayout().circle,x:.1}}],
    captionChanges:{removed:[],notes:[
      {key:"a",text:"CONTINUOUS CAPTION",start:.65,end:1.55},
      {key:"b",text:"NEXT CAPTION",start:1.85,end:2.2}
    ]}};
  const js=code=>win.webContents.executeJavaScript(code).catch(error=>{throw Error(code,{cause:error});});
  const wait=async code=>{for(let i=0;i<250;i++){if(await js(code))return;await new Promise(r=>setTimeout(r,40));}throw Error(code);};
  const click=async label=>{const code=`[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&b.textContent.trim()===${JSON.stringify(label)})`;await wait("!!"+code);await js(code+".click()");};
  await wait("!!document.querySelector('.project-library header')");
  await require("./import-test-project.cjs")(js,temp,"overlay.roughcut.json",project);
  await wait("document.querySelectorAll('.track-item').length===3 && !document.querySelector('.banner.loading')");
  const output=path.join(temp,"overlay.mp4");
  dialog.showSaveDialog=async()=>({canceled:false,filePath:output});
  await click("导出成片");
  await js("document.querySelector('.modal .path-row button').click()");
  await wait(`document.querySelector('.modal .path-row input').value===${JSON.stringify(output)}`);
  await click("开始导出");
  await wait("!!document.querySelector('.export-done')");
  const info=await probeMedia(output);
  assert.ok(info.audio&&Math.abs(info.durationSec-(secondEnd+first.stats.outputDuration))<.12);
  const {stdout,stderr,status}=require("node:child_process").spawnSync(ffmpegPath(),
    ["-hide_banner","-i",output,"-an","-vf","showinfo,format=rgb24","-vsync","0","-f","rawvideo","-"],{maxBuffer:32e6});
  assert.equal(status,0,stderr.toString());
  const times=[...stderr.toString().matchAll(/\bn:\s*\d+\s+pts:\s*\S+\s+pts_time:(\S+)/g)].map(m=>Number(m[1]));
  const pixel=(i,x,y)=>stdout.subarray((i*320*180+y*320+x)*3,(i*320*180+y*320+x)*3+3);
  const white=i=>{let count=0;for(let y=128;y<180;y++)for(let x=45;x<255;x++){const [r,g,b]=pixel(i,x,y);if(r>205&&g>205&&b>205)count++;}return count;};
  let seamFrames=0,gapFrames=0,movedFrames=0,hiddenFrames=0;
  times.forEach((time,i)=>{
    if(time>=.87&&time<=1.28) {
      seamFrames++;
      assert.ok(white(i)>20,`caption missing at ${time}s`);
      const [r,,b]=pixel(i,284,149);
      assert.ok(b>120&&r<60,`presenter missing at ${time}s`);
      const [bg,,blue]=pixel(i,20,20);
      assert.ok(bg>160&&blue<60,`background changed at ${time}s`);
    }
    if(time>secondEnd+.12&&time<secondEnd+.29){
      movedFrames++;
      const [oldR,,oldB]=pixel(i,284,149),[newR,,newB]=pixel(i,52,149);
      assert.ok(oldR>160&&oldB<60&&newB>120&&newR<60,`presenter did not move at ${time}s`);
    }
    if(time>secondEnd+.55&&time<secondEnd+.85){
      hiddenFrames++;
      const [r,,b]=pixel(i,20,20);
      assert.ok(b>120&&r<60,`background remained after its out point at ${time}s`);
    }
    if(time>=1.64&&time<=1.77){gapFrames++;assert.equal(white(i),0,`caption leaked into gap at ${time}s`);}
  });
  assert.ok(seamFrames>=10&&gapFrames>=3&&movedFrames>=3&&hiddenFrames>=3);
  const evidence=process.env.ROUGHCUT_OVERLAY_EVIDENCE;
  if(evidence) execFileSync(ffmpegPath(),["-v","error","-y","-i",output,"-vf",
    "select='between(t,0.98,1.08)',tile=3x1","-frames:v","1",evidence]);
  console.log(`PASS ${seamFrames} encoded seam frames and ${gapFrames} intentional gap frames`);
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>{
  void run(win).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
