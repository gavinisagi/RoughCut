// Exercise the native file chooser without opening a window during UI tests.
module.exports=async function importProject(js,dir,name,data){
  const fs=require("node:fs"),path=require("node:path"),{dialog}=require("electron");
  const file=path.join(dir,name);
  fs.writeFileSync(file,JSON.stringify(data));
  const open=dialog.showOpenDialog,message=dialog.showMessageBox;
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});
  dialog.showMessageBox=async()=>({response:1});
  try{
    await js("Array.from(document.querySelectorAll('button')).find(b=>['导入项目','Import project'].includes(b.textContent)).click()");
    for(let i=0;i<200;i++){
      await new Promise(resolve=>setTimeout(resolve,30));
      if(await js("!document.querySelector('.file-menu button:last-child')?.previousElementSibling?.disabled && !document.querySelector('.banner.loading')"))return;
    }
    throw Error("Project import did not finish");
  }finally{dialog.showOpenDialog=open;dialog.showMessageBox=message;}
};
