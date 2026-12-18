import React, { useState, useMemo, useEffect } from "react";
import { AnimatePresence } from "framer-motion";
import {
  Search,
  Wind,
  Flame,
  Mountain,
  Table as TableIcon,
  LayoutGrid,
  ChevronDown,
  ArrowUpRight,
} from "lucide-react";
import { foodsData } from "@/data/knowledge/foodsData";
import { FoodItem, FoodCategory, DoshaType, Suitability } from "@/types/knowledge";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import SpotlightCard from "@/components/SpotlightCard";
import { FoodDetailModal } from "./FoodDetailModal";

interface FoodExplorerProps {
  initialSearch?: string;
  initialDosha?: DoshaType;
}

const SUITABILITY_PILL: Record<Suitability, { label: string; short: string; className: string }> = {
  favored: {
    label: "Suitable",
    short: "Best",
    className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  },
  moderation: {
    label: "Moderate",
    short: "Mod",
    className: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
  },
  less_favored: {
    label: "Limit",
    short: "Limit",
    className: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
  },
};

const categoryLabels: Record<FoodCategory, string> = {
  grains: "Grains & Millets",
  vegetables: "Vegetables & Gourds",
  fruits: "Fruits",
  legumes: "Legumes & Dals",
  dairy: "Dairy",
  nuts_seeds: "Nuts & Seeds",
  oils: "Oils & Fats",
  herbs_spices: "Herbs & Spices",
  sweeteners: "Sweeteners",
};

const INITIAL_VISIBLE = 9;

export const FoodExplorer: React.FC<FoodExplorerProps> = ({
  initialSearch = "",
  initialDosha,
}) => {
  const [search, setSearch] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState<FoodCategory | "all">("all");
  const [selectedDosha, setSelectedDosha] = useState<DoshaType | "all">(initialDosha || "all");
  const [selectedSuitability, setSelectedSuitability] = useState<Suitability | "all">("all");
  const [activeTab, setActiveTab] = useState<"cards" | "matrix">("cards");
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    setSelectedDosha(initialDosha || "all");
  }, [initialDosha]);

  const filteredFoods = useMemo(() => {
    return foodsData.filter((food) => {
      if (selectedCategory !== "all" && food.category !== selectedCategory) return false;

      if (selectedDosha !== "all") {
        const suitability =
          selectedDosha === "vata"
            ? food.vataSuitability
            : selectedDosha === "pitta"
              ? food.pittaSuitability
              : food.kaphaSuitability;
        if (selectedSuitability !== "all" && suitability !== selectedSuitability) return false;
      } else if (selectedSuitability !== "all") {
        const hasMatch =
          food.vataSuitability === selectedSuitability ||
          food.pittaSuitability === selectedSuitability ||
          food.kaphaSuitability === selectedSuitability;
        if (!hasMatch) return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          food.name.toLowerCase().includes(q) ||
          food.sanskritName.toLowerCase().includes(q) ||
          food.hindiName.toLowerCase().includes(q) ||
          food.category.toLowerCase().includes(q) ||
          food.tastes.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [search, selectedCategory, selectedDosha, selectedSuitability]);

  const hasActiveFilters =
    Boolean(search) ||
    selectedCategory !== "all" ||
    selectedDosha !== "all" ||
    selectedSuitability !== "all";

  const visibleFoods =
    showAll || hasActiveFilters || activeTab === "matrix"
      ? filteredFoods
      : filteredFoods.slice(0, INITIAL_VISIBLE);

  const resetFilters = () => {
    setSearch("");
    setSelectedCategory("all");
    setSelectedDosha("all");
    setSelectedSuitability("all");
    setMoreFiltersOpen(false);
  };

  return (
    <div id="food-explorer" className="scroll-mt-24 space-y-6">
      {/* Header + View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
            Food Encyclopedia
          </h2>
          <p className="text-sm text-muted-foreground max-w-xl">
            Click any food to inspect its tastes, potency, preparation tips, and dosha compatibility.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 self-start">
          <Button
            variant={activeTab === "cards" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("cards")}
            className="text-xs gap-1.5 h-9 rounded-lg"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Cards
          </Button>
          <Button
            variant={activeTab === "matrix" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("matrix")}
            className="text-xs gap-1.5 h-9 rounded-lg"
          >
            <TableIcon className="w-3.5 h-3.5" />
            Chart View
          </Button>
        </div>
      </div>

      {/* Compact Filter Bar */}
      <div className="p-4 rounded-2xl bg-card border border-border/70 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="search"
              aria-label="Filter foods"
              placeholder="Filter foods..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 h-10 rounded-xl text-sm"
            />
          </div>

          <Select value={selectedCategory} onValueChange={(v) => setSelectedCategory(v as FoodCategory | "all")}>
            <SelectTrigger aria-label="Food category" className="text-sm rounded-xl h-10">
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {(Object.keys(categoryLabels) as FoodCategory[]).map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {categoryLabels[cat]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={selectedDosha} onValueChange={(v) => setSelectedDosha(v as DoshaType | "all")}>
            <SelectTrigger aria-label="Filter by dosha" className="text-sm rounded-xl h-10">
              <SelectValue placeholder="Any Dosha" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any Dosha</SelectItem>
              <SelectItem value="vata">
                <span className="flex items-center gap-2">
                  <Wind className="w-3.5 h-3.5 text-sky-500" /> Vata
                </span>
              </SelectItem>
              <SelectItem value="pitta">
                <span className="flex items-center gap-2">
                  <Flame className="w-3.5 h-3.5 text-orange-500" /> Pitta
                </span>
              </SelectItem>
              <SelectItem value="kapha">
                <span className="flex items-center gap-2">
                  <Mountain className="w-3.5 h-3.5 text-emerald-500" /> Kapha
                </span>
              </SelectItem>
            </SelectContent>
          </Select>

          <Collapsible open={moreFiltersOpen} onOpenChange={setMoreFiltersOpen}>
            <CollapsibleTrigger asChild>
              <Button variant="outline" size="sm" className="w-full h-10 rounded-xl justify-between text-sm">
                <span>Suitability</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${moreFiltersOpen ? "rotate-180" : ""}`} />
              </Button>
            </CollapsibleTrigger>
          </Collapsible>
        </div>

        <Collapsible open={moreFiltersOpen} onOpenChange={setMoreFiltersOpen}>
          <CollapsibleContent className="pt-2 border-t border-border/50 flex flex-wrap items-center gap-2">
            {(["all", "favored", "moderation", "less_favored"] as const).map((status) => (
              <Button
                key={status}
                variant={selectedSuitability === status ? "secondary" : "outline"}
                size="sm"
                onClick={() => setSelectedSuitability(status)}
                className="text-xs h-8 rounded-lg"
              >
                {status === "all"
                  ? "Any suitability"
                  : status === "favored"
                    ? "Suitable"
                    : status === "moderation"
                      ? "Moderate"
                      : "Limit"}
              </Button>
            ))}
          </CollapsibleContent>
        </Collapsible>

        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
          <span>
            Showing <strong>{visibleFoods.length}</strong> of {filteredFoods.length} foods
          </span>
          {hasActiveFilters && (
            <button type="button" onClick={resetFilters} className="text-secondary hover:underline font-medium">
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filteredFoods.length === 0 && (
        <Card className="border-border/70 p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-foreground">No matching foods</p>
          <p className="text-sm text-muted-foreground">Try clearing a filter or searching by Hindi or English name.</p>
          <Button variant="outline" size="sm" onClick={resetFilters}>
            Show all foods
          </Button>
        </Card>
      )}

      {/* Minimal Card Grid */}
      {activeTab === "cards" && filteredFoods.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleFoods.map((food) => (
              <SpotlightCard
                key={food.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedFood(food)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedFood(food);
                  }
                }}
                className="p-5 cursor-pointer border border-border/70 hover:border-secondary/50 transition-colors flex flex-col justify-between gap-4 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      {categoryLabels[food.category]}
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-muted-foreground group-hover:text-secondary transition-colors" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-foreground group-hover:text-secondary transition-colors">
                    {food.name}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {food.sanskritName} • {food.hindiName}
                  </p>
                </div>

                {/* Compact 3-Dosha Strip */}
                <div className="flex items-center gap-1.5 pt-3 border-t border-border/50 flex-wrap">
                  {(
                    [
                      { key: "vata", label: "V", val: food.vataSuitability },
                      { key: "pitta", label: "P", val: food.pittaSuitability },
                      { key: "kapha", label: "K", val: food.kaphaSuitability },
                    ] as const
                  ).map((d) => {
                    const pill = SUITABILITY_PILL[d.val];
                    return (
                      <span
                        key={d.key}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${pill.className}`}
                      >
                        {d.label}: {pill.short}
                      </span>
                    );
                  })}
                </div>
              </SpotlightCard>
            ))}
          </div>

          {!hasActiveFilters && filteredFoods.length > INITIAL_VISIBLE && (
            <div className="flex justify-center pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowAll((prev) => !prev)}
                className="rounded-xl px-6 h-10 text-sm"
              >
                {showAll
                  ? "Show fewer foods"
                  : `Show all ${filteredFoods.length} foods`}
              </Button>
            </div>
          )}
        </>
      )}

      {/* Clean Chart / Table View */}
      {activeTab === "matrix" && filteredFoods.length > 0 && (
        <Card className="border-border/70 overflow-hidden">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>Food</TableHead>
                  <TableHead className="hidden sm:table-cell">Category</TableHead>
                  <TableHead>Vata</TableHead>
                  <TableHead>Pitta</TableHead>
                  <TableHead>Kapha</TableHead>
                  <TableHead className="text-right">Profile</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredFoods.map((food) => (
                  <TableRow
                    key={food.id}
                    className="cursor-pointer hover:bg-muted/30"
                    onClick={() => setSelectedFood(food)}
                  >
                    <TableCell>
                      <div className="font-medium text-foreground">{food.name}</div>
                      <div className="text-xs text-muted-foreground">{food.hindiName}</div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Badge variant="outline" className="text-xs font-normal">
                        {categoryLabels[food.category]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <span className={`px-2 py-0.5 rounded-md text-xs border ${SUITABILITY_PILL[food.vataSuitability].className}`}>
                        {SUITABILITY_PILL[food.vataSuitability].short}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className={`px-2 py-0.5 rounded-md text-xs border ${SUITABILITY_PILL[food.pittaSuitability].className}`}>
                        {SUITABILITY_PILL[food.pittaSuitability].short}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className={`px-2 py-0.5 rounded-md text-xs border ${SUITABILITY_PILL[food.kaphaSuitability].className}`}>
                        {SUITABILITY_PILL[food.kaphaSuitability].short}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" className="text-xs text-secondary h-8">
                        Open
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <AnimatePresence>
        {selectedFood && (
          <FoodDetailModal
            food={selectedFood}
            isOpen={true}
            onClose={() => setSelectedFood(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
