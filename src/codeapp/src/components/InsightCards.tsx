import { useReportNavigate } from "../navigation/useReportNavigate";
import { Badge, Card, Text, makeStyles, tokens } from "@fluentui/react-components";
import { ArrowTrendingLines20Regular, People20Regular, CalendarLtr20Regular, EmojiSad20Regular, ArrowTrendingDown20Regular } from "@fluentui/react-icons";

import type { InsightCard } from "../data/analytics";

const useStyles = makeStyles({
  list: { display: "grid", gap: tokens.spacingHorizontalM, gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))" },
  card: { padding: tokens.spacingVerticalM, cursor: "pointer", display: "flex", gap: tokens.spacingHorizontalM, ":hover": { boxShadow: tokens.shadow8 } },
  icon: { color: tokens.colorBrandForeground1, flexShrink: 0, paddingTop: "2px" },
});

const ICON = { spike: ArrowTrendingLines20Regular, yoy: CalendarLtr20Regular, segment: People20Regular, sentiment: EmojiSad20Regular, drop: ArrowTrendingDown20Regular };
const LABEL = { spike: "Rising", yoy: "Year on year", segment: "Who", sentiment: "Sentiment", drop: "Falling" };

export function InsightCards({ cards }: { cards: InsightCard[] }) {
  const s = useStyles();
  const navigate = useReportNavigate();
  if (!cards.length) return <Text>No significant changes in this period. Vox will flag spikes, year-on-year shifts and segments that over-index here.</Text>;
  return (
    <div className={s.list}>
      {cards.map((c) => {
        const Icon = ICON[c.kind];
        return (
          <Card key={c.id} className={s.card} onClick={() => navigate(c.link)} role="link">
            <Icon className={s.icon} />
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div><Badge appearance="tint" size="small">{LABEL[c.kind]}</Badge></div>
              <Text weight="semibold">{c.headline}</Text>
              <Text size={200}>{c.detail}</Text>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
