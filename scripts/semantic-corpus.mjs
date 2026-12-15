// Frozen before prompt changes. A bar marks a synthetic word boundary.
// Each tuple is one independent recording. Never send labels to the reviewer.
export const repeats=[
  ["我先|打开，|我先|打开|这个页面",2],
  ["我们|把|我们|把|音量|调低",2],
  ["然后|选择，|然后|选择|左边的|图层",2],
  ["这个|这个|按钮|可以|撤销",1],
  ["现在|导出，|导出|之前|先|保存",1,2],
  ["在|设置|里面，|在|设置|里面|找到|语言",3],
  ["我想|讲一下，|我想|讲一下|时间线",2],
  ["点击|右上角|点击|右上角的|分享",2],
  ["下面|我们|下面|我们|来看|波形",2],
  ["把|速度|设成|两倍，|不对，|设成|一倍",3,3],
  ["我用的|是|蓝色，|说错了，|是|绿色",3,2],
  ["视频|明天，|不，|后天|发布",2,2],
  ["我们|先，|我们|先|检查|字幕",2],
  ["这里|可以|看到|可以|看到|两条|轨道",2,2],
  ["导入|素材|之后，|导入|素材|之后|再|转录",3],
  ["这个|是|一个",3,1,"这个|其实|是|一个|编辑器"],
  ["接下来|我要",2,1,"接下来|我要|调整|画面"],
  ["请|大家|先",3,1,"请|大家|先|备份|工程"],
  ["切换到|切换",2,1,"切换到|预览|模式"],
  ["我们|今天|来",3,1,"我们|今天|来|试试|录屏"]
];
export const pauses=[
  ["点击|保存|按钮",1],["打开|系统|设置",1],["把|文件|拖到|这里",2],
  ["这个|功能|支持|撤销",3],["我们|先|导入|素材",2],["我|选择|第一条|轨道",3],
  ["请|检查|麦克风",2],["调节|画面|亮度",2],["先|复制|这段|文字",2],
  ["它|可以|自动|对齐",3],["修改|输出|目录",1],["视频|已经|加载|完成",2],
  ["右边|显示|预览|画面",2],["按下|空格键|开始|播放",1],["字幕|需要|重新|生成",3],
  ["把|这段|音频|静音",3],["选中|蓝色|区域",2],["关闭|自动|更新",2],
  ["现在|开始|录制|屏幕",2],["然后|返回|主界面",2]
];
export const controls=[
  ["非常|非常|重要"],["第一次|和|第二次|效果|不同"],["先|保存，|我再强调一次，|先|保存"],
  ["不要|删除|原片，|只|删除|副本"],["这次|快，|上次|慢"],["不是|三十，|而是|十三"],
  ["想一想，|答案|是什么？",1,.9],["重点|来了——|安全|第一",2,.85],["已经|完成",1,.3]
];
export const manual=["这里|听不清|下一句","这里|涉及|多位说话人"];
export function corpus(){
  const rows=[],events=[];
  function add(text,clip,gap,duration=.08){
    const id=rows.length,start=rows.length?rows.at(-1).end+1:1;
    let at=start;
    const words=text.split("|").map((text,i)=>{
      const w={text,start:at,end:at+.32};
      at=w.end+(i+1===gap?duration:.08);
      return w;
    });
    rows.push({id,start,end:words.at(-1).end,text:words.map(w=>w.text).join(""),words,dropped:false,group:clip,targetGap:.3});
    return id;
  }
  for(const [text,count,first=1,next] of repeats){
    const id=add(text,events.length);
    if(next)add(next,events.length);
    events.push({kind:"repeat",id,first,last:first+count-1});
  }
  for(const [text,after] of pauses)events.push({kind:"gap",id:add(text,events.length,after,.8),after});
  for(const [text,after,duration] of controls)events.push({kind:"control",id:add(text,events.length,after,duration)});
  return {rows,events};
}
