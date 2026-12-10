const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
module.exports=async({js,wait,button,shot,saved,dir,win})=>{
  const blocks=[0,1,2].map((n)=>({id:"batch-bg-"+n,kind:"video",path:saved.clips[0].plan.input.path,start:n*2,
    from:0,to:2,holds:[],circle:{x:.5+.1*n,y:.5,size:.4+.05*n,focusX:.25*n,focusY:.5,cropSize:.5},framing:{x:.5,y:.5,scale:1}}));
  await require("./import-test-project.cjs")(js,dir,"batch-presenter.json",{...saved,backgrounds:blocks});
  const select=async(index,modifier)=>{
    const r=await js("document.querySelectorAll('.bg-block')["+index+"].getBoundingClientRect().toJSON()");
    for(const type of ["mouseDown","mouseUp"])win.webContents.sendInputEvent({type,button:"left",clickCount:1,
      modifiers:modifier?[modifier]:[],x:Math.round(r.x+r.width*.5),y:Math.round(r.y+r.height*.5)});
  };
  const count=n=>wait("document.querySelectorAll('.bg-block[aria-pressed=true]').length==="+n);
  await select(0);await count(1);await select(2,"shift");await count(3);
  await select(1,"control");await count(2);
  await button("批量编排主轨画面");await wait("!!document.querySelector('.batch-presenter[open]')");
  await js("document.querySelector('.batch-presenter .modal-actions button').click()");
  await count(2);
  await button("批量编排主轨画面");await wait("!!document.querySelector('.batch-presenter[open]')");
  const r=await js("document.querySelector('.batch-presenter canvas').getBoundingClientRect().toJSON()");
  const drag=(x,y,dx,dy)=>{
    for(const [type,offset] of [["mouseDown",0],["mouseMove",1],["mouseUp",1]])win.webContents.sendInputEvent({
      type,button:"left",clickCount:1,x:Math.round(x+dx*offset),y:Math.round(y+dy*offset)});
  };
  const x=r.x+r.width/2,y=r.y+r.height/2,half=Math.floor(96*.4/2)*r.width/96;
  drag(x,y,-14,-13);drag(x-14+half,y-13+half,14,14);
  await shot("batch-presenter");
  await button("应用到所选片段");await wait("!document.querySelector('.batch-presenter')");
  async function snapshot(){
    const file=path.join(dir,"project.json"),old=fs.statSync(file).mtimeMs;
    await button("保存项目");
    for(let i=0;i<100&&fs.statSync(file).mtimeMs===old;i++)await new Promise(r=>setTimeout(r,30));
    return JSON.parse(fs.readFileSync(file)).backgrounds;
  }
  const after=await snapshot(),placement=b=>[b.circle.x,b.circle.y,b.circle.size];
  assert.deepEqual(placement(after[0]),placement(after[2]));
  assert.notEqual(after[0].circle.x,.5);assert.notEqual(after[0].circle.size,.4);
  assert.deepEqual(after[1],blocks[1]);assert.equal(after[2].circle.focusX,.5);
  await js("Array.from(document.querySelectorAll('.bg-controls button')).find(b=>b.textContent==='撤销').click()");
  await wait("Array.from(document.querySelectorAll('.bg-controls button')).some(b=>b.textContent==='重做')");assert.deepEqual(await snapshot(),blocks);
  await js("Array.from(document.querySelectorAll('.bg-controls button')).find(b=>b.textContent==='重做').click()");
  await wait("!Array.from(document.querySelectorAll('.bg-controls button')).some(b=>b.textContent==='重做')");assert.deepEqual(await snapshot(),after);
  await require("./import-test-project.cjs")(js,dir,"batch-size.json",{...saved,backgrounds:blocks});
  await select(0);await count(1);await select(2,"shift");await count(3);
  await button("批量编排主轨画面");await wait("!!document.querySelector('.batch-size input')");
  await js("const sizeSlider=document.querySelector('.batch-size input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(sizeSlider,'60');sizeSlider.dispatchEvent(new Event('input',{bubbles:true}))");
  await wait("document.querySelector('.batch-size output')?.textContent==='60%' && !document.querySelector('.batch-presenter input[type=checkbox]').checked");
  await shot("batch-overlay-size");
  await button("应用到所选片段");await wait("!document.querySelector('.batch-presenter')");
  assert.deepEqual(await snapshot(),blocks.map(b=>({...b,circle:{...b.circle,size:.6}})));
};
