import { useState, useMemo, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link } from "react-router-dom";
import { addWeeks, format, startOfWeek } from "date-fns";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  Utensils,
  Download,
  ChefHat,
  Clock,
  Flame,
  Leaf,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Wind,
  Mountain,
  Sparkles,
  ShoppingBasket,
  Copy,
  Check,
  BarChart3,
  CalendarDays,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/landing/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ScrollProgressBar, BlurRevealHeading } from "@/components/ui/motion-primitives";
import SpotlightCard from "@/components/SpotlightCard";
import { useAuth } from "@/contexts/AuthContext";
import { fetchLatestUserDosha } from "@/lib/doshaService";
import { readGuestCache } from "@/lib/guestDoshaCache";
import { foodsData } from "@/data/knowledge/foodsData";
import { toast } from "sonner";

type MealType = "breakfast" | "lunch" | "dinner" | "snack";
type DoshaFilter = "vata" | "pitta" | "kapha" | "tridosha";

interface Meal {
  id: string;
  name: string;
  type: MealType;
  dosha: DoshaFilter;
  prepTime: string;
  calories: number;
  note: string;
  ingredients: string[];
}

const sampleMeals: Meal[] = [
  // Breakfasts
  {
    id: "b1",
    name: "Warm Spiced Oats Porridge",
    type: "breakfast",
    dosha: "vata",
    prepTime: "12 min",
    calories: 310,
    note: "Grounding, warm, and moist with cardamom and soaked almonds.",
    ingredients: ["Rolled oats", "Almond milk", "Cardamom", "Ghee", "Soaked almonds"],
  },
  {
    id: "b2",
    name: "Cooling Coconut Mango Bowl",
    type: "breakfast",
    dosha: "pitta",
    prepTime: "8 min",
    calories: 260,
    note: "Sweet and cooling start to calm morning digestive heat.",
    ingredients: ["Ripe mango", "Fresh coconut", "Mint leaves", "Pumpkin seeds"],
  },
  {
    id: "b3",
    name: "Spiced Moong Chilla",
    type: "breakfast",
    dosha: "kapha",
    prepTime: "15 min",
    calories: 240,
    note: "Light, protein-rich lentil crepe with ginger and cumin.",
    ingredients: ["Yellow moong dal", "Fresh ginger", "Cumin seeds", "Cilantro"],
  },
  {
    id: "b4",
    name: "Stewed Cinnamon Apples",
    type: "breakfast",
    dosha: "tridosha",
    prepTime: "10 min",
    calories: 190,
    note: "Gentle on morning digestion for all three doshas.",
    ingredients: ["Sweet apples", "Ceylon cinnamon", "Cloves", "Ghee"],
  },
  // Lunches
  {
    id: "l1",
    name: "Grounding Moong Dal Khichdi",
    type: "lunch",
    dosha: "vata",
    prepTime: "25 min",
    calories: 440,
    note: "Classic easy-to-digest rice and lentil bowl tempered with ghee.",
    ingredients: ["Basmati rice", "Yellow moong dal", "Ghee", "Cumin seeds", "Turmeric"],
  },
  {
    id: "l2",
    name: "Cilantro Coconut Rice & Lauki",
    type: "lunch",
    dosha: "pitta",
    prepTime: "25 min",
    calories: 410,
    note: "Cooling bottle gourd curry with fragrant basmati rice.",
    ingredients: ["Basmati rice", "Bottle gourd (Lauki)", "Fresh cilantro", "Fennel seeds", "Coconut"],
  },
  {
    id: "l3",
    name: "Warm Millet & Bitter Greens",
    type: "lunch",
    dosha: "kapha",
    prepTime: "25 min",
    calories: 380,
    note: "Light foxtail millet with peppery greens and mustard tempering.",
    ingredients: ["Foxtail millet", "Spinach", "Mustard seeds", "Black pepper", "Lemon"],
  },
  {
    id: "l4",
    name: "Quinoa Vegetable Bowl",
    type: "lunch",
    dosha: "tridosha",
    prepTime: "20 min",
    calories: 420,
    note: "Balanced midday grain bowl with steamed seasonal vegetables.",
    ingredients: ["Quinoa", "Carrots", "Zucchini", "Cumin", "Olive oil"],
  },
  // Dinners
  {
    id: "d1",
    name: "Roasted Root Vegetable Soup",
    type: "dinner",
    dosha: "vata",
    prepTime: "20 min",
    calories: 320,
    note: "Velvety carrot and sweet potato soup with warming ginger.",
    ingredients: ["Carrots", "Sweet potatoes", "Fresh ginger", "Ghee", "Rock salt"],
  },
  {
    id: "d2",
    name: "Steamed Greens & Cucumber Raita",
    type: "dinner",
    dosha: "pitta",
    prepTime: "15 min",
    calories: 270,
    note: "Light cooling dinner that prevents nighttime acidity.",
    ingredients: ["Cucumber", "Broccoli", "Green beans", "Fennel seeds", "Mint"],
  },
  {
    id: "d3",
    name: "Barley & Ginger Broth",
    type: "dinner",
    dosha: "kapha",
    prepTime: "25 min",
    calories: 260,
    note: "Light, warming evening soup that avoids nighttime heaviness.",
    ingredients: ["Barley (Yava)", "Fresh ginger", "Black pepper", "Cabbage", "Turmeric"],
  },
  {
    id: "d4",
    name: "Light Moong Soup & Steamed Veggies",
    type: "dinner",
    dosha: "tridosha",
    prepTime: "20 min",
    calories: 290,
    note: "Simple, comforting evening nourishment.",
    ingredients: ["Yellow moong dal", "Zucchini", "Carrots", "Cumin", "Cilantro"],
  },
  // Snacks
  {
    id: "s1",
    name: "Golden Turmeric Milk",
    type: "snack",
    dosha: "vata",
    prepTime: "6 min",
    calories: 140,
    note: "Warm spiced milk to soothe nerves in the late afternoon or evening.",
    ingredients: ["Warm milk", "Turmeric", "Cardamom", "Nutmeg"],
  },
  {
    id: "s2",
    name: "Rose & Mint Cooling Tea",
    type: "snack",
    dosha: "pitta",
    prepTime: "5 min",
    calories: 35,
    note: "Refreshing herbal infusion with cooling rose petals and mint.",
    ingredients: ["Rose petals", "Fresh mint", "Fennel seeds"],
  },
  {
    id: "s3",
    name: "Roasted Fox Nuts (Makhana)",
    type: "snack",
    dosha: "kapha",
    prepTime: "8 min",
    calories: 110,
    note: "Crisp, light snack tossed with black pepper and turmeric.",
    ingredients: ["Makhana", "Black pepper", "Turmeric", "Rock salt"],
  },
  {
    id: "s4",
    name: "CCF Digestive Tea & Dates",
    type: "snack",
    dosha: "tridosha",
    prepTime: "5 min",
    calories: 90,
    note: "Cumin-coriander-fennel tea paired with two soaked dates.",
    ingredients: ["Cumin seeds", "Coriander seeds", "Fennel seeds", "Dates"],
  },
];

const weekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const mealTypes: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

const MEAL_META: Record<MealType, { label: string; icon: React.ElementType }> = {
  breakfast: { label: "Breakfast", icon: Flame },
  lunch: { label: "Lunch", icon: Utensils },
  dinner: { label: "Dinner", icon: ChefHat },
  snack: { label: "Snack / Tea", icon: Leaf },
};

const DOSHA_PILL: Record<DoshaFilter, { label: string; icon: React.ElementType; className: string }> = {
  vata: {
    label: "Vata",
    icon: Wind,
    className: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25",
  },
  pitta: {
    label: "Pitta",
    icon: Flame,
    className: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25",
  },
  kapha: {
    label: "Kapha",
    icon: Mountain,
    className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  },
  tridosha: {
    label: "Balanced",
    icon: Sparkles,
    className: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
  },
};

const chartConfig = {
  breakfast: { label: "Breakfast", color: "hsl(24 95% 58%)" },
  lunch: { label: "Lunch", color: "hsl(150 65% 28%)" },
  dinner: { label: "Dinner", color: "hsl(43 79% 46%)" },
  snack: { label: "Snack", color: "hsl(199 75% 48%)" },
} satisfies ChartConfig;

function buildVariedPlan(focus: DoshaFilter): Record<string, Record<MealType, Meal>> {
  const plan: Record<string, Record<MealType, Meal>> = {};
  weekDays.forEach((day, dayIndex) => {
    plan[day] = {} as Record<MealType, Meal>;
    mealTypes.forEach((type) => {
      const candidates = sampleMeals.filter(
        (m) => m.type === type && (focus === "tridosha" || m.dosha === focus || m.dosha === "tridosha")
      );
      const pool = candidates.length > 0 ? candidates : sampleMeals.filter((m) => m.type === type);
      plan[day][type] = pool[dayIndex % pool.length];
    });
  });
  return plan;
}

const Nutrition = () => {
  const { user, session, profile } = useAuth();
  const [activeDosha, setActiveDosha] = useState<DoshaFilter>("tridosha");
  const [currentWeekOffset, setCurrentWeekOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string>("Mon");
  const [plannerLayout, setPlannerLayout] = useState<"day" | "week">("day");
  const [mealPlan, setMealPlan] = useState<Record<string, Record<MealType, Meal>>>(() =>
    buildVariedPlan("tridosha")
  );
  const [expandedMeals, setExpandedMeals] = useState<Record<string, boolean>>({});
  const [swapSlot, setSwapSlot] = useState<{ day: string; type: MealType } | null>(null);
  const [swapSearch, setSwapSearch] = useState("");
  const [groceryOpen, setGroceryOpen] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [copiedGrocery, setCopiedGrocery] = useState(false);
  const [foodChartSearch, setFoodChartSearch] = useState("");

  // Detect user's dosha automatically
  useEffect(() => {
    let active = true;
    const applyDosha = (raw?: string | null) => {
      if (!raw) return;
      const lower = raw.toLowerCase();
      if (lower === "vata" || lower === "pitta" || lower === "kapha") {
        setActiveDosha(lower);
        setMealPlan(buildVariedPlan(lower));
      }
    };

    const guest = readGuestCache();
    if (user?.id) {
      fetchLatestUserDosha(user.id, session?.access_token)
        .then((rec) => {
          if (!active) return;
          applyDosha(rec?.dominantDosha || profile?.dominant_dosha || guest?.primaryDosha);
        })
        .catch(() => {
          if (active) applyDosha(profile?.dominant_dosha || guest?.primaryDosha);
        });
    } else if (guest?.primaryDosha) {
      applyDosha(guest.primaryDosha);
    }

    return () => {
      active = false;
    };
  }, [user?.id, session?.access_token, profile?.dominant_dosha]);

  const handleDoshaChange = (dosha: DoshaFilter) => {
    setActiveDosha(dosha);
    setMealPlan(buildVariedPlan(dosha));
  };

  const weekStart = useMemo(() => {
    const base = startOfWeek(new Date(), { weekStartsOn: 1 });
    return addWeeks(base, currentWeekOffset);
  }, [currentWeekOffset]);

  const dayTotals = useMemo(() => {
    return weekDays.map((day) => {
      const meals = mealPlan[day];
      const b = meals.breakfast?.calories ?? 0;
      const l = meals.lunch?.calories ?? 0;
      const d = meals.dinner?.calories ?? 0;
      const s = meals.snack?.calories ?? 0;
      return {
        day,
        breakfast: b,
        lunch: l,
        dinner: d,
        snack: s,
        total: b + l + d + s,
      };
    });
  }, [mealPlan]);

  const selectedDayCalories = dayTotals.find((d) => d.day === selectedDay)?.total ?? 0;

  const groceryList = useMemo(() => {
    const counts = new Map<string, number>();
    weekDays.forEach((day) => {
      mealTypes.forEach((type) => {
        const meal = mealPlan[day][type];
        meal?.ingredients.forEach((ing) => {
          counts.set(ing, (counts.get(ing) || 0) + 1);
        });
      });
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [mealPlan]);

  const swapOptions = useMemo(() => {
    if (!swapSlot) return [];
    const q = swapSearch.trim().toLowerCase();
    return sampleMeals.filter((m) => {
      if (m.type !== swapSlot.type) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.dosha.includes(q)) return false;
      return true;
    });
  }, [swapSlot, swapSearch]);

  const filteredFoodChart = useMemo(() => {
    const q = foodChartSearch.trim().toLowerCase();
    const doshaKey = activeDosha === "tridosha" ? "pitta" : activeDosha;
    const grouped: Record<string, typeof foodsData> = {
      favored: [],
      moderation: [],
      less_favored: [],
    };
    foodsData.forEach((food) => {
      if (
        q &&
        !food.name.toLowerCase().includes(q) &&
        !food.hindiName.toLowerCase().includes(q) &&
        !food.category.toLowerCase().includes(q)
      ) {
        return;
      }
      const suit =
        doshaKey === "vata"
          ? food.vataSuitability
          : doshaKey === "pitta"
            ? food.pittaSuitability
            : food.kaphaSuitability;
      grouped[suit].push(food);
    });
    return grouped;
  }, [foodChartSearch, activeDosha]);

  const handleSelectMeal = (meal: Meal) => {
    if (!swapSlot) return;
    setMealPlan((prev) => ({
      ...prev,
      [swapSlot.day]: {
        ...prev[swapSlot.day],
        [swapSlot.type]: meal,
      },
    }));
    setSwapSlot(null);
    setSwapSearch("");
    toast.success(`Updated ${swapSlot.day} ${swapSlot.type} to ${meal.name}`);
  };

  const handleCopyGrocery = async () => {
    const text = groceryList.map((g) => `- ${g.name} (x${g.count} meals)`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedGrocery(true);
      toast.success("Grocery list copied to clipboard");
      setTimeout(() => setCopiedGrocery(false), 2000);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const handleDownloadGrocery = () => {
    const text = `VedicWell Weekly Grocery List (${format(weekStart, "MMM d, yyyy")})\nDosha Focus: ${activeDosha.toUpperCase()}\n\n${groceryList
      .map((g) => `[ ] ${g.name} (${g.count}x)`)
      .join("\n")}`;
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vedicwell-grocery-list.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded grocery list");
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <ScrollProgressBar />
      <Navbar />

      <main className="flex-1 pt-24 pb-20">
        <div className="container mx-auto px-4 max-w-5xl space-y-8">
          {/* Clean Editorial Header */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border/60 pb-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-secondary">
                <Utensils className="w-3.5 h-3.5" />
                Food Chart & Meal Planner
              </div>
              <BlurRevealHeading
                text="Nourishment by Constitution"
                as="h1"
                className="font-display text-3xl md:text-4xl text-foreground font-bold"
              />
              <p className="text-sm text-muted-foreground max-w-xl">
                Plan your week cleanly, explore calorie balance, and check food suitability for your dosha.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setGroceryOpen(true)}
                className="gap-2 h-10 rounded-xl text-xs md:text-sm"
              >
                <ShoppingBasket className="w-4 h-4 text-secondary" />
                Grocery List ({groceryList.length})
              </Button>
            </div>
          </div>

          {/* Dosha Focus Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-card border border-border/70">
            <span className="text-xs md:text-sm font-medium text-muted-foreground px-1">
              Dosha Focus:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["vata", "pitta", "kapha", "tridosha"] as DoshaFilter[]).map((d) => {
                const meta = DOSHA_PILL[d];
                const Icon = meta.icon;
                const isActive = activeDosha === d;
                return (
                  <Button
                    key={d}
                    variant={isActive ? "default" : "ghost"}
                    size="sm"
                    onClick={() => handleDoshaChange(d)}
                    className="gap-1.5 h-9 px-3.5 rounded-xl text-xs md:text-sm"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {meta.label}
                  </Button>
                );
              })}
            </div>
          </div>

          {/* Clean Main Workspace Tabs */}
          <Tabs defaultValue="planner" className="space-y-6">
            <TabsList className="bg-muted/60 p-1 rounded-xl border border-border/70 h-auto">
              <TabsTrigger value="planner" className="gap-2 px-4 py-2 rounded-lg text-xs md:text-sm min-h-[40px]">
                <CalendarDays className="w-4 h-4" />
                Meal Planner
              </TabsTrigger>
              <TabsTrigger value="chart" className="gap-2 px-4 py-2 rounded-lg text-xs md:text-sm min-h-[40px]">
                <BarChart3 className="w-4 h-4" />
                Food Chart & Balance
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: PLANNER */}
            <TabsContent value="planner" className="space-y-6">
              {/* Week Controls + Day vs Week Toggle */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Previous week"
                    onClick={() => setCurrentWeekOffset((w) => w - 1)}
                    className="h-9 w-9 rounded-xl"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <span className="font-display text-base md:text-lg font-semibold px-2">
                    Week of {format(weekStart, "MMM d, yyyy")}
                  </span>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Next week"
                    onClick={() => setCurrentWeekOffset((w) => w + 1)}
                    className="h-9 w-9 rounded-xl"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>

                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 self-start">
                  <Button
                    variant={plannerLayout === "day" ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setPlannerLayout("day")}
                    className="text-xs h-8 rounded-lg"
                  >
                    Daily Focus
                  </Button>
                  <Button
                    variant={plannerLayout === "week" ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setPlannerLayout("week")}
                    className="text-xs h-8 rounded-lg"
                  >
                    Weekly Grid
                  </Button>
                </div>
              </div>

              {plannerLayout === "day" ? (
                <div className="space-y-5">
                  {/* Day Selector Strip */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                    {weekDays.map((day) => {
                      const active = selectedDay === day;
                      const dayCal = dayTotals.find((d) => d.day === day)?.total ?? 0;
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => setSelectedDay(day)}
                          className={`relative px-4 py-2.5 rounded-xl border text-left transition-all shrink-0 min-w-[82px] ${
                            active
                              ? "bg-primary text-primary-foreground border-primary shadow-xs"
                              : "bg-card hover:bg-muted/50 border-border/70 text-foreground"
                          }`}
                        >
                          <div className="text-sm font-semibold">{day}</div>
                          <div className={`text-xs ${active ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                            {dayCal} kcal
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Day Header */}
                  <div className="flex items-center justify-between text-sm text-muted-foreground px-1">
                    <span>
                      <strong className="text-foreground">{selectedDay}</strong> Meal Plan
                    </span>
                    <span>Total: <strong className="text-foreground">{selectedDayCalories} kcal</strong></span>
                  </div>

                  {/* 4 Clean Meal Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {mealTypes.map((type) => {
                      const meal = mealPlan[selectedDay][type];
                      const meta = MEAL_META[type];
                      const MealIcon = meta.icon;
                      const doshaMeta = DOSHA_PILL[meal.dosha];
                      const cardKey = `${selectedDay}-${type}`;
                      const isExpanded = Boolean(expandedMeals[cardKey]);

                      return (
                        <SpotlightCard key={type} className="p-5 border border-border/70">
                          <Collapsible
                            open={isExpanded}
                            onOpenChange={(open) =>
                              setExpandedMeals((prev) => ({ ...prev, [cardKey]: open }))
                            }
                          >
                            <div className="space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                  <MealIcon className="w-3.5 h-3.5 text-secondary" />
                                  {meta.label}
                                </span>
                                <Badge variant="outline" className={`text-xs font-normal ${doshaMeta.className}`}>
                                  {doshaMeta.label}
                                </Badge>
                              </div>

                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-10 h-10 rounded-xl bg-muted/60 border border-border/60 flex items-center justify-center shrink-0 text-secondary">
                                    <MealIcon className="w-5 h-5" />
                                  </div>
                                  <div className="min-w-0">
                                    <h3 className="font-display text-lg font-bold text-foreground truncate">
                                      {meal.name}
                                    </h3>
                                    <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                                      <span className="inline-flex items-center gap-1">
                                        <Clock className="w-3.5 h-3.5" />
                                        {meal.prepTime}
                                      </span>
                                      <span>{meal.calories} kcal</span>
                                    </div>
                                  </div>
                                </div>

                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setSwapSlot({ day: selectedDay, type })}
                                  className="h-9 px-3 text-xs gap-1.5 rounded-xl shrink-0"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  Swap
                                </Button>
                              </div>

                              <CollapsibleTrigger asChild>
                                <button
                                  type="button"
                                  className="w-full flex items-center justify-between text-xs text-muted-foreground hover:text-foreground pt-2 border-t border-border/50 min-h-[32px]"
                                >
                                  <span>{isExpanded ? "Hide ingredients & note" : "Ingredients & Ayurvedic note"}</span>
                                  <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                                </button>
                              </CollapsibleTrigger>

                              <CollapsibleContent className="space-y-2.5 pt-1 text-xs">
                                <p className="text-muted-foreground leading-relaxed">{meal.note}</p>
                                <div className="flex flex-wrap gap-1.5">
                                  {meal.ingredients.map((ing) => (
                                    <Badge key={ing} variant="secondary" className="font-normal text-xs">
                                      {ing}
                                    </Badge>
                                  ))}
                                </div>
                              </CollapsibleContent>
                            </div>
                          </Collapsible>
                        </SpotlightCard>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Clean Weekly Grid */
                <Card className="border-border/70 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-sm">
                      <thead className="bg-muted/40 border-b border-border/70">
                        <tr>
                          <th className="p-3.5 text-left font-display font-semibold w-28">Meal</th>
                          {weekDays.map((day) => (
                            <th key={day} className="p-3.5 text-left font-display font-semibold">
                              {day}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {mealTypes.map((type) => {
                          const meta = MEAL_META[type];
                          return (
                            <tr key={type}>
                              <td className="p-3.5 font-medium text-foreground capitalize">
                                {meta.label}
                              </td>
                              {weekDays.map((day) => {
                                const meal = mealPlan[day][type];
                                return (
                                  <td key={day} className="p-2">
                                    <button
                                      type="button"
                                      onClick={() => setSwapSlot({ day, type })}
                                      className="w-full p-2.5 rounded-xl border border-border/60 bg-background hover:border-secondary/50 text-left transition-colors space-y-1"
                                    >
                                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                                        <span className="capitalize">{DOSHA_PILL[meal.dosha].label}</span>
                                        <span>{meal.calories} kcal</span>
                                      </div>
                                      <div className="text-xs font-medium text-foreground line-clamp-2">
                                        {meal.name}
                                      </div>
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </TabsContent>

            {/* TAB 2: FOOD CHART & ANALYTICS */}
            <TabsContent value="chart" className="space-y-6">
              {/* Weekly Calorie Distribution Chart */}
              <Card className="border-border/70">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-xl">
                    Weekly Calorie Distribution
                  </CardTitle>
                  <CardDescription className="text-sm">
                    Daily energy breakdown across breakfast, lunch, dinner, and snacks.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-4">
                  <ChartContainer config={chartConfig} className="h-[260px] w-full">
                    <BarChart data={dayTotals} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/50" />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis tickLine={false} axisLine={false} fontSize={12} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="breakfast" stackId="a" fill="var(--color-breakfast)" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="lunch" stackId="a" fill="var(--color-lunch)" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="dinner" stackId="a" fill="var(--color-dinner)" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="snack" stackId="a" fill="var(--color-snack)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                </CardContent>
              </Card>

              {/* Dosha Food Suitability Chart */}
              <Card className="border-border/70">
                <CardHeader className="pb-4 border-b border-border/60">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <CardTitle className="font-display text-xl">
                        Ayurvedic Food Chart ({activeDosha === "tridosha" ? "Pitta Reference" : `${activeDosha.charAt(0).toUpperCase() + activeDosha.slice(1)} Guide`})
                      </CardTitle>
                      <CardDescription className="text-sm mt-0.5">
                        Click a suitability tier to view foods; tap any food to open its full profile.
                      </CardDescription>
                    </div>
                    <Input
                      type="search"
                      aria-label="Filter food chart"
                      placeholder="Filter food chart..."
                      value={foodChartSearch}
                      onChange={(e) => setFoodChartSearch(e.target.value)}
                      className="sm:w-60 h-10 rounded-xl text-sm"
                    />
                  </div>
                </CardHeader>

                <CardContent className="p-5">
                  <Accordion type="multiple" defaultValue={["favored"]} className="space-y-3">
                    <AccordionItem value="favored" className="border border-emerald-500/25 rounded-xl px-4 bg-emerald-500/5">
                      <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                        Traditionally Suitable ({filteredFoodChart.favored.length})
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="flex flex-wrap gap-2">
                          {filteredFoodChart.favored.map((f) => (
                            <Link
                              key={f.id}
                              to={`/knowledge?food=${f.id}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm bg-background border border-emerald-500/25 hover:border-secondary transition-colors"
                            >
                              <span>{f.name}</span>
                              <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground" />
                            </Link>
                          ))}
                        </div>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="moderation" className="border border-amber-500/25 rounded-xl px-4 bg-amber-500/5">
                      <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold text-amber-700 dark:text-amber-300">
                        Enjoy in Moderation ({filteredFoodChart.moderation.length})
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="flex flex-wrap gap-2">
                          {filteredFoodChart.moderation.map((f) => (
                            <Link
                              key={f.id}
                              to={`/knowledge?food=${f.id}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm bg-background border border-amber-500/25 hover:border-secondary transition-colors"
                            >
                              <span>{f.name}</span>
                              <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground" />
                            </Link>
                          ))}
                        </div>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="less_favored" className="border border-rose-500/25 rounded-xl px-4 bg-rose-500/5">
                      <AccordionTrigger className="hover:no-underline py-3.5 text-sm font-semibold text-rose-700 dark:text-rose-300">
                        Traditionally Less Suitable ({filteredFoodChart.less_favored.length})
                      </AccordionTrigger>
                      <AccordionContent className="pb-4">
                        <div className="flex flex-wrap gap-2">
                          {filteredFoodChart.less_favored.map((f) => (
                            <Link
                              key={f.id}
                              to={`/knowledge?food=${f.id}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm bg-background border border-rose-500/25 hover:border-secondary transition-colors"
                            >
                              <span>{f.name}</span>
                              <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground" />
                            </Link>
                          ))}
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </main>

      {/* Accessible Meal Swap Dialog */}
      <Dialog open={Boolean(swapSlot)} onOpenChange={(open) => !open && setSwapSlot(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">
              Choose {swapSlot?.type} for {swapSlot?.day}
            </DialogTitle>
            <DialogDescription className="text-sm">
              Pick an Ayurvedic meal option to update your plan.
            </DialogDescription>
          </DialogHeader>

          <Input
            type="search"
            placeholder="Search meal options..."
            value={swapSearch}
            onChange={(e) => setSwapSearch(e.target.value)}
            className="h-10 rounded-xl text-sm"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 overflow-y-auto py-1">
            <AnimatePresence>
              {swapOptions.map((meal) => {
                const MealOptionIcon = MEAL_META[meal.type].icon;
                return (
                  <motion.button
                    key={meal.id}
                    type="button"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    onClick={() => handleSelectMeal(meal)}
                    className="p-4 rounded-xl border border-border/70 hover:border-secondary text-left bg-card transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-8 h-8 rounded-lg bg-muted/60 flex items-center justify-center text-secondary">
                        <MealOptionIcon className="w-4 h-4" />
                      </div>
                      <Badge variant="outline" className={`text-xs font-normal ${DOSHA_PILL[meal.dosha].className}`}>
                        {DOSHA_PILL[meal.dosha].label}
                      </Badge>
                    </div>
                    <div className="font-semibold text-sm text-foreground">{meal.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {meal.prepTime} • {meal.calories} kcal
                    </div>
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        </DialogContent>
      </Dialog>

      {/* Working Grocery List Sheet */}
      <Sheet open={groceryOpen} onOpenChange={setGroceryOpen}>
        <SheetContent className="w-full sm:max-w-md flex flex-col">
          <SheetHeader>
            <SheetTitle className="font-display text-xl flex items-center gap-2">
              <ShoppingBasket className="w-5 h-5 text-secondary" />
              Weekly Grocery List
            </SheetTitle>
            <SheetDescription className="text-sm">
              Generated from your {format(weekStart, "MMM d")} meal plan.
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto py-4 space-y-2">
            {groceryList.map((item) => {
              const checked = Boolean(checkedItems[item.name]);
              return (
                <label
                  key={item.name}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border/60 bg-card cursor-pointer hover:bg-muted/40"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(val) =>
                        setCheckedItems((prev) => ({ ...prev, [item.name]: Boolean(val) }))
                      }
                    />
                    <span className={`text-sm truncate ${checked ? "line-through text-muted-foreground" : "text-foreground"}`}>
                      {item.name}
                    </span>
                  </span>
                  <Badge variant="secondary" className="text-xs font-normal shrink-0">
                    {item.count}x
                  </Badge>
                </label>
              );
            })}
          </div>

          <div className="pt-4 border-t border-border/60 flex items-center gap-2">
            <Button variant="outline" className="flex-1 gap-2 h-10" onClick={handleCopyGrocery}>
              {copiedGrocery ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedGrocery ? "Copied" : "Copy"}
            </Button>
            <Button className="flex-1 gap-2 h-10" onClick={handleDownloadGrocery}>
              <Download className="w-4 h-4" />
              Download .txt
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <Footer />
    </div>
  );
};

export default Nutrition;
