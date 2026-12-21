// Synthetic voiced syllables, a soft release, a breath and a short word gap.
// Safe interior pauses: [1.32,2.52] and [3.58,4.48]. Keep [2.96,3.10].
export function speechFixture(noiseDb, surge = false) {
  const pcm = Buffer.alloc(16000 * 6 * 2);
  let seed = 37;
  const noise = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**31-1)*Math.sqrt(3);
  for (let i=0; i<pcm.length/2; i++) {
    const t=i/16000;
    const floor=surge && t>=1.8 && t<2.2 ? -28 : noiseDb;
    let x=noise()*10**(floor/20);
    const voiced=(t>=.3&&t<1.32)||(t>=2.52&&t<2.96)||(t>=3.1&&t<3.58)||(t>=4.48&&t<5.7);
    if(voiced){
      const phase=2*Math.PI*157*t+3*Math.sin(35*t);
      const volume=t>1.16&&t<1.32 ? .009 : .18;
      x+=volume*(.8+.2*Math.cos(23*t))*(Math.sin(phase)+.6*Math.sin(3*phase)+.3*Math.sin(7*phase));
    }
    if(t>=3.46&&t<3.58)x+=.03*noise();
    pcm.writeInt16LE(Math.round(x*32767),i*2);
  }
  return pcm;
}
