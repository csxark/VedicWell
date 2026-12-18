import React, { useState } from "react";
import { Sun, CloudRain, Snowflake, Sparkles, CheckCircle2, AlertTriangle, Calendar } from "lucide-react";
import { seasonalData } from "@/data/knowledge/seasonalData";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const SeasonalRitucharyaSection: React.FC = () => {
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>("vasanta");

  const currentSeason = seasonalData.find((s) => s.id === selectedSeasonId) || seasonalData[0];

  const getSeasonIcon = (id: string) => {
    switch (id) {
      case "shishira":
      case "hemanta":
        return <Snowflake className="w-4 h-4 text-sky-500" />;
      case "grishma":
        return <Sun className="w-4 h-4 text-orange-500" />;
      case "varsha":
        return <CloudRain className="w-4 h-4 text-teal-500" />;
      case "vasanta":
        return <Sparkles className="w-4 h-4 text-emerald-500" />;
      case "sharad":
      default:
        return <Sun className="w-4 h-4 text-amber-500" />;
    }
  };

  return (
    <div id="seasonal" className="scroll-mt-24 space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
          Seasonal Routines (Ritucharya)
        </h2>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Adjust your meals and daily rhythm to match the six traditional seasons.
        </p>
      </div>

      <Tabs value={selectedSeasonId} onValueChange={setSelectedSeasonId} className="space-y-5">
        <TabsList className="bg-muted/60 p-1 rounded-xl border border-border/70 h-auto flex-wrap justify-start gap-1">
          {seasonalData.map((season) => (
            <TabsTrigger
              key={season.id}
              value={season.id}
              className="px-3.5 py-2 rounded-lg text-xs md:text-sm gap-1.5 min-h-[38px]"
            >
              {getSeasonIcon(season.id)}
              <span>{season.season}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <Card className="border-border/70 shadow-xs">
          <CardHeader className="pb-4 border-b border-border/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="font-display text-2xl text-foreground flex items-center gap-2">
                  {getSeasonIcon(currentSeason.id)}
                  {currentSeason.season} ({currentSeason.sanskritName})
                </CardTitle>
                <CardDescription className="text-sm mt-1">
                  {currentSeason.doshaDynamic}
                </CardDescription>
              </div>
              <Badge variant="outline" className="text-xs border-secondary/40 text-secondary self-start sm:self-auto">
                {currentSeason.englishMonths}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-5 md:p-6 space-y-4">
            <ul className="space-y-1.5 text-sm text-foreground/90">
              {currentSeason.dietaryGuidance.map((guideline) => (
                <li key={guideline} className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary shrink-0 mt-2" />
                  <span>{guideline}</span>
                </li>
              ))}
            </ul>

            <Accordion type="multiple" defaultValue={["favor"]} className="space-y-2.5">
              <AccordionItem value="favor" className="border border-emerald-500/20 rounded-xl px-4 bg-emerald-500/5">
                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Foods to Favor ({currentSeason.foodsToFavor.length})
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-4">
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm text-muted-foreground">
                    {currentSeason.foodsToFavor.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0 mt-2" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="moderate" className="border border-rose-500/20 rounded-xl px-4 bg-rose-500/5">
                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold text-rose-700 dark:text-rose-300">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Foods to Moderate ({currentSeason.foodsToModerate.length})
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-4">
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm text-muted-foreground">
                    {currentSeason.foodsToModerate.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0 mt-2" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="lifestyle" className="border border-border/70 rounded-xl px-4">
                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold text-foreground">
                  <span className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-secondary shrink-0" />
                    Lifestyle Practices ({currentSeason.lifestyleTips.length})
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-4">
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-muted-foreground">
                    {currentSeason.lifestyleTips.map((tip) => (
                      <li key={tip} className="p-2.5 rounded-lg bg-muted/40 border border-border/50">
                        {tip}
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </CardContent>
        </Card>
      </Tabs>
    </div>
  );
};
