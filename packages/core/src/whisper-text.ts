import {isUtf8} from "node:buffer";

// whisper.cpp may wrap a phrase between UTF-8 bytes. Repair only a verified
// split codepoint; never guess characters, alter offsets or invent word times.
export function repairWhisperText(bytes:Buffer,rows?:{text?:string}[]){
  if(!rows||isUtf8(bytes)||!rows.some(row=>row.text?.includes("\uFFFD")))return;
  const raw=JSON.parse(bytes.toString("latin1")).transcription;
  for(let i=1;i<rows.length;i++){
    const left=rows[i-1],right=rows[i];
    if(!left.text?.endsWith("\uFFFD")||!right.text?.startsWith("\uFFFD"))continue;
    const a=Buffer.from(raw[i-1].text,"latin1"),b=Buffer.from(raw[i].text,"latin1");
    if(a.toString()!==left.text||b.toString()!==right.text||isUtf8(a)||isUtf8(b))continue;
    const joined=Buffer.concat([a,b]);
    if(!isUtf8(joined))continue;
    const text=joined.toString(),prefix=left.text.slice(0,-1);
    if(!text.startsWith(prefix))continue;
    const split=prefix.length+Array.from(text.slice(prefix.length))[0].length;
    left.text=text.slice(0,split);
    right.text=text.slice(split);
  }
}
