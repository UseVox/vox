import { useState } from "react";
import { Button, Drawer, DrawerBody, DrawerHeader, DrawerHeaderTitle, DrawerFooter, Field, Input, Textarea } from "@fluentui/react-components";
import { Add20Regular, Dismiss20Regular, CheckmarkCircle24Filled } from "@fluentui/react-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { createTask, searchPeople, type Person } from "../data/actions";
import { outcomes, type Goal } from "../data/priorities";
import { buildShareUrl } from "../navigation/deepLink";
import { useHostContext } from "../navigation/host";
import { ErrorNote } from "./ui";

interface Props {
  subject:string; goal?:Goal; note?:string; label?:string; route?:string;
}
export function TaskButton(props: Props) {
  const [open, toggle] = useState(false);
  return <>
    <Button appearance={props.goal?"primary":"secondary"} icon={<Add20Regular/>} onClick={()=>toggle(true)}>{props.label ?? "Create follow-up"}</Button>
    {open && <TaskEditor {...props} close={()=>toggle(false)}/>}
  </>;
}

function TaskEditor({subject, goal, note, route, close}:Props & {close:()=>void}) {
  const ctx = useHostContext();
  const url = import.meta.env.MODE==="demo" && route ? buildShareUrl({environmentId:"preview",appId:"vox",route}) : ctx && route && buildShareUrl({
    environmentId:ctx.app.environmentId, appId:ctx.app.appId, tenantId:ctx.user.tenantId,
    route,
  });
  const [title,setTitle] = useState(subject.slice(0,200));
  const [notes,setNotes] = useState(note ?? "");
  const [due,setDue] = useState(()=>{
    const d = new Date();
    d.setDate(d.getDate()+7);
    return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
  });
  const [owner,setOwner] = useState<Person>();
  const [term,searchFor] = useState("");
  const people = useQuery({queryKey:["people",term],queryFn:()=>searchPeople(term),enabled:term.trim().length>=2,retry:false});
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn:()=>createTask({
      subject:title, due, owner, goal,
      notes:[notes, goal && `Goal: reduce the ${outcomes[goal.key].toLowerCase()} rate by ${goal.reduction}% in the selected group. Record the launch date when closing the task.`, url && "Review in Vox: "+url].filter(Boolean).join("\n\n"),
    }),
    onSuccess:()=>client.invalidateQueries({queryKey:["tasks"]}),
  });
  const busy = mutation.isPending;
  return <Drawer position="end" open onOpenChange={(_,d)=>{if(!d.open&&!busy) close();}}>
    <DrawerHeader><DrawerHeaderTitle action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss20Regular/>} onClick={close} disabled={busy}/>}>Dynamics 365 task</DrawerHeaderTitle></DrawerHeader>
    {mutation.isSuccess ? <DrawerBody><div className="task-form">
      <CheckmarkCircle24Filled color="#068464"/><strong>Follow-up created</strong>
      <span>{title} · {owner?.fullname ?? "Assigned to you"}</span>
      <Link to="/actions" onClick={close}>View follow-ups</Link>
    </div></DrawerBody> : <>
      <DrawerBody>
        <div className="task-form">
          <Field label="Subject" required><Input maxLength={200} value={title} onChange={(_,d)=>setTitle(d.value)}/></Field>
          <Field label="Due date" required hint="Due at 17:00 in your local time."><Input type="date" value={due} onChange={(_,d)=>setDue(d.value)}/></Field>
          <Field label="Owner" hint={owner ? owner.internalemailaddress : "Leave blank to assign to yourself."}>
            <Input placeholder="Search by name or email" value={owner?.fullname ?? term} onChange={(_,d)=>{setOwner(undefined);searchFor(d.value);}}/>
          </Field>
          {owner && <Button size="small" onClick={()=>setOwner(undefined)}>Assign to me</Button>}
          {term.trim().length>=2 && <div className="people-results">
            {people.isLoading && "Searching…"}
            {people.error && <ErrorNote error={people.error}/>}
            {people.data?.length===0 && "No matching users"}
            {people.data?.map(p=><button key={p.systemuserid} onClick={()=>{setOwner(p);searchFor("");}}>{p.fullname}<small>{p.internalemailaddress}</small></button>)}
          </div>}
          <Field label="Next step"><Textarea value={notes} rows={5} maxLength={2000} onChange={(_,d)=>setNotes(d.value)}/></Field>
          {goal && <div className="goal-note"><strong>{goal.reduction}% relative reduction</strong><p>Vox compares the {outcomes[goal.key].toLowerCase()} rate for the original filters and topics, up to 28 days either side of launch. The evidence link preserves this scope.</p></div>}
          <small>{import.meta.env.MODE==="demo" ? "Preview tasks reset on reload." : (url ? "The task includes a link to Vox. " : "") + "Anyone with access to the task can see its contents. Leave out customer details."}</small>
          {mutation.error && <ErrorNote error={mutation.error}/>}
        </div>
      </DrawerBody>
      <DrawerFooter>
        <Button appearance="primary" disabled={busy || !title.trim() || !due || !!term.trim()} onClick={()=>mutation.mutate()}>{busy?"Creating…":"Create task"}</Button>
        <Button onClick={close} disabled={busy}>Cancel</Button>
      </DrawerFooter>
    </>}
  </Drawer>;
}
