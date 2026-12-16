import React, { useState, useEffect } from "react";
import {
  Wind,
  Flame,
  Mountain,
  AlertTriangle,
  Info,
  Utensils,
  Sparkles,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DoshaType } from "@/types/knowledge";

interface DoshaFoodGuideSectionProps {
  initialDosha?: DoshaType;
  onSelectFoodByName: (foodName: string) => void;
}

interface CategoryList {
  category: string;
  items: string[];
  description?: string;
}

const vataFoodGuide = {
  name: "Vata Dosha",
  element: "Air & Space",
  icon: Wind,
  accentColor: "text-sky-600 dark:text-sky-400",
  borderColor: "border-sky-500/25 dark:border-sky-700/30",
  bgColor: "bg-sky-500/10 dark:bg-sky-950/30",
  dietaryEmphasis: "Warm, nourishing, moist, grounding, and cooked foods with healthy fats.",
  traditionalRationale: [
    "Vata is defined by Dry, Cold, Light, Subtle, Mobile, Clear, and Rough qualities. By the Ayurvedic principle 'like increases like; opposites create balance', Vata is calmed by Warm, Moist, Nourishing, and Stable foods.",
    "Warm soups, well-cooked grains, root vegetables, pure cow's ghee, and sweet ripe fruits anchor erratic Vata energy and support comfortable digestion.",
    "Classical reference: Charaka Samhita Sutrasthana 1/59.",
  ],
  categories: [
    {
      category: "Grains",
      items: ["Basmati rice", "White rice", "Oats (warm porridge)", "Whole wheat", "Quinoa (cooked with ghee)", "Amaranth"],
      description: "Cook grains until soft and moist, prepared with ghee or healthy oils.",
    },
    {
      category: "Vegetables",
      items: ["Carrots", "Sweet potatoes", "Yellow pumpkin", "Beetroot", "Zucchini", "Bottle gourd (Lauki)", "Green beans", "Asparagus", "Cooked spinach"],
      description: "Root vegetables and gourds are best cooked and gently seasoned.",
    },
    {
      category: "Fruits",
      items: ["Ripe bananas", "Sweet mangoes", "Papaya", "Sweet grapes / raisins (soaked)", "Dates", "Fresh figs", "Stewed apples", "Sweet pears", "Ripe peaches"],
      description: "Favor naturally sweet, ripe, moist fruits rather than crisp raw or unripe ones.",
    },
    {
      category: "Legumes",
      items: ["Yellow moong dal (split & skinned)", "Green whole moong (well-cooked)", "Red lentils (masoor)", "Well-cooked urad dal in appropriate portions"],
      description: "Cook with cumin, ginger, and hing to keep digestion light.",
    },
    {
      category: "Dairy",
      items: ["Warm cow's milk (boiled with cardamom)", "Pure cow's ghee", "Fresh paneer", "Fresh buttermilk (Takra)"],
      description: "Enjoy warm and gently spiced rather than straight from the refrigerator.",
    },
    {
      category: "Nuts and Seeds",
      items: ["Soaked & peeled almonds", "Walnuts", "Sesame seeds", "Pumpkin seeds", "Cashews in moderate quantities"],
      description: "Soak nuts overnight and peel skins for easier assimilation.",
    },
    {
      category: "Oils",
      items: ["Unrefined sesame oil", "Pure cow's ghee", "Cold-pressed olive oil"],
      description: "Healthy fats lubricate tissues and calm nervous tension.",
    },
    {
      category: "Herbs and Spices",
      items: ["Fresh ginger", "Cumin", "Fennel", "Cardamom", "Ceylon cinnamon", "Turmeric", "Ajwain (carom seeds)", "Asafoetida (hing)"],
      description: "Gentle warming spices ease gas and kindle digestive fire.",
    },
  ] as CategoryList[],
  moderatedFoods: [
    "Excessively dry snacks: popcorn, dry crackers, puffed rice",
    "Very cold beverages, iced water, and frozen desserts",
    "Large raw salads and raw cruciferous vegetables",
    "Excessively bitter or unbuffered astringent foods",
    "Very spicy preparations with hot red chilies",
    "Excessive caffeine and carbonated sodas",
  ],
};

const pittaFoodGuide = {
  name: "Pitta Dosha",
  element: "Fire & Water",
  icon: Flame,
  accentColor: "text-orange-600 dark:text-orange-400",
  borderColor: "border-orange-500/25 dark:border-orange-800/30",
  bgColor: "bg-orange-500/10 dark:bg-orange-950/30",
  dietaryEmphasis: "Cooling, refreshing, moderately nourishing, and mildly spiced foods with sweet, bitter, and astringent tastes.",
  traditionalRationale: [
    "Pitta is Slightly Oily, Sharp, Hot, Light, and Liquid. It governs digestion, metabolism, and body heat.",
    "Very spicy, sour, salty, or fried foods can aggravate Pitta, showing up as heartburn, skin redness, or irritability.",
    "Cooling, sweet, bitter, and astringent foods—like cucumber, coconut, basmati rice, and ghee—soothe internal heat.",
  ],
  categories: [
    {
      category: "Grains",
      items: ["Basmati rice", "Barley (Yava)", "Oats", "Whole wheat", "Quinoa", "Amaranth"],
      description: "Cooling, steady grains provide fuel without excess metabolic heat.",
    },
    {
      category: "Vegetables",
      items: ["Cucumber", "Bottle gourd (Lauki)", "Ash gourd (Kushmanda)", "Zucchini", "Pumpkin", "Bitter gourd (Karela)", "Green beans", "Asparagus", "Leafy greens", "Okra (Bhindi)", "Broccoli"],
      description: "Bitter and sweet vegetables naturally cool the liver and stomach.",
    },
    {
      category: "Fruits",
      items: ["Sweet grapes", "Sweet pears", "Sweet apples", "Pomegranate (Dadima)", "Ripe mango in moderation", "Sweet melons", "Ripe papaya", "Fresh coconut", "Sweet berries"],
      description: "Pomegranate and coconut are classic Pitta pacifiers; avoid sour unripe fruit.",
    },
    {
      category: "Legumes",
      items: ["Green whole moong", "Yellow moong dal", "Chickpeas in mild preparations", "Red lentils"],
      description: "Astringent legumes help absorb excess heat.",
    },
    {
      category: "Dairy",
      items: ["Cow's milk (cooled, where tolerated)", "Pure cow's ghee", "Fresh sweet paneer", "Unsweetened buttermilk (Takra)"],
      description: "Ghee cools inflammation; moderate aged cheeses and sour curd.",
    },
    {
      category: "Nuts and Seeds",
      items: ["Fresh coconut & coconut flakes", "Sunflower seeds", "Pumpkin seeds", "Soaked & peeled almonds in moderation"],
      description: "Cooling seeds are lighter than heating tree nuts.",
    },
    {
      category: "Oils",
      items: ["Cold-pressed coconut oil", "Sunflower oil", "Pure cow's ghee"],
      description: "Cooling fats soothe the digestive tract.",
    },
    {
      category: "Herbs and Spices",
      items: ["Coriander (seeds & cilantro)", "Fennel seeds", "Fresh mint leaves", "Green cardamom", "Turmeric in moderation", "Mild roasted cumin"],
      description: "Aromatic cooling spices aid digestion without overheating.",
    },
  ] as CategoryList[],
  moderatedFoods: [
    "Very spicy chilies, cayenne, and hot sauces",
    "Sour pickles, vinegar, and fermented condiments",
    "Excessively salty snacks",
    "Deep-fried foods and heavy oils",
    "Aged cheeses and heavily fermented foods",
    "Excessive raw garlic, raw onions, and mustard seeds",
    "Alcohol and excess black coffee",
  ],
};

const kaphaFoodGuide = {
  name: "Kapha Dosha",
  element: "Earth & Water",
  icon: Mountain,
  accentColor: "text-emerald-600 dark:text-emerald-400",
  borderColor: "border-emerald-500/25 dark:border-emerald-800/30",
  bgColor: "bg-emerald-500/10 dark:bg-emerald-950/30",
  dietaryEmphasis: "Light, warm, dry, and lively foods with pungent, bitter, and astringent tastes.",
  traditionalRationale: [
    "Kapha is Heavy, Cold, Soft, Unctuous, Slow, Dense, and Stable. It governs structure, immunity, and lubrication.",
    "Heavy, oily, cold, or sugary foods can increase Kapha, leading to sluggishness, congestion, and water retention.",
    "Light, warm, dry, and spiced foods—like barley, millets, ginger, and bitter greens—restore vitality and lightness.",
  ],
  categories: [
    {
      category: "Grains",
      items: ["Barley (Yava)", "Foxtail millet", "Pearl millet (Bajra)", "Buckwheat (Kuttu)", "Quinoa", "Corn", "Small portions of aged basmati rice"],
      description: "Light, dry grains prevent heaviness and sluggishness.",
    },
    {
      category: "Vegetables",
      items: ["Bitter gourd (Karela)", "Bottle gourd", "Cabbage", "Cauliflower", "Broccoli", "White radish (Mooli)", "Spinach", "Fenugreek leaves (Methi)", "Green beans", "Asparagus", "Okra", "Cooked carrots"],
      description: "Pungent and bitter vegetables keep digestion active.",
    },
    {
      category: "Fruits",
      items: ["Apples", "Pears", "Pomegranate (Dadima)", "Berries (amla, cranberries)", "Papaya", "Guava", "Grapefruit"],
      description: "Light, astringent fruits are preferable to dense, syrupy ones.",
    },
    {
      category: "Legumes",
      items: ["Green whole moong", "Chickpeas (Chana)", "Lentils (Masoor)", "Toor dal (Arhar)"],
      description: "Naturally light and drying legumes balance Kapha.",
    },
    {
      category: "Dairy",
      items: ["Light goat milk in moderation", "Spiced buttermilk (Takra)"],
      description: "Keep dairy light and always pair with warming spices like ginger.",
    },
    {
      category: "Nuts and Seeds",
      items: ["Pumpkin seeds", "Sunflower seeds", "Flaxseeds (Alsi)", "Small portions of soaked nuts"],
      description: "Light seeds over heavy oily nuts.",
    },
    {
      category: "Oils",
      items: ["Mustard oil (Sarshapa Taila)", "Small amounts of sesame oil"],
      description: "Use minimal cooking oil overall.",
    },
    {
      category: "Herbs and Spices",
      items: ["Fresh & dry ginger", "Black pepper (Maricha)", "Turmeric", "Ceylon cinnamon", "Fenugreek seeds (Methi)", "Mustard seeds", "Cumin", "Ajwain", "Garlic (Lashuna)"],
      description: "Warming spices kindle metabolism and clear congestion.",
    },
  ] as CategoryList[],
  moderatedFoods: [
    "Deep-fried foods and rich creamy sauces",
    "Large quantities of sweets, pastries, and refined sugar",
    "Heavy cold dairy: ice cream, thick cream, cold milk",
    "Iced beverages and frozen desserts",
    "Large late-night meals after 7:30 PM",
    "Excess refined flour (maida) and heavy pasta",
  ],
};

export const DoshaFoodGuideSection: React.FC<DoshaFoodGuideSectionProps> = ({
  initialDosha = "vata",
  onSelectFoodByName,
}) => {
  const [selectedDosha, setSelectedDosha] = useState<DoshaType>(initialDosha);
  const [showRationale, setShowRationale] = useState(false);
  const [showModerated, setShowModerated] = useState(false);

  useEffect(() => {
    if (initialDosha) {
      setSelectedDosha(initialDosha);
    }
  }, [initialDosha]);

  const currentGuide =
    selectedDosha === "pitta"
      ? pittaFoodGuide
      : selectedDosha === "kapha"
        ? kaphaFoodGuide
        : vataFoodGuide;

  return (
    <div id="food-guides" className="scroll-mt-24 space-y-6">
      {/* Header + Dosha Selector */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
            Dosha Food Guides
          </h2>
          <p className="text-sm text-muted-foreground max-w-xl">
            Pick a dosha and click any food group below to inspect recommended ingredients.
          </p>
        </div>

        <Tabs value={selectedDosha} onValueChange={(val) => setSelectedDosha(val as DoshaType)}>
          <TabsList className="bg-muted/60 p-1 rounded-xl border border-border/70 h-auto">
            <TabsTrigger value="vata" className="gap-1.5 px-4 py-2 rounded-lg text-xs md:text-sm min-h-[38px]">
              <Wind className="w-4 h-4 text-sky-500" />
              Vata
            </TabsTrigger>
            <TabsTrigger value="pitta" className="gap-1.5 px-4 py-2 rounded-lg text-xs md:text-sm min-h-[38px]">
              <Flame className="w-4 h-4 text-orange-500" />
              Pitta
            </TabsTrigger>
            <TabsTrigger value="kapha" className="gap-1.5 px-4 py-2 rounded-lg text-xs md:text-sm min-h-[38px]">
              <Mountain className="w-4 h-4 text-emerald-500" />
              Kapha
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Main Guide Card */}
      <Card className={`border ${currentGuide.borderColor} bg-card shadow-xs`}>
        <CardHeader className="pb-4 border-b border-border/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${currentGuide.bgColor}`}>
                <currentGuide.icon className={`w-6 h-6 ${currentGuide.accentColor}`} />
              </div>
              <div>
                <CardTitle className="font-display text-xl md:text-2xl text-foreground">
                  {currentGuide.name} Food Guide
                </CardTitle>
                <CardDescription className="text-sm text-muted-foreground mt-0.5">
                  {currentGuide.element} • {currentGuide.dietaryEmphasis}
                </CardDescription>
              </div>
            </div>

            <Collapsible open={showRationale} onOpenChange={setShowRationale}>
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm" className="text-xs gap-1.5 h-9 shrink-0">
                  <Sparkles className="w-3.5 h-3.5 text-secondary" />
                  {showRationale ? "Hide Rationale" : "Why These Work"}
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showRationale ? "rotate-180" : ""}`} />
                </Button>
              </CollapsibleTrigger>
            </Collapsible>
          </div>

          <Collapsible open={showRationale} onOpenChange={setShowRationale}>
            <CollapsibleContent className="pt-4 space-y-2 text-sm text-foreground/90 leading-relaxed">
              <div className={`p-4 rounded-xl border ${currentGuide.borderColor} ${currentGuide.bgColor} space-y-2`}>
                {currentGuide.traditionalRationale.map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </CardHeader>

        <CardContent className="p-5 md:p-6 space-y-5">
          {/* Categories Accordion — clean & uncluttered */}
          <Accordion type="multiple" defaultValue={["Grains", "Vegetables"]} className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {currentGuide.categories.map((cat) => (
              <AccordionItem
                key={cat.category}
                value={cat.category}
                className="border border-border/70 rounded-xl px-4 bg-background/50 data-[state=open]:bg-card transition-colors"
              >
                <AccordionTrigger className="hover:no-underline py-3.5">
                  <div className="flex items-center justify-between w-full pr-2 text-left">
                    <div className="flex items-center gap-2.5">
                      <Utensils className="w-4 h-4 text-secondary shrink-0" />
                      <span className="font-display font-semibold text-base text-foreground">
                        {cat.category}
                      </span>
                    </div>
                    <Badge variant="secondary" className="text-xs font-normal">
                      {cat.items.length}
                    </Badge>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="pb-4 space-y-3">
                  {cat.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed">{cat.description}</p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {cat.items.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => onSelectFoodByName(item)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg text-sm bg-muted/50 hover:bg-secondary/15 hover:text-secondary text-foreground transition-colors border border-border/50 inline-flex items-center gap-1 group"
                      >
                        <span>{item}</span>
                        <ChevronRight className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                      </button>
                    ))}
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>

          {/* Collapsible Foods to Moderate */}
          <Collapsible open={showModerated} onOpenChange={setShowModerated}>
            <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-4 py-3">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="w-full flex items-center justify-between text-left text-sm font-semibold text-rose-700 dark:text-rose-300 min-h-[36px]"
                >
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Foods to Moderate for {currentGuide.name} ({currentGuide.moderatedFoods.length})
                  </span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${showModerated ? "rotate-180" : ""}`} />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-3 mt-3 border-t border-rose-500/15">
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-muted-foreground">
                  {currentGuide.moderatedFoods.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0 mt-2" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </div>
          </Collapsible>
        </CardContent>
      </Card>

      {/* Compact Educational Note */}
      <div className="p-4 rounded-xl bg-muted/40 border border-border/60 flex items-start gap-3 text-xs md:text-sm text-muted-foreground">
        <Info className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
        <p>
          <strong>Educational context:</strong> Traditional guidelines from classical Ayurvedic texts are starting points — adjust for season, digestion, and personal tolerance.
        </p>
      </div>
    </div>
  );
};
