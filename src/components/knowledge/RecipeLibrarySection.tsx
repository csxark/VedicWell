import React, { useState, useMemo, useEffect } from "react";
import { Utensils, Clock, Users, Sparkles, Wind, Flame, Mountain, ArrowUpRight } from "lucide-react";
import { recipesData } from "@/data/knowledge/recipesData";
import { Recipe, DoshaType } from "@/types/knowledge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import SpotlightCard from "@/components/SpotlightCard";
import { RecipeDetailModal } from "./RecipeDetailModal";

interface RecipeLibrarySectionProps {
  initialDosha?: DoshaType;
  initialRecipeId?: string;
}

export const RecipeLibrarySection: React.FC<RecipeLibrarySectionProps> = ({
  initialDosha,
  initialRecipeId,
}) => {
  const [selectedDosha, setSelectedDosha] = useState<string>(initialDosha || "all");
  const [activeRecipe, setActiveRecipe] = useState<Recipe | null>(() => {
    if (initialRecipeId) {
      return recipesData.find((r) => r.id === initialRecipeId) || null;
    }
    return null;
  });

  useEffect(() => {
    setSelectedDosha(initialDosha || "all");
  }, [initialDosha]);

  useEffect(() => {
    if (initialRecipeId) {
      const found = recipesData.find((r) => r.id === initialRecipeId);
      if (found) setActiveRecipe(found);
    }
  }, [initialRecipeId]);

  const filteredRecipes = useMemo(() => {
    return recipesData.filter((recipe) => {
      if (selectedDosha !== "all") {
        if (recipe.targetDosha !== selectedDosha && recipe.targetDosha !== "tridoshic") {
          return false;
        }
      }
      return true;
    });
  }, [selectedDosha]);

  const getDoshaBadge = (target: string) => {
    switch (target) {
      case "vata":
        return (
          <Badge variant="outline" className="text-sky-600 dark:text-sky-300 border-sky-500/30 gap-1 text-xs font-normal">
            <Wind className="w-3 h-3" /> Vata
          </Badge>
        );
      case "pitta":
        return (
          <Badge variant="outline" className="text-orange-600 dark:text-orange-300 border-orange-500/30 gap-1 text-xs font-normal">
            <Flame className="w-3 h-3" /> Pitta
          </Badge>
        );
      case "kapha":
        return (
          <Badge variant="outline" className="text-emerald-600 dark:text-emerald-300 border-emerald-500/30 gap-1 text-xs font-normal">
            <Mountain className="w-3 h-3" /> Kapha
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-amber-600 dark:text-amber-300 border-amber-500/30 gap-1 text-xs font-normal">
            <Sparkles className="w-3 h-3" /> Tridoshic
          </Badge>
        );
    }
  };

  return (
    <div id="recipes" className="scroll-mt-24 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
            Ayurvedic Recipes
          </h2>
          <p className="text-sm text-muted-foreground max-w-xl">
            Simple, nourishing Indian dishes tailored by dosha. Click a recipe for full steps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 self-start">
          {["all", "vata", "pitta", "kapha", "tridoshic"].map((d) => (
            <Button
              key={d}
              variant={selectedDosha === d ? "default" : "ghost"}
              size="sm"
              onClick={() => setSelectedDosha(d)}
              className="text-xs capitalize h-9 px-3 rounded-lg"
            >
              {d === "all" ? "All" : d}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredRecipes.map((recipe) => (
          <SpotlightCard
            key={recipe.id}
            role="button"
            tabIndex={0}
            onClick={() => setActiveRecipe(recipe)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setActiveRecipe(recipe);
              }
            }}
            className="p-5 cursor-pointer border border-border/70 hover:border-secondary/50 transition-colors flex flex-col justify-between gap-4 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs capitalize text-muted-foreground">{recipe.category}</span>
                {getDoshaBadge(recipe.targetDosha)}
              </div>
              <h3 className="font-display text-lg font-bold text-foreground group-hover:text-secondary transition-colors flex items-start justify-between gap-2">
                <span>{recipe.title}</span>
                <ArrowUpRight className="w-4 h-4 shrink-0 text-muted-foreground group-hover:text-secondary mt-1" />
              </h3>
              <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                {recipe.summary}
              </p>
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground pt-3 border-t border-border/50">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-secondary" />
                {recipe.prepTime} + {recipe.cookTime}
              </span>
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-secondary" />
                {recipe.servings}
              </span>
            </div>
          </SpotlightCard>
        ))}
      </div>

      <RecipeDetailModal
        recipe={activeRecipe}
        isOpen={Boolean(activeRecipe)}
        onClose={() => setActiveRecipe(null)}
      />
    </div>
  );
};
