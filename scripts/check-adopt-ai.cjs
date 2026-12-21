// Hidden integration test with real media, synthetic ASR and review responses.
const {app,ipcMain,dialog}=require("electron");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"roughcut-accept-"));
process.env.ROUGHCUT_HIDDEN_TEST="1";
app.setPath("userData",path.join(dir,"profile"));
app.disableHardwareAcceleration();
if(process.platform==="darwin")app.setActivationPolicy("prohibited");
const file=path.join(dir,"sample.mov"),saved=path.join(dir,"saved.json");
dialog.showSaveDialog=async()=>({canceled:false,filePath:saved});
const handle=ipcMain.handle.bind(ipcMain);
const calls=[];
let slow=true,multi=false;
const segments=["这个功具","一次重说","请试听","可以直接","完成剪辑"].map((text,index)=>({
  id:index+1,text,start:index,end:index+1,dropped:false
}));
ipcMain.handle=(channel,callback)=>handle(channel,async(event,...args)=>{
  if(channel==="asr:codex-available")return true;
  if(channel==="asr:test-llm")return {ok:true};
  if(channel==="asr:transcribe"){calls.push("transcribe");return {engine:"test",segments};}
  if(channel==="asr:combined"){
    calls.push("combined");
    if(slow)await sleep(550);
    return {fixes:{1:[{start:2,original:"功",replacement:"工",uncertain:true,accepted:false,reason:"术语"}]},
      boundaries:[],verdicts:segments.map(s=>({id:s.id,verdict:s.id===2?"drop":s.id===3?"review":"keep",reason:"合成"}))};
  }
  if(multi&&channel==="asr:proofread"){
    calls.push("proof");
    assert.equal(args[1].length,10);
    return {boundaries:[],fixes:{6:[{start:2,original:"功",replacement:"工",accepted:false,uncertain:true,reason:"术语"}]}};
  }
  if(multi&&channel==="speech:anchors"){calls.push("anchors");return [];}
  if(multi&&channel==="captions:group"){
    calls.push("multi-group");
    assert.equal(args[1].units.length,10);
    assert.equal(args[1].units[5][0],"这个工具");
    return {ends:[5,10],glue:[],marks:[]};
  }
  if(channel==="captions:group"){
    calls.push("group");
    assert.deepEqual(args[1].units.map(s=>s[0]),["这个工具","可以直接","完成剪辑"]);
    return {ends:[3],glue:[],marks:[{id:3,at:4,mark:"。"}]};
  }
  if(["asr:proofread","asr:llm-review","speech:anchors","chapters:analyze"].includes(channel))throw Error(channel);
  return callback(event,...args);
});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function run(win){
  assert.ok(!win.isVisible());
  win.setContentSize(1400,1250);
  win.webContents.setBackgroundThrottling(false);
  const {runFfmpeg,probeMedia,uncutPlan,DEFAULT_PARAMS}=await import("@roughcut/core");
  await runFfmpeg(["-f","lavfi","-i","color=c=0x28455a:s=320x180:r=8","-f","lavfi","-i","aevalsrc=0.022*sin(2000*t):s=16000","-t","8","-c:v","libx264","-c:a","pcm_s16le",file]);
  const media=await probeMedia(file),plan=uncutPlan(media,DEFAULT_PARAMS);
  const js=code=>win.webContents.executeJavaScript(code,true);
  async function wait(code){
    for(let i=0;i<200;i++){if(await js(code))return;await sleep(50);}
    throw Error(code+" "+await js("document.body.innerText.slice(-600)"));
  }
  async function click(label){
    const button="Array.from(document.querySelectorAll('button')).find(b=>!b.disabled&&b.getClientRects().length&&b.textContent.trim()==="+JSON.stringify(label)+")";
    await wait("!!"+button);await js(button+".click()");
  }
  async function snapshot(){
    if(fs.existsSync(saved))fs.unlinkSync(saved);
    await click("保存项目");
    for(let i=0;i<150&&!fs.existsSync(saved);i++)await sleep(30);
    return JSON.parse(fs.readFileSync(saved));
  }
  const shot=async label=>{
    if(!process.env.ROUGHCUT_UI_EVIDENCE)return;
    await sleep(250);
    const rect=await js("document.querySelector('.spoken-card').getBoundingClientRect().toJSON()");
    const frame=await win.webContents.capturePage({x:Math.ceil(rect.x),y:Math.ceil(rect.y),width:Math.floor(rect.width),height:Math.floor(rect.height)},{stayHidden:true,stayAwake:true});
    fs.writeFileSync(path.join(process.env.ROUGHCUT_UI_EVIDENCE,label+".png"),frame.toPNG());
  };
  await js("localStorage.setItem('roughcut-settings',JSON.stringify({reviewProvider:'codex'}));location.reload()");
  await wait("!!document.querySelector('.project-library header button')");
  await require("./import-test-project.cjs")(js,dir,"input.json",{format:"roughcut-project-v1",
    assets:[{id:"a",media}],clips:[{id:"m",asset:"a",plan}],selected:"m",backgrounds:[]});
  await click("AI 剪辑");
  await wait("!!document.querySelector('.accept-ai button')");
  await shot("ready");
  await click("一键采纳并整理");
  await wait("document.body.innerText.includes('正在校对并审查')");
  await click("取消");await sleep(680);
  assert.deepEqual(calls,["transcribe","combined"]);
  assert.equal((await snapshot()).clips[0].plan.transcript.reviewedBy,null);
  slow=false;calls.length=0;
  await click("一键采纳并整理");
  await wait("document.querySelector('.accept-ai')?.innerText.includes('3 → 1')");
  assert.deepEqual(calls,["combined","group"]);
  await shot("accepted");
  const done=await snapshot();
  const flags=p=>p.clips[0].plan.transcript.segments.map(s=>s.dropped);
  assert.deepEqual(flags(done),[false,true,true,false,false]);
  assert.ok(done.captionChanges.modelLayout);
  assert.ok(done.clips[0].plan.transcript.segments[0].captionFixes[0].accepted);
  await click("撤销本次采纳");
  const restored=await snapshot();
  assert.ok(!restored.captionChanges?.modelLayout);
  assert.ok(flags(restored).every(b=>!b));
  assert.equal(restored.clips[0].plan.transcript.segments[0].captionFixes[0].accepted,false);
  await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:true}))");
  await wait("document.querySelector('.accept-ai')?.innerText.includes('3 → 1')");
  assert.deepEqual(flags(await snapshot()),flags(done));
  await click("字幕");
  await wait("document.querySelector('.caption-row textarea')?.value==='这个工具可以直接完成剪辑。'");
  await require("./import-test-project.cjs")(js,dir,"replay.json",done);
  await click("AI 剪辑");calls.length=0;
  await click("一键采纳并整理");
  await wait("document.querySelector('.accept-ai')?.innerText.includes('已复用上次 AI 分组')");
  assert.deepEqual(calls,[]);
  multi=true;
  const source={...plan,transcript:{engine:"test",timingSource:"whisper",reviewedBy:null,segments}};
  await require("./import-test-project.cjs")(js,dir,"multiple.json",{format:"roughcut-project-v1",
    assets:[{id:"a",media}],clips:["a","b"].map(id=>({id,asset:"a",plan:source})),selected:"a",backgrounds:[]});
  await js("document.querySelectorAll('.track-item')[1].dispatchEvent(new MouseEvent('click',{bubbles:true,metaKey:true}))");
  await click("AI 剪辑");
  await wait("document.querySelector('.ai-status')?.innerText.includes('2 个')");
  await click("一键采纳并整理");
  await wait("document.querySelector('.accept-ai')?.innerText.includes('10 → 2')");
  assert.deepEqual(calls,["proof","anchors","multi-group"]);
  const two=await snapshot();
  assert.equal(two.clips[0].plan.transcript.segments[0].captionFixes?.length??0,0);
  assert.ok(two.clips[1].plan.transcript.segments[0].captionFixes[0].accepted);
  await click("撤销本次采纳");await sleep(450);
  assert.ok(!(await snapshot()).captionChanges?.modelLayout);
  console.log("PASS multi-clip batching, attribution, grouping and undo");
  console.log("PASS cancel, combined review, accept review + drop + uncertain, punctuation, undo, redo, save, reopen, zero repeat calls");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>run(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
