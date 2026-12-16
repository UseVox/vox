/** Flattened Conversation Insight row used by the analytics layer. */
export interface InsightRow {
  id: string;
  name: string;
  startedOn: Date;
  analysedOn?: Date;
  channel: string;
  direction: string;
  topicId?: string;
  sentiment?: number;
  sentimentLabel?: string;
  effort?: number;
  churnRisk?: number;
  isRepeat: boolean;
  outcome?: string;
  reason?: string;
  summary?: string;
  keyPhrases: string[];
  city?: string;
  customerType?: string;
  contactId?: string;
  accountId?: string;
  caseId?: string;
  issueId?: string;
  opportunityId?: string;
  evidence?: import("./decisions").Evidence;
  activityType?: string;
  activityKey?: string;
  lastActivityId?: string;
  durationSeconds?: number;
}

export interface TopicRow {
  id: string;
  name: string;
  parentId?: string;
  description?: string;
  lenses?: string;
}

export interface SignalRow {
  id: string;
  insightId: string;
  type: string;
  name: string;
  subject?: string;
  quote?: string;
  topicId?: string;
  occurredOn?: Date;
}

export interface Period {
  from: Date;
  to: Date;
}
