import AdjustmentLogBoard from "../components/AdjustmentLogBoard";

export default function UsageLogPage({ onNavigateTab }: { onNavigateTab: (p: any) => void }) {
  return (
    <AdjustmentLogBoard 
      category="USAGE" 
      activePage="usage-log" 
      onNavigateTab={onNavigateTab} 
    />
  );
}
