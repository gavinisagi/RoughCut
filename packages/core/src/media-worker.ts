// Own exactly one decoder/encoder. IPC disconnect is delivered even when the
// desktop parent is killed, unlike an Electron before-quit handler.
import {spawn} from "node:child_process";

const [binary,...args]=process.argv.slice(2);
if(!process.connected||!binary)throw Error("A desktop media worker requires a parent");
const child=spawn(binary,args,{stdio:"inherit",windowsHide:true});
const stop=()=>child.kill("SIGKILL");
process.on("message",command=>{
  if(process.platform==="win32")return;
  if(command==="pause")child.kill("SIGSTOP");
  if(command==="resume")child.kill("SIGCONT");
});
process.once("disconnect",stop);
process.once("SIGTERM",stop);
child.once("error",error=>{console.error(error.message);process.exitCode=1;});
child.once("close",code=>{
  process.removeListener("disconnect",stop);
  if(process.connected)process.disconnect();
  process.exitCode=code??1;
});
