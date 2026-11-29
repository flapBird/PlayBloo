"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { GuideTopicForm, topicToForm } from "@/components/admin/GuideTopicForm";
import type { GuideSection, GuideTopic } from "@/lib/guides/types";

interface ArticleRow {
  id: string;
  slug: string;
  title: string;
  short_title: string;
  category: string;
  status: string;
  sort_order: number;
}

// snake_case DB row → the shape GuideTopicForm expects.
function rowToTopic(row: Record<string, unknown>): GuideTopic {
  const get = <T,>(key: string, fallback: T): T => (row[key] === null || row[key] === undefined ? fallback : row[key] as T);
  return {
    slug: get<string>("slug", ""), name: get<string>("name", ""), officialName: get<string>("official_name", ""),
    title: get<string>("title", ""), description: get<string>("description", ""), status: get<GuideTopic["status"]>("status", "draft"),
    kind: get<GuideTopic["kind"] | undefined>("kind", undefined), heroFact: get<string | undefined>("hero_fact", undefined),
    quickAnswers: get<GuideTopic["quickAnswers"]>("quick_answers", []), platforms: get<string[]>("platforms", []),
    releaseDate: get<string>("release_date", ""), releaseKind: get<GuideTopic["releaseKind"] | undefined>("release_kind", undefined),
    releaseStatus: get<GuideTopic["releaseStatus"]>("release_status", "upcoming"), publisher: get<string>("publisher", ""),
    cover: get<GuideTopic["cover"]>("cover", { src: "", alt: "", credit: "", sourceUrl: "" }),
    trailer: get<GuideTopic["trailer"] | undefined>("trailer", undefined),
    publishedAt: get<string>("published_at", ""), updatedAt: get<string>("updated_at", ""), verifiedAt: get<string>("verified_at", ""),
    sources: get<GuideTopic["sources"]>("sources", []), sections: get<GuideSection[]>("sections", []), articles: [],
  };
}

export default function AdminGuideEdit() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [topic, setTopic] = useState<Record<string, unknown> | null>(null);
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    // No leading setLoading(true): the effect calls this synchronously and a
    // sync setState inside the effect chain triggers cascading renders.
    const response = await fetch(`/api/admin/guides/topics?id=${id}`);
    const payload = await response.json().catch(() => null);
    if (!response.ok) { setError(payload?.error || `HTTP ${response.status}`); setLoading(false); return; }
    setTopic(payload.data);
    setArticles(payload.articles || []);
    setLoading(false);
  }

  useEffect(() => {
    (async () => {
      const response = await fetch(`/api/admin/guides/topics?id=${id}`);
      const payload = await response.json().catch(() => null);
      if (!response.ok) { setError(payload?.error || `HTTP ${response.status}`); setLoading(false); return; }
      setTopic(payload.data);
      setArticles(payload.articles || []);
      setLoading(false);
    })();
  }, [id]);

  async function saveTopic(payload: Record<string, unknown>) {
    const response = await fetch("/api/admin/guides/topics", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id }) });
    const result = await response.json().catch(() => null);
    if (!response.ok) return { error: result?.error || `HTTP ${response.status}` };
    await load();
    return { error: null };
  }

  async function moveArticle(article: ArticleRow, direction: -1 | 1) {
    const index = articles.findIndex((row) => row.id === article.id);
    const target = articles[index + direction];
    if (!target) return;
    await Promise.all([
      fetch("/api/admin/guides/articles", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: article.id, sort_order: target.sort_order }) }),
      fetch("/api/admin/guides/articles", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: target.id, sort_order: article.sort_order }) }),
    ]);
    load();
  }

  async function deleteArticle(article: ArticleRow) {
    if (!confirm(`Delete article "${article.title}" (${article.slug})? Its public page will 404 after the cache clears.`)) return;
    const response = await fetch(`/api/admin/guides/articles?id=${article.id}`, { method: "DELETE" });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      setError(result?.error || `HTTP ${response.status}`);
      return;
    }
    load();
  }

  if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (error && !topic) return <p className="text-sm text-destructive">{error}</p>;
  if (!topic) return <p className="text-sm text-destructive">Topic not found</p>;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-black tracking-tight">Edit guide: {String(topic.name)}</h1>
        <Link href={`/guides/${String(topic.slug)}`} target="_blank" className="text-xs text-primary hover:underline">View public page ↗</Link>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}

      <GuideTopicForm
        initial={topicToForm(rowToTopic(topic))}
        saveLabel="Save topic"
        onCancel={() => router.push("/admin/guides")}
        onSave={saveTopic}
      />

      <div className="space-y-3 border-t pt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black tracking-tight">Articles ({articles.length})</h2>
          <Link href={`/admin/guides/${id}/articles/new`}><Button size="sm"><Plus className="mr-1 h-3.5 w-3.5" />New article</Button></Link>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Article</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-28">Order</TableHead>
              <TableHead className="w-14" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {articles.map((article, index) => (
              <TableRow key={article.id}>
                <TableCell>
                  <Link href={`/admin/guides/${id}/articles/${article.id}`} className="font-semibold hover:underline">{article.title}</Link>
                  <div className="text-xs text-muted-foreground">{article.slug} · {article.category}</div>
                </TableCell>
                <TableCell><span className={`rounded px-1.5 py-0.5 text-xs font-bold ${article.status === "published" ? "bg-green-500/15 text-green-600" : article.status === "preview" ? "bg-amber-500/15 text-amber-600" : "bg-muted text-muted-foreground"}`}>{article.status}</span></TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" disabled={index === 0} onClick={() => moveArticle(article, -1)} aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" disabled={index === articles.length - 1} onClick={() => moveArticle(article, 1)} aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></Button>
                  </div>
                </TableCell>
                <TableCell><Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => deleteArticle(article)} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
