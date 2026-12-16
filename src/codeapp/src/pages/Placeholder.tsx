import { Body1, Title2 } from "@fluentui/react-components";
import { useParams } from "react-router";

export function Placeholder({ title, description }: { title: string; description?: string }) {
  const { id } = useParams();
  return (
    <section>
      <Title2 as="h1">{title}</Title2>
      {id && <Body1 block>Record: {id}</Body1>}
      {description && <Body1 block>{description}</Body1>}
    </section>
  );
}
