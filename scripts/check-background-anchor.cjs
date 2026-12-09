// Exercise legacy migration, monitor composition, real track export and save/reopen.
const {app,dialog,ipcMain}=require("electron");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const dir=fs.mkdtempSync(path.join(require("os").tmpdir(),"roughcut-anchor-"));
const saved=path.join(dir,"project.json"), output=path.join(dir,"final.mp4");
process.env.ROUGHCUT_HIDDEN_TEST="1";
app.setPath("userData",path.join(dir,"profile"));
if(process.platform==="darwin")app.setActivationPolicy("prohibited");
app.disableHardwareAcceleration();
dialog.showSaveDialog=async(_win,opts)=>({canceled:false,filePath:opts.defaultPath.endsWith(".mp4")?output:saved});
const handle=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(channel,fn)=>handle(channel,channel==="shell:reveal"?()=>{}:fn);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function run(win) {
  win.setContentSize(1440,900);
  const capture=async name=>{
    if(!process.env.ROUGHCUT_UI_EVIDENCE)return;
    const frame=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});
    fs.writeFileSync(path.join(process.env.ROUGHCUT_UI_EVIDENCE,name+".jpg"),frame.resize({width:1100}).toJPEG(82));
  };
  const {runFfmpeg,probeMedia,uncutPlan,DEFAULT_PARAMS,defaultLayout}=await import("@roughcut/core");
  const source=path.resolve("docs/examples/Studio-take.mp4"), movie=path.join(dir,"background.mp4");
  await runFfmpeg(["-f","lavfi","-i","color=red:s=160x90:r=25:d=1","-f","lavfi","-i","color=blue:s=160x90:r=25:d=4","-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0","-c:v","libx264",movie]);
  const media=await probeMedia(source),plan=uncutPlan(media,DEFAULT_PARAMS),span=plan.stats.outputDuration;
  const visual={path:movie,kind:"video",start:.5,from:0,to:5,offset:.75,visibleDuration:2,holds:[]};
  const clips=["one","two","three"].map(id=>({id,asset:"a",plan}));
  clips[1].layout={keep:plan.keepSegments,sourceCoordinates:true,layout:{...defaultLayout(),mode:"circle",clips:[visual]}};
  const legacy={format:"roughcut-project-v1",assets:[{id:"a",media}],clips,selected:"two"};
  win.webContents.setBackgroundThrottling(false);
  const js=code=>win.webContents.executeJavaScript(code);
  const wait=async code=>{for(let i=0;i<240;i++){if(await js(code))return;await pause(50);}throw Error(code);};
  const click=text=>js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==="+JSON.stringify(text)+").click()");
  const open=async(data,name)=>{
    await js(`{const el=document.querySelector('.file-menu input'),dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(JSON.stringify(data))}],${JSON.stringify(name+".json")}));el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await wait("document.querySelector('.project-name')?.textContent==="+JSON.stringify(name)+" && !document.querySelector('.banner.loading')");
  };
  const snapshot=async()=>{if(fs.existsSync(saved))fs.unlinkSync(saved);await click("保存项目");for(let i=0;i<100&&!fs.existsSync(saved);i++)await pause(50);return JSON.parse(fs.readFileSync(saved));};
  const seek=async(i,offset)=>{
    await js(`{const e=document.querySelectorAll('.track-item')[${i}],r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,clientX:r.left+r.width*${offset/span}}));}`);
    await wait("!!document.querySelector('.bg-monitor canvas') && document.querySelectorAll('.bg-monitor video')[1]?.currentTime>1");
    const time=await js("document.querySelectorAll('.bg-monitor video')[1].currentTime");
    assert(Math.abs(time-1.25)<.08,"background source frame at project time "+(span+1));
  };
  await wait("!!document.querySelector('.file-menu input')");
  await open(legacy,"legacy");
  await seek(1,1);
  await capture("before-removal");
  const before=await snapshot();
  assert.equal(before.backgrounds[0].start,span+.5);
  await js("document.querySelector('.track-item').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");
  await click("移除片段");
  await wait("document.querySelectorAll('.track-item').length===2 && !document.querySelector('.banner.loading')");
  await seek(1,1);
  await capture("after-removal");
  const after=await snapshot();
  assert.deepEqual(after.backgrounds,before.backgrounds);
  await open(after,"reopened");
  await seek(1,1);
  await click("导出成片");await click("开始导出");
  await wait("!document.querySelector('.modal')");
  const rgb=path.join(dir,"sample.rgb");
  await runFfmpeg(["-ss",String(span+1),"-i",output,"-vf","crop=2:2:8:8","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo",rgb]);
  const pixel=fs.readFileSync(rgb);
  assert(pixel[2]>200 && pixel[0]<40,"export shows the same blue background frame");
  // Split inside the background: the projected slices keep continuous source offsets.
  await seek(1,1);
  await click("分割片段");
  await wait("document.querySelectorAll('.track-item').length===3 && !document.querySelector('.banner.loading')");
  const split=await snapshot();
  assert.deepEqual(split.backgrounds,before.backgrounds);
  const left=split.clips[1].layout.layout.clips[0],right=split.clips[2].layout.layout.clips[0];
  assert.equal(left.instanceId,right.instanceId);
  assert(Math.abs(right.offset-left.offset-left.visibleDuration)<.001);
  // Remove the remaining main footage under the background and reload the saved short cut.
  for(const count of [3,2]){
    await js("Array.from(document.querySelectorAll('.track-item')).at(-1).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");
    await click("移除片段");
    await wait("document.querySelectorAll('.track-item').length==="+(count-1)+" && !document.querySelector('.banner.loading')");
  }
  const short=await snapshot();
  assert.deepEqual(short.backgrounds,before.backgrounds);
  assert(!short.clips[0].layout,"background beyond the main cut is retained but excluded from export");
  await open(short,"short");
  assert.deepEqual((await snapshot()).backgrounds,before.backgrounds);
  console.log("PASS legacy import, anchored background after main-track deletion, reopen, preview time and exported frame");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>run(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
