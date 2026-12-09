// Waveform-similarity overlap-add. Copy source samples at their native frequency,
// moving the analysis window independently of the output clock.
export function stretch(context:BaseAudioContext,input:AudioBuffer,start:number,end:number,rate:number){
  const hz=input.sampleRate,first=Math.max(0,Math.round(start*hz));
  const stop=Math.min(input.length,Math.round(end*hz));
  const length=Math.max(1,Math.round((end-start)*hz/rate));
  const output=context.createBuffer(input.numberOfChannels,length,hz);
  const hop=Math.max(1,Math.min(Math.round(hz*.016),Math.floor((stop-first)/2)));
  const mono=input.getChannelData(0),reference=output.getChannelData(0);
  for(let dest=0;dest<length;dest+=hop){
    const limit=Math.max(first,stop-2*hop);
    const expected=Math.min(limit,first+Math.round(dest*rate));
    let best=expected;
    if(dest){
      let score=-Infinity;
      const radius=Math.round(hz*.008);
      for(let pos=Math.max(first,expected-radius);pos<=Math.min(limit,expected+radius);pos+=4){
        let dot=0,energy=1e-10;
        for(let i=0;i<hop&&dest+i<length;i+=8){
          const sample=mono[pos+i];dot+=reference[dest+i]*sample;energy+=sample*sample;
        }
        const similarity=dot/Math.sqrt(energy);
        if(similarity>score){best=pos;score=similarity;}
      }
    }
    for(let ch=0;ch<input.numberOfChannels;ch++){
      const src=input.getChannelData(ch),dst=output.getChannelData(ch);
      for(let i=0;i<2*hop&&dest+i<length&&best+i<stop;i++){
        const mix=dest&&i<hop?i/hop:1;
        dst[dest+i]=dst[dest+i]*(1-mix)+src[best+i]*mix;
      }
    }
  }
  return output;
}
