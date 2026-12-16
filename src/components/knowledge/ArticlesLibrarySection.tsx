import React, { useState, useMemo, useEffect } from "react";
import { BookOpen, Clock, ArrowUpRight } from "lucide-react";
import { articlesData } from "@/data/knowledge/articlesData";
import { AyurvedicArticle } from "@/types/knowledge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import SpotlightCard from "@/components/SpotlightCard";
import { ArticleReaderModal } from "./ArticleReaderModal";

interface ArticlesLibrarySectionProps {
  initialArticleId?: string;
}

export const ArticlesLibrarySection: React.FC<ArticlesLibrarySectionProps> = ({
  initialArticleId,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [readingArticle, setReadingArticle] = useState<AyurvedicArticle | null>(() => {
    if (initialArticleId) {
      return articlesData.find((a) => a.id === initialArticleId) || null;
    }
    return null;
  });

  useEffect(() => {
    if (initialArticleId) {
      const found = articlesData.find((a) => a.id === initialArticleId);
      if (found) setReadingArticle(found);
    }
  }, [initialArticleId]);

  const filteredArticles = useMemo(() => {
    if (selectedCategory === "all") return articlesData;
    return articlesData.filter((art) => art.category === selectedCategory);
  }, [selectedCategory]);

  return (
    <div id="articles" className="scroll-mt-24 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl md:text-3xl text-foreground font-bold">
            Reading Room
          </h2>
          <p className="text-sm text-muted-foreground max-w-xl">
            Samhita-referenced essays on fundamentals, digestion, daily routines, and longevity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 self-start">
          {["all", "fundamentals", "nutrition", "digestion", "lifestyle"].map((cat) => (
            <Button
              key={cat}
              variant={selectedCategory === cat ? "default" : "ghost"}
              size="sm"
              onClick={() => setSelectedCategory(cat)}
              className="text-xs capitalize h-9 px-3 rounded-lg"
            >
              {cat === "all" ? "All" : cat}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredArticles.map((article) => (
          <SpotlightCard
            key={article.id}
            role="button"
            tabIndex={0}
            onClick={() => setReadingArticle(article)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setReadingArticle(article);
              }
            }}
            className="p-5 cursor-pointer border border-border/70 hover:border-secondary/50 transition-colors flex flex-col justify-between gap-4 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="outline" className="text-xs capitalize font-normal">
                  {article.category}
                </Badge>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="w-3.5 h-3.5 text-secondary" />
                  {article.readTime}
                </span>
              </div>

              <h3 className="font-display text-lg font-bold text-foreground group-hover:text-secondary transition-colors line-clamp-2">
                {article.title}
              </h3>
              <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                {article.summary}
              </p>
            </div>

            <div className="flex items-center justify-between text-xs font-medium text-secondary pt-3 border-t border-border/50">
              <span className="flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                Read Article
              </span>
              <ArrowUpRight className="w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </div>
          </SpotlightCard>
        ))}
      </div>

      <ArticleReaderModal
        article={readingArticle}
        isOpen={Boolean(readingArticle)}
        onClose={() => setReadingArticle(null)}
      />
    </div>
  );
};
