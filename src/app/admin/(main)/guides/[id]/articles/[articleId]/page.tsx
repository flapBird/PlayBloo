"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GuideSectionsEditor } from "@/components/admin/GuideSectionsEditor";
import { GUIDE_DESCRIPTION_MAX, GUIDE_TITLE_MAX } from "@/lib/guides/schema";
import type { GuideSection } from "@/lib/guides/types";

interface ArticleForm {
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  status: string;
  publishedAt: string;
  updatedAt: string;
  coverSrc: string;
  coverAlt: string;
  relatedSlugs: string;
  sections: GuideSection[];
}

const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = (): ArticleForm => ({
  slug: "", title: "", shortTitle: "", description: "", category: "", status: "draft",
  publishedAt: today(), updatedAt: today(), coverSrc: "", coverAlt: "", relatedSlugs: "", sections: [],
});

export default function AdminGuideArticleEdit() {
  const { id: topicId, articleId } = useParams<{ id: string; articleId: string }>();
  const router = useRouter();
  const isNew = articleId === "new";
  const [form, setForm] = useState<ArticleForm>(emptyForm());
  const [topicSlug, setTopicSlug] = useState("");
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<ArticleForm>) => setForm((current) => ({ ...current, ...patch }));

  useEffect(() => {
    (async () => {
      const topicResponse = await fetch(`/api/admin/guides/topics?id=${topicId}`);
      const topicPayload = await topicResponse.json().catch(() => null);
      if (topicResponse.ok) setTopicSlug(topicPayload.data?.slug || "");
      if (isNew) return;
      const response = await fetch(`/api/admin/guides/articles?id=${articleId}`);
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload.data) { setError(payload?.error || `HTTP ${response.status}`); return; }
      const row = payload.data;
      setForm({
        slug: row.slug, title: row.title, shortTitle: row.short_title, description: row.description,
        category: row.category, status: row.status, publishedAt: row.published_at, updatedAt: row.updated_at,
        coverSrc: row.cover?.src ?? "", coverAlt: row.cover?.alt ?? "",
        relatedSlugs: (row.related_slugs ?? []).join(", "), sections: row.sections ?? [],
      });
      setLoading(false);
    })();
  }, [topicId, articleId, isNew]);

  async function save() {
    setSaving(true);
    setError(null);
    const payload = {
      slug: form.slug, title: form.title, shortTitle: form.shortTitle, description: form.description,
      category: form.category, status: form.status, publishedAt: form.publishedAt, updatedAt: form.updatedAt,
      cover: form.coverSrc ? { src: form.coverSrc, alt: form.coverAlt } : null,
      relatedSlugs: form.relatedSlugs.split(",").map((item) => item.trim()).filter(Boolean),
      sections: form.sections,
      ...(isNew ? { topic_id: topicId } : { id: articleId }),
    };
    const response = await fetch("/api/admin/guides/articles", { method: isNew ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json().catch(() => null);
    setSaving(false);
    if (!response.ok) { setError(result?.error || `HTTP ${response.status}`); return; }
    router.push(`/admin/guides/${topicId}`);
  }

  if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <form className="space-y-5 max-w-4xl" onSubmit={(event) => { event.preventDefault(); save(); }}>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-black tracking-tight">{isNew ? "New article" : "Edit article"}</h1>
        <div className="flex gap-3 text-xs">
          {topicSlug && form.slug && !isNew && <Link href={`/guides/${topicSlug}/${form.slug}`} target="_blank" className="text-primary hover:underline">View public page ↗</Link>}
          <Link href={`/admin/guides/${topicId}`} className="text-muted-foreground hover:underline">← Topic</Link>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1"><Label>Slug *</Label><Input value={form.slug} onChange={(event) => set({ slug: event.target.value })} /></div>
        <div className="space-y-1"><Label>Category *</Label><Input value={form.category} onChange={(event) => set({ category: event.target.value })} /></div>
        <div className="space-y-1"><Label>Status</Label>
          <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={form.status} onChange={(event) => set({ status: event.target.value })}>
            <option value="draft">draft (no page)</option><option value="preview">preview (noindex)</option><option value="published">published</option>
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <Label>Title * <span className="text-xs text-muted-foreground">(rendered +11 for &quot; | PlayBloo&quot; must be ≤60; now {form.title.length}/{GUIDE_TITLE_MAX})</span></Label>
        <Input value={form.title} onChange={(event) => set({ title: event.target.value })} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1"><Label>Short title * (search/listings)</Label><Input value={form.shortTitle} onChange={(event) => set({ shortTitle: event.target.value })} /></div>
        <div className="space-y-1"><Label>Related slugs (comma)</Label><Input value={form.relatedSlugs} onChange={(event) => set({ relatedSlugs: event.target.value })} /></div>
      </div>
      <div className="space-y-1">
        <Label>Meta description * <span className="text-xs text-muted-foreground">({form.description.length}/{GUIDE_DESCRIPTION_MAX})</span></Label>
        <Textarea rows={2} value={form.description} onChange={(event) => set({ description: event.target.value })} />
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <div className="space-y-1"><Label>Published at</Label><Input value={form.publishedAt} onChange={(event) => set({ publishedAt: event.target.value })} placeholder="YYYY-MM-DD" /></div>
        <div className="space-y-1"><Label>Updated at</Label><Input value={form.updatedAt} onChange={(event) => set({ updatedAt: event.target.value })} placeholder="YYYY-MM-DD" /></div>
        <div className="space-y-1 md:col-span-2"><Label>Cover src (empty = inherit topic cover)</Label><Input value={form.coverSrc} onChange={(event) => set({ coverSrc: event.target.value })} /></div>
      </div>
      <div className="space-y-2">
        <Label>Sections</Label>
        <GuideSectionsEditor value={form.sections} onChange={(sections) => set({ sections })} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : isNew ? "Create article" : "Save article"}</Button>
      </div>
    </form>
  );
}
