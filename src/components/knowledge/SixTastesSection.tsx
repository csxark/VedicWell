import React, { useState } from "react";
import { Sparkles, Layers, Wind, Flame, Mountain, AlertTriangle, ChevronDown } from "lucide-react";
import { tastesData } from "@/data/knowledge/tastesData";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const SixTastesSection: React.FC = () => {
  const [selectedTasteId, setSelectedTasteId] = useState<string>("madhura");
  const [showExamples, setShowExamples] = useState(false);
  const [showMatrix, setShowMatrix] = useState(false);

  const currentTaste = tastesData.find((t) => t.id === selectedTasteId) || tastesData[0];

  return (
    <div id="six-tastes" className="scroll-mt-24 space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
          Six Tastes (Shad Rasa)
        </h2>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Every taste signals a distinct physiological effect. Select a taste below to see how it influences your doshas.
        </p>
      </div>

      <Tabs value={selectedTasteId} onValueChange={setSelectedTasteId} className="space-y-5">
        <TabsList className="bg-muted/60 p-1 rounded-xl border border-border/70 h-auto flex-wrap justify-start gap-1">
          {tastesData.map((taste) => (
            <TabsTrigger
              key={taste.id}
              value={taste.id}
              className="px-3.5 py-2 rounded-lg text-xs md:text-sm min-h-[38px]"
            >
              {taste.taste.split(" ")[0]} ({taste.taste.split(" ")[1]?.replace(/[()]/g, "")})
            </TabsTrigger>
          ))}
        </TabsList>

        <Card className="border-border/70 shadow-xs">
          <CardHeader className="pb-4 border-b border-border/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="font-display text-2xl text-foreground flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-secondary" />
                  {currentTaste.taste}
                </CardTitle>
                <CardDescription className="text-sm mt-1">
                  {currentTaste.sanskrit} • Elements: <strong>{currentTaste.elements}</strong>
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {currentTaste.qualities.map((q) => (
                  <Badge key={q} variant="secondary" className="text-xs font-normal">
                    {q}
                  </Badge>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-5 md:p-6 space-y-5">
            <p className="text-sm md:text-base text-foreground/90 leading-relaxed">
              {currentTaste.action}
            </p>

            {/* 3 Dosha Impact Pills */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              {(
                [
                  { key: "vata", label: "Vata", icon: Wind },
                  { key: "pitta", label: "Pitta", icon: Flame },
                  { key: "kapha", label: "Kapha", icon: Mountain },
                ] as const
              ).map(({ key, label, icon: Icon }) => {
                const pacifies = currentTaste.doshaImpact[key] === "pacifies";
                return (
                  <div
                    key={key}
                    className={`p-3.5 rounded-xl border flex items-center justify-between ${
                      pacifies
                        ? "bg-emerald-500/5 border-emerald-500/25 text-emerald-700 dark:text-emerald-300"
                        : "bg-rose-500/5 border-rose-500/25 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <Icon className="w-4 h-4" />
                      {label}
                    </span>
                    <span className="text-xs font-semibold">
                      {pacifies ? "Pacifies ↓" : "Increases ↑"}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Collapsible Food Examples & Overconsumption */}
            <Collapsible open={showExamples} onOpenChange={setShowExamples}>
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm" className="text-xs gap-1.5 h-9">
                  {showExamples ? "Hide food examples & notes" : "Show food examples & balance notes"}
                  <ChevronDown className={`w-4 h-4 transition-transform ${showExamples ? "rotate-180" : ""}`} />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  <div className="p-4 rounded-xl bg-muted/40 border border-border/60 space-y-2">
                    <div className="font-semibold text-foreground text-xs uppercase tracking-wider">Common Foods</div>
                    <ul className="space-y-1 text-muted-foreground list-disc list-inside">
                      {currentTaste.primaryFoods.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-4 rounded-xl bg-muted/40 border border-border/60 space-y-2">
                    <div className="font-semibold text-foreground text-xs uppercase tracking-wider">Everyday Dishes</div>
                    <ul className="space-y-1 text-muted-foreground list-disc list-inside">
                      {currentTaste.indianDishes.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-sm text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p>
                    <strong>In excess:</strong> {currentTaste.overconsumptionEffect}
                  </p>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </CardContent>
        </Card>
      </Tabs>

      {/* Collapsible Master Matrix Table */}
      <Collapsible open={showMatrix} onOpenChange={setShowMatrix}>
        <CollapsibleTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2 text-xs h-9">
            <Layers className="w-3.5 h-3.5 text-secondary" />
            {showMatrix ? "Hide All-6-Tastes Comparison Table" : "Compare All 6 Tastes Side-by-Side"}
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMatrix ? "rotate-180" : ""}`} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-3">
          <Card className="border-border/70 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>Taste</TableHead>
                  <TableHead className="hidden sm:table-cell">Elements</TableHead>
                  <TableHead>Vata</TableHead>
                  <TableHead>Pitta</TableHead>
                  <TableHead>Kapha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tastesData.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-medium">{t.taste}</TableCell>
                    <TableCell className="hidden sm:table-cell text-muted-foreground">{t.elements}</TableCell>
                    <TableCell className={t.doshaImpact.vata === "pacifies" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                      {t.doshaImpact.vata === "pacifies" ? "Pacifies" : "Increases"}
                    </TableCell>
                    <TableCell className={t.doshaImpact.pitta === "pacifies" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                      {t.doshaImpact.pitta === "pacifies" ? "Pacifies" : "Increases"}
                    </TableCell>
                    <TableCell className={t.doshaImpact.kapha === "pacifies" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                      {t.doshaImpact.kapha === "pacifies" ? "Pacifies" : "Increases"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};
