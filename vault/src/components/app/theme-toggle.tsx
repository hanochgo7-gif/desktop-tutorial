"use client";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useMounted } from "@/lib/use-mounted";
import { Button } from "@/components/ui/button";

export function ThemeToggle({ withLabel = false }: { withLabel?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = !mounted || resolvedTheme === "dark";
  const label = dark ? "מצב בהיר" : "מצב כהה";
  return (
    <Button variant="ghost" size={withLabel ? "sm" : "icon"} onClick={() => setTheme(dark ? "light" : "dark")} aria-label={label} title={label} className={withLabel ? "justify-start gap-2 text-muted-foreground" : "text-muted-foreground"}>
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      {withLabel && <span>{label}</span>}
    </Button>
  );
}
