import {useInterfaceLanguage} from "../interface-language";
import {spoken} from "../spoken-edit";

export function JointReview(){
  const count=spoken(s=>s.applied);
  const english=useInterfaceLanguage(s=>s.language==="en");
  if(count===undefined)return null;
  return <p role="status">{english
    ? `Automatically applied ${count} semantic cuts.`
    : `已自动剪除 ${count} 处。`}</p>;
}
