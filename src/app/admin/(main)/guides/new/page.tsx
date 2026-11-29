"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { GuideTopicForm, emptyTopicForm } from "@/components/admin/GuideTopicForm";

export default function AdminGuideNew() {
  const router = useRouter();
  return (
    <div className="space-y-4 max-w-4xl">
      <div>
        <h1 className="text-xl font-black tracking-tight">New guide topic</h1>
        <p className="text-sm text-muted-foreground">Create the topic first; articles are added on the topic page. Draft topics stay private until published.</p>
      </div>
      <GuideTopicForm
        initial={emptyTopicForm()}
        saveLabel="Create topic"
        onCancel={() => router.push("/admin/guides")}
        onSave={async (payload) => {
          const response = await fetch("/api/admin/guides/topics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          const result = await response.json().catch(() => null);
          if (!response.ok) return { error: result?.error || `HTTP ${response.status}` };
          router.push(`/admin/guides/${result.data.id}`);
          return { error: null };
        }}
      />
      <Link href="/admin/guides" className="text-xs text-muted-foreground hover:underline">← All guides</Link>
    </div>
  );
}
