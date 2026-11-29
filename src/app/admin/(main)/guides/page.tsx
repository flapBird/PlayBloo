"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2 } from "lucide-react";

interface TopicRow {
  id: string;
  slug: string;
  name: string;
  title: string;
  status: string;
  updated_at: string;
  article_count: number;
}

export default function AdminGuides() {
  const [topics, setTopics] = useState<TopicRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const response = await fetch("/api/admin/guides/topics");
      const payload = await response.json().catch(() => null);
      if (!response.ok) setError(payload?.error || `HTTP ${response.status}`);
      else setTopics(payload.data || []);
      setLoading(false);
    })();
  }, []);

  async function load() {
    const response = await fetch("/api/admin/guides/topics");
    const payload = await response.json().catch(() => null);
    if (!response.ok) setError(payload?.error || `HTTP ${response.status}`);
    else setTopics(payload.data || []);
    setLoading(false);
  }

  async function remove(topic: TopicRow) {
    if (!confirm(`Delete guide "${topic.name}" (${topic.slug}) and its ${topic.article_count} article(s)? This also removes their public pages.`)) return;
    const response = await fetch(`/api/admin/guides/topics?id=${topic.id}`, { method: "DELETE" });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      setError(payload?.error || `HTTP ${response.status}`);
      return;
    }
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black tracking-tight">Guides</h1>
          <p className="text-sm text-muted-foreground">Topics and articles render on demand after publishing — no deploy needed.</p>
        </div>
        <Link href="/admin/guides/new"><Button><Plus className="mr-1 h-4 w-4" />New guide</Button></Link>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Guide</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Articles</TableHead>
              <TableHead>Updated at</TableHead>
              <TableHead className="w-16" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {topics.map((topic) => (
              <TableRow key={topic.id}>
                <TableCell>
                  <Link href={`/admin/guides/${topic.id}`} className="font-semibold hover:underline">{topic.name}</Link>
                  <div className="text-xs text-muted-foreground">{topic.slug} · {topic.title}</div>
                </TableCell>
                <TableCell><span className={`rounded px-1.5 py-0.5 text-xs font-bold ${topic.status === "published" ? "bg-green-500/15 text-green-600" : "bg-muted text-muted-foreground"}`}>{topic.status}</span></TableCell>
                <TableCell>{topic.article_count}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{topic.updated_at}</TableCell>
                <TableCell>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => remove(topic)} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
