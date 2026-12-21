// Hidden integration test with real media, synthetic ASR and review responses.
const {app,ipcMain,dialog}=require("electron");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"roughcut-semantic-ui-"));
process.env.ROUGHCUT_HIDDEN_TEST="1";
app.setPath("userData",path.join(dir,"profile"));
app.disableHardwareAcceleration();
if(process.platform==="darwin")app.setActivationPolicy("prohibited");
const file=path.join(dir,"sample.mov"),saved=path.join(dir,"saved.json");
dialog.showSaveDialog=async()=>({canceled:false,filePath:saved});
const handle=ipcMain.handle.bind(ipcMain);
let rounds=0,played=0,grouped=0;
const segments=[
  {id:1,start:.5,end:2.8,text:"我先打开，我先打开这个页面",dropped:false,
    words:["我先","打开，","我先","打开","这个页面"].map((text,i)=>({text,start:.5+i*.5,end:.8+i*.5}))},
  {id:2,start:3,end:4.5,text:"我们先，我们先保存",dropped:false},
  {id:3,start:5,end:6.5,text:"点击预览",dropped:false,
    words:[{text:"点击",start:5,end:5.3},{text:"预览",start:6.1,end:6.5}]}
];
ipcMain.handle=(channel,callback)=>handle(channel,async(event,...args)=>{
  if(channel==="asr:codex-available")return true;
  if(channel==="asr:test-llm")return {ok:true};
  if(channel==="asr:transcribe")return {engine:"fixture",segments};
  if(channel==="asr:proofread")return {boundaries:[],fixes:{}};
  if(channel==="captions:group"){
    const {units,required}=args[1];
    if(rounds===3)assert.ok(!units.some(([text])=>text.includes("我先打开")));
    grouped++;
    return {ends:required,glue:[],marks:[{id:units.length,at:units.at(-1)[0].length,mark:"。"}]};
  }
  if(channel==="chapters:analyze")return [];
  if(channel==="speech:anchors"){
    rounds++;
    if(rounds===1)throw Error("模拟模型中断");
    if(rounds===2)return [];
    assert.equal(args[0][0].words.length,5);
    return [
      {id:0,anchor:segments[0].text,reason:"保留后一句完整表达",drop:[1,2],keep:{id:0,anchor:segments[0].text,span:[3,5]}},
      {id:1,anchor:segments[1].text,legacy:true,reason:"疑似起句重复"},
      {id:2,anchor:segments[2].text,gap:1,reason:"句内空隙过长"}
    ];
  }
  if(channel==="filler:audio"){
    assert.ok(!args[2]);
    assert.equal(args[1][0].start,0);
    assert.ok(Math.abs(args[1][0].end-(played ? .5 : 2.5))<.001);
    const result=await callback(event,...args);
    assert.ok(result.audio.length>1000);
    played++;return result;
  }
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
    const button="Array.from(document.querySelectorAll('button')).find(b=>!b.disabled&&b.textContent.trim()==="+JSON.stringify(label)+")";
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
  await click("一键口播剪辑");
  await wait("document.querySelector('.spoken-card [role=alert]')?.innerText.includes('模拟模型中断')");
  const checkpoint=(await snapshot()).clips[0].plan;
  assert.ok(checkpoint.transcript.proofread);
  assert.equal(checkpoint.cuts.filter(c=>c.kind==="manual").length,0);
  await shot("failure");
  for(let i=0;i<2;i++){
    await click("一键口播剪辑");
    await wait("document.querySelector('.spoken-card small[role=status]')?.innerText.includes('已完成')");
    await click("查看结果");
    await js("document.querySelector('.fine-inspector .ai-details:not([open]) > summary')?.click()");
    await click("审查");
    const record="document.querySelector('[aria-label=剪辑记录]')";
    if(!i){
      await wait(record+"?.innerText.includes('没有待处理候选')");
      await shot("empty");await click("快捷");continue;
    }
    await wait(record+"?.innerText.includes('已自动剪除 2 处')");
    await wait(record+"?.innerText.includes('已保留')");
    await shot("review");
    await js("HTMLMediaElement.prototype.play=async()=>{};true");
    for(const text of ["试听原句","试听试剪"]){
      await click(text);await wait(record+".querySelector('button').disabled===false");
    }
    assert.equal(played,2);
  }
  const after=await snapshot();
  assert.equal(after.clips[0].plan.cuts.filter(c=>c.kind==="manual").length,2);
  assert.ok(after.captionChanges.notes.some(c=>c.text==="我先打开这个页面"));
  for(const redo of [false,true]){
    await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:"+redo+"}))");
    await sleep(450);
    const restored=await snapshot();
    assert.equal(restored.clips[0].plan.cuts.filter(c=>c.kind==="manual").length,redo?2:0);
    if(redo)assert.deepEqual(restored.captionChanges,after.captionChanges);
    if(!await js("document.querySelector('[aria-label=剪辑记录]')?.getBoundingClientRect().height")){
      await click("查看结果");
      await js("document.querySelector('.fine-inspector .ai-details:not([open]) > summary')?.click()");
      await click("审查");
    }
    await wait("document.querySelector('[aria-label=剪辑记录]')?.innerText.includes('"+(redo?"已自动剪除 2 处":"已撤销")+"')");
    if(!redo)await shot("undo");
  }
  await click("一键采纳并整理");
  await wait("document.querySelector('.accept-ai')?.innerText.includes('已复用上次 AI 分组')");
  assert.deepEqual((await snapshot()).captionChanges,after.captionChanges);
  assert.equal(rounds,3);
  assert.equal(grouped,2);
  assert.ok(!win.isVisible());
  console.log("PASS failure checkpoint, empty, cut, kept, audition audio, undo and redo");
}
app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>run(win).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);})));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
void import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
