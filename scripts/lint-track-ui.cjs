// Run with Electron after building the desktop app. All media and settings are synthetic.
const {app, dialog, shell}=require("electron");
const fs=require("node:fs");
const path=require("node:path");
const {tmpdir}=require("node:os");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
const dir=fs.mkdtempSync(path.join(tmpdir(),"roughcut-track-lint-"));
const frames=process.env.ROUGHCUT_UI_EVIDENCE;
app.setPath("userData",path.join(dir,"profile"));
app.on("quit",()=>fs.rmSync(dir,{recursive:true,force:true}));
const sources=[path.join(dir,"A.mp4"),path.join(dir,"B.mp4")];
dialog.showSaveDialog=async(_,opts)=>({canceled:false,filePath:path.join(dir,opts.defaultPath.endsWith(".json")?"project.json":"result.mp4")});
shell.showItemInFolder=()=>{};
dialog.showOpenDialog=async()=>({canceled:false,filePaths:sources});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function inspect(win){
  const {runFfmpeg}=await import("@roughcut/core");
  for(const [i,color] of ["red","blue"].entries()) {
    const sound=i?[]:["-f","lavfi","-i","aevalsrc=(0.45+0.35*sin(2*PI*t))*sin(2*PI*440*t):s=16000"];
    const marks="drawbox=x=3:y=65:w=8:h=60:color=white:t=fill,drawbox=x=12:y=105:w=65:h=8:color=white:t=fill";
    const filter=["-vf",(i?"":"drawbox=color=yellow:t=fill:enable='gte(t,5)',")+marks];
    await runFfmpeg(["-f","lavfi","-i","color="+color+":s=96x160:r=10",...sound,...filter,"-t",i?"5":"10","-c:v","libx264",sources[i]]);
  }
  const js=code=>win.webContents.executeJavaScript(code).catch(error=>{throw Error(code+" · "+error.message);});
  const wait=async code=>{
    for(let i=0;i<200;i++){if(await js(code))return;await sleep(50);}
    throw Error("界面未达到预期状态："+code);
  };
  const button=label=>js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes("+JSON.stringify(label)+")).click()");
  const shot=async(name)=>{
    await js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
    await sleep(200);
    const image=await win.webContents.capturePage();
    assert.ok(!image.isEmpty());
    if(frames){fs.mkdirSync(frames,{recursive:true});fs.writeFileSync(path.join(frames,name+".png"),image.toPNG());}
    return image;
  };
  const drag=async(index)=>{
    await js(`{window.transfer=new DataTransfer(); document.querySelectorAll('.asset-card')[${index}].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:transfer}));document.querySelector('.track-sheet').dispatchEvent(new DragEvent('dragover',{bubbles:true,dataTransfer:transfer}));}`);
    await wait("!!document.querySelector('.track-ghost')");
  };
  const drop=async(n)=>{
    await js("document.querySelector('.track-sheet').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:transfer}));window.dispatchEvent(new Event('dragend'))");
    await wait("document.querySelectorAll('.track-item').length==="+n+" && !document.querySelector('.banner.loading')");
  };
  const rect=selector=>js("document.querySelector("+JSON.stringify(selector)+").getBoundingClientRect().toJSON()");
  await wait("document.querySelector('.track-clips')?.clientWidth>innerWidth*.85 && document.querySelector('.track-sheet').clientWidth<innerWidth*.5");
  await button("添加素材");
  await wait("document.querySelectorAll('.asset-card').length===2");
  assert.ok(await js("!!document.querySelector('.track-hint') && !document.querySelector('.track-item')"));
  const labels=await js("Array.from(document.querySelectorAll('.track-ruler b'),b=>b.textContent)");
  assert.deepEqual(labels.slice(0,5),["0s","5s","10s","15s","20s"]);
  await shot("empty");
  await drag(0);await drop(1);
  await drag(1);
  await wait("!!document.querySelector('.track-ghost canvas[data-ready]')");
  const a=await rect(".track-item"), ghost=await rect(".track-ghost");
  const tick=await rect(".track-ruler b:nth-child(2)"),origin=await rect(".track-ruler b");
  assert.ok(Math.abs(ghost.width-(tick.x-origin.x))<2 && Math.abs(a.width-2*ghost.width)<2);
  assert.ok(Math.abs(ghost.x-a.right)<2 && ghost.height>=48);
  const image=await shot("drag");
  // Check the rendered frame too: a styled but obscured/off-screen ghost fails.
  const scale=image.getSize().width/(await js("innerWidth"));
  const pixels=image.crop({x:Math.round((ghost.x+2)*scale),y:Math.round((ghost.y+3)*scale),
    width:Math.max(1,Math.floor((ghost.width-4)*scale)),height:Math.max(1,Math.floor(8*scale))}).toBitmap();
  let blue=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>pixels[i+2]+45)blue++;
  assert.ok(blue>pixels.length/16,"拖入预览没有显示蓝色素材");
  await drop(2);
  const b=await rect(".track-item:nth-of-type(2)");
  assert.ok(Math.abs(b.width-ghost.width)<2 && Math.abs(b.x-ghost.x)<2);
  await wait("document.querySelectorAll('.track-item canvas[data-ready]').length===2");
  const strip=await js(`(()=>{
    const c=document.querySelector('.track-item canvas'),ctx=c.getContext('2d');
    const pixel=(fraction,y)=>Array.from(ctx.getImageData(Math.floor(c.width*fraction),Math.floor(c.height*y),1,1).data);
    const heights=[];
    for(let x=0;x<c.width;x++){let n=0;for(let y=Math.ceil(c.height*.7);y<c.height;y++){if(ctx.getImageData(x,y,1,1).data[1]>150)n++;}heights.push(n);}
    return [pixel(.2,.12),pixel(.8,.12),Math.min(...heights),Math.max(...heights)];
  })()`);
  assert.ok(strip[0][1]<80 && strip[1][1]>150,"片头红色与片尾黄色必须出现在各自的时间位置");
  assert.ok(strip[3]-strip[2]>2,"音频波形必须随音量改变");
  await shot("placed");
  const ruler=await rect(".track-ruler");
  const x=Math.round(a.x+a.width*.4);
  await js("document.querySelector('.track-clips').dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:"+x+",deltaY:-150}))");
  await wait("document.querySelector('.track-ruler').getAttribute('aria-label')!=='每格 5 秒'");
  const zoomed=await rect(".track-item");
  assert.ok(zoomed.width>a.width*2);
  const position=Math.round(zoomed.left+zoomed.width*.4);
  for(const type of ["mouseDown","mouseUp"])win.webContents.sendInputEvent({type,button:"left",clickCount:1,x:position,y:Math.round(ruler.y+10)});
  await wait("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='分割片段'&&!b.disabled)");
  await button("分割片段");
  await wait("document.querySelectorAll('.track-item').length===3 && !document.querySelector('.banner.loading')");
  await js(`{const clips=document.querySelectorAll('.track-item'),d=new DataTransfer();
    clips[2].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:d}));
    clips[1].dispatchEvent(new DragEvent('drop',{bubbles:true,clientX:clips[1].getBoundingClientRect().left+1,dataTransfer:d}));
    clips[2].dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:d}));}`);
  await wait("Array.from(document.querySelectorAll('.track-item strong'),e=>e.textContent).join(',')==='A.mp4,B.mp4,A.mp4'");
  await shot("split-insert");
  await button("保存计划");
  for(let i=0;i<100&&!fs.existsSync(path.join(dir,"project.json"));i++)await sleep(50);
  const saved=JSON.parse(fs.readFileSync(path.join(dir,"project.json")));
  const [left,middle,right]=saved.clips.map(c=>c.plan);
  assert.ok(Math.abs(left.sourceRange[1]-4)<.06);
  assert.equal(left.sourceRange[1],right.sourceRange[0]);
  assert.ok(Math.abs(left.stats.outputDuration+middle.stats.outputDuration+right.stats.outputDuration-15)<.01);
  await button("导出成片");
  const output=path.join(dir,"result.mp4");
  for(let i=0;i<300&&!fs.existsSync(output);i++)await sleep(50);
  const {ffmpegPath}=await import("@roughcut/core");
  for(const [second,channel] of [[1,0],[6,2],[13,0]]){
    const rgb=require("node:child_process").execFileSync(ffmpegPath(),["-v","error","-ss",String(second),"-i",output,"-vf","scale=1:1","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"]);
    assert.ok(rgb[channel]>200);
  }

  await require("./check-batch-edits.cjs")({js,wait,button,shot,saved,dir,sleep});
}
(async()=>{
  app.once("browser-window-created",(_,win)=>win.webContents.once("did-finish-load",()=>{
    inspect(win).then(()=>{console.log("PASS track UI, multi-selection, batch rough cut, semantic review, scoped retry, stage isolation and export");app.exit(0);},err=>{console.error(err);app.exit(1);});
  }));
  await import(pathToFileURL(path.resolve("apps/desktop/out/main/index.js")));
})().catch(err=>{console.error(err);app.exit(1);});
