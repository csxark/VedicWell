import React, { useState } from "react";
import {
  Sparkles,
  Wind,
  Flame,
  Mountain,
  CheckCircle2,
  AlertTriangle,
  Utensils,
  BookOpen,
  ChevronDown,
} from "lucide-react";
import { DoshaType } from "@/types/knowledge";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

interface PersonalizedDoshaCardProps {
  dominantDosha: DoshaType;
  secondaryDosha?: string | null;
  vataPct?: number;
  pittaPct?: number;
  kaphaPct?: number;
  onExploreFoodGuide: (dosha: DoshaType) => void;
  onOpenRecipe: (recipeId: string) => void;
}

const personalizedSummaries = {
  vata: {
    title: "Vata Balancing Blueprint",
    tagline: "Favor warmth, moisture, and grounding nourishment.",
    icon: Wind,
    textColor: "text-sky-600 dark:text-sky-400",
    borderTint: "border-sky-500/25 dark:border-sky-700/30",
    favoredFoods: ["Basmati rice", "Sweet potatoes", "Ghee", "Warm moong dal", "Sesame oil", "Cooked carrots"],
    foodsToModerate: ["Raw salads", "Iced drinks", "Dry crackers", "Excessive caffeine"],
    suggestedRecipeId: "vata-moong-khichdi",
    quickGuidance:
      "Because your dominant dosha is Vata, your body leans toward lightness, dryness, and coldness. Prioritize freshly cooked, warm, moist meals with healthy fats to feel steady and energized.",
  },
  pitta: {
    title: "Pitta Balancing Blueprint",
    tagline: "Favor cooling, refreshing, and mildly spiced foods.",
    icon: Flame,
    textColor: "text-orange-600 dark:text-orange-400",
    borderTint: "border-orange-500/25 dark:border-orange-800/30",
    favoredFoods: ["Cucumber", "Coconut", "Sweet apples", "Bottle gourd (Lauki)", "Ghee", "Basmati rice"],
    foodsToModerate: ["Chilies & hot peppers", "Sour pickles", "Deep-fried foods", "Excessive alcohol"],
    suggestedRecipeId: "pitta-cooling-khichdi",
    quickGuidance:
      "Because your dominant dosha is Pitta, your metabolic fire burns bright and sharp. Soothe internal heat with cooling grains, sweet ripe fruits, and gentle spices like coriander and fennel.",
  },
  kapha: {
    title: "Kapha Balancing Blueprint",
    tagline: "Favor light, warm, stimulating, and dry foods.",
    icon: Mountain,
    textColor: "text-emerald-600 dark:text-emerald-400",
    borderTint: "border-emerald-500/25 dark:border-emerald-800/30",
    favoredFoods: ["Barley (Yava)", "Foxtail millet", "Ginger", "Bitter gourd", "Yellow moong dal", "Mustard seeds"],
    foodsToModerate: ["Heavy cold dairy", "Deep-fried snacks", "Excess sweets", "Late-night dinners"],
    suggestedRecipeId: "kapha-millet-khichdi",
    quickGuidance:
      "Because your dominant dosha is Kapha, your nature is steady and grounded. Support lightness and metabolism with warm spices, bitter greens, light millets, and earlier dinners.",
  },
};

export const PersonalizedDoshaCard: React.FC<PersonalizedDoshaCardProps> = ({
  dominantDosha,
  secondaryDosha,
  vataPct,
  pittaPct,
  kaphaPct,
  onExploreFoodGuide,
  onOpenRecipe,
}) => {
  const [expanded, setExpanded] = useState(false);
  const summary = personalizedSummaries[dominantDosha] || personalizedSummaries.vata;
  const DoshaIcon = summary.icon;

  return (
    <Card className={`border ${summary.borderTint} bg-card/80 shadow-xs`}>
      <Collapsible open={expanded} onOpenChange={setExpanded}>
        <CardContent className="p-5 md:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className={`w-11 h-11 rounded-xl bg-muted/60 flex items-center justify-center shrink-0 ${summary.textColor}`}>
                <DoshaIcon className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="secondary" className="text-xs gap-1">
                    <Sparkles className="w-3 h-3" /> Your Blueprint
                  </Badge>
                  {secondaryDosha && (
                    <Badge variant="outline" className="text-xs capitalize">
                      {dominantDosha}-{secondaryDosha}
                    </Badge>
                  )}
                  {typeof vataPct === "number" && typeof pittaPct === "number" && typeof kaphaPct === "number" && (
                    <span className="text-xs text-muted-foreground">
                      V {vataPct}% • P {pittaPct}% • K {kaphaPct}%
                    </span>
                  )}
                </div>
                <h2 className="font-display text-xl md:text-2xl font-bold text-foreground">
                  {summary.title}
                </h2>
                <p className="text-sm text-muted-foreground">{summary.tagline}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => onExploreFoodGuide(dominantDosha)}
                className="text-xs gap-1.5 h-9"
              >
                <Utensils className="w-3.5 h-3.5" />
                Food Guide
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenRecipe(summary.suggestedRecipeId)}
                className="text-xs gap-1.5 h-9"
              >
                <BookOpen className="w-3.5 h-3.5 text-secondary" />
                Suggested Recipe
              </Button>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="text-xs gap-1 h-9 text-muted-foreground">
                  {expanded ? "Hide Details" : "Quick Tips"}
                  <ChevronDown className={`w-4 h-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
                </Button>
              </CollapsibleTrigger>
            </div>
          </div>

          <CollapsibleContent className="space-y-4 pt-3 border-t border-border/60">
            <p className="text-sm text-foreground/90 leading-relaxed">{summary.quickGuidance}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 space-y-2">
                <span className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Favor
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {summary.favoredFoods.map((f) => (
                    <Badge key={f} variant="outline" className="bg-background text-xs font-normal">
                      {f}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-2">
                <span className="font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Moderate
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {summary.foodsToModerate.map((f) => (
                    <Badge key={f} variant="outline" className="bg-background text-xs font-normal">
                      {f}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </CollapsibleContent>
        </CardContent>
      </Collapsible>
    </Card>
  );
};
