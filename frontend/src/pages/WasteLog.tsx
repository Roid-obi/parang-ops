import AdjustmentLogBoard from "../components/AdjustmentLogBoard";

export default function WasteLogPage({ onNavigateTab }: { onNavigateTab: (p: any) => void }) {
  return (
    <AdjustmentLogBoard 
      category="WASTE" 
      activePage="waste-log" 
      onNavigateTab={onNavigateTab} 
    />
  );
}
