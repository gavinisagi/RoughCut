const {app, dialog, shell} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const {pathToFileURL} = require("node:url");

const temp = fs.mkdtempSync(path.join(os.tmpdir(),"roughcut-bg-parity-"));
process.env.ROUGHCUT_HIDDEN_TEST = "1";
app.setPath("userData",path.join(temp,"profile"));
app.disableHardwareAcceleration();
if(process.platform==="darwin") app.setActivationPolicy("prohibited");
app.on("quit",()=>fs.rmSync(temp,{recursive:true,force:true}));
shell.showItemInFolder=()=>{};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function run(win) {
  win.webContents.setBackgroundThrottling(false);
  const {runFfmpeg,ffmpegPath,probeMedia,uncutPlan,DEFAULT_PARAMS}=await import("@roughcut/core");
  const recording=path.join(temp,"sparse recording.mp4"), source=path.join(temp,"presenter.mp4");
  await runFfmpeg(["-f","lavfi","-i","color=red:s=160x90:r=10:d=12",
    "-vf","drawbox=color=green:t=fill:enable='gte(t,8)',drawbox=color=yellow:t=fill:enable='gte(t,9)*lt(t,10)',select='lt(t,2)+gte(t,8)'",
    "-vsync","vfr","-c:v","libx264","-g","10","-bf","0",recording]);
  const probe=await runFfmpeg(["-v","info","-ss","4","-i",recording,"-vf","showinfo","-frames:v","1","-f","null","-"]);
  assert.match(probe.stderr,/n:\s*0\s+pts:\s*\S+\s+pts_time:4(?:\s|$)/);
  await runFfmpeg(["-f","lavfi","-i","color=blue:s=160x90:r=10:d=2",
    "-f","lavfi","-i","sine=frequency=440:sample_rate=16000:duration=2","-c:v","libx264","-c:a","aac",source]);
  const media=await probeMedia(source),plan=uncutPlan(media,DEFAULT_PARAMS);
  const project={format:"roughcut-project-v1",assets:[{id:"a",media}],selected:"first",
    clips:[{id:"first",asset:"a",plan},{id:"second",asset:"a",plan}],
    backgrounds:[{id:"bg",path:recording,kind:"video",start:0,from:0,to:12,offset:4,
      visibleDuration:4.5,holds:[],cuts:[[5,8]]}]};
  const js=code=>win.webContents.executeJavaScript(code).catch(error=>{throw Error(code,{cause:error});});
  const wait=async code=>{for(let i=0;i<250;i++){if(await js(code))return;await sleep(40);}throw Error(code);};
  const click=async label=>{const code=`[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&b.textContent.trim()===${JSON.stringify(label)})`;await wait("!!"+code);await js(code+".click()");};
  await wait("!!document.querySelector('.project-library header')");
  await require("./import-test-project.cjs")(js,temp,"sparse.roughcut.json",project);
  await wait("document.querySelectorAll('.track-item').length===2 && !document.querySelector('.banner.loading')");
  const seek=async time=>{
    await js(`{
      const track=document.querySelector(".track-ruler"), clip=document.querySelector(".track-item");
      const x=clip.getBoundingClientRect().left+clip.clientWidth*${time}/2;
      track.dispatchEvent(new PointerEvent("pointerup",{bubbles:true,clientX:x}));
    }`);
    await wait("!!document.querySelector('.bg-monitor canvas') && [...document.querySelectorAll('.bg-monitor video')].every(v=>v.readyState>=2 && !v.seeking)");
    await sleep(350);
  };
  const expected=(rgb,color)=>color==="red"?rgb[0]>160&&rgb[1]<40:color==="yellow"?rgb[0]>160&&rgb[1]>160:rgb[1]>75&&rgb[0]<40;
  const preview=async(time,color)=>{
    await seek(time);
    const r=await js("document.querySelector('.bg-monitor canvas').getBoundingClientRect().toJSON()");
    const p={x:Math.round(r.x+r.width*.5),y:Math.round(r.y+r.height*.42),width:8,height:8};
    for(let i=0;i<10;i++){
      const frame=await win.webContents.capturePage(p,{stayHidden:true,stayAwake:true});
      const [b,g,red]=frame.toBitmap();
      if(expected([red,g,b],color))return;
      await sleep(120);
    }
    throw Error(`preview at ${time}s is not ${color}`);
  };
  await preview(.5,"red");
  const evidence=process.env.ROUGHCUT_BG_PARITY_EVIDENCE;
  if(evidence) {
    await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});
    await sleep(250);
    fs.writeFileSync(evidence+"-preview.png",(await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
  }
  await preview(1.4,"green");
  let output=path.join(temp,"encoded.mp4");
  dialog.showSaveDialog=async()=>({canceled:false,filePath:output});
  const exportVideo=async()=>{
    await click("导出成片");
    await js("document.querySelector('.modal .path-row button').click()");
    await wait(`document.querySelector('.modal .path-row input').value===${JSON.stringify(output)}`);
    await click("开始导出");
    await wait("!!document.querySelector('.export-done')");
    await js("document.querySelector('.modal-actions .primary').click()");
  };
  await exportVideo();
  const checkFrame=(time,color)=>{
    const pixels=execFileSync(ffmpegPath(),["-v","error","-ss",String(time),"-i",output,
      "-frames:v","1","-vf","crop=4:4:78:36","-pix_fmt","rgb24","-f","rawvideo","-"]);
    assert.ok(expected(pixels,color),`export at ${time}s expected ${color}, got ${Array.from(pixels.subarray(0,3))}`);
  };
  for(const [time,color] of [[.5,"red"],[.8,"red"],[1.2,"green"],[1.8,"green"],[2.2,"yellow"],[4.2,"green"]])
    checkFrame(time,color);
  if(evidence) await runFfmpeg(["-y","-ss","0.5","-i",output,"-frames:v","1",evidence+"-export.png"]);
  const hold={id:"hold",path:recording,kind:"video",start:0,from:8,to:10,visibleDuration:2,
    holds:[{at:8.8,extra:.6}],speeds:[{start:1.6,end:2.6,rate:2}]};
  await require("./import-test-project.cjs")(js,temp,"hold-speed.roughcut.json",
    {...project,clips:[project.clips[0]],backgrounds:[hold]});
  await wait("document.querySelectorAll('.track-item').length===1 && !document.querySelector('.banner.loading')");
  await preview(1.2,"green");
  await preview(1.8,"yellow");
  output=path.join(temp,"hold-speed.mp4");
  await exportVideo();
  checkFrame(1.2,"green");checkFrame(1.8,"yellow");
  console.log("PASS sparse preview/export, removed interval, main-track boundary, background tail, hold and speed");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>{
  void run(win).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
