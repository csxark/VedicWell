import React, { useState } from "react";
import { AlertOctagon, CheckCircle2, Utensils, ChevronDown } from "lucide-react";
import { incompatibleCombinationsData } from "@/data/knowledge/agniCombinationsFaqData";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export const FoodCombinationsSection: React.FC = () => {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [showSamskara, setShowSamskara] = useState(false);

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div id="food-combos" className="scroll-mt-24 space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
          Incompatible Food Combinations (Viruddha Ahara)
        </h2>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Certain pairings can slow digestion when eaten together. Click any pairing to read why and how to adjust it.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {incompatibleCombinationsData.map((combo) => {
          const isOpen = Boolean(openIds[combo.id]);
          return (
            <Card key={combo.id} className="border-border/70 bg-card flex flex-col justify-between">
              <Collapsible open={isOpen} onOpenChange={() => toggleItem(combo.id)}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Badge variant="outline" className="border-rose-500/30 text-rose-600 dark:text-rose-400 bg-rose-500/5 text-xs font-normal">
                      {combo.traditionalClassification}
                    </Badge>
                    <AlertOctagon className="w-4 h-4 text-rose-500 shrink-0" />
                  </div>
                  <CardTitle className="font-display text-lg text-foreground">
                    {combo.item1} <span className="text-muted-foreground font-normal">+</span> {combo.item2}
                  </CardTitle>
                </CardHeader>

                <CardContent className="space-y-3 pt-0 text-sm">
                  <p className="text-muted-foreground leading-relaxed line-clamp-2">
                    {combo.traditionalExplanation}
                  </p>

                  <CollapsibleTrigger asChild>
                    <Button variant="ghost" size="sm" className="w-full justify-between text-xs h-9 px-2.5 bg-muted/40 hover:bg-muted">
                      <span>{isOpen ? "Hide details" : "Why & better alternative"}</span>
                      <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </Button>
                  </CollapsibleTrigger>

                  <CollapsibleContent className="space-y-2.5 pt-2 border-t border-border/50 text-xs">
                    <div>
                      <span className="font-semibold text-foreground block mb-0.5">Digestive reason</span>
                      <p className="text-muted-foreground leading-relaxed">{combo.modernDigestiveRationale}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 mb-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Better approach
                      </span>
                      <p className="text-muted-foreground leading-relaxed">{combo.remedyOrCorrection}</p>
                    </div>
                  </CollapsibleContent>
                </CardContent>
              </Collapsible>
            </Card>
          );
        })}
      </div>

      {/* Collapsible Cooking Methods (Samskara) */}
      <Collapsible open={showSamskara} onOpenChange={setShowSamskara}>
        <CollapsibleTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2 text-xs h-9">
            <Utensils className="w-3.5 h-3.5 text-secondary" />
            {showSamskara ? "Hide Ayurvedic Cooking Methods" : "Show 3 Traditional Cooking Methods (Samskara)"}
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showSamskara ? "rotate-180" : ""}`} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
            <div className="p-4 rounded-xl bg-card border border-border/70 space-y-1.5">
              <div className="font-semibold text-foreground">1. Tempering in Ghee (Tadka)</div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Warming whole spices like cumin, mustard, and ginger in ghee makes their aromas easier to absorb.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border/70 space-y-1.5">
              <div className="font-semibold text-foreground">2. Soaking Grains & Dals</div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Soaking beans and millets for 4–12 hours reduces heaviness and eases bloating.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border/70 space-y-1.5">
              <div className="font-semibold text-foreground">3. Slow Moist Simmering</div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Cooking thoroughly with water softens plant fibers so digestion takes less effort.
              </p>
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};
