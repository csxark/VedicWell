import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen,
  Wind,
  Flame,
  Mountain,
  Leaf,
  Brain,
  Moon,
  Sun,
  Utensils,
  CheckCircle2,
  AlertTriangle,
  Info,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/landing/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ScrollProgressBar, RevealSection } from "@/components/ui/motion-primitives";
import { useAuth } from "@/contexts/AuthContext";
import { fetchLatestUserDosha, UserDoshaRecord } from "@/lib/doshaService";
import { readGuestCache, GuestDoshaCache } from "@/lib/guestDoshaCache";
import { DoshaType, FoodItem, Recipe, AyurvedicArticle } from "@/types/knowledge";
import { foodsData } from "@/data/knowledge/foodsData";
import { recipesData } from "@/data/knowledge/recipesData";
import { articlesData } from "@/data/knowledge/articlesData";

// Knowledge Components
import { KnowledgeHero, KnowledgeHubTab } from "@/components/knowledge/KnowledgeHero";
import { PersonalizedDoshaCard } from "@/components/knowledge/PersonalizedDoshaCard";
import { DoshaFoodGuideSection } from "@/components/knowledge/DoshaFoodGuideSection";
import { FoodExplorer } from "@/components/knowledge/FoodExplorer";
import { SixTastesSection } from "@/components/knowledge/SixTastesSection";
import { HerbsSpicesSection } from "@/components/knowledge/HerbsSpicesSection";
import { RecipeLibrarySection } from "@/components/knowledge/RecipeLibrarySection";
import { AgniAndDigestionSection } from "@/components/knowledge/AgniAndDigestionSection";
import { SeasonalRitucharyaSection } from "@/components/knowledge/SeasonalRitucharyaSection";
import { FoodCombinationsSection } from "@/components/knowledge/FoodCombinationsSection";
import { ArticlesLibrarySection } from "@/components/knowledge/ArticlesLibrarySection";
import { KnowledgeFaqSection } from "@/components/knowledge/KnowledgeFaqSection";
import { FoodDetailModal } from "@/components/knowledge/FoodDetailModal";
import { RecipeDetailModal } from "@/components/knowledge/RecipeDetailModal";
import { ArticleReaderModal } from "@/components/knowledge/ArticleReaderModal";

const doshaDetails = {
  vata: {
    name: "Vata",
    element: "Air & Space",
    color: "text-sky-600 dark:text-sky-400",
    borderColor: "border-sky-500/25 dark:border-sky-700/30",
    iconBg: "bg-gradient-to-br from-sky-500 to-blue-600",
    icon: Wind,
    simpleDescription:
      "Vata is the energy of movement—governing breath, circulation, and the nervous system. When balanced, you feel creative and light; when strained, you may notice dryness, worry, or irregular digestion.",
    qualities: ["Laghu (Light)", "Sheeta (Cold)", "Ruksha (Dry)", "Khara (Rough)", "Chala (Mobile)", "Sukshma (Subtle)", "Vishada (Clear)"],
    characteristics: [
      "Quick, creative, imaginative mind",
      "Fast learner with rapid ideation",
      "Enthusiastic and adaptable to change",
      "Light, slender body frame",
    ],
    imbalanceSigns: [
      "Racing thoughts or restless worry",
      "Light, broken sleep",
      "Gas, bloating, or dry constipation",
      "Dry skin and cold hands or feet",
    ],
    balancingTips: [
      "Keep a steady daily routine for meals and sleep",
      "Eat warm, moist, freshly cooked meals with ghee or sesame oil",
      "Favor sweet, sour, and salty tastes",
      "Practice gentle grounding yoga and alternate nostril breathing",
    ],
    bestFoods: ["Basmati rice", "Warm moong dal", "Sweet potatoes", "Ghee", "Sesame oil", "Cooked carrots", "Soaked almonds"],
    avoidFoods: ["Dry cold crackers", "Iced drinks", "Large raw salads", "Excess caffeine"],
  },
  pitta: {
    name: "Pitta",
    element: "Fire & Water",
    color: "text-orange-600 dark:text-orange-400",
    borderColor: "border-orange-500/25 dark:border-orange-800/30",
    iconBg: "bg-gradient-to-br from-orange-500 to-amber-600",
    icon: Flame,
    simpleDescription:
      "Pitta is the energy of transformation—governing digestion, metabolism, and focus. When balanced, you feel confident and sharp; when elevated, heat shows up as irritability, acidity, or skin redness.",
    qualities: ["Sasneha (Slightly Oily)", "Tikshna (Sharp)", "Ushna (Hot)", "Laghu (Light)", "Sara (Spreading)", "Drava (Liquid)"],
    characteristics: [
      "Sharp, analytical intellect",
      "Natural leadership and courage",
      "Strong appetite and steady metabolism",
      "Medium athletic build with warm body temperature",
    ],
    imbalanceSigns: [
      "Irritability, impatience, or perfectionism",
      "Acid reflux or heartburn",
      "Skin rashes, flushing, or breakouts",
      "Excessive sweating in warm weather",
    ],
    balancingTips: [
      "Stay cool and avoid harsh midday sun",
      "Choose cooling, sweet, bitter, and astringent foods",
      "Enjoy cow's ghee, coconut, cucumber, and sweet fruits",
      "Make time for unhurried rest and cooling Sheetali breath",
    ],
    bestFoods: ["Cucumbers", "Bottle gourd (Lauki)", "Sweet melons", "Fresh coconut", "Pomegranate", "Basmati rice", "Cow's ghee"],
    avoidFoods: ["Hot red chilies", "Sour vinegar pickles", "Deep-fried foods", "Alcohol & black coffee"],
  },
  kapha: {
    name: "Kapha",
    element: "Earth & Water",
    color: "text-emerald-600 dark:text-emerald-400",
    borderColor: "border-emerald-500/25 dark:border-emerald-800/30",
    iconBg: "bg-gradient-to-br from-emerald-500 to-teal-700",
    icon: Mountain,
    simpleDescription:
      "Kapha is the energy of structure and stability—governing strength, joints, and immunity. When balanced, you feel calm and steady; when heavy, it can bring congestion, sluggishness, or low energy.",
    qualities: ["Guru (Heavy)", "Manda (Slow)", "Sheeta (Cold)", "Snigdha (Unctuous)", "Sthira (Stable)", "Sandra (Dense)"],
    characteristics: [
      "Calm, patient, and supportive nature",
      "Strong endurance and sturdy build",
      "Steady long-term memory",
      "Deep, restful sleep",
    ],
    imbalanceSigns: [
      "Morning sluggishness or weight gain",
      "Sinus congestion and heavy chest",
      "Brain fog or low motivation",
      "Post-meal drowsiness",
    ],
    balancingTips: [
      "Stay active with brisk daily movement",
      "Eat light, warm, lightly spiced meals",
      "Favor pungent, bitter, and astringent tastes",
      "Wake early and skip daytime naps",
    ],
    bestFoods: ["Barley (Yava)", "Foxtail millet", "Ginger", "Bitter gourd (Karela)", "Yellow moong dal", "Apples & pears"],
    avoidFoods: ["Heavy dairy sweets", "Deep-fried foods", "Iced desserts", "Late-night heavy dinners"],
  },
};

const ayurvedaPrinciples = [
  {
    id: "science",
    title: "The Science of Life (Ayurveda)",
    icon: BookOpen,
    summary: "A 5,000-year-old system of natural health rooted in personal balance.",
    what: "A holistic tradition from India viewing health as harmony between mind, body, and environment.",
    why: "Rather than one-size-fits-all rules, it adapts to your constitution and season.",
    everyday: "Simple habits around warm meals, rest, and rhythm keep energy steady.",
  },
  {
    id: "elements",
    title: "Five Elements (Pancha Mahabhutas)",
    icon: Leaf,
    summary: "Space, Air, Fire, Water, and Earth pair up to form the three doshas.",
    what: "Every food, season, and person expresses a blend of these five natural qualities.",
    why: "Understanding the qualities (like hot vs. cool, dry vs. moist) makes food choices intuitive.",
    everyday: "Choose warm soup when feeling cold/dry, or crisp cooling fruit in summer heat.",
  },
  {
    id: "mind-body",
    title: "Mind-Body Connection",
    icon: Brain,
    summary: "Mental calm directly supports healthy digestion and sleep.",
    what: "Stress, rush, and emotional strain immediately affect gut comfort and immunity.",
    why: "Ayurveda treats calm awareness and breathwork as core nourishment.",
    everyday: "Slow down for a few deep breaths before meals so your body digests comfortably.",
  },
  {
    id: "dinacharya",
    title: "Daily Rhythm (Dinacharya)",
    icon: Sun,
    summary: "Aligning sleep, meals, and activity with natural daylight cycles.",
    what: "Nature shifts through Kapha, Pitta, and Vata windows every four hours.",
    why: "Eating your main meal around midday—when digestion peaks—reduces fatigue.",
    everyday: "Wake consistently, eat warm meals on time, and wind down before 10 PM.",
  },
  {
    id: "agni",
    title: "Digestive Fire (Agni)",
    icon: Flame,
    summary: "How cleanly you digest matters just as much as what you eat.",
    what: "Agni transforms food into energy; weak digestion leaves sluggish residue (Ama).",
    why: "Strong, steady Agni supports clear thinking, light energy, and resilient immunity.",
    everyday: "Sip warm water instead of iced drinks and avoid eating before the last meal settles.",
  },
  {
    id: "ritucharya",
    title: "Seasonal Living (Ritucharya)",
    icon: Moon,
    summary: "Shifting your plate gently as weather turns cold, hot, or humid.",
    what: "Seasonal habits prevent winter dryness, summer overheating, or spring congestion.",
    why: "Working with the weather keeps your doshas balanced year-round.",
    everyday: "Favor stews in winter, hydrating melons in summer, and light spiced foods in spring.",
  },
];

function normalizeDosha(val: unknown): DoshaType | null {
  if (typeof val !== "string") return null;
  const lower = val.trim().toLowerCase();
  if (lower === "vata" || lower === "pitta" || lower === "kapha") {
    return lower as DoshaType;
  }
  return null;
}

const SECTION_TO_HUB: Record<string, { tab: KnowledgeHubTab; sub?: string }> = {
  fundamentals: { tab: "overview" },
  doshas: { tab: "overview" },
  "food-explorer": { tab: "foods", sub: "explorer" },
  "food-guides": { tab: "foods", sub: "guides" },
  "six-tastes": { tab: "principles", sub: "tastes" },
  "agni-digestion": { tab: "principles", sub: "agni" },
  seasonal: { tab: "principles", sub: "seasons" },
  "food-combos": { tab: "principles", sub: "combos" },
  recipes: { tab: "library", sub: "recipes" },
  "herbs-spices": { tab: "library", sub: "herbs" },
  articles: { tab: "library", sub: "articles" },
  faq: { tab: "library", sub: "faq" },
};

const Knowledge = () => {
  const [searchParams] = useSearchParams();
  const { user, session, profile } = useAuth();

  const [latestAssessment, setLatestAssessment] = useState<UserDoshaRecord | null>(null);
  const [guestCache, setGuestCache] = useState<GuestDoshaCache | null>(null);
  const [filterByPersonalized, setFilterByPersonalized] = useState(true);
  const hasInitializedTabRef = React.useRef(false);

  // Navigation State
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<KnowledgeHubTab>("overview");
  const [foodsSubTab, setFoodsSubTab] = useState<"explorer" | "guides">("explorer");
  const [principlesSubTab, setPrinciplesSubTab] = useState<"tastes" | "agni" | "seasons" | "combos">("tastes");
  const [librarySubTab, setLibrarySubTab] = useState<"recipes" | "herbs" | "articles" | "faq">("recipes");
  const [selectedDoshaTab, setSelectedDoshaTab] = useState<string>("vata");

  // Modals
  const [urlFoodModal, setUrlFoodModal] = useState<FoodItem | null>(null);
  const [urlRecipeModal, setUrlRecipeModal] = useState<Recipe | null>(null);
  const [urlArticleModal, setUrlArticleModal] = useState<AyurvedicArticle | null>(null);

  useEffect(() => {
    let isCurrent = true;
    setLatestAssessment(null);
    setGuestCache(readGuestCache());

    if (user?.id) {
      fetchLatestUserDosha(user.id, session?.access_token)
        .then((record) => {
          if (isCurrent) setLatestAssessment(record);
        })
        .catch((err) => console.warn("Could not fetch user assessment:", err));
    }

    return () => {
      isCurrent = false;
    };
  }, [user?.id, session?.access_token]);

  const userDoshaInfo = useMemo(() => {
    if (user?.id) {
      const dbDominant = normalizeDosha(latestAssessment?.dominantDosha);
      if (dbDominant) {
        return {
          hasAssessment: true,
          dominantDosha: dbDominant,
          secondaryDosha: normalizeDosha(latestAssessment?.secondaryDosha) || latestAssessment?.secondaryDosha || null,
          vataScore: latestAssessment?.vataScore ?? 0,
          pittaScore: latestAssessment?.pittaScore ?? 0,
          kaphaScore: latestAssessment?.kaphaScore ?? 0,
        };
      }
      const profileDominant = normalizeDosha(profile?.dominant_dosha);
      if (profileDominant) {
        return {
          hasAssessment: true,
          dominantDosha: profileDominant,
          secondaryDosha: null,
          vataScore: profile?.vata_percentage ?? 0,
          pittaScore: profile?.pitta_percentage ?? 0,
          kaphaScore: profile?.kapha_percentage ?? 0,
        };
      }
      const guestDominant = normalizeDosha(guestCache?.primaryDosha);
      if (guestDominant) {
        return {
          hasAssessment: true,
          dominantDosha: guestDominant,
          secondaryDosha: normalizeDosha(guestCache?.secondaryDosha) || guestCache?.secondaryDosha || null,
          vataScore: guestCache?.vataScore ?? 0,
          pittaScore: guestCache?.pittaScore ?? 0,
          kaphaScore: guestCache?.kaphaScore ?? 0,
        };
      }
    } else if (guestCache) {
      const guestDominant = normalizeDosha(guestCache.primaryDosha);
      if (guestDominant) {
        return {
          hasAssessment: true,
          dominantDosha: guestDominant,
          secondaryDosha: normalizeDosha(guestCache.secondaryDosha) || guestCache.secondaryDosha || null,
          vataScore: guestCache.vataScore ?? 0,
          pittaScore: guestCache.pittaScore ?? 0,
          kaphaScore: guestCache.kaphaScore ?? 0,
        };
      }
    }

    return {
      hasAssessment: false,
      dominantDosha: null,
      secondaryDosha: null,
      vataScore: 0,
      pittaScore: 0,
      kaphaScore: 0,
    };
  }, [user?.id, latestAssessment, profile, guestCache]);

  useEffect(() => {
    if (searchParams.get("dosha")) return;
    if (
      !hasInitializedTabRef.current &&
      userDoshaInfo.hasAssessment &&
      userDoshaInfo.dominantDosha &&
      filterByPersonalized
    ) {
      setSelectedDoshaTab(userDoshaInfo.dominantDosha);
      hasInitializedTabRef.current = true;
    }
  }, [userDoshaInfo.hasAssessment, userDoshaInfo.dominantDosha, filterByPersonalized, searchParams]);

  const jumpToSection = (sectionId: string) => {
    const mapping = SECTION_TO_HUB[sectionId];
    if (mapping) {
      setActiveTab(mapping.tab);
      if (mapping.tab === "foods" && mapping.sub) setFoodsSubTab(mapping.sub as "explorer" | "guides");
      if (mapping.tab === "principles" && mapping.sub) setPrinciplesSubTab(mapping.sub as "tastes" | "agni" | "seasons" | "combos");
      if (mapping.tab === "library" && mapping.sub) setLibrarySubTab(mapping.sub as "recipes" | "herbs" | "articles" | "faq");
    }
    setTimeout(() => {
      const el = document.getElementById(sectionId);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
  };

  useEffect(() => {
    const foodParam = searchParams.get("food");
    if (foodParam) {
      const found = foodsData.find(
        (f) => f.id === foodParam.toLowerCase() || f.name.toLowerCase() === foodParam.toLowerCase()
      );
      if (found) setUrlFoodModal(found);
    }

    const recipeParam = searchParams.get("recipe");
    if (recipeParam) {
      const found = recipesData.find(
        (r) => r.id === recipeParam.toLowerCase() || r.title.toLowerCase().includes(recipeParam.toLowerCase())
      );
      if (found) setUrlRecipeModal(found);
    }

    const articleParam = searchParams.get("article");
    if (articleParam) {
      const found = articlesData.find(
        (a) => a.id === articleParam.toLowerCase() || a.title.toLowerCase().includes(articleParam.toLowerCase())
      );
      if (found) setUrlArticleModal(found);
    }

    const sectionParam = searchParams.get("section");
    if (sectionParam) {
      jumpToSection(sectionParam);
    }

    const doshaParam = searchParams.get("dosha");
    if (doshaParam && ["vata", "pitta", "kapha"].includes(doshaParam.toLowerCase())) {
      setSelectedDoshaTab(doshaParam.toLowerCase());
    }
  }, [searchParams]);

  const handleSelectFoodByName = (foodName: string) => {
    const toSingular = (str: string) => {
      const trimmed = str.trim();
      if (trimmed.endsWith("ies")) return trimmed.slice(0, -3) + "y";
      if (trimmed.endsWith("es")) return trimmed.slice(0, -2);
      if (trimmed.endsWith("s") && !trimmed.endsWith("ss")) return trimmed.slice(0, -1);
      return trimmed;
    };

    const inputClean = foodName.split("(")[0].trim().toLowerCase();
    const inputSingular = toSingular(inputClean);
    const inputParts = foodName
      .toLowerCase()
      .split(/[,&/+]|\band\b/)
      .map((p) => p.split("(")[0].trim())
      .filter((p) => p.length > 1);

    const found = foodsData.find((f) => {
      const fNameLower = f.name.toLowerCase();
      const catClean = f.name.split("(")[0].trim().toLowerCase();
      const catSingular = toSingular(catClean);
      const hindi = f.hindiName.toLowerCase();
      const sanskrit = f.sanskritName.toLowerCase();

      if (fNameLower.includes(inputClean) || inputClean.includes(catClean) || catClean.includes(inputClean)) {
        return true;
      }
      if (
        inputSingular.length > 2 &&
        (catSingular.includes(inputSingular) ||
          inputSingular.includes(catSingular) ||
          catClean.includes(inputSingular) ||
          inputClean.includes(catSingular))
      ) {
        return true;
      }
      for (const part of inputParts) {
        const partSingular = toSingular(part);
        if (
          part.includes(catClean) ||
          catClean.includes(part) ||
          (partSingular.length > 2 &&
            (catSingular.includes(partSingular) || partSingular.includes(catSingular)))
        ) {
          return true;
        }
      }
      return (
        hindi.includes(inputClean) ||
        inputClean.includes(hindi) ||
        sanskrit.includes(inputClean) ||
        inputClean.includes(sanskrit)
      );
    });

    if (found) {
      setUrlFoodModal(found);
    } else {
      setSearchQuery(inputClean);
      setActiveTab("foods");
      setFoodsSubTab("explorer");
    }
  };

  const handleOpenRecipe = (recipeId: string) => {
    const found = recipesData.find((r) => r.id === recipeId);
    if (found) setUrlRecipeModal(found);
  };

  const displayName = profile?.full_name || user?.email?.split("@")[0] || null;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <ScrollProgressBar />
      <Navbar />

      <main className="flex-1 pt-20 pb-20">
        <KnowledgeHero
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          userDosha={userDoshaInfo.dominantDosha}
          secondaryDosha={userDoshaInfo.secondaryDosha}
          hasAssessment={userDoshaInfo.hasAssessment}
          filterByPersonalized={filterByPersonalized}
          onTogglePersonalized={() => setFilterByPersonalized((prev) => !prev)}
          userName={displayName}
          onSelectFood={(food) => setUrlFoodModal(food)}
          onSelectRecipe={(recipe) => setUrlRecipeModal(recipe)}
          onSelectArticle={(article) => setUrlArticleModal(article)}
          onJumpToSection={jumpToSection}
        />

        <div className="container mx-auto px-4 max-w-5xl mt-8 space-y-10">
          {/* Compact Personalized Blueprint */}
          {userDoshaInfo.hasAssessment && userDoshaInfo.dominantDosha && filterByPersonalized && (
            <PersonalizedDoshaCard
              dominantDosha={userDoshaInfo.dominantDosha}
              secondaryDosha={userDoshaInfo.secondaryDosha}
              vataPct={userDoshaInfo.vataScore}
              pittaPct={userDoshaInfo.pittaScore}
              kaphaPct={userDoshaInfo.kaphaScore}
              onExploreFoodGuide={(dosha) => {
                setSelectedDoshaTab(dosha);
                setActiveTab("foods");
                setFoodsSubTab("guides");
              }}
              onOpenRecipe={handleOpenRecipe}
            />
          )}

          <AnimatePresence mode="wait">
            {/* TAB 1: OVERVIEW & DOSHAS */}
            {activeTab === "overview" && (
              <motion.div
                key="overview"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
                className="space-y-12"
              >
                {/* Three Doshas */}
                <section id="doshas" className="scroll-mt-24 space-y-6">
                  <div className="space-y-1">
                    <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
                      The Three Doshas
                    </h2>
                    <p className="text-sm text-muted-foreground max-w-2xl">
                      Select a dosha to explore its qualities, signs of balance, and recommended foods.
                    </p>
                  </div>

                  <Tabs
                    value={selectedDoshaTab}
                    onValueChange={(val) => {
                      hasInitializedTabRef.current = true;
                      setSelectedDoshaTab(val);
                    }}
                    className="space-y-5"
                  >
                    <TabsList className="bg-muted/60 p-1 rounded-xl border border-border/70 h-auto">
                      {Object.entries(doshaDetails).map(([key, dosha]) => (
                        <TabsTrigger
                          key={key}
                          value={key}
                          className="gap-2 px-5 py-2.5 rounded-lg text-xs md:text-sm font-medium min-h-[40px]"
                        >
                          <dosha.icon className="w-4 h-4" />
                          {dosha.name}
                        </TabsTrigger>
                      ))}
                    </TabsList>

                    {Object.entries(doshaDetails).map(([key, dosha]) => (
                      <TabsContent key={key} value={key} className="space-y-5 mt-2">
                        <Card className={`border ${dosha.borderColor} shadow-xs`}>
                          <CardContent className="p-6 space-y-6">
                            <div className="flex items-start gap-4 flex-wrap sm:flex-nowrap">
                              <div className={`w-14 h-14 rounded-2xl shrink-0 flex items-center justify-center shadow-xs ${dosha.iconBg}`}>
                                <dosha.icon className="w-7 h-7 text-white" />
                              </div>
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className={`font-display text-2xl font-bold ${dosha.color}`}>
                                    {dosha.name} Dosha
                                  </h3>
                                  <Badge variant="outline" className="text-xs font-normal">
                                    {dosha.element}
                                  </Badge>
                                </div>
                                <p className="text-sm md:text-base text-foreground/90 leading-relaxed">
                                  {dosha.simpleDescription}
                                </p>
                              </div>
                            </div>

                            {/* Progressive disclosure Accordions instead of 6 giant dense cards */}
                            <Accordion type="multiple" defaultValue={["foods", "tips"]} className="space-y-2.5">
                              <AccordionItem value="foods" className="border border-border/70 rounded-xl px-4">
                                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                                  <span className="flex items-center gap-2">
                                    <Utensils className="w-4 h-4 text-secondary" />
                                    Foods to Favor & Moderate
                                  </span>
                                </AccordionTrigger>
                                <AccordionContent className="pb-4 space-y-4">
                                  <div>
                                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 block mb-2">
                                      Traditionally Supportive (click to inspect)
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                      {dosha.bestFoods.map((food) => (
                                        <button
                                          key={food}
                                          type="button"
                                          onClick={() => handleSelectFoodByName(food)}
                                          className="min-h-[36px] px-3 py-1 rounded-lg text-sm bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                                        >
                                          {food}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                  <div>
                                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-300 block mb-2">
                                      Best Enjoyed Occasionally
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                      {dosha.avoidFoods.map((food) => (
                                        <span
                                          key={food}
                                          className="px-3 py-1 rounded-lg text-sm bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20"
                                        >
                                          {food}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                </AccordionContent>
                              </AccordionItem>

                              <AccordionItem value="tips" className="border border-border/70 rounded-xl px-4">
                                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                                  <span className="flex items-center gap-2">
                                    <Sun className="w-4 h-4 text-amber-500" />
                                    Everyday Balancing Tips
                                  </span>
                                </AccordionTrigger>
                                <AccordionContent className="pb-4">
                                  <ul className="space-y-2 text-sm text-foreground/90">
                                    {dosha.balancingTips.map((tip) => (
                                      <li key={tip} className="flex items-start gap-2.5">
                                        <span className="text-secondary shrink-0">→</span>
                                        <span>{tip}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </AccordionContent>
                              </AccordionItem>

                              <AccordionItem value="balance" className="border border-border/70 rounded-xl px-4">
                                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                                  <span className="flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                                    When Balanced vs. Signs of Strain
                                  </span>
                                </AccordionTrigger>
                                <AccordionContent className="pb-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                                  <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 space-y-2">
                                    <div className="font-semibold text-emerald-700 dark:text-emerald-300">When Balanced</div>
                                    <ul className="space-y-1.5 text-muted-foreground">
                                      {dosha.characteristics.map((c) => (
                                        <li key={c}>✓ {c}</li>
                                      ))}
                                    </ul>
                                  </div>
                                  <div className="p-3.5 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-2">
                                    <div className="font-semibold text-rose-700 dark:text-rose-300">Signs of Imbalance</div>
                                    <ul className="space-y-1.5 text-muted-foreground">
                                      {dosha.imbalanceSigns.map((s) => (
                                        <li key={s}>• {s}</li>
                                      ))}
                                    </ul>
                                  </div>
                                </AccordionContent>
                              </AccordionItem>

                              <AccordionItem value="qualities" className="border border-border/70 rounded-xl px-4">
                                <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold">
                                  <span className="flex items-center gap-2">
                                    <Sparkles className="w-4 h-4 text-secondary" />
                                    Classical Qualities (Sanskrit → Meaning)
                                  </span>
                                </AccordionTrigger>
                                <AccordionContent className="pb-4">
                                  <div className="flex flex-wrap gap-2 text-sm">
                                    {dosha.qualities.map((q) => (
                                      <Badge key={q} variant="secondary" className="font-normal text-xs px-3 py-1">
                                        {q}
                                      </Badge>
                                    ))}
                                  </div>
                                </AccordionContent>
                              </AccordionItem>
                            </Accordion>
                          </CardContent>
                        </Card>
                      </TabsContent>
                    ))}
                  </Tabs>
                </section>

                {/* Ayurveda Foundations as Clean Expandable Accordions */}
                <RevealSection>
                  <section id="fundamentals" className="scroll-mt-24 space-y-5">
                    <div className="space-y-1">
                      <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
                        Ayurveda 101: Six Core Pillars
                      </h2>
                      <p className="text-sm text-muted-foreground max-w-2xl">
                        Click any pillar to expand its plain-language meaning and everyday application.
                      </p>
                    </div>

                    <Accordion type="multiple" className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {ayurvedaPrinciples.map((p) => (
                        <AccordionItem
                          key={p.id}
                          value={p.id}
                          className="border border-border/70 rounded-2xl px-5 bg-card data-[state=open]:border-secondary/40 transition-colors"
                        >
                          <AccordionTrigger className="hover:no-underline py-4 text-left">
                            <div className="flex items-start gap-3 pr-2">
                              <div className="w-9 h-9 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center shrink-0 mt-0.5">
                                <p.icon className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="font-display font-semibold text-base text-foreground">
                                  {p.title}
                                </div>
                                <p className="text-xs text-muted-foreground font-normal mt-0.5">
                                  {p.summary}
                                </p>
                              </div>
                            </div>
                          </AccordionTrigger>
                          <AccordionContent className="pb-4 pl-12 space-y-2 text-sm text-muted-foreground leading-relaxed">
                            <p><strong className="text-foreground">What it is:</strong> {p.what}</p>
                            <p><strong className="text-foreground">Why it matters:</strong> {p.why}</p>
                            <p><strong className="text-foreground">Everyday habit:</strong> {p.everyday}</p>
                          </AccordionContent>
                        </AccordionItem>
                      ))}
                    </Accordion>

                    <div className="p-4 rounded-xl border border-border/60 bg-muted/40 flex items-start gap-3 text-xs md:text-sm text-muted-foreground">
                      <Info className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
                      <p>
                        <strong>Traditional perspective only.</strong> These educational descriptions do not replace personal medical advice.
                      </p>
                    </div>
                  </section>
                </RevealSection>
              </motion.div>
            )}

            {/* TAB 2: FOODS & DIET GUIDE */}
            {activeTab === "foods" && (
              <motion.div
                key="foods"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
                className="space-y-8"
              >
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70">
                  <Button
                    variant={foodsSubTab === "explorer" ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setFoodsSubTab("explorer")}
                    className="text-xs md:text-sm h-9 px-4 rounded-lg"
                  >
                    Food Encyclopedia ({foodsData.length})
                  </Button>
                  <Button
                    variant={foodsSubTab === "guides" ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setFoodsSubTab("guides")}
                    className="text-xs md:text-sm h-9 px-4 rounded-lg"
                  >
                    Dosha Food Guides
                  </Button>
                </div>

                {foodsSubTab === "explorer" ? (
                  <FoodExplorer
                    initialSearch={searchQuery}
                    initialDosha={
                      filterByPersonalized ? userDoshaInfo.dominantDosha || undefined : undefined
                    }
                  />
                ) : (
                  <DoshaFoodGuideSection
                    initialDosha={(selectedDoshaTab as DoshaType) || userDoshaInfo.dominantDosha || "vata"}
                    onSelectFoodByName={handleSelectFoodByName}
                  />
                )}
              </motion.div>
            )}

            {/* TAB 3: TASTES, AGNI & SEASONS */}
            {activeTab === "principles" && (
              <motion.div
                key="principles"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
                className="space-y-8"
              >
                <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-muted/60 border border-border/70 w-fit">
                  {[
                    { id: "tastes", label: "Six Tastes" },
                    { id: "agni", label: "Agni & Digestion" },
                    { id: "seasons", label: "Seasons (Ritucharya)" },
                    { id: "combos", label: "Food Combinations" },
                  ].map((sub) => (
                    <Button
                      key={sub.id}
                      variant={principlesSubTab === sub.id ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setPrinciplesSubTab(sub.id as typeof principlesSubTab)}
                      className="text-xs md:text-sm h-9 px-3.5 rounded-lg"
                    >
                      {sub.label}
                    </Button>
                  ))}
                </div>

                {principlesSubTab === "tastes" && <SixTastesSection />}
                {principlesSubTab === "agni" && <AgniAndDigestionSection />}
                {principlesSubTab === "seasons" && <SeasonalRitucharyaSection />}
                {principlesSubTab === "combos" && <FoodCombinationsSection />}
              </motion.div>
            )}

            {/* TAB 4: RECIPES, HERBS & FAQ */}
            {activeTab === "library" && (
              <motion.div
                key="library"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
                className="space-y-8"
              >
                <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-muted/60 border border-border/70 w-fit">
                  {[
                    { id: "recipes", label: "Recipes" },
                    { id: "herbs", label: "Herbs & Spices" },
                    { id: "articles", label: "Articles" },
                    { id: "faq", label: "FAQ" },
                  ].map((sub) => (
                    <Button
                      key={sub.id}
                      variant={librarySubTab === sub.id ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setLibrarySubTab(sub.id as typeof librarySubTab)}
                      className="text-xs md:text-sm h-9 px-3.5 rounded-lg"
                    >
                      {sub.label}
                    </Button>
                  ))}
                </div>

                {librarySubTab === "recipes" && (
                  <RecipeLibrarySection
                    initialDosha={
                      filterByPersonalized ? userDoshaInfo.dominantDosha || undefined : undefined
                    }
                    initialRecipeId={searchParams.get("recipe") || undefined}
                  />
                )}
                {librarySubTab === "herbs" && <HerbsSpicesSection />}
                {librarySubTab === "articles" && (
                  <ArticlesLibrarySection
                    initialArticleId={searchParams.get("article") || undefined}
                  />
                )}
                {librarySubTab === "faq" && <KnowledgeFaqSection />}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      <Footer />

      <FoodDetailModal
        food={urlFoodModal}
        isOpen={Boolean(urlFoodModal)}
        onClose={() => setUrlFoodModal(null)}
      />
      <RecipeDetailModal
        recipe={urlRecipeModal}
        isOpen={Boolean(urlRecipeModal)}
        onClose={() => setUrlRecipeModal(null)}
      />
      <ArticleReaderModal
        article={urlArticleModal}
        isOpen={Boolean(urlArticleModal)}
        onClose={() => setUrlArticleModal(null)}
      />
    </div>
  );
};

export default Knowledge;
