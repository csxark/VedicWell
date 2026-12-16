import React, { useMemo, useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Sparkles,
  BookOpen,
  Utensils,
  Flame,
  Wind,
  Mountain,
  ArrowRight,
  Compass,
  Leaf,
  HelpCircle,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { BlurRevealHeading } from "@/components/ui/motion-primitives";
import { Link } from "react-router-dom";
import { DoshaType, FoodItem, Recipe, AyurvedicArticle } from "@/types/knowledge";
import { foodsData } from "@/data/knowledge/foodsData";
import { recipesData } from "@/data/knowledge/recipesData";
import { herbsSpicesData } from "@/data/knowledge/herbsSpicesData";
import { articlesData } from "@/data/knowledge/articlesData";
import { faqData } from "@/data/knowledge/agniCombinationsFaqData";

export type KnowledgeHubTab = "overview" | "foods" | "principles" | "library";

interface KnowledgeHeroProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  activeTab: KnowledgeHubTab;
  onTabChange: (tab: KnowledgeHubTab) => void;
  userDosha: DoshaType | null;
  secondaryDosha?: string | null;
  hasAssessment: boolean;
  filterByPersonalized: boolean;
  onTogglePersonalized: () => void;
  userName?: string | null;
  onSelectFood?: (food: FoodItem) => void;
  onSelectRecipe?: (recipe: Recipe) => void;
  onSelectArticle?: (article: AyurvedicArticle) => void;
  onJumpToSection?: (sectionId: string) => void;
}

const hubTabs: { id: KnowledgeHubTab; label: string; icon: React.ElementType }[] = [
  { id: "overview", label: "Overview & Doshas", icon: Compass },
  { id: "foods", label: "Foods & Diet Guide", icon: Utensils },
  { id: "principles", label: "Tastes, Agni & Seasons", icon: Flame },
  { id: "library", label: "Recipes, Herbs & FAQ", icon: BookOpen },
];

const doshaMeta: Record<
  DoshaType,
  { name: string; icon: React.ElementType; pillClass: string }
> = {
  vata: {
    name: "Vata",
    icon: Wind,
    pillClass: "text-sky-700 dark:text-sky-300 bg-sky-500/10 border-sky-500/25",
  },
  pitta: {
    name: "Pitta",
    icon: Flame,
    pillClass: "text-orange-700 dark:text-orange-300 bg-orange-500/10 border-orange-500/25",
  },
  kapha: {
    name: "Kapha",
    icon: Mountain,
    pillClass: "text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25",
  },
};

export const KnowledgeHero: React.FC<KnowledgeHeroProps> = ({
  searchQuery,
  onSearchChange,
  activeTab,
  onTabChange,
  userDosha,
  secondaryDosha,
  hasAssessment,
  filterByPersonalized,
  onTogglePersonalized,
  userName,
  onSelectFood,
  onSelectRecipe,
  onSelectArticle,
  onJumpToSection,
}) => {
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const matches: {
      type: "Food" | "Recipe" | "Herb" | "Article" | "FAQ";
      title: string;
      subtitle: string;
      onClick: () => void;
    }[] = [];

    foodsData.forEach((f) => {
      if (
        f.name.toLowerCase().includes(q) ||
        f.hindiName.toLowerCase().includes(q) ||
        f.sanskritName.toLowerCase().includes(q)
      ) {
        matches.push({
          type: "Food",
          title: f.name,
          subtitle: `${f.sanskritName} • ${f.hindiName}`,
          onClick: () => {
            onSelectFood?.(f);
            setSearchFocused(false);
          },
        });
      }
    });

    recipesData.forEach((r) => {
      if (r.title.toLowerCase().includes(q) || r.summary.toLowerCase().includes(q)) {
        matches.push({
          type: "Recipe",
          title: r.title,
          subtitle: `${r.targetDosha} • ${r.prepTime}`,
          onClick: () => {
            onSelectRecipe?.(r);
            setSearchFocused(false);
          },
        });
      }
    });

    herbsSpicesData.forEach((h) => {
      if (h.name.toLowerCase().includes(q) || h.sanskritName.toLowerCase().includes(q)) {
        matches.push({
          type: "Herb",
          title: h.name,
          subtitle: `${h.sanskritName} • ${h.virya}`,
          onClick: () => {
            onJumpToSection?.("herbs-spices");
            setSearchFocused(false);
          },
        });
      }
    });

    articlesData.forEach((a) => {
      if (a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)) {
        matches.push({
          type: "Article",
          title: a.title,
          subtitle: `${a.category} • ${a.readTime}`,
          onClick: () => {
            onSelectArticle?.(a);
            setSearchFocused(false);
          },
        });
      }
    });

    faqData.forEach((faq) => {
      if (faq.question.toLowerCase().includes(q)) {
        matches.push({
          type: "FAQ",
          title: faq.question,
          subtitle: faq.category,
          onClick: () => {
            onJumpToSection?.("faq");
            setSearchFocused(false);
          },
        });
      }
    });

    return matches.slice(0, 7);
  }, [searchQuery, onSelectFood, onSelectRecipe, onSelectArticle, onJumpToSection]);

  const activeDoshaMeta = userDosha ? doshaMeta[userDosha] : null;

  return (
    <section className="pt-4 pb-6 border-b border-border/50 bg-gradient-to-b from-muted/30 to-background">
      <div className="container mx-auto px-4 max-w-5xl space-y-6">
        {/* Compact Editorial Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-secondary">
              <Leaf className="w-3.5 h-3.5" />
              Ayurvedic Knowledge Base
            </div>
            <BlurRevealHeading
              text="Wisdom for Everyday Balance"
              as="h1"
              className="font-display text-3xl md:text-4xl lg:text-5xl text-foreground font-bold tracking-tight"
            />
            <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
              Explore doshas, foods, tastes, herbs, and seasonal practices — organized cleanly so you see only what you need.
            </p>
          </div>

          {/* Compact Personalization Pill */}
          <div className="shrink-0">
            {hasAssessment && userDosha && activeDoshaMeta ? (
              <div className="flex flex-wrap items-center gap-2 p-2 rounded-2xl bg-card border border-border/70 shadow-xs">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${activeDoshaMeta.pillClass}`}
                >
                  <activeDoshaMeta.icon className="w-3.5 h-3.5" />
                  {userName ? `${userName}: ` : ""}
                  {activeDoshaMeta.name}
                  {secondaryDosha ? `-${secondaryDosha}` : ""}
                </span>
                <Button
                  variant={filterByPersonalized ? "secondary" : "ghost"}
                  size="sm"
                  onClick={onTogglePersonalized}
                  className="h-8 px-3 text-xs rounded-xl gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {filterByPersonalized ? "Tailored On" : "Show All"}
                </Button>
                <Button variant="ghost" size="sm" asChild className="h-8 px-2.5 text-xs text-muted-foreground">
                  <Link to="/assessment">Retake</Link>
                </Button>
              </div>
            ) : (
              <Button variant="outline" size="sm" asChild className="rounded-xl gap-2 h-10 px-4 text-xs md:text-sm">
                <Link to="/assessment">
                  <Sparkles className="w-4 h-4 text-secondary" />
                  Personalize by Dosha
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </Button>
            )}
          </div>
        </div>

        {/* Unified Global Search with Instant Dropdown */}
        <div ref={searchBoxRef} className="relative">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="search"
              aria-label="Search the Ayurvedic knowledge base"
              placeholder="Search foods, recipes, herbs, articles, or questions..."
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setSearchFocused(true);
              }}
              className="pl-11 pr-20 h-12 text-sm md:text-base rounded-2xl bg-card border-border/80 shadow-xs focus-visible:ring-2 focus-visible:ring-secondary"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground bg-muted px-2.5 py-1 rounded-lg"
              >
                <X className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>

          <AnimatePresence>
            {searchFocused && searchQuery.trim().length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                transition={{ duration: 0.16 }}
                className="absolute left-0 right-0 mt-2 z-40 rounded-2xl bg-popover border border-border shadow-medium overflow-hidden"
              >
                {searchResults.length > 0 ? (
                  <ul className="divide-y divide-border/60 max-h-80 overflow-y-auto" role="listbox">
                    {searchResults.map((item, idx) => (
                      <li key={`${item.type}-${idx}`}>
                        <button
                          type="button"
                          onClick={item.onClick}
                          className="w-full px-4 py-3 text-left hover:bg-muted/60 transition-colors flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground truncate">
                              {item.title}
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {item.subtitle}
                            </div>
                          </div>
                          <Badge variant="outline" className="text-xs shrink-0">
                            {item.type}
                          </Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="p-4 text-sm text-muted-foreground flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 shrink-0" />
                    No instant matches for "{searchQuery}". Try searching in Foods & Diet Guide.
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Clean 4-Tab Hub Navigation */}
        <nav aria-label="Knowledge sections" className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {hubTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors min-h-[44px] ${
                  isActive
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="knowledge-hub-active-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-card border border-border/80 shadow-xs -z-0"
                  />
                )}
                <Icon className={`w-4 h-4 relative z-10 ${isActive ? "text-secondary" : ""}`} />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </section>
  );
};
