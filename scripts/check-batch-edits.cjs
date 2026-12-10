// Exercise the packaged renderer and IPC with synthetic media and a local model fixture.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");

module.exports=async function checkBatch({js,wait,button,shot,saved,dir,sleep}){
  let requests=0, failRight=true, release;
  const server=http.createServer(async(req,res)=>{
    let body="";
    for await(const part of req)body+=part;
    const prompt=JSON.parse(body).messages.at(-1).content;
    const right=prompt.includes("synthetic-right");
    if(!right&&!prompt.includes("synthetic-left")){
      res.setHeader("Content-Type","application/json");
      res.end(JSON.stringify({choices:[{message:{content:JSON.stringify([1,2].map(id=>({id,verdict:"keep",reason:"fixture"})))}}]}));
      return;
    }
    requests++;
    assert.notEqual(right,prompt.includes("synthetic-left"));
    if(release)await new Promise(resolve=>{release=resolve;});
    if(right && failRight){res.writeHead(401);res.end();return;}
    res.setHeader("Content-Type","application/json");
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify([
      {id:right?2:1,verdict:"review",reason:"synthetic candidate"}
    ])}}]}));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const open=async data=>{
    await js("location.reload()");
    await wait("!!document.querySelector('.track-hint')");
    await require("./import-test-project.cjs")(js,dir,"project.json",data);
    await wait("document.querySelectorAll('.track-item').length===3 && !document.querySelector('.banner.loading')");
  };
  const pick=async (index,modifier="")=>{
    await js(`document.querySelectorAll('.track-item')[${index}].dispatchEvent(new MouseEvent('click',{bubbles:true,${modifier?modifier+":true":""}}))`);
    await wait("!document.querySelector('.banner.loading')");
  };
  const openAi=async()=>{
    if(await js("!!document.querySelector('.spoken-tabs')")){await js("Array.from(document.querySelectorAll('.spoken-tabs button')).find(b=>b.textContent==='AI 剪辑').click()");}
    else {await button("高级设置");await js("document.querySelectorAll('.spoken-options>.spoken-disclosure')[1].click()");}
  };
  const finished=async()=>await wait("!!document.querySelector('.batch-results') && !/等待|处理中/.test(document.querySelector('.batch-results').innerText)");
  const save=async()=>{
    const file=path.join(dir,"project.json");
    if(fs.existsSync(file))fs.unlinkSync(file);
    await button("保存项目");
    for(let i=0;i<100&&!fs.existsSync(file);i++)await sleep(50);
    return JSON.parse(fs.readFileSync(file,"utf8"));
  };
  try{
    await js(`localStorage.setItem('roughcut-settings',JSON.stringify({llmKey:'fixture',llmBaseUrl:'http://127.0.0.1:${server.address().port}',llmModel:'fixture-model'}));location.reload()`);
    await wait("!!document.querySelector('.track-hint')");
    const {probeMedia,runFfmpeg}=await import("@roughcut/core");
    const recording=path.join(dir,"batch-pauses.mp4");
    const original=saved.clips[0].plan.input;
    await runFfmpeg(["-i",original.path,"-af","volume=0:enable='between(t,2,3.2)+between(t,7.3,8.5)'",
      "-c:v","copy","-c:a","aac",recording]);
    const media=await probeMedia(recording);
    saved.assets.find(a=>a.id===saved.clips[0].asset).media=media;
    for(const i of [0,2])saved.clips[i].plan.input=media;
    const segments=[{id:1,start:1,end:2,text:"synthetic-left",dropped:false},{id:2,start:6,end:7,text:"synthetic-right",dropped:false}];
    for(const i of [0,2])saved.clips[i].plan.transcript={engine:"fixture",reviewedBy:null,proofread:true,timingSource:"whisper",segments};
    const screen=path.join(dir,"linked-clock.mp4");
    await runFfmpeg(["-f","lavfi","-i","nullsrc=s=96x160:r=10:d=15,geq=lum='30+12*T':cb=128:cr=128","-c:v","libx264",screen]);
    await open({...saved,backgrounds:[{id:"screen",kind:"video",path:screen,start:0,from:0,to:15,holds:[]}]});
    await js("document.querySelector('.bg-block').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,ctrlKey:true}))");
    await button("同步剪切");await wait("document.querySelector('.bg-block').textContent.includes('↔')");
    await shot("linked-recording-cuts");
    await button("导出成片");await button("仅字幕");await shot("subtitle-only");
    await button("取消");
    const subtitleFile=path.join(dir,"timeline.srt");
    assert.ok(!fs.existsSync(subtitleFile));
    const beforeFiles=fs.readdirSync(dir);
    await button("导出成片");await button("仅字幕");await button("导出字幕");
    await wait("!document.querySelector('.modal .modal-actions .primary').disabled");
    assert.ok(!fs.existsSync(subtitleFile));
    await button("导出字幕");await wait("!!document.querySelector('.modal [role=alert]')");
    assert.ok(!fs.existsSync(subtitleFile));
    await button("浏览");await wait("document.querySelector('[aria-label=字幕文件名]').value.endsWith('/timeline.srt') && !document.querySelector('.modal [role=alert]') && !document.querySelector('.modal .modal-actions .primary').disabled");
    await button("导出字幕");
    await wait("document.querySelector('.modal')?.textContent.includes('字幕已导出')");
    const srt=fs.readFileSync(subtitleFile,"utf8");
    assert.match(srt,/1\n00:00:01,000 --> 00:00:02,000\nsynthetic-left/);
    assert.match(srt,/2\n00:00:11,000 --> 00:00:12,000\nsynthetic-right/);
    assert.deepEqual(fs.readdirSync(dir).filter(f=>!beforeFiles.includes(f)),["timeline.srt"]);
    await js("document.querySelector('.modal .modal-actions .primary').click()");await wait("!document.querySelector('.modal-backdrop')");
    await pick(0);await pick(2,"shiftKey");
    assert.equal(await js("document.querySelectorAll('.track-item[aria-pressed=true]').length"),3);
    await pick(1,"metaKey");
    const selectCount=()=>js("document.querySelectorAll('.track-item[aria-pressed=true]').length");
    assert.equal(await selectCount(),2);
    await shot("batch-selected");
    const beforeRough=await save();
    await button("高级设置");await js("document.querySelectorAll('.spoken-options>.spoken-disclosure')[0].click()");await button("分析停顿");await finished();
    assert.equal(await js("document.querySelectorAll('.batch-results>div').length"),2);
    assert.ok(await js("document.querySelector('.batch-results').innerText.includes('剪后')"));
    assert.equal(await js("document.querySelectorAll('.batch-panel .slider-field input, .batch-panel .pad-row input').length"),5);
    const visibleAction=label=>js(`{const b=Array.from(document.querySelectorAll('.rough-footer button')).find(el=>el.textContent===${JSON.stringify(label)});const r=b.getBoundingClientRect();b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}`);
    assert.ok(await visibleAction("确认粗剪"));
    await shot("rough-batch-results");
    const pending=await save();
    assert.deepEqual(pending.clips.map(c=>c.plan),beforeRough.clips.map(c=>c.plan));
    assert.ok(await js("document.querySelectorAll('.rough-band').length>=2"));
    await button("确认粗剪");assert.ok(await visibleAction("应用到主轨"));await button("取消");assert.deepEqual((await save()).clips.map(c=>c.plan),pending.clips.map(c=>c.plan));
    await button("确认粗剪");await button("应用到主轨");
    const rough=await save();
    assert.deepEqual(pending.backgrounds,beforeRough.backgrounds);
    assert.ok(rough.backgrounds.length>1);
    const totalBackground=p=>p.backgrounds.reduce((sum,b)=>sum+b.visibleDuration,0);
    assert.ok(Math.abs(totalBackground(rough)-rough.clips.reduce((sum,c)=>sum+c.plan.stats.outputDuration,0))<1e-5);
    for(const i of [0,2]){
      assert.deepEqual(rough.clips[i].plan.sourceRange,saved.clips[i].plan.sourceRange);
      assert.ok(rough.clips[i].plan.stats.outputDuration<saved.clips[i].plan.stats.outputDuration-.3);
    }
    const timelineAction=async label=>js("Array.from(document.querySelectorAll('.bg-controls button')).find(b=>b.textContent==="+JSON.stringify(label)+").click()");
    await timelineAction("撤销");
    assert.deepEqual((await save()).clips.map(c=>c.plan.keepSegments),beforeRough.clips.map(c=>c.plan.keepSegments));
    await timelineAction("重做");
    assert.deepEqual((await save()).backgrounds,rough.backgrounds);
    await pick(0);await shot("rough-review");await pick(2,"metaKey");
    await openAi();await button("重新审查");await finished();
    assert.equal(requests,2);
    assert.ok(await js("document.querySelector('.batch-results').innerText.includes('失败')"));
    failRight=false;
    await button("重试");await finished();
    assert.equal(requests,3);
    const reviewed=await save();
    assert.deepEqual(reviewed.clips[1].plan,saved.clips[1].plan);
    for(const [index,id] of [[0,1],[2,2]]){
      const rows=reviewed.clips[index].plan.transcript.segments;
      assert.deepEqual(rows.filter(s=>s.verdict==="review").map(s=>s.id),[id]);
      assert.ok(rows.every(s=>!s.dropped));
    }
    await js("document.querySelectorAll('.batch-results>div button')[1].click()");
    await wait("!document.querySelector('.banner.loading') && !!document.querySelector('.review-stages')");
    await js("document.querySelector('.ai-details summary').click()");await button("审查");await shot("fine-review");
    await js("document.querySelector('[data-seg=\"2\"] input[type=checkbox]').click()");
    const single=await save();
    assert.ok(totalBackground(single)<totalBackground(rough)-.3);
    await timelineAction("撤销");assert.deepEqual((await save()).backgrounds,rough.backgrounds);
    await button("采纳剪辑建议（1）");
    await timelineAction("撤销");assert.deepEqual((await save()).backgrounds,rough.backgrounds);
    await timelineAction("重做");
    await js("document.querySelector('.stage-menu summary').click()");
    await button("保存当前语义阶段");
    await wait("!document.querySelector('.banner.loading')");
    const applied=await save();
    assert.deepEqual(reviewed.backgrounds,rough.backgrounds);
    assert.deepEqual(applied.backgrounds,single.backgrounds);
    assert.ok(applied.clips[2].history.revision>0);
    await pick(0);
    const leftHistory=(await save()).clips[0].history;
    assert.equal(leftHistory.revision,0,"same-source stage history leaked");

    assert.equal(applied.clips[2].plan.transcript.segments[1].dropped,true);
    assert.deepEqual(applied.clips[0].plan,reviewed.clips[0].plan);
    await open(applied);
    await js("document.querySelector('.track-item').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");await button("整轨预览");await wait("!!document.querySelector('.modal video')?.src");
    const previewUrl=await js("document.querySelector('.modal video').src");
    const previewPath=path.join(dir,"linked-preview.mp4");
    fs.copyFileSync(decodeURIComponent(new URL(previewUrl).pathname.slice(1)),previewPath);
    await js("document.querySelector('.modal button').click()");
    const output=path.join(dir,"result.mp4");
    fs.unlinkSync(output);await button("导出成片");await js("document.querySelector('.modal .path-row button').click()");await wait("document.querySelector('.modal .path-row input').value.endsWith('result.mp4')");
  await button("开始导出");await wait("!!document.querySelector('.export-done')");await js("document.querySelector('.modal-actions .primary').click()");
    for(let i=0;i<300&&!fs.existsSync(output);i++)await sleep(50);
    const expected=applied.clips.reduce((total,c)=>total+c.plan.stats.outputDuration,0);
    assert.ok(Math.abs((await probeMedia(output)).durationSec-expected)<.15);
    const {ffmpegPath}=await import("@roughcut/core");
    const sample=(file,time)=>require("node:child_process").execFileSync(ffmpegPath(),["-v","error","-ss",time.toFixed(3),"-i",file,"-vf","crop=2:2:10:10","-frames:v","1","-pix_fmt","gray","-f","rawvideo","-"])[0];
    const {clipDuration,originalParts,toOutput,toSource}=await import("@roughcut/core/pure");
    const referenceTime=outputTime=>{
      let baseline=0;
      for(const [index,c] of applied.clips.entries()){
        const before=beforeRough.clips[index];
        if(outputTime<clipDuration(c)){
          const source=toSource(originalParts(c.plan,c.plan.keepSegments,c.speeds),outputTime);
          return baseline+toOutput(originalParts(before.plan,before.plan.keepSegments,before.speeds),source);
        }
        baseline+=clipDuration(before);outputTime-=clipDuration(c);
      }
      throw Error("Time outside presenter timeline");
    };
    for(const block of applied.backgrounds.filter(b=>b.visibleDuration>.5)){
      for(const local of [.2,block.visibleDuration-.2]){
        const reference=sample(screen,referenceTime(block.start+local));
        for(const file of [previewPath,output])assert.ok(Math.abs(sample(file,block.start+local)-reference)<6,"screen clock mismatch in "+path.basename(file));
      }
    }
    await pick(0);await pick(2,"metaKey");await pick(0,"metaKey");await pick(2,"metaKey");
    assert.equal(await selectCount(),0);
    assert.equal(await js("!!document.querySelector('.batch-actions')"),false);
    delete applied.clips[2].plan.transcript;
    await open(applied);await pick(0);await pick(2,"metaKey");
    await openAi();await button("重新审查");await finished();
    assert.ok(await js("document.querySelector('.batch-results').innerText.includes('请先转写')"));
    // Hold A's response while changing selection and removing C.
    release=true;
    await openAi();await button("重新审查");
    for(let i=0;i<100&&typeof release!=="function";i++)await sleep(50);
    assert.equal(typeof release,"function");
    await pick(2);await js("document.querySelectorAll('.track-item')[2].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");await button("移除片段");await wait("document.querySelectorAll('.track-item').length===2 && !document.querySelector('.banner.loading')");
    const unblock=release;release=undefined;unblock();
    await finished();
    assert.ok(await js("document.querySelector('.batch-results').innerText.includes('跳过')"));
  }finally{if(typeof release==="function")release();server.closeAllConnections();server.close();}
};
