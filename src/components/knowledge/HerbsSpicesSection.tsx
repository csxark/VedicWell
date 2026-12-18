import React, { useState, useMemo } from "react";
import { Sparkles, Heart, AlertCircle, BookOpen, Wind, Flame, Mountain, Search } from "lucide-react";
import { herbsSpicesData } from "@/data/knowledge/herbsSpicesData";
import { HerbSpice } from "@/types/knowledge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const HerbsSpicesSection: React.FC = () => {
  const [selectedHerbId, setSelectedHerbId] = useState<string>(herbsSpicesData[0].id);
  const [herbFilter, setHerbFilter] = useState("");

  const filteredHerbs = useMemo(() => {
    const q = herbFilter.trim().toLowerCase();
    if (!q) return herbsSpicesData;
    return herbsSpicesData.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.sanskritName.toLowerCase().includes(q) ||
        h.hindiName.toLowerCase().includes(q)
    );
  }, [herbFilter]);

  const selectedHerb: HerbSpice =
    herbsSpicesData.find((h) => h.id === selectedHerbId) || herbsSpicesData[0];

  return (
    <div id="herbs-spices" className="scroll-mt-24 space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
          Herbs & Spices (Dravyaguna)
        </h2>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Select an herb or spice to view its thermal potency, dosha effects, and simple home preparations.
        </p>
      </div>

      {/* Mobile Dropdown Selector */}
      <div className="lg:hidden">
        <Select value={selectedHerb.id} onValueChange={setSelectedHerbId}>
          <SelectTrigger aria-label="Select herb or spice" className="h-11 rounded-xl">
            <SelectValue placeholder="Choose an herb or spice" />
          </SelectTrigger>
          <SelectContent>
            {herbsSpicesData.map((h) => (
              <SelectItem key={h.id} value={h.id}>
                {h.name} ({h.sanskritName})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Desktop Searchable List */}
        <div className="hidden lg:block lg:col-span-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              type="search"
              placeholder="Filter herbs..."
              value={herbFilter}
              onChange={(e) => setHerbFilter(e.target.value)}
              className="pl-9 h-10 rounded-xl text-sm"
            />
          </div>
          <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
            {filteredHerbs.map((herb) => {
              const isSelected = selectedHerb.id === herb.id;
              return (
                <button
                  key={herb.id}
                  type="button"
                  onClick={() => setSelectedHerbId(herb.id)}
                  className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                    isSelected
                      ? "bg-secondary text-secondary-foreground border-secondary"
                      : "bg-card hover:bg-muted/50 border-border/70 text-foreground"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-sm truncate">{herb.name}</div>
                    <div className={`text-xs truncate ${isSelected ? "text-secondary-foreground/80" : "text-muted-foreground"}`}>
                      {herb.sanskritName}
                    </div>
                  </div>
                  <Badge
                    variant={isSelected ? "outline" : "secondary"}
                    className={`text-xs shrink-0 font-normal ${isSelected ? "border-white/40 text-white" : ""}`}
                  >
                    {herb.virya.split(" ")[0]}
                  </Badge>
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean Detail Profile Card */}
        <div className="lg:col-span-8">
          <Card className="border-border/70 shadow-xs">
            <CardHeader className="pb-4 border-b border-border/60">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <Badge variant="outline" className="text-xs border-secondary/40 text-secondary">
                  {selectedHerb.botanicalName}
                </Badge>
                <span className="text-xs text-muted-foreground">Hindi: {selectedHerb.hindiName}</span>
              </div>
              <CardTitle className="font-display text-2xl md:text-3xl text-foreground">
                {selectedHerb.name}
              </CardTitle>
              <CardDescription className="text-sm text-muted-foreground">
                Sanskrit: {selectedHerb.sanskritName}
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 md:p-6 space-y-5">
              {/* Compact Energetics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-muted/40 border border-border/60">
                  <span className="text-xs text-muted-foreground">Taste (Rasa)</span>
                  <div className="font-medium text-foreground mt-0.5">{selectedHerb.rasa.join(", ")}</div>
                </div>
                <div className="p-3 rounded-xl bg-muted/40 border border-border/60">
                  <span className="text-xs text-muted-foreground">Potency (Virya)</span>
                  <div className="font-medium text-foreground mt-0.5">{selectedHerb.virya}</div>
                </div>
                <div className="p-3 rounded-xl bg-muted/40 border border-border/60">
                  <span className="text-xs text-muted-foreground">Post-Digestive (Vipaka)</span>
                  <div className="font-medium text-foreground mt-0.5">{selectedHerb.vipaka}</div>
                </div>
              </div>

              {/* Doshic Action */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-card border border-sky-500/25">
                  <div className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300 mb-1">
                    <Wind className="w-3.5 h-3.5" /> Vata
                  </div>
                  <p className="text-muted-foreground leading-relaxed">{selectedHerb.doshaEffects.vata}</p>
                </div>
                <div className="p-3 rounded-xl bg-card border border-orange-500/25">
                  <div className="flex items-center gap-1.5 font-semibold text-orange-700 dark:text-orange-300 mb-1">
                    <Flame className="w-3.5 h-3.5" /> Pitta
                  </div>
                  <p className="text-muted-foreground leading-relaxed">{selectedHerb.doshaEffects.pitta}</p>
                </div>
                <div className="p-3 rounded-xl bg-card border border-emerald-500/25">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                    <Mountain className="w-3.5 h-3.5" /> Kapha
                  </div>
                  <p className="text-muted-foreground leading-relaxed">{selectedHerb.doshaEffects.kapha}</p>
                </div>
              </div>

              {/* Accordions for Indications, Remedies, Precautions */}
              <Accordion type="multiple" defaultValue={["uses"]} className="space-y-2.5">
                <AccordionItem value="uses" className="border border-border/70 rounded-xl px-4">
                  <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                    <span className="flex items-center gap-2">
                      <Heart className="w-4 h-4 text-secondary" />
                      Key Therapeutic Uses ({selectedHerb.keyTherapeuticUses.length})
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pb-4">
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-muted-foreground">
                      {selectedHerb.keyTherapeuticUses.map((use) => (
                        <li key={use} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-secondary shrink-0 mt-2" />
                          <span>{use}</span>
                        </li>
                      ))}
                    </ul>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="remedies" className="border border-border/70 rounded-xl px-4">
                  <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-secondary" />
                      Home Preparation Ideas ({selectedHerb.homeRemedies.length})
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pb-4">
                    <ul className="space-y-2 text-sm text-muted-foreground">
                      {selectedHerb.homeRemedies.map((remedy) => (
                        <li key={remedy} className="p-3 rounded-lg bg-muted/40 border border-border/60 text-foreground/90">
                          {remedy}
                        </li>
                      ))}
                    </ul>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="precautions" className="border border-amber-500/25 rounded-xl px-4 bg-amber-500/5">
                  <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold text-amber-800 dark:text-amber-300">
                    <span className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      Precautions & Classical Reference
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pb-4 space-y-2 text-sm">
                    <p className="text-amber-900 dark:text-amber-200">{selectedHerb.precautions}</p>
                    <p className="text-xs text-muted-foreground italic flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-secondary shrink-0" />
                      {selectedHerb.classicalReferences}
                    </p>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
