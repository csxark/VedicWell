import React, { useState } from "react";
import { Flame, Sparkles, CheckCircle2, Droplets, Layers, ChevronDown } from "lucide-react";
import { agniTypesData } from "@/data/knowledge/agniCombinationsFaqData";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export const AgniAndDigestionSection: React.FC = () => {
  const [selectedAgniId, setSelectedAgniId] = useState<string>("sama-agni");
  const [showProportionGuide, setShowProportionGuide] = useState(false);

  const currentAgni = agniTypesData.find((a) => a.id === selectedAgniId) || agniTypesData[0];

  return (
    <div id="agni-digestion" className="scroll-mt-24 space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
          Digestion & Agni (Digestive Fire)
        </h2>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Ayurveda recognizes four states of digestive fire. Select a state below to view signs and balancing steps.
        </p>
      </div>

      <Tabs value={selectedAgniId} onValueChange={setSelectedAgniId} className="space-y-5">
        <TabsList className="bg-muted/60 p-1 rounded-xl border border-border/70 h-auto flex-wrap justify-start gap-1">
          {agniTypesData.map((agni) => (
            <TabsTrigger
              key={agni.id}
              value={agni.id}
              className="px-3.5 py-2 rounded-lg text-xs md:text-sm min-h-[38px]"
            >
              {agni.name.split(" ")[0]} {agni.name.split(" ")[1]}
            </TabsTrigger>
          ))}
        </TabsList>

        <Card className="border-border/70 shadow-xs">
          <CardHeader className="pb-4 border-b border-border/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="font-display text-2xl text-foreground flex items-center gap-2">
                  <Flame className="w-5 h-5 text-orange-500" />
                  {currentAgni.name}
                </CardTitle>
                <CardDescription className="text-sm mt-1">
                  {currentAgni.sanskritName} • Associated with <strong>{currentAgni.associatedDosha}</strong>
                </CardDescription>
              </div>
              <Badge variant="outline" className="text-xs border-secondary/40 text-secondary self-start sm:self-auto">
                {currentAgni.state}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-5 md:p-6">
            <Accordion type="multiple" defaultValue={["remedies"]} className="space-y-2.5">
              <AccordionItem value="characteristics" className="border border-border/70 rounded-xl px-4">
                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                  <span className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-secondary" />
                    Digestive Characteristics ({currentAgni.characteristics.length})
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-4">
                  <ul className="space-y-2 text-sm text-muted-foreground">
                    {currentAgni.characteristics.map((char) => (
                      <li key={char} className="flex items-start gap-2.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-secondary shrink-0 mt-2" />
                        <span>{char}</span>
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="signs" className="border border-border/70 rounded-xl px-4">
                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-secondary" />
                    Physical Signs ({currentAgni.physicalSigns.length})
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-4">
                  <ul className="space-y-2 text-sm text-muted-foreground">
                    {currentAgni.physicalSigns.map((sign) => (
                      <li key={sign} className="flex items-start gap-2.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-secondary shrink-0 mt-2" />
                        <span>{sign}</span>
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="remedies" className="border border-border/70 rounded-xl px-4">
                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-secondary" />
                    How to Balance ({currentAgni.remedies.length})
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-4">
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-foreground/90">
                    {currentAgni.remedies.map((rem) => (
                      <li key={rem} className="p-3 rounded-lg bg-muted/40 border border-border/60 flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-secondary shrink-0 mt-2" />
                        <span>{rem}</span>
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </CardContent>
        </Card>
      </Tabs>

      {/* Collapsible Meal Volume Visual (Ahara Matra) */}
      <Collapsible open={showProportionGuide} onOpenChange={setShowProportionGuide}>
        <Card className="border-border/70 bg-card">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Droplets className="w-5 h-5 text-secondary shrink-0" />
                <div>
                  <h3 className="font-display text-lg font-bold text-foreground">
                    Stomach Division Rule (Ahara Matra)
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    50% solid food • 25% warm liquid • 25% empty space
                  </p>
                </div>
              </div>
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm" className="text-xs gap-1.5 h-9 self-start sm:self-auto">
                  {showProportionGuide ? "Hide Details" : "View Meal Ratio"}
                  <ChevronDown className={`w-4 h-4 transition-transform ${showProportionGuide ? "rotate-180" : ""}`} />
                </Button>
              </CollapsibleTrigger>
            </div>

            {/* Clean Visual Bar */}
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-muted border border-border/50" aria-label="50 percent solid, 25 percent liquid, 25 percent space">
              <div className="w-1/2 bg-emerald-500/70" title="50% Solid Food" />
              <div className="w-1/4 bg-sky-500/70" title="25% Warm Liquid" />
              <div className="w-1/4 bg-amber-400/40" title="25% Empty Space" />
            </div>

            <CollapsibleContent className="pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-300">50% Solid Food</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Warm grains, cooked vegetables, and lentils.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60">
                  <div className="font-semibold text-sky-700 dark:text-sky-300">25% Warm Liquid</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Sipped warm water, herbal tea, or light broth.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60">
                  <div className="font-semibold text-amber-700 dark:text-amber-300">25% Empty Space</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Leaves room for comfortable digestion without heaviness.
                  </p>
                </div>
              </div>
            </CollapsibleContent>
          </CardContent>
        </Card>
      </Collapsible>
    </div>
  );
};
