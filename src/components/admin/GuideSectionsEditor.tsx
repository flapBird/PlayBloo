"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowDown, ArrowUp, Braces, Copy, Trash2 } from "lucide-react";
import type { GuideSection } from "@/lib/guides/types";

// Structured editor for a guide's sections list — the admin counterpart of
// GuideSections on the public site. Each section renders as a card with the
// common fields; complex sections can flip to a raw JSON view (validated by
// the admin API on save). The public renderer switches on which optional
// fields are present, so the checkbox flags map 1:1 to renderer capabilities.

type Props = {
  value: GuideSection[];
  onChange: (sections: GuideSection[]) => void;
};

const FLAGS = ["trailer", "starterPlanner", "downloadCalculator", "fruitTable", "tierList", "releaseFacts"] as const;
const FLAG_LABELS: Record<(typeof FLAGS)[number], string> = {
  trailer: "Video trailer",
  starterPlanner: "Starter planner",
  downloadCalculator: "Download calculator",
  fruitTable: "Fruit table",
  tierList: "Tier list",
  releaseFacts: "Release facts",
};

function slugify(title: string) {
  return title.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-");
}

export function GuideSectionsEditor({ value, onChange }: Props) {
  const [jsonFor, setJsonFor] = useState<number | null>(null);
  const [jsonDraft, setJsonDraft] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);

  const update = (index: number, patch: Partial<GuideSection>) => {
    onChange(value.map((section, i) => (i === index ? patchFull(section, patch) : section)));
  };

  function patchFull(section: GuideSection, patch: Partial<GuideSection>): GuideSection {
    const next = { ...section, ...patch };
    // Drop empty optional blocks so the renderer's presence checks stay clean.
    if (!next.paragraphs?.length) delete next.paragraphs;
    if (!next.bullets?.length) delete next.bullets;
    if (!next.table || !next.table.headers.length) delete next.table;
    if (!next.sourceIds?.length) delete next.sourceIds;
    if (!next.link?.label && !next.link?.href) delete next.link;
    if (!next.image?.src) delete next.image;
    if (!next.puzzle?.image?.src) delete next.puzzle;
    for (const flag of FLAGS) if (next[flag] !== true) delete next[flag];
    return next;
  }

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= value.length) return;
    const next = [...value];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const addSection = () => {
    onChange([...value, { id: `section-${value.length + 1}`, title: "" }]);
  };

  const duplicate = (index: number) => {
    const clone = JSON.parse(JSON.stringify(value[index])) as GuideSection;
    onChange([...value.slice(0, index + 1), { ...clone, id: `${clone.id || "section"}-copy-${Date.now().toString(36)}` }, ...value.slice(index + 1)]);
  };

  return (
    <div className="space-y-4">
      {value.map((section, index) => (
        <div key={index} className="rounded-lg border bg-muted/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Section {index + 1}</span>
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></Button>
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => move(index, 1)} disabled={index === value.length - 1} aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></Button>
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => duplicate(index)} aria-label="Duplicate"><Copy className="h-3.5 w-3.5" /></Button>
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => { setJsonFor(null); onChange(value.filter((_, i) => i !== index)); }} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>
          </div>

          {jsonFor === index ? (
            <div className="space-y-2">
              <Textarea rows={14} className="font-mono text-xs" value={jsonDraft} onChange={(event) => setJsonDraft(event.target.value)} />
              {jsonError && <p className="text-xs text-destructive">{jsonError}</p>}
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={() => {
                  try {
                    const parsed = JSON.parse(jsonDraft) as Partial<GuideSection>;
                    if (!parsed || typeof parsed !== "object") throw new Error("not an object");
                    update(index, parsed);
                    setJsonFor(null);
                    setJsonError(null);
                  } catch (error) {
                    setJsonError(`Invalid JSON: ${String(error instanceof Error ? error.message : error)}`);
                  }
                }}>Apply JSON</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setJsonFor(null); setJsonError(null); }}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Title (anchor heading)</Label>
                <Input value={section.title} onChange={(event) => update(index, { title: event.target.value, ...(value[index].id.startsWith("section-") || value[index].id === slugify(value[index].title || "") ? { id: slugify(event.target.value) || value[index].id } : {}) })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Section id (slug, used by anchors)</Label>
                <Input value={section.id} onChange={(event) => update(index, { id: event.target.value })} />
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label className="text-xs">Paragraphs (one per line)</Label>
                <Textarea rows={3} value={(section.paragraphs ?? []).join("\n")} onChange={(event) => update(index, { paragraphs: event.target.value.split("\n").filter((line) => line.trim()) })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Bullets (one per line)</Label>
                <Textarea rows={3} value={(section.bullets ?? []).join("\n")} onChange={(event) => update(index, { bullets: event.target.value.split("\n").filter((line) => line.trim()) })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Table — headers (comma separated)</Label>
                <Input value={(section.table?.headers ?? []).join(", ")} onChange={(event) => update(index, { table: { headers: event.target.value.split(",").map((cell) => cell.trim()).filter(Boolean), rows: section.table?.rows ?? [] } })} />
                <Label className="mt-2 text-xs">Table — rows (one per line, cells separated by &quot; | &quot;)</Label>
                <Textarea rows={3} value={(section.table?.rows ?? []).map((row) => row.join(" | ")).join("\n")} onChange={(event) => update(index, { table: { headers: section.table?.headers ?? [], rows: event.target.value.split("\n").filter((line) => line.trim()).map((line) => line.split("|").map((cell) => cell.trim())) } })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Link label</Label>
                <Input value={section.link?.label ?? ""} onChange={(event) => update(index, { link: { label: event.target.value, href: section.link?.href ?? "" } })} />
                <Label className="mt-2 text-xs">Link href</Label>
                <Input value={section.link?.href ?? ""} onChange={(event) => update(index, { link: { label: section.link?.label ?? "", href: event.target.value } })} />
                <Label className="mt-2 text-xs">Source ids (comma separated)</Label>
                <Input value={(section.sourceIds ?? []).join(", ")} onChange={(event) => update(index, { sourceIds: event.target.value.split(",").map((cell) => cell.trim()).filter(Boolean) })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Image src</Label>
                <Input value={section.image?.src ?? ""} onChange={(event) => update(index, { image: { src: event.target.value, alt: section.image?.alt ?? "", width: section.image?.width ?? 1600, height: section.image?.height ?? 900, caption: section.image?.caption ?? "" } })} />
                <Label className="mt-2 text-xs">Image alt</Label>
                <Input value={section.image?.alt ?? ""} onChange={(event) => update(index, { image: { src: section.image?.src ?? "", alt: event.target.value, width: section.image?.width ?? 1600, height: section.image?.height ?? 900, caption: section.image?.caption ?? "" } })} />
                <div className="mt-2 flex flex-wrap gap-3">
                  {FLAGS.map((flag) => (
                    <label key={flag} className="flex items-center gap-1.5 text-xs">
                      <input type="checkbox" checked={section[flag] === true} onChange={(event) => update(index, { [flag]: event.target.checked })} />
                      {FLAG_LABELS[flag]}
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            {jsonFor !== index ? (
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setJsonFor(index); setJsonDraft(JSON.stringify(section, null, 2)); setJsonError(null); }}>
                <Braces className="h-3 w-3" /> Raw JSON
              </Button>
            ) : null}
          </div>
        </div>
      ))}

      <Button type="button" variant="outline" size="sm" onClick={addSection}>+ Add section</Button>
    </div>
  );
}
