"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GuideSectionsEditor } from "@/components/admin/GuideSectionsEditor";
import { GUIDE_DESCRIPTION_MAX, GUIDE_TITLE_MAX } from "@/lib/guides/schema";
import type { GuideSection, GuideTopic } from "@/lib/guides/types";

// Shared topic editor used by /admin/guides/new and /admin/guides/[id].
// Scalar fields get plain inputs; quickAnswers / sources / trailer stay as
// small JSON blocks (server-side validation gives precise errors). Sections
// use the structured editor with a per-section JSON escape hatch.

export interface GuideTopicFormValues {
  slug: string;
  name: string;
  officialName: string;
  title: string;
  description: string;
  status: string;
  kind: string;
  heroFact: string;
  platforms: string;
  releaseDate: string;
  releaseKind: string;
  releaseStatus: string;
  publisher: string;
  coverSrc: string;
  coverAlt: string;
  coverCredit: string;
  coverSourceUrl: string;
  coverWidth: string;
  coverHeight: string;
  trailerYoutubeId: string;
  trailerTitle: string;
  trailerPublishedAt: string;
  publishedAt: string;
  updatedAt: string;
  verifiedAt: string;
  quickAnswersJson: string;
  sourcesJson: string;
  sections: GuideSection[];
}

export function emptyTopicForm(): GuideTopicFormValues {
  const today = new Date().toISOString().slice(0, 10);
  return {
    slug: "", name: "", officialName: "", title: "", description: "", status: "draft", kind: "collection",
    heroFact: "", platforms: "", releaseDate: today, releaseKind: "", releaseStatus: "upcoming", publisher: "",
    coverSrc: "", coverAlt: "", coverCredit: "", coverSourceUrl: "", coverWidth: "1600", coverHeight: "900",
    trailerYoutubeId: "", trailerTitle: "", trailerPublishedAt: "",
    publishedAt: today, updatedAt: today, verifiedAt: today,
    quickAnswersJson: "[]", sourcesJson: "[]", sections: [],
  };
}

export function topicToForm(topic: GuideTopic): GuideTopicFormValues {
  return {
    slug: topic.slug, name: topic.name, officialName: topic.officialName ?? "", title: topic.title, description: topic.description,
    status: topic.status, kind: topic.kind ?? "", heroFact: topic.heroFact ?? "",
    platforms: (topic.platforms ?? []).join(", "), releaseDate: topic.releaseDate ?? "", releaseKind: topic.releaseKind ?? "",
    releaseStatus: topic.releaseStatus ?? "upcoming", publisher: topic.publisher ?? "",
    coverSrc: topic.cover?.src ?? "", coverAlt: topic.cover?.alt ?? "", coverCredit: topic.cover?.credit ?? "", coverSourceUrl: topic.cover?.sourceUrl ?? "",
    coverWidth: topic.cover?.width ? String(topic.cover.width) : "1600", coverHeight: topic.cover?.height ? String(topic.cover.height) : "900",
    trailerYoutubeId: topic.trailer?.youtubeId ?? "", trailerTitle: topic.trailer?.title ?? "", trailerPublishedAt: topic.trailer?.publishedAt ?? "",
    publishedAt: topic.publishedAt ?? "", updatedAt: topic.updatedAt ?? "", verifiedAt: topic.verifiedAt ?? "",
    quickAnswersJson: JSON.stringify(topic.quickAnswers ?? [], null, 2), sourcesJson: JSON.stringify(topic.sources ?? [], null, 2),
    sections: topic.sections ?? [],
  };
}

function parseJsonField(raw: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw || "[]");
    return { ok: true, value: parsed };
  } catch (error) {
    return { ok: false, error: `Invalid JSON: ${error instanceof Error ? error.message : error}` };
  }
}

export function formToPayload(form: GuideTopicFormValues): { payload: Record<string, unknown> | null; error: string | null } {
  const quickAnswers = parseJsonField(form.quickAnswersJson);
  if (!quickAnswers.ok) return { payload: null, error: `quickAnswers: ${quickAnswers.error}` };
  const sources = parseJsonField(form.sourcesJson);
  if (!sources.ok) return { payload: null, error: `sources: ${sources.error}` };
  return {
    payload: {
      slug: form.slug, name: form.name, officialName: form.officialName, title: form.title, description: form.description,
      status: form.status, kind: form.kind || undefined, heroFact: form.heroFact || undefined,
      platforms: form.platforms.split(",").map((item) => item.trim()).filter(Boolean),
      releaseDate: form.releaseDate, releaseKind: form.releaseKind || undefined, releaseStatus: form.releaseStatus,
      publisher: form.publisher,
      cover: form.coverSrc ? {
        src: form.coverSrc, alt: form.coverAlt, credit: form.coverCredit, sourceUrl: form.coverSourceUrl,
        width: Number(form.coverWidth) || undefined, height: Number(form.coverHeight) || undefined,
      } : null,
      trailer: form.trailerYoutubeId ? { youtubeId: form.trailerYoutubeId, title: form.trailerTitle, publishedAt: form.trailerPublishedAt } : null,
      publishedAt: form.publishedAt, updatedAt: form.updatedAt, verifiedAt: form.verifiedAt,
      quickAnswers: quickAnswers.value, sources: sources.value, sections: form.sections,
    },
    error: null,
  };
}

type Props = {
  initial: GuideTopicFormValues;
  saveLabel: string;
  onSave: (payload: Record<string, unknown>) => Promise<{ error: string | null }>;
  onCancel: () => void;
};

export function GuideTopicForm({ initial, saveLabel, onSave, onCancel }: Props) {
  const [form, setForm] = useState<GuideTopicFormValues>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<GuideTopicFormValues>) => setForm((current) => ({ ...current, ...patch }));

  return (
    <form className="space-y-5" onSubmit={async (event) => {
      event.preventDefault();
      const { payload, error: parseError } = formToPayload(form);
      if (!payload) { setError(parseError); return; }
      setSaving(true);
      setError(null);
      const result = await onSave(payload);
      setSaving(false);
      if (result.error) setError(result.error);
    }}>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1"><Label>Slug *</Label><Input value={form.slug} onChange={(event) => set({ slug: event.target.value })} /></div>
        <div className="space-y-1"><Label>Name *</Label><Input value={form.name} onChange={(event) => set({ name: event.target.value })} /></div>
        <div className="space-y-1"><Label>Official name</Label><Input value={form.officialName} onChange={(event) => set({ officialName: event.target.value })} /></div>
      </div>
      <div className="space-y-1">
        <Label>SEO title * <span className="text-xs text-muted-foreground">(rendered +11 for &quot; | PlayBloo&quot; must be ≤60; now {form.title.length}/{GUIDE_TITLE_MAX})</span></Label>
        <Input value={form.title} onChange={(event) => set({ title: event.target.value })} />
      </div>
      <div className="space-y-1">
        <Label>Meta description * <span className="text-xs text-muted-foreground">({form.description.length}/{GUIDE_DESCRIPTION_MAX})</span></Label>
        <Textarea rows={2} value={form.description} onChange={(event) => set({ description: event.target.value })} />
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <div className="space-y-1"><Label>Status</Label>
          <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={form.status} onChange={(event) => set({ status: event.target.value })}>
            <option value="draft">draft</option><option value="published">published</option>
          </select>
        </div>
        <div className="space-y-1"><Label>Kind</Label>
          <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={form.kind} onChange={(event) => set({ kind: event.target.value })}>
            <option value="">—</option><option value="collection">collection</option><option value="wiki">wiki</option>
          </select>
        </div>
        <div className="space-y-1"><Label>Release status</Label>
          <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={form.releaseStatus} onChange={(event) => set({ releaseStatus: event.target.value })}>
            <option value="upcoming">upcoming</option><option value="released">released</option>
          </select>
        </div>
        <div className="space-y-1"><Label>Release kind</Label>
          <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={form.releaseKind} onChange={(event) => set({ releaseKind: event.target.value })}>
            <option value="">—</option><option value="demo">demo</option>
          </select>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <div className="space-y-1"><Label>Release date</Label><Input value={form.releaseDate} onChange={(event) => set({ releaseDate: event.target.value })} placeholder="YYYY-MM-DD" /></div>
        <div className="space-y-1"><Label>Publisher</Label><Input value={form.publisher} onChange={(event) => set({ publisher: event.target.value })} /></div>
        <div className="space-y-1"><Label>Platforms (comma)</Label><Input value={form.platforms} onChange={(event) => set({ platforms: event.target.value })} /></div>
        <div className="space-y-1"><Label>Hero fact</Label><Input value={form.heroFact} onChange={(event) => set({ heroFact: event.target.value })} /></div>
      </div>
      <div className="grid gap-3 md:grid-cols-6">
        <div className="space-y-1 md:col-span-3"><Label>Cover src *</Label><Input value={form.coverSrc} onChange={(event) => set({ coverSrc: event.target.value })} /></div>
        <div className="space-y-1 md:col-span-3"><Label>Cover alt *</Label><Input value={form.coverAlt} onChange={(event) => set({ coverAlt: event.target.value })} /></div>
        <div className="space-y-1"><Label>Cover credit</Label><Input value={form.coverCredit} onChange={(event) => set({ coverCredit: event.target.value })} /></div>
        <div className="space-y-1 md:col-span-2"><Label>Cover source URL</Label><Input value={form.coverSourceUrl} onChange={(event) => set({ coverSourceUrl: event.target.value })} /></div>
        <div className="space-y-1"><Label>Width</Label><Input value={form.coverWidth} onChange={(event) => set({ coverWidth: event.target.value })} /></div>
        <div className="space-y-1"><Label>Height</Label><Input value={form.coverHeight} onChange={(event) => set({ coverHeight: event.target.value })} /></div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1"><Label>Trailer YouTube id</Label><Input value={form.trailerYoutubeId} onChange={(event) => set({ trailerYoutubeId: event.target.value })} /></div>
        <div className="space-y-1"><Label>Trailer title</Label><Input value={form.trailerTitle} onChange={(event) => set({ trailerTitle: event.target.value })} /></div>
        <div className="space-y-1"><Label>Trailer published at</Label><Input value={form.trailerPublishedAt} onChange={(event) => set({ trailerPublishedAt: event.target.value })} placeholder="YYYY-MM-DD" /></div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1"><Label>Published at (SEO, verbatim)</Label><Input value={form.publishedAt} onChange={(event) => set({ publishedAt: event.target.value })} placeholder="YYYY-MM-DD" /></div>
        <div className="space-y-1"><Label>Updated at (SEO, verbatim)</Label><Input value={form.updatedAt} onChange={(event) => set({ updatedAt: event.target.value })} placeholder="YYYY-MM-DD" /></div>
        <div className="space-y-1"><Label>Verified at</Label><Input value={form.verifiedAt} onChange={(event) => set({ verifiedAt: event.target.value })} placeholder="YYYY-MM-DD" /></div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1"><Label>Quick answers (JSON: [label, answer, href])</Label><Textarea rows={4} className="font-mono text-xs" value={form.quickAnswersJson} onChange={(event) => set({ quickAnswersJson: event.target.value })} /></div>
        <div className="space-y-1"><Label>Sources (JSON: [id, label, url])</Label><Textarea rows={4} className="font-mono text-xs" value={form.sourcesJson} onChange={(event) => set({ sourcesJson: event.target.value })} /></div>
      </div>
      <div className="space-y-2">
        <Label>Hub sections</Label>
        <GuideSectionsEditor value={form.sections} onChange={(sections) => set({ sections })} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : saveLabel}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
