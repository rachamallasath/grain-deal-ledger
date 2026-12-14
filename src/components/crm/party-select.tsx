import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { inr } from "@/lib/format";
import { q, n, type PartyRole } from "@/lib/db";
import { PartyFormDialog } from "./party-form";

export function PartySelect({ value, onChange, role, placeholder, id }: {
  value: string | null; onChange: (id: string | null) => void; role?: PartyRole; placeholder?: string; id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const qc = useQueryClient();
  const { data = [] } = useQuery(q.parties());
  const list = data.filter((p) => p.active && (!role || (p.roles ?? []).includes(role)));
  const selected = data.find((p) => p.id === value);
  return (
    <div className="flex gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" role="combobox" className="min-w-0 flex-1 justify-between font-normal">
            <span className="truncate">{selected?.name ?? placeholder ?? "Select party"}</span>
            <ChevronsUpDown className="h-4 w-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-72 p-0" align="start">
          <Command>
            <CommandInput placeholder="Search by name or city…" />
            <CommandList>
              <CommandEmpty>No party found.</CommandEmpty>
              <CommandGroup>
                {list.map((p) => (
                  <CommandItem key={p.id ?? ""} value={`${p.name} ${p.city ?? ""}`} onSelect={() => { onChange(p.id); setOpen(false); }}>
                    <Check className={cn("h-4 w-4", value === p.id ? "opacity-100" : "opacity-0")} />
                    <span className="flex-1 truncate">{p.name}{p.city ? <span className="text-muted-foreground"> · {p.city}</span> : null}</span>
                    <span className={cn("text-xs tabular-nums", n(p.balance) > 0 ? "text-success" : n(p.balance) < 0 ? "text-loss" : "text-muted-foreground")}>
                      {inr(Math.abs(n(p.balance)))}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Button type="button" variant="outline" size="icon" title="Add new party" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /></Button>
      <PartyFormDialog open={adding} onOpenChange={setAdding} defaultRoles={role ? [role] : []}
        onSaved={(newId) => { void qc.invalidateQueries({ queryKey: ["parties"] }); onChange(newId); }} />
    </div>
  );
}
