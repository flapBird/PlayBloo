import { CalendarDays, Coins, Gamepad2, Monitor, Radio, Shapes, UserRoundCog, Wrench } from "lucide-react";
import type { Game, GamePlayMode } from "@/lib/types";

function humanize(value: string) { return value.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }
export function GameInfo({ game, playMode }: { game: Game; playMode: GamePlayMode }) {
  const rows: { icon: typeof Monitor; label: string; value?: string | null }[] = [
    { icon: UserRoundCog, label: "Developer", value: game.developer }, { icon: UserRoundCog, label: "Publisher", value: game.publisher },
    { icon: CalendarDays, label: "Last updated", value: game.last_updated_at ? new Date(game.last_updated_at).toLocaleDateString("en") : null },
    { icon: Monitor, label: "Platforms", value: game.platforms?.join(", ") }, { icon: Gamepad2, label: "Play mode", value: playMode === "embedded" ? "Playable here" : playMode === "external" ? "External" : "Unavailable" },
    { icon: Coins, label: "Monetization", value: game.monetization ? humanize(game.monetization) : null }, { icon: Radio, label: "Status", value: game.development_status ? humanize(game.development_status) : null },
    { icon: Shapes, label: "Graphics", value: game.graphics }, { icon: Gamepad2, label: "Multiplayer", value: game.multiplayer }, { icon: Wrench, label: "Engine", value: game.engine },
  ].filter((row) => row.value);
  if (!rows.length) return null;
  return (
    <section className="@container border-y py-3">
      <h2 className="sr-only">Game Info</h2>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 @[30rem]:grid-cols-3 @[40rem]:grid-cols-4">
        {rows.map(({ icon: Icon, label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
              {label}
            </dt>
            <dd className="mt-0.5 text-sm font-semibold wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
