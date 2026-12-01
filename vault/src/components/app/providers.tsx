"use client";
import { ThemeProvider } from "next-themes";
import { Direction } from "radix-ui";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
      <Direction.Provider dir="rtl">
        <TooltipProvider delayDuration={300}>
          {children}
          <Toaster position="top-center" dir="rtl" richColors={false} closeButton />
        </TooltipProvider>
      </Direction.Provider>
    </ThemeProvider>
  );
}
