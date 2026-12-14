import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/crm/app-shell";
import { DealForm } from "@/components/crm/deal-form";

export const Route = createFileRoute("/deals/new")({
  head: () => ({ meta: [
    { title: "New Deal · Grain Trade CRM" }, { name: "description", content: "Create a new grain trading deal." },
    { property: "og:title", content: "New Deal · Grain Trade CRM" }, { property: "og:description", content: "Create a new grain trading deal." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: NewDeal,
});
function NewDeal() {
  const nav = useNavigate();
  const qc = useQueryClient();
  return (
    <AppShell title="New Deal">
      <DealForm onCancel={() => void nav({ to: "/deals" })} onSaved={(id) => { void qc.invalidateQueries({ queryKey: ["deals"] }); void nav({ to: "/deals/$dealId", params: { dealId: id } }); }} />
    </AppShell>
  );
}
