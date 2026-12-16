import {Button,Dialog,DialogTrigger,DialogSurface,DialogBody,DialogTitle,DialogContent,DialogActions} from "@fluentui/react-components";
import {sampleRecord} from "./client";
export default function SampleRecord({entity,id,label}:{entity:string;id:string;label:string}){
  const [title,...lines]=sampleRecord(entity,id);
  return <Dialog>
    <DialogTrigger disableButtonEnhancement><Button size="small" appearance="subtle">{entity==="task"?"View task":label==="Open in Dynamics 365"?"View sample record":label}</Button></DialogTrigger>
    <DialogSurface><DialogBody>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent><strong>Sample {entity==="incident"?"case":entity}</strong>{lines.map((line,i)=><p key={i}>{line}</p>)}</DialogContent>
      <DialogActions><DialogTrigger disableButtonEnhancement><Button>Close</Button></DialogTrigger></DialogActions>
    </DialogBody></DialogSurface>
  </Dialog>;
}
