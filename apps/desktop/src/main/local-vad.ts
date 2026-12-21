import createVad, { VADMode } from "@ozymandiasthegreat/vad";
import {voiceFrames as detect} from "@roughcut/core";

export function voiceFrames(pcm:Buffer,load=createVad){
  return detect(pcm,async rate=>new (await load())(VADMode.LOW_BITRATE,rate));
}
