export type ActivityAction = "CREATE" | "UPDATE" | "DELETE";

export interface ActivityFieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface ActivityLogEntry {
  id: string;
  entityType: string;
  entityId: string;
  entityName: string | null;
  action: ActivityAction;
  changes: ActivityFieldChange[] | null;
  actorName: string;
  createdAt: string;
}

export interface ActivityLogFilterState {
  entityType: string;
  action: ActivityAction | "";
  from: string;
  to: string;
}

export const EMPTY_ACTIVITY_LOG_FILTERS: ActivityLogFilterState = {
  entityType: "",
  action: "",
  from: "",
  to: "",
};
